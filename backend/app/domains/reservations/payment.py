"""Payment port.

The service only knows the PaymentGateway interface. The default adapter
simulates a card processor; a real provider (Stripe, Mercado Pago, ...) would
be another adapter, and tests plug in a deterministic one.
"""
import random
from typing import Protocol

from app.domains.reservations.models import Reservation


class PaymentGateway(Protocol):
    async def charge(self, reservation: Reservation) -> bool:
        """Return True when the payment is approved."""
        ...


class SimulatedPaymentGateway:
    def __init__(self, approval_rate: float = 0.85):
        self.approval_rate = approval_rate

    async def charge(self, reservation: Reservation) -> bool:
        return random.random() < self.approval_rate


def get_payment_gateway() -> PaymentGateway:
    return SimulatedPaymentGateway()
