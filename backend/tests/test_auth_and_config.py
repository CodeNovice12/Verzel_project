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


def test_neon_pooled_url_turns_off_asyncpg_statement_caches(monkeypatch):
    monkeypatch.delenv("DATABASE_POOLED", raising=False)
    pooled = Settings(
        _env_file=None,
        secret_key=SECRET,
        database_url="postgresql://u:p@ep-x-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require",
    )
    assert pooled.database_pooled is True
    assert pooled.asyncpg_connect_args == {
        "ssl": "require",
        "statement_cache_size": 0,
        "prepared_statement_cache_size": 0,
    }

    direct = Settings(
        _env_file=None,
        secret_key=SECRET,
        database_url="postgresql://u:p@ep-x.us-east-1.aws.neon.tech/neondb?sslmode=require",
    )
    assert direct.database_pooled is False
    assert direct.asyncpg_connect_args == {"ssl": "require"}


def test_empty_database_pooled_means_autodetect(monkeypatch):
    monkeypatch.setenv("DATABASE_POOLED", "")
    settings = Settings(
        _env_file=None,
        secret_key=SECRET,
        database_url="postgresql://u:p@ep-x-pooler.us-east-1.aws.neon.tech/neondb",
    )
    assert settings.database_pooled is True


def test_pooling_can_be_forced_for_other_poolers():
    settings = Settings(
        _env_file=None,
        secret_key=SECRET,
        database_url="postgresql+asyncpg://u:p@pgbouncer.internal:6432/db",
        database_pooled=True,
    )
    assert settings.asyncpg_connect_args["statement_cache_size"] == 0


async def test_cors_regex_allows_preview_origins(monkeypatch):
    """Preview deployments get a new URL each time; a regex lets them in."""
    from fastapi import FastAPI
    from fastapi.middleware.cors import CORSMiddleware
    from httpx import ASGITransport, AsyncClient

    monkeypatch.setenv("SECRET_KEY", SECRET)
    monkeypatch.setenv("CORS_ORIGINS", "https://verzel-project.vercel.app")
    monkeypatch.setenv("CORS_ORIGIN_REGEX", r"^https://verzel-project(-[a-z0-9-]+)?\.vercel\.app$")
    settings = Settings(_env_file=None)

    api = FastAPI()
    api.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_origin_regex=settings.cors_origin_regex or None,
        allow_methods=["GET"],
    )

    @api.get("/ping")
    def ping():
        return {"ok": True}

    async with AsyncClient(transport=ASGITransport(app=api), base_url="http://t") as http:
        preview = await http.get("/ping", headers={"Origin": "https://verzel-project-git-x-lucas.vercel.app"})
        stranger = await http.get("/ping", headers={"Origin": "https://evil.example.com"})

    assert preview.headers.get("access-control-allow-origin") == "https://verzel-project-git-x-lucas.vercel.app"
    assert "access-control-allow-origin" not in stranger.headers
