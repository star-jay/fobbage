from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Any SQLAlchemy URL. Supabase: use the *session pooler* string and swap the
    # scheme to postgresql+psycopg://. Default is a local SQLite file for dev.
    database_url: str = "sqlite:///./fobbage.db"
    # Comma separated list of allowed web origins (CORS).
    web_origin: str = "http://localhost:5173"
    # Used to build the join URL / QR code.
    public_web_url: str = "http://localhost:5173"
    token_pepper: str = "dev-only-change-me"
    auto_create_tables: bool = True
    seed_sample_quiz: bool = True
    game_ttl_hours: int = 24
    # How often phones poll /me. The API runs on 0.1 CPU (Render free), so keep it modest.
    poll_ms: int = 3000
    connected_window_s: int = 20
    # TEMPORARY (Whale Xmas quiz, Dec 2026): quizzes, comma separated, whose games hand out one gift per
    # question. See views.gifts. Remove after the event.
    gift_quiz_ids: str = "b7e58a67-5214-478b-bcb8-c0287eefd9c9"

    @property
    def sqlalchemy_url(self) -> str:
        # Dashboards make it easy to paste a stray space or quotes around the value.
        url = self.database_url.strip().strip("\"'").strip()
        if url.startswith("postgres://"):
            url = "postgresql+psycopg://" + url[len("postgres://"):]
        elif url.startswith("postgresql://"):
            url = "postgresql+psycopg://" + url[len("postgresql://"):]
        return url

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.web_origin.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
