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
    database_ssl: bool = False  # set to true for managed Postgres (Neon, Supabase, ...)
    # True when DATABASE_URL goes through a transaction-mode pooler (PgBouncer).
    # Left unset, it is detected from Neon's pooled hostname ("-pooler").
    database_pooled: bool | None = None
    sql_echo: bool = False

    # SQLAlchemy pool per running instance. On Vercel every function instance
    # keeps its own pool, so it stays small; Neon's pooler does the real pooling.
    db_pool_size: int = 2
    db_max_overflow: int = 3
    db_pool_recycle: int = 300  # seconds; drop connections the pooler may have closed

    secret_key: str = Field(min_length=32)
    algorithm: str = "HS256"

    # Comma-separated list of allowed browser origins for the frontend.
    cors_origins: str = "http://127.0.0.1:5173,http://localhost:5173"
    # Optional regex for extra origins, e.g. Vercel preview URLs of the frontend:
    #   ^https://verzel-project(-[a-z0-9-]+)?\.vercel\.app$
    cors_origin_regex: str = ""

    tmdb_api_key: str = ""

    @field_validator("secret_key")
    @classmethod
    def reject_placeholder_secret(cls, value: str) -> str:
        if "troque" in value or "change-me" in value:
            raise ValueError("SECRET_KEY still has a placeholder value; generate a real one")
        return value

    @field_validator("database_pooled", mode="before")
    @classmethod
    def empty_means_autodetect(cls, value):
        # DATABASE_POOLED= (empty, as in .env.example) means "detect it".
        return None if value == "" else value

    @model_validator(mode="after")
    def normalize_database_url(self) -> "Settings":
        """Accept the connection string exactly as Neon (or another host) shows it.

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
        if self.database_pooled is None:
            self.database_pooled = "-pooler." in (parts.hostname or "")
        return self

    @property
    def asyncpg_connect_args(self) -> dict:
        """Driver options shared by the app engine and Alembic.

        Behind a transaction-mode pooler, consecutive statements may run on
        different server connections, so asyncpg's named prepared statements
        can collide or vanish. With both caches at 0 asyncpg uses unnamed
        statements, which are safe there.
        """
        args: dict = {}
        if self.database_ssl:
            args["ssl"] = "require"
        if self.database_pooled:
            args["statement_cache_size"] = 0
            args["prepared_statement_cache_size"] = 0
        return args

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


settings = Settings()
