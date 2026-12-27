from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.core.config import settings
from app.core.database import engine
from app.core import models_registry  # noqa
from app.domains.auth.router import router as auth_router
from app.domains.events.router import router as events_router
from app.domains.reservations.router import router as reservations_router
from app.domains.tickets.router import router as tickets_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with engine.connect() as conn:
        await conn.execute(text("SELECT 1"))
    yield
    await engine.dispose()


app = FastAPI(title="Verzel Ticketing API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=settings.cors_origin_regex or None,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(auth_router)
app.include_router(events_router)
app.include_router(reservations_router)
app.include_router(tickets_router)


@app.get("/health")
def health_check():
    return {"status": "ok"}