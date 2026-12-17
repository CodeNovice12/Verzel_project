"""Gate validation: the four possible answers, and no ticket gets in twice."""
import asyncio
import uuid
from datetime import datetime, timedelta, timezone

from jose import jwt

from tests.helpers import create_session, reserve_seat


async def _issued_ticket(client, customer, session, seat_id) -> str:
    reservation = (await reserve_seat(client, customer, session["id"], seat_id)).json()
    await client.post(f"/reservations/{reservation['id']}/pay", headers=customer["headers"])
    tickets = (await client.get("/tickets/me", headers=customer["headers"])).json()
    return tickets[0]["qr_signature"]


async def _validate(client, gate, code: str, session_id: str):
    return await client.post(
        "/tickets/validate", headers=gate["headers"], json={"code": code, "session_id": session_id}
    )


async def test_ticket_is_valid_once_then_blocked(client, customer, gate, seat_session, seats):
    code = await _issued_ticket(client, customer, seat_session, seats[0]["id"])

    first = await _validate(client, gate, code, seat_session["id"])
    second = await _validate(client, gate, code, seat_session["id"])

    assert first.json()["result"] == "valid"
    assert second.json()["result"] == "already_used"


async def test_ticket_for_another_session_is_wrong_event(
    client, customer, gate, organizer, seat_session, seats
):
    code = await _issued_ticket(client, customer, seat_session, seats[0]["id"])
    other = await create_session(client, organizer, "seat_map", capacity=2)

    resp = await _validate(client, gate, code, other["id"])

    assert resp.json()["result"] == "wrong_event"
    # and it was NOT burned: it still works at the right door
    assert (await _validate(client, gate, code, seat_session["id"])).json()["result"] == "valid"


async def test_forged_qr_is_invalid(client, customer, gate, seat_session, seats):
    real = await _issued_ticket(client, customer, seat_session, seats[0]["id"])
    claims = jwt.get_unverified_claims(real)
    forged = jwt.encode(
        {**claims, "exp": datetime.now(timezone.utc) + timedelta(days=1)},
        "attacker-guessed-key",
        algorithm="HS256",
    )

    resp = await _validate(client, gate, forged, seat_session["id"])

    assert resp.json()["result"] == "invalid"


async def test_garbage_and_unknown_tickets_are_invalid(client, gate, seat_session):
    assert (await _validate(client, gate, "not-a-qr", seat_session["id"])).json()["result"] == "invalid"

    # validly signed, but for a ticket that doesn't exist
    from app.domains.tickets.security import sign_ticket_payload

    ghost = sign_ticket_payload(uuid.uuid4(), uuid.uuid4(), uuid.UUID(seat_session["id"]), uuid.uuid4())
    assert (await _validate(client, gate, ghost, seat_session["id"])).json()["result"] == "invalid"


async def test_two_gates_scanning_at_once_let_only_one_in(
    client, customer, gate, seat_session, seats
):
    code = await _issued_ticket(client, customer, seat_session, seats[0]["id"])

    responses = await asyncio.gather(
        *(_validate(client, gate, code, seat_session["id"]) for _ in range(5))
    )
    results = sorted(r.json()["result"] for r in responses)

    assert results == ["already_used"] * 4 + ["valid"]


async def test_only_gate_staff_can_validate(client, customer, organizer, seat_session, seats):
    code = await _issued_ticket(client, customer, seat_session, seats[0]["id"])
    for user in (customer, organizer):
        assert (await _validate(client, user, code, seat_session["id"])).status_code == 403
