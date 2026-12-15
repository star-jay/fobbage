import uuid

from pydantic import BaseModel, Field


class QuestionIn(BaseModel):
    round: int = Field(1, ge=1, le=10)
    text: str = Field(min_length=1, max_length=300)
    correct_answer: str = Field(min_length=1, max_length=400)
    image_url: str | None = Field(None, max_length=500)


class QuizIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    questions: list[QuestionIn] = Field(min_length=1, max_length=60)


class GameIn(BaseModel):
    quiz_id: uuid.UUID


class JoinIn(BaseModel):
    nickname: str = Field(min_length=1, max_length=16)
    avatar: str = Field("coral", max_length=16)


class HostAction(BaseModel):
    expected_step: int | None = None


class BluffIn(BaseModel):
    # Raw input; the engine collapses whitespace and then enforces ANSWER_MAX.
    text: str = Field(max_length=2000)


class GuessIn(BaseModel):
    answer_id: uuid.UUID
