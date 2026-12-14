import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import db as dbmod
from app.main import create_app
from app.models import Base


@pytest.fixture
def client():
    engine = dbmod.init_engine("sqlite://")
    Base.metadata.create_all(engine)
    app = create_app()
    with TestClient(app) as c:
        yield c
    engine.dispose()


@pytest.fixture
def session():
    with Session(dbmod.get_engine()) as s:
        yield s
