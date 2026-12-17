"""Small HTTP helpers shared by the tests."""
from datetime import datetime, timedelta, timezone

from httpx import AsyncClient

PASSWORD = "senha-forte-123"


async def create_user(client: AsyncClient, email: str, role: str) -> dict:
    resp = await client.post(
        "/auth/register",
        json={"name": email.split("@")[0], "email": email, "password": PASSWORD, "role": role},
    )
    assert resp.status_code == 201, resp.text
    login = await client.post("/auth/login", data={"username": email, "password": PASSWORD})
    assert login.status_code == 200, login.text
    return {**resp.json(), "headers": {"Authorization": f"Bearer {login.json()['access_token']}"}}


async def create_session(client: AsyncClient, organizer: dict, mode: str, capacity: int) -> dict:
    event = await client.post(
        "/events",
        headers=organizer["headers"],
        json={"title": "Dune: Part Three", "external_ref": "tt001", "category": "filme"},
    )
    assert event.status_code == 201, event.text
    session = await client.post(
        f"/events/{event.json()['id']}/sessions",
        headers=organizer["headers"],
        json={
            "starts_at": (datetime.now(timezone.utc) + timedelta(days=7)).isoformat(),
            "venue": "Sala 1",
            "capacity": capacity,
            "price": "42.50",
            "mode": mode,
        },
    )
    assert session.status_code == 201, session.text
    return session.json()


async def reserve_seat(client: AsyncClient, user: dict, session_id: str, seat_id: str):
    return await client.post(
        "/reservations",
        headers=user["headers"],
        json={"session_id": session_id, "seat_id": seat_id},
    )


async def seat_status(client: AsyncClient, user: dict, session_id: str, seat_id: str) -> str:
    resp = await client.get(f"/reservations/sessions/{session_id}/seats", headers=user["headers"])
    return next(s["status"] for s in resp.json() if s["id"] == seat_id)
