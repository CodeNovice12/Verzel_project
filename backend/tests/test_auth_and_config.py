import pytest
from pydantic import ValidationError

from app.core.config import Settings
from tests.helpers import PASSWORD, create_user


async def test_duplicate_email_is_rejected(client):
    await create_user(client, "dup@test.com", "customer")
    resp = await client.post(
        "/auth/register",
        json={"name": "x", "email": "dup@test.com", "password": PASSWORD, "role": "customer"},
    )
    assert resp.status_code == 409


async def test_wrong_password_is_401(client):
    await create_user(client, "who@test.com", "customer")
    resp = await client.post("/auth/login", data={"username": "who@test.com", "password": "nope"})
    assert resp.status_code == 401


async def test_me_returns_the_logged_in_user(client, customer):
    resp = await client.get("/auth/me", headers=customer["headers"])
    assert resp.json()["email"] == "customer@test.com"
    assert resp.json()["role"] == "customer"


async def test_tampered_token_is_401(client, customer):
    token = customer["headers"]["Authorization"] + "x"
    assert (await client.get("/auth/me", headers={"Authorization": token})).status_code == 401


def test_app_refuses_to_start_without_secret_key(monkeypatch):
    monkeypatch.delenv("SECRET_KEY", raising=False)
    with pytest.raises(ValidationError):
        Settings(_env_file=None)


@pytest.mark.parametrize("value", ["short", "troque-essa-chave-em-producao-troque-essa-chave"])
def test_weak_or_placeholder_secret_key_is_rejected(monkeypatch, value):
    monkeypatch.setenv("SECRET_KEY", value)
    with pytest.raises(ValidationError):
        Settings(_env_file=None)


def test_cors_origins_come_from_env(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "https://verzel.example.com, http://127.0.0.1:5173")
    settings = Settings(_env_file=None)
    assert settings.cors_origin_list == ["https://verzel.example.com", "http://127.0.0.1:5173"]
