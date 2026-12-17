# Verzel Ticketing

[![CI](https://github.com/CodeNovice12/Verzel_project/actions/workflows/ci.yml/badge.svg)](https://github.com/CodeNovice12/Verzel_project/actions/workflows/ci.yml)

Full-stack event ticketing platform: organizers publish events, customers buy seats and get a **tamper-proof QR ticket**, and gate staff validate it at the door, **once**.

Built for the *Elite Dev 2026* hiring challenge by Verzel.

**Stack:** Python 3.12 · FastAPI · SQLAlchemy 2 (async) · Alembic · PostgreSQL 16 · React 19 · TypeScript · Vite · Tailwind · pytest · GitHub Actions · Docker Compose

---

## What it does

| Role | Can |
|---|---|
| **Organizer** | Pick a title from the catalog, create an event, add sessions (venue, date, price, capacity) as a numbered **seat map** or a **general admission** quantity |
| **Customer** | Browse events, reserve a seat or a quantity, pay (simulated), see tickets with a QR code |
| **Gate** | Validate a QR code for a given session and get one of four answers: `valid`, `already_used`, `wrong_event`, `invalid` |

```mermaid
sequenceDiagram
    actor C as Customer
    participant API
    participant DB as PostgreSQL
    actor G as Gate

    C->>API: POST /reservations (seat A1)
    API->>DB: SELECT seat FOR UPDATE
    API->>DB: seat RESERVED + reservation PENDING (one commit)
    C->>API: POST /reservations/{id}/pay
    API->>DB: reservation CONFIRMED, seat SOLD
    API-->>C: ticket with QR = JWT signed with HMAC-SHA256
    G->>API: POST /tickets/validate (QR, session)
    API->>DB: SELECT ticket FOR UPDATE
    API-->>G: valid (a second scan gets already_used)
```

## Engineering decisions worth looking at

**1. A seat can't be sold twice, even under concurrent clicks.**
Two layers. First, the seat row is locked with `SELECT ... FOR UPDATE`, and the seat status and the reservation are written in the **same transaction**, so a second buyer waiting on the lock sees the seat already taken and gets a clean `409`. Second, a partial unique index guarantees at most one *active* reservation per seat at the database level:

```sql
CREATE UNIQUE INDEX uq_reservation_seat_active ON reservations (seat_id)
WHERE seat_id IS NOT NULL AND status <> 'CANCELLED';
```

Cancelled reservations are excluded on purpose, so a seat released by a refused payment goes back on sale. General admission sessions lock the session row and count active reservations against capacity, so they can't oversell either.

**2. Tickets can't be forged or reused.**
The QR payload (`ticket_id`, `reservation_id`, `session_id`, `event_id`) is a JWT signed with the server secret. Changing one character, or signing with another key, makes it `invalid`. On validation the ticket row is locked, so two gates scanning the same QR at the same instant let exactly one person in.

**3. External dependencies sit behind ports.**
The event catalog (`CatalogProvider`: mock today, TMDb adapter ready) and the payment processor (`PaymentGateway`: simulated, 85% approval) are interfaces injected through FastAPI dependencies. Services never know which adapter they got, and tests swap in a deterministic gateway with one line.

**4. Tests run against real PostgreSQL, not SQLite.**
Row locks and partial indexes are exactly the guarantees under test, and SQLite has neither. The suite rebuilds the schema from the Alembic migrations (down, then up) on every run, so the migrations are tested too. The concurrency tests fire 5 to 10 simultaneous requests with `asyncio.gather` and assert exactly one winner and **no 500s**.

**5. Configuration fails fast.**
`SECRET_KEY` has no default and must be at least 32 characters, so the app refuses to start without a real one. CORS only allows the origins listed in `CORS_ORIGINS`.

## Architecture

Backend and frontend are both split by business domain. Inside each backend domain the layers only call downward:

```mermaid
flowchart LR
    R[router.py<br/>HTTP + auth] --> S[service.py<br/>business rules]
    S --> Rep[repository.py<br/>queries]
    S --> P[ports<br/>PaymentGateway / CatalogProvider]
    Rep --> DB[(PostgreSQL)]
```

```
backend/
├── app/
│   ├── core/              settings, DB engine, model registry
│   ├── domains/
│   │   ├── auth/          register, login, JWT, role guard
│   │   ├── events/        catalog port, events, sessions, seat map generation
│   │   ├── reservations/  seat/quantity reservation, payment port
│   │   └── tickets/       QR signing, "my tickets", gate validation
│   └── main.py
├── alembic/               migrations
├── tests/                 pytest suite (real Postgres)
└── seed.py                demo data
frontend/src/domains/      auth, events, reservations, tickets, gate, organizer
```

## Running it

### Option A: Docker Compose (whole stack)

```bash
cp backend/.env.example backend/.env
# generate a SECRET_KEY and paste it into backend/.env
python -c "import secrets; print(secrets.token_urlsafe(48))"

docker compose up --build
```

This starts Postgres, the API on <http://127.0.0.1:8000> (migrations run on startup) and the frontend on <http://127.0.0.1:5173>. API docs: <http://127.0.0.1:8000/docs>.

Load demo data in another terminal, with the API up:

```bash
cd backend && python seed.py
```

### Option B: API and frontend on your machine

```bash
docker compose up -d db                 # just Postgres

cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env                    # then set SECRET_KEY
alembic upgrade head
uvicorn app.main:app --reload

cd ../frontend
npm install && npm run dev
```

Use `127.0.0.1` rather than `localhost` in the browser; some browsers and extensions interfere with `localhost` in development.

### Demo accounts (after `seed.py`)

| Role | E-mail | Password |
|---|---|---|
| Organizer | organizador@teste.com | senha123 |
| Customer | cliente@teste.com | senha123 |
| Customer | cliente2@teste.com | senha123 |
| Gate | portaria@teste.com | senha123 |

## Deploying (Neon + Render + Vercel)

The repo is set up for a free three-part deploy: Postgres on [Neon](https://neon.com), the API on [Render](https://render.com) and the frontend on [Vercel](https://vercel.com).

1. **Database (Neon):** create a project in the same region as the API (AWS us-east-1 pairs with Render's Virginia). Copy the connection string with connection pooling off. Paste it exactly as Neon shows it: the API rewrites `postgresql://...?sslmode=require` into the asyncpg form and turns SSL on by itself.
2. **API (Render):** New, then Blueprint, then pick this repo. `render.yaml` creates the `verzel-api` web service from `backend/Dockerfile`, generates `SECRET_KEY`, and asks for `DATABASE_URL` and `CORS_ORIGINS`, which is the frontend's URL. Migrations run on every start.
3. **Frontend (Vercel):** set `VITE_API_URL` to the Render URL and redeploy.
4. **Demo data:** `API_URL=https://<your-api>.onrender.com python backend/seed.py`

On free plans the API sleeps after 15 minutes without traffic and takes about a minute to wake up, and Neon suspends the database after 5 minutes idle. The first request after a quiet period is slow; later ones are not.

## Tests

```bash
docker compose up -d db
docker compose exec db createdb -U elite verzel_test   # once

cd backend
export TEST_DATABASE_URL=postgresql+asyncpg://elite:elite@localhost:5432/verzel_test
pytest -v
```

Any empty Postgres database works; the suite drops and rebuilds its schema.

| Area | What is covered |
|---|---|
| Reservations | seat hold, `409` on a taken seat, **10 concurrent buyers, exactly 1 winner**, general admission never oversells under concurrency, seat from another session, role checks, refused payment puts the seat back on sale |
| Payment and tickets | approved payment issues one signed ticket and marks the seat sold, refused payment issues none, no double payment (also concurrent), can't pay someone else's reservation |
| Gate | `valid` then `already_used`, `wrong_event` doesn't burn the ticket, forged and garbage QR are `invalid`, **5 concurrent scans, exactly 1 entry**, role checks |
| Auth and config | duplicate e-mail, wrong password, tampered token, app refuses to start without a strong `SECRET_KEY`, CORS read from env |

CI (GitHub Actions) runs the backend suite against a Postgres service container, and lints and builds the frontend, on every push and pull request.

## API overview

| Method | Path | Who |
|---|---|---|
| POST | `/auth/register`, `/auth/login` | anyone |
| GET | `/auth/me` | logged in |
| GET | `/events/catalog`, `/events`, `/events/{id}` | anyone |
| POST | `/events`, `/events/{id}/sessions` | organizer |
| GET | `/reservations/sessions/{id}/seats` | anyone |
| POST | `/reservations`, `/reservations/{id}/pay` | customer |
| GET | `/tickets/me` | logged in |
| POST | `/tickets/validate` | gate |

Interactive docs at `/docs` (Swagger).

## Known limitations

- **Catalog** uses the mock provider; the TMDb adapter exists but needs an API key.
- **Seat picker** is a list of buttons, not a graphical theater map. The business rule (no double booking) is the same.
- **Gate** accepts a pasted or typed QR code; camera scanning is not implemented.
- **Pending reservations don't expire.** A customer who reserves and never pays holds the seat. Production needs a TTL (for example 10 minutes) and a background job that releases expired holds.
- One seat per reservation in seat-map mode.
- User-facing API messages are in Portuguese (the challenge was run in Brazil).

## How AI was used

Built with Claude as a technical mentor and pair. The log of how it was used, including real bugs and how they were found and fixed, is in [`IA.md`](./IA.md) (Portuguese).
