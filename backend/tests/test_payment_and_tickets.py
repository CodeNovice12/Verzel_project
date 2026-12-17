"""Payment confirmation issues exactly one signed, tamper-proof ticket."""
import asyncio

from jose import jwt

from tests.helpers import reserve_seat, seat_status

TEST_SECRET = "test-secret-key-that-is-long-enough-1234567890"


async def _pending_reservation(client, customer, seat_session, seat):
    resp = await reserve_seat(client, customer, seat_session["id"], seat["id"])
    assert resp.status_code == 201
    return resp.json()


async def test_approved_payment_issues_a_signed_ticket(client, customer, seat_session, seats):
    seat = seats[0]
    reservation = await _pending_reservation(client, customer, seat_session, seat)

    paid = await client.post(f"/reservations/{reservation['id']}/pay", headers=customer["headers"])

    assert paid.status_code == 200
    body = paid.json()
    assert body["status"] == "confirmed"
    assert body["ticket_id"] is not None
    assert await seat_status(client, customer, seat_session["id"], seat["id"]) == "sold"

    tickets = (await client.get("/tickets/me", headers=customer["headers"])).json()
    assert [t["id"] for t in tickets] == [body["ticket_id"]]

    claims = jwt.decode(tickets[0]["qr_signature"], TEST_SECRET, algorithms=["HS256"])
    assert claims["ticket_id"] == body["ticket_id"]
    assert claims["reservation_id"] == reservation["id"]
    assert claims["session_id"] == seat_session["id"]


async def test_refused_payment_issues_no_ticket(client, payment_gateway, customer, seat_session, seats):
    reservation = await _pending_reservation(client, customer, seat_session, seats[0])
    payment_gateway.approve = False

    paid = await client.post(f"/reservations/{reservation['id']}/pay", headers=customer["headers"])

    assert paid.json()["status"] == "cancelled"
    assert paid.json()["ticket_id"] is None
    assert (await client.get("/tickets/me", headers=customer["headers"])).json() == []


async def test_a_reservation_cannot_be_paid_twice(client, customer, seat_session, seats):
    reservation = await _pending_reservation(client, customer, seat_session, seats[0])
    url = f"/reservations/{reservation['id']}/pay"

    first = await client.post(url, headers=customer["headers"])
    second = await client.post(url, headers=customer["headers"])

    assert first.status_code == 200
    assert second.status_code == 409


async def test_concurrent_payments_issue_a_single_ticket(client, customer, seat_session, seats):
    reservation = await _pending_reservation(client, customer, seat_session, seats[0])
    url = f"/reservations/{reservation['id']}/pay"

    responses = await asyncio.gather(*(client.post(url, headers=customer["headers"]) for _ in range(5)))

    assert sorted(r.status_code for r in responses) == [200, 409, 409, 409, 409]
    assert len((await client.get("/tickets/me", headers=customer["headers"])).json()) == 1


async def test_customer_cannot_pay_someone_elses_reservation(
    client, customer, other_customer, seat_session, seats
):
    reservation = await _pending_reservation(client, customer, seat_session, seats[0])
    resp = await client.post(
        f"/reservations/{reservation['id']}/pay", headers=other_customer["headers"]
    )
    assert resp.status_code == 403
