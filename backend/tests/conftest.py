"""Test setup.

The tests run against a REAL PostgreSQL database, because the guarantees
being tested (SELECT ... FOR UPDATE, partial unique indexes) only exist there.
SQLite would make the suite pass while proving nothing.

Point TEST_DATABASE_URL at an empty database you don't care about; the schema
is rebuilt from the Alembic migrations at the start of the run.
"""
import os
from pathlib import Path

os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+asyncpg://elite:elite@localhost:5432/verzel_test"
)
os.environ["SECRET_KEY"] = "test-secret-key-that-is-long-enough-1234567890"
os.environ.setdefault("DATABASE_SSL", "false")

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from httpx import ASGITransport, AsyncClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.core.database import engine  # noqa: E402
from app.main import app  # noqa: E402
from app.domains.reservations.payment import get_payment_gateway  # noqa: E402
from tests.helpers import create_session, create_user  # noqa: E402

BACKEND_DIR = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="session", autouse=True)
def migrated_database():
    """Rebuild the schema from scratch with the real migrations (down, then up)."""
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    yield


@pytest.fixture(autouse=True)
async def clean_tables():
    yield
    async with engine.begin() as conn:
        await conn.execute(
            text("TRUNCATE tickets, reservations, seats, sessions, events, users CASCADE")
        )


class FakePaymentGateway:
    """Deterministic stand-in for the simulated card processor."""

    def __init__(self):
        self.approve = True

    async def charge(self, reservation) -> bool:
        return self.approve


@pytest.fixture
def payment_gateway():
    gateway = FakePaymentGateway()
    app.dependency_overrides[get_payment_gateway] = lambda: gateway
    yield gateway
    app.dependency_overrides.pop(get_payment_gateway, None)


@pytest.fixture
async def client(payment_gateway):
    # raise_app_exceptions=False: an unhandled error becomes a 500 response,
    # exactly what a real user would get, so tests can assert "never 500".
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as http:
        yield http


@pytest.fixture
async def organizer(client):
    return await create_user(client, "organizer@test.com", "organizer")


@pytest.fixture
async def customer(client):
    return await create_user(client, "customer@test.com", "customer")


@pytest.fixture
async def other_customer(client):
    return await create_user(client, "customer2@test.com", "customer")


@pytest.fixture
async def gate(client):
    return await create_user(client, "gate@test.com", "gate")


@pytest.fixture
async def seat_session(client, organizer):
    return await create_session(client, organizer, "seat_map", capacity=12)


@pytest.fixture
async def seats(client, seat_session, customer):
    resp = await client.get(
        f"/reservations/sessions/{seat_session['id']}/seats", headers=customer["headers"]
    )
    assert resp.status_code == 200
    return resp.json()
