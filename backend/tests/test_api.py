from typing import Generator
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.database import Base, get_db
from app.main import app

SQLALCHEMY_TEST_DATABASE_URL = "sqlite:///./test_tasks.db"
engine = create_engine(SQLALCHEMY_TEST_DATABASE_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def override_get_db() -> Generator[Session, None, None]:
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db


@pytest.fixture(autouse=True)
def setup_database() -> Generator[None, None, None]:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


client = TestClient(app)


def test_register_login_refresh_logout() -> None:
    reg_res = client.post(
        "/auth/register",
        json={"email": "alice@example.com", "password": "password123", "full_name": "Alice"},
    )
    assert reg_res.status_code == 201
    reg_data = reg_res.json()
    assert "access_token" in reg_data
    assert "refresh_token" in reg_data
    assert reg_data["user"]["email"] == "alice@example.com"

    # Refresh token
    refresh_res = client.post("/auth/refresh", json={"refresh_token": reg_data["refresh_token"]})
    assert refresh_res.status_code == 200
    refreshed = refresh_res.json()
    assert refreshed["access_token"] != reg_data["access_token"] or refreshed["refresh_token"] != reg_data["refresh_token"]

    # Old refresh token should be revoked after rotation
    reuse_res = client.post("/auth/refresh", json={"refresh_token": reg_data["refresh_token"]})
    assert reuse_res.status_code == 401

    # Logout revokes current refresh token
    logout_res = client.post("/auth/logout", json={"refresh_token": refreshed["refresh_token"]})
    assert logout_res.status_code == 200

    after_logout = client.post("/auth/refresh", json={"refresh_token": refreshed["refresh_token"]})
    assert after_logout.status_code == 401


def test_task_crud_and_user_isolation() -> None:
    alice = client.post("/auth/register", json={"email": "alice@example.com", "password": "password123"}).json()
    bob = client.post("/auth/register", json={"email": "bob@example.com", "password": "password123"}).json()

    alice_headers = {"Authorization": f"Bearer {alice['access_token']}"}
    bob_headers = {"Authorization": f"Bearer {bob['access_token']}"}

    # Alice creates a task
    create_res = client.post(
        "/tasks",
        json={"title": "Write tests", "description": "Cover auth and tasks", "priority": "high"},
        headers=alice_headers,
    )
    assert create_res.status_code == 201
    task_id = create_res.json()["id"]

    # Alice sees her task
    alice_list = client.get("/tasks", headers=alice_headers)
    assert alice_list.status_code == 200
    assert len(alice_list.json()) == 1

    # Bob sees 0 tasks
    bob_list = client.get("/tasks", headers=bob_headers)
    assert bob_list.status_code == 200
    assert len(bob_list.json()) == 0

    # Bob cannot update or delete Alice's task
    assert client.patch(f"/tasks/{task_id}", json={"status": "completed"}, headers=bob_headers).status_code == 404
    assert client.delete(f"/tasks/{task_id}", headers=bob_headers).status_code == 404

    # Alice updates and deletes her task
    patch_res = client.patch(f"/tasks/{task_id}", json={"status": "completed"}, headers=alice_headers)
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "completed"

    del_res = client.delete(f"/tasks/{task_id}", headers=alice_headers)
    assert del_res.status_code == 204
