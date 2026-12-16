"""Read models: what the host screen and a player's phone get to see."""

import uuid
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app import engine
from app.config import get_settings
from app.models import Game, Player, Quiz, Turn, aware, utcnow


def _base(db: Session, game: Game) -> dict:
    s = get_settings()
    quiz = db.get(Quiz, game.quiz_id)
    rounds = engine.round_numbers(db, game.quiz_id)
    turns = engine.round_turns(db, game) if game.status != "lobby" else []
    return {
        "code": game.code,
        "status": game.status,
        "version": game.version,
        "step": game.step,
        "round": game.round,
        "rounds_total": len(rounds),
        "multiplier": game.round,
        "turn_index": game.turn_index,
        "turn_count": len(turns),
        "quiz_title": quiz.title if quiz else "",
        "join_url": f"{s.public_web_url.rstrip('/')}/j/{game.code}",
        "poll_ms": s.poll_ms,
        "has_next_round": any(r > game.round for r in rounds),
    }


def _question(db: Session, turn: Turn | None) -> dict | None:
    if turn is None:
        return None
    q = turn.question
    return {"id": str(q.id), "text": q.text, "image_url": q.image_url}


def _public_player(p: Player) -> dict:
    return {"id": str(p.id), "nickname": p.nickname, "avatar": p.avatar}


def _connected(p: Player) -> bool:
    return utcnow() - aware(p.last_seen_at) < timedelta(seconds=get_settings().connected_window_s)


def _reveal_rows(turn: Turn, game: Game) -> list[dict]:
    nick = {p.id: p.nickname for p in game.players}
    # Liking your own answer is allowed but never counts (same rule as the scoreboard tie-break).
    owner_ids: dict = {}
    for a in turn.answers:
        if not a.is_correct:
            owner_ids[a.id] = {b.player_id for b in turn.bluffs if b.text_key == a.text_key}
    likes: dict = {}
    for like in turn.likes:
        if like.player_id not in owner_ids.get(like.answer_id, set()):
            likes[like.answer_id] = likes.get(like.answer_id, 0) + 1
    pickers: dict = {}
    for g in turn.guesses:
        pickers.setdefault(g.answer_id, []).append(nick.get(g.player_id, "?"))
    rows = []
    for a in turn.answers:
        owners = [nick.get(b.player_id, "?") for b in turn.bluffs if b.text_key == a.text_key and not a.is_correct]
        rows.append(
            {
                "id": str(a.id),
                "text": a.text,
                "position": a.position,
                "is_correct": a.is_correct,
                "owners": owners,
                "picked_by": pickers.get(a.id, []),
                "likes": likes.get(a.id, 0),
            }
        )
    return rows


def gifts(db: Session, game: Game) -> dict[uuid.UUID, uuid.UUID]:
    """TEMPORARY (Whale Xmas quiz): turn id -> the player who gets that question's gift.

    Per revealed question, in play order: the player whose bluff earned the most points (= fooled the most
    people), among players without a gift yet. Ties: more likes on their bluff, then the earlier bluff.
    No bluff points, no gift. Read-only and computed from scores, so nothing is stored.
    """
    if str(game.quiz_id) not in {s.strip() for s in get_settings().gift_quiz_ids.split(",") if s.strip()}:
        return {}
    kicked = {p.id for p in game.players if p.is_kicked}
    # One query per relationship (5 in all), not 4 lazy loads per revealed question.
    turns = db.scalars(
        select(Turn)
        .where(Turn.game_id == game.id, Turn.revealed.is_(True))
        .order_by(Turn.round, Turn.position)
        .options(
            selectinload(Turn.bluffs), selectinload(Turn.answers), selectinload(Turn.scores), selectinload(Turn.likes)
        )
    )
    out: dict[uuid.UUID, uuid.UUID] = {}
    for turn in turns:
        bluff_of = {b.player_id: b for b in turn.bluffs}
        answer_by_key = {a.text_key: a for a in turn.answers if not a.is_correct}
        best = None
        for ts in turn.scores:
            pid = ts.player_id
            if ts.from_bluffs <= 0 or pid in kicked or pid in out.values() or pid not in bluff_of:
                continue
            answer = answer_by_key.get(bluff_of[pid].text_key)
            owners = {b.player_id for b in turn.bluffs if answer and b.text_key == answer.text_key}
            likes = sum(1 for lk in turn.likes if answer and lk.answer_id == answer.id and lk.player_id not in owners)
            rank = (ts.from_bluffs, likes, -bluff_of[pid].created_at.timestamp())
            if best is None or rank > best[0]:
                best = (rank, pid)
        if best:
            out[turn.id] = best[1]
    return out


def host_view(db: Session, game: Game) -> dict:
    out = _base(db, game)
    turn = engine.current_turn(db, game)
    bluffed = {b.player_id for b in turn.bluffs} if turn else set()
    guessed = {g.player_id for g in turn.guesses} if turn else set()
    scores = {r["player_id"]: r for r in engine.scoreboard(db, game)}
    out["players"] = [
        {
            **_public_player(p),
            "connected": _connected(p),
            "has_bluffed": p.id in bluffed,
            "has_guessed": p.id in guessed,
            "score": scores.get(str(p.id), {}).get("score", 0),
            "reclaim_count": p.reclaim_count,
        }
        for p in engine.active_players(game)
    ]
    out["question"] = _question(db, turn)
    out["bluffed_count"] = sum(1 for p in engine.active_players(game) if p.id in bluffed)
    out["guessed_count"] = sum(1 for p in engine.active_players(game) if p.id in guessed)
    out["player_count"] = len(engine.active_players(game))
    out["answers"] = None
    if turn and game.status == "guessing":
        out["answers"] = [{"id": str(a.id), "text": a.text, "position": a.position} for a in turn.answers]
    elif turn and game.status == "reveal":
        out["answers"] = _reveal_rows(turn, game)
        out["turn_points"] = {str(ts.player_id): ts.points for ts in turn.scores}
        out["correct_answer"] = next((a.text for a in turn.answers if a.is_correct), None)
        out["reveal_image_url"] = turn.question.reveal_image_url
    if game.status in ("scoreboard", "finished", "reveal"):
        out["scoreboard"] = engine.scoreboard(db, game)
    # TEMPORARY (Whale Xmas quiz): who got a gift so far, and this question's gift at its reveal.
    # Only the reveal and the scoreboards show gifts, so bluffing and guessing polls skip the queries.
    given = gifts(db, game) if game.status in ("reveal", "scoreboard", "finished") else {}
    out["gifted"] = [str(pid) for pid in given.values()]
    out["gift"] = None
    if turn and game.status == "reveal" and turn.id in given:
        pid = given[turn.id]
        key = next(b.text_key for b in turn.bluffs if b.player_id == pid)
        answer = next(a for a in turn.answers if a.text_key == key and not a.is_correct)
        nick = next(p.nickname for p in game.players if p.id == pid)
        out["gift"] = {"player_id": str(pid), "nickname": nick, "answer_id": str(answer.id)}
    return out


def me_view(db: Session, game: Game, player: Player) -> dict:
    out = _base(db, game)
    out["me"] = {**_public_player(player)}
    board = engine.scoreboard(db, game)
    mine = next((r for r in board if r["player_id"] == str(player.id)), None)
    out["me"]["score"] = mine["score"] if mine else 0
    out["me"]["rank"] = mine["rank"] if mine else None
    out["player_count"] = len(board)
    turn = engine.current_turn(db, game)
    out["question"] = _question(db, turn)
    out["my_bluff"] = next((b.text for b in turn.bluffs if b.player_id == player.id), None) if turn else None
    my_guess = next((g.answer_id for g in turn.guesses if g.player_id == player.id), None) if turn else None
    out["my_guess"] = str(my_guess) if my_guess else None
    out["my_likes"] = [str(l.answer_id) for l in turn.likes if l.player_id == player.id] if turn else []
    out["answers"] = None
    if turn and game.status == "guessing":
        # Phones show letters only; the answer text is read off the TV.
        out["answers"] = [{"id": str(a.id), "position": a.position} for a in turn.answers]
    # At the reveal phones get no answers and no right/wrong: players watch the TV.
    if game.status in ("scoreboard", "finished"):
        out["scoreboard"] = board
    return out
