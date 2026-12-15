import uuid

from pydantic import BaseModel, Field, field_validator


class QuestionIn(BaseModel):
    round: int = Field(1, ge=1, le=10)
    text: str = Field(min_length=1, max_length=300)
    correct_answer: str = Field(min_length=1, max_length=400)
    image_url: str | None = Field(None, max_length=500)
    reveal_image_url: str | None = Field(None, max_length=500)

    @field_validator("image_url", "reveal_image_url")
    @classmethod
    def _https_or_none(cls, v: str | None) -> str | None:
        # The site is served over https, so an http:// picture would be blocked by the browser.
        v = (v or "").strip()
        if not v:
            return None
        if not v.startswith("https://"):
            raise ValueError("Image links must start with https://")
        return v


class QuizIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    questions: list[QuestionIn] = Field(min_length=1, max_length=60)
    # Hidden quizzes are left out of GET /quizzes; anyone with the id can still host or read them.
    is_public: bool = False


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
