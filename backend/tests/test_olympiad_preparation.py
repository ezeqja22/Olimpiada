"""Catalogue and access checks for the competition practice materials."""
import json
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from auth.dependencies import get_verified_user
from catalog_routes import router
from database import get_db
from models import OlympiadGuide
from olympiad_preparation import preparation_set, preparation_summary

EDITORIAL = json.loads((Path(__file__).resolve().parents[1] / "content" / "olympiad_editorial_sq.json").read_text(encoding="utf-8"))


def test_all_existing_guides_have_twenty_distinct_original_prompts():
    assert len(EDITORIAL) == 36
    for slug, editorial in EDITORIAL.items():
        assert all(editorial[key].strip() for key in ("fact", "importance", "history"))
        assert "sipas ama" not in " ".join(editorial.values()).lower()
        summary = preparation_summary(slug)
        item = preparation_set(slug)
        assert summary["count"] == 20
        assert len(item["groups"]) == 4
        assert all(len(group["items"]) == 5 for group in item["groups"])
        prompts = [prompt for group in item["groups"] for prompt in group["items"]]
        assert len(set(prompts)) == 20
        assert all(prompt.count("$") % 2 == 0 for prompt in prompts)
        assert "items" not in str(summary)
        assert all(urlsplit(a["url"]).scheme == "https" for a in summary["archives"])


def test_practice_public_metadata_and_verified_access():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    OlympiadGuide.__table__.create(engine)
    factory = sessionmaker(bind=engine)
    with factory() as db:
        for slug, published in [("bmo", True), ("imo", False), ("custom-event", True)]:
            db.add(OlympiadGuide(slug=slug, name=slug, acronym=slug, subject="Matematikë", scope="national",
                                 audience="Gjimnaz", importance="Practice", history="History", steps=["Hyr"],
                                 source_url="https://example.org", published=published))
        db.commit()
    app = FastAPI()
    app.include_router(router)

    def session():
        with factory() as db:
            yield db

    app.dependency_overrides[get_db] = session
    with TestClient(app) as client:
        result = client.get("/public/olympiads")
        assert result.status_code == 200
        rows = {row["slug"]: row for row in result.json()}
        assert rows["bmo"]["preparation"]["count"] == 20
        assert rows["custom-event"]["preparation"] is None
        assert "imo" not in rows
        assert "items" not in str(rows["bmo"]["preparation"])
        assert client.get("/core/olympiads/bmo/practice").status_code in (401, 403)
        app.dependency_overrides[get_verified_user] = lambda: object()
        practice = client.get("/core/olympiads/bmo/practice")
        assert practice.status_code == 200
        assert practice.headers["Cache-Control"] == "private, no-store"
        assert sum(len(group["items"]) for group in practice.json()["groups"]) == 20
        assert client.get("/core/olympiads/imo/practice").status_code == 404
        assert client.get("/core/olympiads/custom-event/practice").status_code == 404
    engine.dispose()
