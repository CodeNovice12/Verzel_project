"""Reservations: the core promise is "one seat, one buyer"."""
import asyncio

from tests.helpers import create_session, create_user, reserve_seat, seat_status


async def test_reserving_a_seat_holds_it(client, customer, seat_session, seats):
    seat = seats[0]
    resp = await reserve_seat(client, customer, seat_session["id"], seat["id"])

    assert resp.status_code == 201
    assert resp.json()["status"] == "pending"
    assert await seat_status(client, customer, seat_session["id"], seat["id"]) == "reserved"


async def test_seat_already_reserved_returns_409(client, customer, other_customer, seat_session, seats):
    seat = seats[0]
    first = await reserve_seat(client, customer, seat_session["id"], seat["id"])
    second = await reserve_seat(client, other_customer, seat_session["id"], seat["id"])

    assert first.status_code == 201
    assert second.status_code == 409


async def test_concurrent_requests_for_the_same_seat_have_exactly_one_winner(
    client, seat_session, seats
):
    """Ten buyers click the same seat at the same moment.

    Exactly one gets it, everyone else gets a clean 409, and nobody gets a 500.
    """
    buyers = [await create_user(client, f"buyer{i}@test.com", "customer") for i in range(10)]
    seat = seats[0]

    responses = await asyncio.gather(
        *(reserve_seat(client, b, seat_session["id"], seat["id"]) for b in buyers)
    )
    codes = sorted(r.status_code for r in responses)

    assert codes.count(201) == 1
    assert codes.count(409) == 9, codes


async def test_quantity_mode_never_oversells_under_concurrency(client, organizer):
    """Capacity 5, six concurrent requests for 2 tickets each: at most 2 can succeed."""
    session = await create_session(client, organizer, "quantity", capacity=5)
    buyers = [await create_user(client, f"q{i}@test.com", "customer") for i in range(6)]

    responses = await asyncio.gather(
        *(
            client.post(
                "/reservations",
                headers=b["headers"],
                json={"session_id": session["id"], "quantity": 2},
            )
            for b in buyers
        )
    )
    codes = [r.status_code for r in responses]

    assert codes.count(201) == 2
    assert codes.count(409) == 4, codes


async def test_quantity_mode_rejects_zero_or_negative(client, customer, organizer):
    session = await create_session(client, organizer, "quantity", capacity=5)
    resp = await client.post(
        "/reservations",
        headers=customer["headers"],
        json={"session_id": session["id"], "quantity": 0},
    )
    assert resp.status_code == 400


async def test_seat_from_another_session_is_rejected(client, customer, organizer, seat_session):
    other = await create_session(client, organizer, "seat_map", capacity=3)
    other_seats = await client.get(
        f"/reservations/sessions/{other['id']}/seats", headers=customer["headers"]
    )
    resp = await reserve_seat(client, customer, seat_session["id"], other_seats.json()[0]["id"])
    assert resp.status_code == 404


async def test_only_customers_can_reserve(client, organizer, gate, seat_session, seats):
    for user in (organizer, gate):
        resp = await reserve_seat(client, user, seat_session["id"], seats[0]["id"])
        assert resp.status_code == 403


async def test_reservation_requires_login(client, seat_session, seats):
    resp = await client.post(
        "/reservations", json={"session_id": seat_session["id"], "seat_id": seats[0]["id"]}
    )
    assert resp.status_code == 401


async def test_refused_payment_puts_the_seat_back_on_sale(
    client, payment_gateway, customer, other_customer, seat_session, seats
):
    """Regression: the seat was released, but re-reserving it hit the unique index (500)."""
    seat = seats[0]
    reservation = (await reserve_seat(client, customer, seat_session["id"], seat["id"])).json()

    payment_gateway.approve = False
    paid = await client.post(f"/reservations/{reservation['id']}/pay", headers=customer["headers"])
    assert paid.json()["status"] == "cancelled"
    assert await seat_status(client, customer, seat_session["id"], seat["id"]) == "available"

    again = await reserve_seat(client, other_customer, seat_session["id"], seat["id"])
    assert again.status_code == 201
