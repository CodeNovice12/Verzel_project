import uuid
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.reservations.schemas import ReservationCreate, ReservationOut, PaymentResult
from app.core.database import get_db
from app.domains.auth.dependencies import require_role
from app.domains.auth.models import User, UserRole
from app.domains.events.repository import SessionRepository
from app.domains.reservations.repository import SeatRepository, ReservationRepository
from app.domains.reservations.service import ReservationService
from app.domains.tickets.repository import TicketRepository
from app.domains.tickets.service import TicketService
from app.domains.reservations.schemas import SeatOut
from app.domains.reservations.payment import PaymentGateway, get_payment_gateway

router = APIRouter(prefix="/reservations", tags=["reservations"])


def get_reservation_service(
    db: AsyncSession = Depends(get_db),
    payment_gateway: PaymentGateway = Depends(get_payment_gateway),
) -> ReservationService:
    return ReservationService(
        SeatRepository(db),
        ReservationRepository(db),
        SessionRepository(db),
        payment_gateway,
    )


def get_ticket_service(db: AsyncSession = Depends(get_db)) -> TicketService:
    return TicketService(
        TicketRepository(db),
        ReservationRepository(db),
        SessionRepository(db),
    )


@router.post("", response_model=ReservationOut, status_code=201)
async def create_reservation(
    data: ReservationCreate,
    current_user: User = Depends(require_role(UserRole.CUSTOMER)),
    service: ReservationService = Depends(get_reservation_service),
):
    return await service.create_reservation(data, current_user)


@router.post("/{reservation_id}/pay", response_model=PaymentResult)
async def pay_reservation(
    reservation_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.CUSTOMER)),
    service: ReservationService = Depends(get_reservation_service),
    ticket_service: TicketService = Depends(get_ticket_service),
):
    reservation = await service.process_payment(reservation_id, current_user)

    ticket_id = None
    if reservation.status.value == "confirmed":
        ticket = await ticket_service.generate_for_reservation(reservation.id)
        ticket_id = ticket.id

    message = (
        "Pagamento aprovado! Seu ingresso foi gerado."
        if reservation.status.value == "confirmed"
        else "Pagamento recusado. O assento foi liberado."
    )
    return PaymentResult(
        reservation_id=reservation.id,
        status=reservation.status,
        message=message,
        ticket_id=ticket_id,
    )


@router.get("/sessions/{session_id}/seats", response_model=list[SeatOut])
async def list_seats(
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
):
    return await SeatRepository(db).list_by_session(session_id)