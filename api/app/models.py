"""Portable SQLAlchemy models (Postgres in production, SQLite in tests)."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


def utcnow() -> datetime:
    return datetime.now(UTC)


def aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


class Base(DeclarativeBase):
    pass


def _id() -> Mapped[uuid.UUID]:
    return mapped_column(Uuid, primary_key=True, default=uuid.uuid4)


def _created() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), default=utcnow)


ALL = "all, delete-orphan"


class Quiz(Base):
    __tablename__ = "quizzes"
    id: Mapped[uuid.UUID] = _id()
    title: Mapped[str] = mapped_column(String(120))
    edit_token_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    is_public: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = _created()
    questions: Mapped[list["Question"]] = relationship(
        cascade=ALL, order_by="(Question.round, Question.position)"
    )
    games: Mapped[list["Game"]] = relationship(cascade=ALL)


class Question(Base):
    __tablename__ = "questions"
    id: Mapped[uuid.UUID] = _id()
    quiz_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("quizzes.id", ondelete="CASCADE"), index=True)
    round: Mapped[int] = mapped_column(Integer, default=1)
    position: Mapped[int] = mapped_column(Integer, default=0)
    text: Mapped[str] = mapped_column(String(300))
    correct_answer: Mapped[str] = mapped_column(String(400))
    # Optional pictures, by URL: one shown with the question, one with the real answer at the reveal.
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    reveal_image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = _created()


class Game(Base):
    __tablename__ = "games"
    id: Mapped[uuid.UUID] = _id()
    code: Mapped[str] = mapped_column(String(8), index=True)
    quiz_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("quizzes.id", ondelete="CASCADE"), index=True)
    host_token_hash: Mapped[str] = mapped_column(String(64))
    # lobby | bluffing | guessing | reveal | scoreboard | finished
    status: Mapped[str] = mapped_column(String(16), default="lobby")
    round: Mapped[int] = mapped_column(Integer, default=0)
    turn_index: Mapped[int] = mapped_column(Integer, default=0)
    # version: bumps on every change (players included). step: bumps on host transitions only.
    version: Mapped[int] = mapped_column(Integer, default=1)
    step: Mapped[int] = mapped_column(Integer, default=0)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()
    players: Mapped[list["Player"]] = relationship(cascade=ALL, order_by="Player.joined_at")
    turns: Mapped[list["Turn"]] = relationship(cascade=ALL)


class Player(Base):
    __tablename__ = "players"
    __table_args__ = (UniqueConstraint("game_id", "nickname_key"),)
    id: Mapped[uuid.UUID] = _id()
    game_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"), index=True)
    nickname: Mapped[str] = mapped_column(String(32))
    nickname_key: Mapped[str] = mapped_column(String(32))
    avatar: Mapped[str] = mapped_column(String(16), default="coral")
    token_hash: Mapped[str] = mapped_column(String(64), index=True)
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    reclaim_count: Mapped[int] = mapped_column(Integer, default=0)
    is_kicked: Mapped[bool] = mapped_column(Boolean, default=False)


class Turn(Base):
    __tablename__ = "turns"
    __table_args__ = (UniqueConstraint("game_id", "question_id"),)
    id: Mapped[uuid.UUID] = _id()
    game_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"), index=True)
    question_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"))
    round: Mapped[int] = mapped_column(Integer)
    position: Mapped[int] = mapped_column(Integer)
    answers_built: Mapped[bool] = mapped_column(Boolean, default=False)
    revealed: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = _created()
    question: Mapped[Question] = relationship()
    bluffs: Mapped[list["Bluff"]] = relationship(cascade=ALL)
    answers: Mapped[list["Answer"]] = relationship(cascade=ALL, order_by="Answer.position")
    guesses: Mapped[list["Guess"]] = relationship(cascade=ALL)
    likes: Mapped[list["Like"]] = relationship(cascade=ALL)
    scores: Mapped[list["TurnScore"]] = relationship(cascade=ALL)


class Bluff(Base):
    __tablename__ = "bluffs"
    __table_args__ = (UniqueConstraint("turn_id", "player_id"),)
    id: Mapped[uuid.UUID] = _id()
    turn_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("turns.id", ondelete="CASCADE"), index=True)
    player_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("players.id", ondelete="CASCADE"))
    text: Mapped[str] = mapped_column(Text)
    text_key: Mapped[str] = mapped_column(String(400))
    created_at: Mapped[datetime] = _created()


class Answer(Base):
    __tablename__ = "answers"
    id: Mapped[uuid.UUID] = _id()
    turn_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("turns.id", ondelete="CASCADE"), index=True)
    text: Mapped[str] = mapped_column(Text)
    text_key: Mapped[str] = mapped_column(String(400))
    is_correct: Mapped[bool] = mapped_column(Boolean, default=False)
    position: Mapped[int] = mapped_column(Integer, default=0)


class Guess(Base):
    __tablename__ = "guesses"
    __table_args__ = (UniqueConstraint("turn_id", "player_id"),)
    id: Mapped[uuid.UUID] = _id()
    turn_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("turns.id", ondelete="CASCADE"), index=True)
    player_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("players.id", ondelete="CASCADE"))
    answer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("answers.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = _created()


class Like(Base):
    __tablename__ = "likes"
    __table_args__ = (UniqueConstraint("player_id", "answer_id"),)
    id: Mapped[uuid.UUID] = _id()
    turn_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("turns.id", ondelete="CASCADE"), index=True)
    player_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("players.id", ondelete="CASCADE"))
    answer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("answers.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = _created()


class TurnScore(Base):
    __tablename__ = "turn_scores"
    turn_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("turns.id", ondelete="CASCADE"), primary_key=True)
    player_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("players.id", ondelete="CASCADE"), primary_key=True)
    points: Mapped[int] = mapped_column(Integer, default=0)
    from_guess: Mapped[int] = mapped_column(Integer, default=0)
    from_bluffs: Mapped[int] = mapped_column(Integer, default=0)
