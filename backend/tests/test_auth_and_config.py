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


SECRET = "test-secret-key-that-is-long-enough-1234567890"


def test_neon_connection_string_is_accepted_as_copied():
    settings = Settings(
        _env_file=None,
        secret_key=SECRET,
        database_url="postgresql://user:pw@ep-x.us-east-1.aws.neon.tech/neondb"
        "?sslmode=require&channel_binding=require",
    )
    assert settings.database_url == "postgresql+asyncpg://user:pw@ep-x.us-east-1.aws.neon.tech/neondb"
    assert settings.database_ssl is True


def test_postgres_scheme_alias_and_local_url_are_left_working():
    heroku_style = Settings(_env_file=None, secret_key=SECRET, database_url="postgres://u:p@h:5432/db")
    assert heroku_style.database_url == "postgresql+asyncpg://u:p@h:5432/db"
    assert heroku_style.database_ssl is False

    local = "postgresql+asyncpg://elite:elite@localhost:5432/verzel_test"
    assert Settings(_env_file=None, secret_key=SECRET, database_url=local).database_url == local
