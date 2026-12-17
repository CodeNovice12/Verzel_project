from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration, read from environment variables (or backend/.env).

    SECRET_KEY has no default on purpose: tokens and ticket QR codes are signed
    with it, so the app must refuse to start instead of silently using a
    well-known value.
    """

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+asyncpg://elite:elite@localhost:5432/elite_dev_eventos"
    database_ssl: bool = False  # set to true for managed Postgres (Neon, Render, ...)
    sql_echo: bool = False

    secret_key: str = Field(min_length=32)
    algorithm: str = "HS256"

    # Comma-separated list of allowed browser origins for the frontend.
    cors_origins: str = "http://127.0.0.1:5173,http://localhost:5173"

    tmdb_api_key: str = ""

    @field_validator("secret_key")
    @classmethod
    def reject_placeholder_secret(cls, value: str) -> str:
        if "troque" in value or "change-me" in value:
            raise ValueError("SECRET_KEY still has a placeholder value; generate a real one")
        return value

    @model_validator(mode="after")
    def normalize_database_url(self) -> "Settings":
        """Accept the connection string exactly as Neon or Render show it.

        Hosted Postgres gives URLs like postgresql://u:p@host/db?sslmode=require.
        SQLAlchemy needs the asyncpg driver in the scheme, and asyncpg rejects
        libpq-only options such as sslmode and channel_binding, so they are
        removed here and sslmode=require is turned into DATABASE_SSL=true.
        """
        parts = urlsplit(self.database_url)
        scheme = parts.scheme
        if scheme in ("postgres", "postgresql"):
            scheme = "postgresql+asyncpg"

        query = dict(parse_qsl(parts.query))
        sslmode = query.pop("sslmode", None)
        query.pop("channel_binding", None)
        if sslmode and sslmode != "disable":
            self.database_ssl = True

        self.database_url = urlunsplit(
            (scheme, parts.netloc, parts.path, urlencode(query), parts.fragment)
        )
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


settings = Settings()
