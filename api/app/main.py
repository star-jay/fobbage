from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import db as dbmod
from app.config import get_settings
from app.errors import install_handlers
from app.models import Base, Quiz
from app.routes import games, quizzes
from app.seed import seed_sample_quiz


@asynccontextmanager
async def lifespan(_: FastAPI):
    s = get_settings()
    engine = dbmod.get_engine()
    if s.auto_create_tables:
        Base.metadata.create_all(engine)
    if s.seed_sample_quiz:
        with Session(engine) as session:
            seed_sample_quiz(session)
    yield


def create_app() -> FastAPI:
    s = get_settings()
    app = FastAPI(title="Fobbage API", version="2.0.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=s.origins,
        allow_methods=["*"],
        allow_headers=["*"],
        max_age=600,
    )
    install_handlers(app)
    app.include_router(quizzes.router, prefix="/api/v1")
    app.include_router(games.router, prefix="/api/v1")

    # HEAD too: uptime monitors (UptimeRobot) often send HEAD, which a GET-only route answers with 405.
    @app.api_route("/healthz", methods=["GET", "HEAD"])
    def healthz():
        return {"ok": True}

    # For an uptime pinger: a real table read counts as database activity, so it
    # also keeps a free Supabase project from pausing. Render's health check uses
    # /healthz instead, so a database hiccup never restarts the service.
    @app.api_route("/healthz/db", methods=["GET", "HEAD"])
    def healthz_db(db: Session = Depends(dbmod.get_db)):
        db.scalar(select(func.count()).select_from(Quiz))
        return {"ok": True}

    return app


app = create_app()
