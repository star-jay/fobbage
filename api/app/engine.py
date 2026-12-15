"""Game rules: state machine, bluff/guess/like submission, scoring."""

import random
import re
import uuid
from collections import defaultdict

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import ApiError, validation, wrong_phase
from app.models import Answer, Bluff, Game, Guess, Like, Player, Question, Turn, TurnScore

# Bluffs and correct answers share one limit, so an answer's length never gives it away.
ANSWER_MAX = 400
MIN_PLAYERS = 2
PLAYING = ("bluffing", "guessing", "reveal")


def norm(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip()).lower()


def bump(game: Game, *, step: bool = False) -> None:
    game.version += 1
    if step:
        game.step += 1


def active_players(game: Game) -> list[Player]:
    return [p for p in game.players if not p.is_kicked]


def round_numbers(db: Session, quiz_id: uuid.UUID) -> list[int]:
    rows = db.scalars(select(Question.round).where(Question.quiz_id == quiz_id).distinct()).all()
    return sorted(rows)


def round_turns(db: Session, game: Game) -> list[Turn]:
    return list(
        db.scalars(
            select(Turn).where(Turn.game_id == game.id, Turn.round == game.round).order_by(Turn.position)
        )
    )


def current_turn(db: Session, game: Game) -> Turn | None:
    if game.status not in PLAYING:
        return None
    turns = round_turns(db, game)
    return turns[game.turn_index] if game.turn_index < len(turns) else None


# ---------------------------------------------------------------- transitions


def start(db: Session, game: Game) -> None:
    if game.status != "lobby":
        raise wrong_phase("The game already started")
    if len(active_players(game)) < MIN_PLAYERS:
        raise ApiError(409, "not_enough_players", f"Need at least {MIN_PLAYERS} players")
    questions = list(
        db.scalars(
            select(Question).where(Question.quiz_id == game.quiz_id).order_by(Question.round, Question.position)
        )
    )
    if not questions:
        raise ApiError(409, "empty_quiz", "This quiz has no questions")
    per_round: dict[int, int] = defaultdict(int)
    for q in questions:
        db.add(Turn(game_id=game.id, question_id=q.id, round=q.round, position=per_round[q.round]))
        per_round[q.round] += 1
    game.status = "bluffing"
    game.round = questions[0].round
    game.turn_index = 0
    bump(game, step=True)
    db.flush()


def next_step(db: Session, game: Game) -> None:
    """Host "next": move forward from bluffing, reveal or scoreboard."""
    turns = round_turns(db, game)
    last = game.turn_index >= len(turns) - 1
    if game.status == "bluffing":
        if not last:
            game.turn_index += 1
        else:
            game.status = "guessing"
            game.turn_index = 0
            build_answers(db, turns[0])
    elif game.status == "reveal":
        if not last:
            game.turn_index += 1
            game.status = "guessing"
            build_answers(db, turns[game.turn_index])
        else:
            game.status = "scoreboard"
    elif game.status == "scoreboard":
        rounds = round_numbers(db, game.quiz_id)
        later = [r for r in rounds if r > game.round]
        if later:
            game.round = later[0]
            game.turn_index = 0
            game.status = "bluffing"
        else:
            game.status = "finished"
    else:
        raise wrong_phase("Nothing to advance from here")
    bump(game, step=True)
    db.flush()


def reveal(db: Session, game: Game) -> None:
    if game.status != "guessing":
        raise wrong_phase("Can only reveal while guessing")
    turn = current_turn(db, game)
    assert turn is not None
    compute_scores(db, game, turn)
    turn.revealed = True
    game.status = "reveal"
    bump(game, step=True)
    db.flush()


def end(db: Session, game: Game) -> None:
    if game.status == "finished":
        raise wrong_phase("Already finished")
    turn = current_turn(db, game)
    if game.status == "guessing" and turn is not None:
        compute_scores(db, game, turn)
        turn.revealed = True
    game.status = "finished"
    bump(game, step=True)
    db.flush()


# ---------------------------------------------------------------- answers


def build_answers(db: Session, turn: Turn) -> None:
    if turn.answers_built:
        return
    question = db.get(Question, turn.question_id)
    assert question is not None
    seen = {norm(question.correct_answer)}
    entries = [(question.correct_answer.strip(), norm(question.correct_answer), True)]
    for bluff in sorted(turn.bluffs, key=lambda b: b.created_at):
        key = norm(bluff.text)
        if key in seen:
            continue
        seen.add(key)
        entries.append((bluff.text.strip(), key, False))
    random.shuffle(entries)
    for i, (text, key, correct) in enumerate(entries):
        db.add(Answer(turn_id=turn.id, text=text, text_key=key, is_correct=correct, position=i))
    turn.answers_built = True
    db.flush()
    db.expire(turn, ["answers"])


# ---------------------------------------------------------------- player actions


def submit_bluff(db: Session, game: Game, player: Player, text: str) -> Bluff:
    if game.status != "bluffing":
        raise wrong_phase("Bluffing is closed")
    clean = re.sub(r"\s+", " ", text.strip())
    if not clean:
        raise validation("Type something")
    if len(clean) > ANSWER_MAX:
        raise validation(f"Max {ANSWER_MAX} characters")
    turn = current_turn(db, game)
    assert turn is not None
    # A bluff equal to the real answer is accepted; it scores the bluffer 0 at the reveal.
    bluff = db.scalar(select(Bluff).where(Bluff.turn_id == turn.id, Bluff.player_id == player.id))
    if bluff:
        bluff.text, bluff.text_key = clean, norm(clean)
    else:
        bluff = Bluff(turn_id=turn.id, player_id=player.id, text=clean, text_key=norm(clean))
        db.add(bluff)
    bump(game)
    db.flush()
    return bluff


def _answer_for(db: Session, game: Game, answer_id: uuid.UUID) -> tuple[Turn, Answer]:
    turn = current_turn(db, game)
    answer = db.get(Answer, answer_id)
    if turn is None or answer is None or answer.turn_id != turn.id:
        raise ApiError(404, "not_found", "That answer is not part of this question")
    return turn, answer


def submit_guess(db: Session, game: Game, player: Player, answer_id: uuid.UUID) -> None:
    if game.status != "guessing":
        raise wrong_phase("Guessing is closed")
    turn, answer = _answer_for(db, game, answer_id)
    guess = db.scalar(select(Guess).where(Guess.turn_id == turn.id, Guess.player_id == player.id))
    if guess:
        guess.answer_id = answer.id
    else:
        db.add(Guess(turn_id=turn.id, player_id=player.id, answer_id=answer.id))
    bump(game)
    db.flush()


def set_like(db: Session, game: Game, player: Player, answer_id: uuid.UUID, liked: bool) -> None:
    if game.status != "guessing":
        raise wrong_phase("Likes are only open while guessing")
    turn, answer = _answer_for(db, game, answer_id)
    like = db.scalar(select(Like).where(Like.player_id == player.id, Like.answer_id == answer.id))
    if liked and not like:
        db.add(Like(turn_id=turn.id, player_id=player.id, answer_id=answer.id))
    elif not liked and like:
        db.delete(like)
    bump(game)
    db.flush()


# ---------------------------------------------------------------- scoring


def compute_scores(db: Session, game: Game, turn: Turn) -> None:
    """Points for one turn. Idempotent: replaces earlier rows for the turn."""
    m = game.round
    for row in list(turn.scores):
        db.delete(row)
    db.flush()
    from_guess: dict[uuid.UUID, int] = defaultdict(int)
    from_bluffs: dict[uuid.UUID, int] = defaultdict(int)
    # Bluffing the real answer (as in v1): 0 for the whole turn, even with a correct vote.
    real_key = next((a.text_key for a in turn.answers if a.is_correct), None)
    zeroed = {b.player_id for b in turn.bluffs if b.text_key == real_key}
    guessers_of: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
    for g in turn.guesses:
        guessers_of[g.answer_id].append(g.player_id)
    for answer in turn.answers:
        guessers = guessers_of[answer.id]
        if answer.is_correct:
            for pid in guessers:
                from_guess[pid] += 1000 * m
            continue
        owners = [b.player_id for b in turn.bluffs if b.text_key == answer.text_key]
        if not owners:
            continue
        for owner in owners:
            # Picking your own bluff voids what it earned you.
            if owner in guessers:
                continue
            from_bluffs[owner] += round(len(guessers) * 500 * m / len(owners))
    for p in game.players:
        pts_g, pts_b = (0, 0) if p.id in zeroed else (from_guess.get(p.id, 0), from_bluffs.get(p.id, 0))
        db.add(TurnScore(turn_id=turn.id, player_id=p.id, points=pts_g + pts_b, from_guess=pts_g, from_bluffs=pts_b))
    db.flush()
    db.expire(turn, ["scores"])


def scoreboard(db: Session, game: Game) -> list[dict]:
    totals: dict[uuid.UUID, int] = defaultdict(int)
    for ts in db.scalars(select(TurnScore).join(Turn).where(Turn.game_id == game.id)):
        totals[ts.player_id] += ts.points
    likes: dict[uuid.UUID, int] = defaultdict(int)
    owner_by_key: dict[tuple[uuid.UUID, str], list[uuid.UUID]] = defaultdict(list)
    for b in db.scalars(select(Bluff).join(Turn).where(Turn.game_id == game.id)):
        owner_by_key[(b.turn_id, b.text_key)].append(b.player_id)
    answers = {a.id: a for a in db.scalars(select(Answer).join(Turn).where(Turn.game_id == game.id))}
    for like in db.scalars(select(Like).join(Turn).where(Turn.game_id == game.id)):
        a = answers.get(like.answer_id)
        if a is None or a.is_correct:
            continue
        for owner in owner_by_key.get((a.turn_id, a.text_key), []):
            if owner != like.player_id:
                likes[owner] += 1
    rows = [
        {
            "player_id": str(p.id),
            "nickname": p.nickname,
            "avatar": p.avatar,
            "score": totals.get(p.id, 0),
            "likes": likes.get(p.id, 0),
        }
        for p in active_players(game)
    ]
    order = {p.id: i for i, p in enumerate(game.players)}
    rows.sort(key=lambda r: (-r["score"], -r["likes"], order[uuid.UUID(r["player_id"])]))
    for i, row in enumerate(rows, start=1):
        row["rank"] = i
    return rows
