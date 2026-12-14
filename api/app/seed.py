from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Question, Quiz

SAMPLE_TITLE = "Pub Night Classics"

# (round, question, real answer)
SAMPLE = [
    (1, "What is the national animal of Scotland?", "Unicorn"),
    (1, "Which planet has the most moons?", "Saturn"),
    (1, "What is the capital of Australia?", "Canberra"),
    (1, "In which country would you find the ancient city of Petra?", "Jordan"),
    (2, "What is a group of crows called?", "A murder"),
    (2, "Which element has the chemical symbol Au?", "Gold"),
    (2, "How many hearts does an octopus have?", "Three"),
    (2, "Which fruit is the most produced in the world by weight?", "Bananas"),
]


def seed_sample_quiz(db: Session) -> None:
    if db.scalar(select(Quiz).where(Quiz.title == SAMPLE_TITLE, Quiz.edit_token_hash.is_(None))):
        return
    quiz = Quiz(title=SAMPLE_TITLE, is_public=True, edit_token_hash=None)
    counts: dict[int, int] = {}
    for rnd, text, answer in SAMPLE:
        pos = counts.get(rnd, 0)
        counts[rnd] = pos + 1
        quiz.questions.append(Question(round=rnd, position=pos, text=text, correct_answer=answer))
    db.add(quiz)
    db.commit()
