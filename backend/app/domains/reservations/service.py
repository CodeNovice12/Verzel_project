import uuid
from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError

from app.domains.auth.models import User
from app.domains.events.models import Session, SessionMode
from app.domains.events.repository import SessionRepository
from app.domains.reservations.models import Reservation, ReservationStatus, SeatStatus
from app.domains.reservations.payment import PaymentGateway
from app.domains.reservations.repository import SeatRepository, ReservationRepository
from app.domains.reservations.schemas import ReservationCreate


class ReservationService:
    def __init__(
        self,
        seat_repo: SeatRepository,
        reservation_repo: ReservationRepository,
        session_repo: SessionRepository,
        payment_gateway: PaymentGateway,
    ):
        self.seat_repo = seat_repo
        self.reservation_repo = reservation_repo
        self.session_repo = session_repo
        self.payment_gateway = payment_gateway

    async def create_reservation(
        self, data: ReservationCreate, customer: User
    ) -> Reservation:
        if data.seat_id:
            # No modo assento, busca a sessão normal
            session = await self.session_repo.get_by_id(data.session_id)
            if session is None:
                raise HTTPException(status_code=404, detail="Sessão não encontrada")
            return await self._reserve_seat(session, data.seat_id, customer)

        else:
            # No modo pista, busca a sessão com LOCK PESSIMISTA para serializar vendas concorrentes
            session = await self.session_repo.get_by_id_for_update(data.session_id)
            if session is None:
                raise HTTPException(status_code=404, detail="Sessão não encontrada")
            if data.quantity is None or data.quantity <= 0:
                raise HTTPException(
                    status_code=400, detail="Esta sessão exige uma quantidade válida"
                )
            return await self._reserve_quantity(session, data.quantity, customer)

    async def _reserve_seat(
        self, session: Session, seat_id: uuid.UUID, customer: User
    ) -> Reservation:
        # SELECT ... FOR UPDATE: a concurrent request for the same seat waits here
        # until this transaction commits, then sees the seat as RESERVED.
        seat = await self.seat_repo.get_by_id_for_update(seat_id)
        if seat is None or seat.session_id != session.id:
            raise HTTPException(status_code=404, detail="Assento não encontrado nesta sessão")
        if seat.status != SeatStatus.AVAILABLE:
            raise HTTPException(status_code=409, detail="Assento já reservado")

        # Seat status and reservation are written in the SAME commit, so the row
        # lock is only released once both are persisted.
        seat.status = SeatStatus.RESERVED
        reservation = Reservation(
            session_id=session.id,
            customer_id=customer.id,
            seat_id=seat.id,
            status=ReservationStatus.PENDING,
        )
        try:
            return await self.reservation_repo.create(reservation)
        except IntegrityError:
            # Last line of defense: the partial unique index on reservations.seat_id.
            await self.reservation_repo.rollback()
            raise HTTPException(status_code=409, detail="Assento já reservado")

    async def _reserve_quantity(
        self, session: Session, quantity: int, customer: User
    ) -> Reservation:
        # A sessão está travada via FOR UPDATE. Nenhuma outra requisição calcula a contagem em paralelo.
        already_reserved = await self.reservation_repo.count_active_by_session(session.id)
        
        if already_reserved + quantity > session.capacity:
            raise HTTPException(
                status_code=409,
                detail=f"Capacidade insuficiente. Restam {session.capacity - already_reserved} lugares",
            )

        reservation = Reservation(
            session_id=session.id,
            customer_id=customer.id,
            quantity=quantity,
            status=ReservationStatus.PENDING,
        )
        return await self.reservation_repo.create(reservation)

    async def process_payment(self, reservation_id: uuid.UUID, customer: User) -> Reservation:
        reservation = await self.reservation_repo.get_by_id_for_update(reservation_id)
        if reservation is None:
            raise HTTPException(status_code=404, detail="Reserva não encontrada")
        if reservation.customer_id != customer.id:
            raise HTTPException(status_code=403, detail="Essa reserva não é sua")
        if reservation.status != ReservationStatus.PENDING:
            raise HTTPException(
                status_code=409, detail=f"Reserva já está com status '{reservation.status.value}'"
            )

        approved = await self.payment_gateway.charge(reservation)
        reservation.status = (
            ReservationStatus.CONFIRMED if approved else ReservationStatus.CANCELLED
        )

        if reservation.seat_id:
            seat = await self.seat_repo.get_by_id_for_update(reservation.seat_id)
            if seat:
                # Approved: the seat is sold for good. Refused: it goes back on sale.
                seat.status = SeatStatus.SOLD if approved else SeatStatus.AVAILABLE

        # Reservation and seat change are committed together.
        await self.reservation_repo.update_status(reservation)
        return reservation
