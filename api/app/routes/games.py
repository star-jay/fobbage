import re
import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import engine, views
from app.config import get_settings
from app.db import get_db
from app.deps import get_game, host_game, player_in_game
from app.errors import ApiError, not_found
from app.models import Game, Player, Quiz, aware, utcnow
from app.schemas import BluffIn, GameIn, GuessIn, HostAction, JoinIn
from app.security import hash_token, new_code, new_token

router = APIRouter(prefix="/games", tags=["games"])


def _nick_key(nick: str) -> str:
    return re.sub(r"\s+", " ", nick.strip()).lower()


# ---------------------------------------------------------------- game


@router.post("", status_code=201)
def create_game(data: GameIn, db: Session = Depends(get_db, scope="function")):
    quiz = db.get(Quiz, data.quiz_id)
    if quiz is None:
        raise not_found("Quiz not found")
    if not quiz.questions:
        raise ApiError(409, "empty_quiz", "This quiz has no questions")
    now = utcnow()
    for _ in range(20):
        code = new_code()
        clash = db.scalar(
            select(Game).where(Game.code == code, Game.expires_at > now, Game.status != "finished")
        )
        if clash is None:
            break
    else:
        raise ApiError(503, "no_code", "Could not allocate a join code, try again")
    token = new_token()
    game = Game(
        code=code,
        quiz_id=quiz.id,
        host_token_hash=hash_token(token),
        expires_at=now + timedelta(hours=get_settings().game_ttl_hours),
    )
    db.add(game)
    db.flush()
    return {"code": game.code, "host_token": token, "join_url": views._base(db, game)["join_url"]}


@router.get("/{code}/host")
def host_state(
    since: int | None = None,
    game: Game = Depends(host_game),
    db: Session = Depends(get_db, scope="function"),
):
    # Connection dots change without a version bump, so the host client skips `since` every few polls.
    if since is not None and since == game.version:
        return Response(status_code=304)
    return views.host_view(db, game)


@router.get("/{code}/roster")
def roster(game: Game = Depends(get_game)):
    return {
        "code": game.code,
        "status": game.status,
        "players": [
            {"id": str(p.id), "nickname": p.nickname, "avatar": p.avatar} for p in engine.active_players(game)
        ],
    }


@router.get("/{code}/scoreboard")
def get_scoreboard(game: Game = Depends(get_game), db: Session = Depends(get_db, scope="function")):
    return {"code": game.code, "status": game.status, "scoreboard": engine.scoreboard(db, game)}


# ---------------------------------------------------------------- players


@router.post("/{code}/players", status_code=201)
def join(data: JoinIn, game: Game = Depends(get_game), db: Session = Depends(get_db, scope="function")):
    if game.status == "finished":
        raise ApiError(409, "wrong_phase", "This game is over")
    nickname = re.sub(r"\s+", " ", data.nickname.strip())
    if not nickname:
        raise ApiError(422, "validation", "Pick a nickname")
    key = _nick_key(nickname)
    if any(p.nickname_key == key for p in game.players):
        raise ApiError(409, "nickname_taken", "That name is taken. Is it you? Pick it from the list.")
    token = new_token()
    player = Player(
        game_id=game.id, nickname=nickname, nickname_key=key, avatar=data.avatar, token_hash=hash_token(token)
    )
    db.add(player)
    engine.bump(game)
    db.flush()
    return {"player": {"id": str(player.id), "nickname": player.nickname, "avatar": player.avatar}, "player_token": token}


@router.post("/{code}/players/{player_id}/reclaim")
def reclaim(player_id: uuid.UUID, game: Game = Depends(get_game), db: Session = Depends(get_db, scope="function")):
    player = db.get(Player, player_id)
    if player is None or player.game_id != game.id or player.is_kicked:
        raise not_found("No such player in this game")
    token = new_token()
    player.token_hash = hash_token(token)
    player.reclaim_count += 1
    player.last_seen_at = utcnow()
    engine.bump(game)
    db.flush()
    return {"player": {"id": str(player.id), "nickname": player.nickname, "avatar": player.avatar}, "player_token": token}


@router.delete("/{code}/players/{player_id}", status_code=204)
def kick(player_id: uuid.UUID, game: Game = Depends(host_game), db: Session = Depends(get_db, scope="function")):
    player = db.get(Player, player_id)
    if player is None or player.game_id != game.id:
        raise not_found("No such player in this game")
    player.is_kicked = True
    engine.bump(game)
    return Response(status_code=204)


@router.get("/{code}/me")
def me(
    since: int | None = None,
    ctx: tuple[Game, Player] = Depends(player_in_game),
    db: Session = Depends(get_db, scope="function"),
):
    game, player = ctx
    # Write last_seen at most every few seconds, not on every 2 s poll of every phone.
    now = utcnow()
    if now - aware(player.last_seen_at) > timedelta(seconds=5):
        player.last_seen_at = now
    if since is not None and since == game.version:
        return Response(status_code=304)
    return views.me_view(db, game, player)


# ---------------------------------------------------------------- host actions


def _guard(game: Game, body: HostAction) -> None:
    if body.expected_step is not None and body.expected_step != game.step:
        raise ApiError(409, "stale_version", "The game moved on. Refresh and try again.")


@router.post("/{code}/start")
def start(body: HostAction, game: Game = Depends(host_game), db: Session = Depends(get_db, scope="function")):
    _guard(game, body)
    engine.start(db, game)
    return views.host_view(db, game)


@router.post("/{code}/next")
def next_(body: HostAction, game: Game = Depends(host_game), db: Session = Depends(get_db, scope="function")):
    _guard(game, body)
    engine.next_step(db, game)
    return views.host_view(db, game)


@router.post("/{code}/reveal")
def reveal(body: HostAction, game: Game = Depends(host_game), db: Session = Depends(get_db, scope="function")):
    _guard(game, body)
    engine.reveal(db, game)
    return views.host_view(db, game)


@router.post("/{code}/end")
def end(body: HostAction, game: Game = Depends(host_game), db: Session = Depends(get_db, scope="function")):
    _guard(game, body)
    engine.end(db, game)
    return views.host_view(db, game)


# ---------------------------------------------------------------- player actions


@router.put("/{code}/bluff")
def put_bluff(data: BluffIn, ctx: tuple[Game, Player] = Depends(player_in_game), db: Session = Depends(get_db, scope="function")):
    game, player = ctx
    bluff = engine.submit_bluff(db, game, player, data.text)
    return {"text": bluff.text}


@router.put("/{code}/guess")
def put_guess(data: GuessIn, ctx: tuple[Game, Player] = Depends(player_in_game), db: Session = Depends(get_db, scope="function")):
    game, player = ctx
    engine.submit_guess(db, game, player, data.answer_id)
    return {"answer_id": str(data.answer_id)}


@router.put("/{code}/likes/{answer_id}")
def like(answer_id: uuid.UUID, ctx: tuple[Game, Player] = Depends(player_in_game), db: Session = Depends(get_db, scope="function")):
    game, player = ctx
    engine.set_like(db, game, player, answer_id, True)
    return {"liked": True}


@router.delete("/{code}/likes/{answer_id}")
def unlike(answer_id: uuid.UUID, ctx: tuple[Game, Player] = Depends(player_in_game), db: Session = Depends(get_db, scope="function")):
    game, player = ctx
    engine.set_like(db, game, player, answer_id, False)
    return {"liked": False}
