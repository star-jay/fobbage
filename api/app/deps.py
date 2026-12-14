import uuid

from fastapi import Depends, Header
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.errors import ApiError, forbidden, not_found, unauthorized
from app.models import Game, Player, Quiz, aware, utcnow
from app.security import hash_token, token_matches


def bearer(authorization: str | None = Header(default=None)) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise unauthorized()
    return authorization[7:].strip()


def get_game(code: str, db: Session = Depends(get_db, scope="function")) -> Game:
    game = db.scalar(select(Game).where(Game.code == code.upper()).order_by(Game.created_at.desc()))
    if game is None:
        raise not_found("No game with that code")
    if aware(game.expires_at) < utcnow():
        raise ApiError(410, "expired", "This game has expired")
    return game


def host_game(game: Game = Depends(get_game), token: str = Depends(bearer)) -> Game:
    if not token_matches(token, game.host_token_hash):
        raise unauthorized("Not the host of this game")
    return game


def player_in_game(
    game: Game = Depends(get_game), token: str = Depends(bearer), db: Session = Depends(get_db, scope="function")
) -> tuple[Game, Player]:
    player = db.scalar(
        select(Player).where(Player.game_id == game.id, Player.token_hash == hash_token(token))
    )
    if player is None:
        raise unauthorized("Unknown player token")
    if player.is_kicked:
        raise forbidden("You were removed from this game")
    return game, player


def owned_quiz(quiz_id: uuid.UUID, token: str = Depends(bearer), db: Session = Depends(get_db, scope="function")) -> Quiz:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise not_found("Quiz not found")
    if not token_matches(token, quiz.edit_token_hash):
        raise unauthorized("Not your quiz")
    return quiz
