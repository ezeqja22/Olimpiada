"""Real route/auth/ORM tests on disposable SQLite; never import main/start jobs.

Run from the repository root: python -m pytest backend/tests -q
These verify application authorization, not production PostgreSQL ACLs or RLS.
"""
import os
import sys
from pathlib import Path

# Override, rather than default, so inherited production settings cannot be used.
os.environ["DATABASE_URL"] = "sqlite://"
os.environ["SECRET_KEY"] = "isolated-security-tests-only-not-a-deployment-secret"
os.environ["PYTHON_DOTENV_DISABLED"] = "1"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from database import Base, get_db
from models import User, Notification
from auth.routes import router
from admin_routes import router as admin_router
from auth.utils import create_jwt, hash_password

TEST_PASSWORD_HASH = hash_password("test-password-only")


@pytest.fixture
def client():
    engine = create_engine("sqlite://", poolclass=StaticPool,
                           connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine)
    with sessions() as db:
        for id, role in [(1, "user"), (2, "user"), (3, "admin"), (4, "moderator")]:
            db.add(User(id=id, username=f"user{id}", email=f"u{id}@example.com",
                        password_hash=TEST_PASSWORD_HASH, role=role,
                        is_verified=True, is_active=True, is_banned=False))
        db.commit()
        for id in (1, 2):
            db.add(Notification(id=id, user_id=id, type="test", title="Private",
                                message="Private notification", is_read=False))
        db.commit()
    app = FastAPI()
    app.include_router(router, prefix="/auth")
    app.include_router(admin_router)

    def test_db():
        with sessions() as db:
            yield db

    app.dependency_overrides[get_db] = test_db
    global open_session
    open_session = sessions
    with TestClient(app) as test_client:
        yield test_client
    engine.dispose()


def headers(user=1):
    with open_session() as db:
        return {"Authorization": f"Bearer {create_jwt(user, db)}"}


@pytest.mark.parametrize("path", ["/auth/me", "/auth/drafts", "/auth/notifications",
                                  "/admin/users", "/admin/actions", "/admin/email/campaigns"])
def test_anonymous_and_invalid_tokens_denied(client, path):
    assert client.get(path).status_code in (401, 403)
    assert client.get(path, headers={"Authorization": "Bearer invalid"}).status_code == 401


def test_current_user_and_profile_never_return_auth_secrets(client):
    response = client.get("/auth/me", headers=headers())
    assert response.status_code == 200
    assert response.json()["id"] == 1
    response = client.get("/auth/user/user2", headers=headers())
    assert response.status_code == 200
    assert response.json()["user"]["id"] == 2
    for key in ("password_hash", "reset_token", "verification_code", "locked_until"):
        assert key not in response.text
        assert key not in client.get("/auth/me", headers=headers()).text


def test_private_draft_lifecycle_and_cross_user_denial(client):
    response = client.post("/auth/drafts", headers=headers(), json={
        "title": "Private draft", "description": "Secret", "subject": "Math"})
    assert response.status_code == 200, response.text
    id = response.json()["id"]
    assert client.get(f"/auth/drafts/{id}", headers=headers()).status_code == 200
    assert len(client.get("/auth/drafts", headers=headers()).json()) == 1
    assert client.get("/auth/drafts", headers=headers(2)).json() == []
    for method, suffix, body in [("GET", "", None), ("PUT", "", {"title": "Stolen"}),
                                  ("DELETE", "", None), ("POST", "/publish", None)]:
        response = client.request(method, f"/auth/drafts/{id}{suffix}",
                                  headers=headers(2), json=body)
        assert response.status_code == 404
    assert client.put(f"/auth/drafts/{id}", headers=headers(),
                      json={"title": "Updated"}).status_code == 200
    assert client.delete(f"/auth/drafts/{id}", headers=headers()).status_code == 200


def test_notification_ownership(client):
    response = client.get("/auth/notifications", headers=headers())
    assert response.status_code == 200
    assert [n["id"] for n in response.json()] == [1]
    assert client.put("/auth/notifications/2/read", headers=headers()).status_code == 404
    assert client.put("/auth/notifications/1/read", headers=headers()).status_code == 200
    other = client.get("/auth/notifications", headers=headers(2)).json()
    assert other[0]["is_read"] is False


def test_owner_can_publish_draft(client):
    response = client.post("/auth/drafts", headers=headers(), json={
        "title": "Publishable", "description": "Example", "subject": "Math"})
    assert response.status_code == 200
    id = response.json()["id"]
    response = client.post(f"/auth/drafts/{id}/publish", headers=headers())
    assert response.status_code == 200, response.text
    assert response.json()["author_id"] == 1
    assert client.get(f"/auth/drafts/{id}", headers=headers()).status_code == 404


def test_login_and_wrong_password(client):
    response = client.post("/auth/login", json={"email": "u1@example.com",
                                               "password": "test-password-only"})
    assert response.status_code == 200, response.text
    token = response.json()["token"]
    response = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200
    assert response.json()["id"] == 1
    response = client.post("/auth/login", json={"email": "u1@example.com",
                                               "password": "incorrect"})
    assert response.status_code in (400, 401, 403)


@pytest.mark.parametrize("path", ["/admin/users", "/admin/actions", "/admin/email/campaigns"])
def test_admin_data_denies_ordinary_user_allows_admin(client, path):
    assert client.get(path, headers=headers()).status_code == 403
    response = client.get(path, headers=headers(3))
    assert response.status_code == 200, response.text


def test_moderator_cannot_read_admin_only_data(client):
    for path in ("/admin/actions", "/admin/email/campaigns"):
        assert client.get(path, headers=headers(4)).status_code == 403
