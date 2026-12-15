import uuid

from fastapi import APIRouter, Depends, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import owned_quiz
from app.errors import not_found
from app.models import Question, Quiz
from app.schemas import QuizIn
from app.security import hash_token, new_token

router = APIRouter(prefix="/quizzes", tags=["quizzes"])


def quiz_out(quiz: Quiz, with_questions: bool = True) -> dict:
    out = {
        "id": str(quiz.id),
        "title": quiz.title,
        "is_public": quiz.is_public,
        "question_count": len(quiz.questions),
        "rounds": sorted({q.round for q in quiz.questions}),
    }
    if with_questions:
        out["questions"] = [
            {
                "id": str(q.id),
                "round": q.round,
                "position": q.position,
                "text": q.text,
                "correct_answer": q.correct_answer,
                "image_url": q.image_url,
                "reveal_image_url": q.reveal_image_url,
            }
            for q in quiz.questions
        ]
    return out


def _fill(quiz: Quiz, data: QuizIn) -> None:
    quiz.title = data.title.strip()
    quiz.is_public = data.is_public
    quiz.questions.clear()
    per_round: dict[int, int] = {}
    for q in data.questions:
        pos = per_round.get(q.round, 0)
        per_round[q.round] = pos + 1
        quiz.questions.append(
            Question(
                round=q.round,
                position=pos,
                text=q.text.strip(),
                correct_answer=q.correct_answer.strip(),
                image_url=q.image_url,
                reveal_image_url=q.reveal_image_url,
            )
        )


@router.get("")
def list_quizzes(db: Session = Depends(get_db, scope="function")):
    quizzes = db.scalars(select(Quiz).where(Quiz.is_public.is_(True)).order_by(Quiz.created_at.desc()))
    return [quiz_out(q, with_questions=False) for q in quizzes]


@router.get("/{quiz_id}")
def get_quiz(quiz_id: uuid.UUID, db: Session = Depends(get_db, scope="function")):
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise not_found("Quiz not found")
    return quiz_out(quiz)


@router.post("", status_code=201)
def create_quiz(data: QuizIn, db: Session = Depends(get_db, scope="function")):
    token = new_token()
    quiz = Quiz(title=data.title, edit_token_hash=hash_token(token))
    _fill(quiz, data)
    db.add(quiz)
    db.flush()
    return {"quiz": quiz_out(quiz), "edit_token": token}


@router.put("/{quiz_id}")
def update_quiz(data: QuizIn, quiz: Quiz = Depends(owned_quiz), db: Session = Depends(get_db, scope="function")):
    _fill(quiz, data)
    db.flush()
    return quiz_out(quiz)


@router.delete("/{quiz_id}", status_code=204)
def delete_quiz(quiz: Quiz = Depends(owned_quiz), db: Session = Depends(get_db, scope="function")):
    db.delete(quiz)
    return Response(status_code=204)
