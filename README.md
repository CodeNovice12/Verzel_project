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

## Deploying (Neon + Vercel)

Everything runs on free plans: Postgres on [Neon](https://neon.com), and two [Vercel](https://vercel.com) projects from this same repo, one for the API (root `backend/`) and one for the frontend (root `frontend/`).

**How the API runs on Vercel.** Vercel detects FastAPI from `requirements.txt` and loads `app` from `app/main.py` as a single Vercel Function (Fluid compute, Python 3.12 from `.python-version`). `backend/vercel.json` pins the region to `iad1` (next to Neon's AWS us-east-1), caps each request at 30 s and keeps tests and migrations out of the bundle. There is no start command on Vercel, so migrations are not run on boot: the `migrate` job in CI applies them after the tests pass on `main`.

1. **Database (Neon):** create a project in AWS us-east-1. Neon shows two connection strings: the **pooled** one (host contains `-pooler`) for the API, and the **direct** one for migrations. Paste them as Neon shows them; the API rewrites `postgresql://...?sslmode=require` into the asyncpg form, turns SSL on, and, on the pooled host, turns off asyncpg's prepared-statement cache, which PgBouncer's transaction mode can't share.
2. **API (Vercel):** Add New, Project, import this repo, set **Root Directory** to `backend`. Environment variables:
   - `DATABASE_URL`: Neon's pooled connection string
   - `SECRET_KEY`: `python -c "import secrets; print(secrets.token_urlsafe(48))"`
   - `CORS_ORIGINS`: the frontend URL, e.g. `https://verzel-project.vercel.app`
   - `CORS_ORIGIN_REGEX` (optional): to let the frontend's preview deployments in, e.g. `^https://verzel-project(-[a-z0-9-]+)?\.vercel\.app$`
3. **Migrations (GitHub):** add the repository secret `NEON_DATABASE_URL_UNPOOLED` with Neon's direct connection string, then run the CI workflow once from the Actions tab (Run workflow on `main`). After that, every push to `main` migrates after the tests.
4. **Frontend (Vercel):** set `VITE_API_URL` to the API's URL (no trailing slash) and redeploy, since Vite bakes it in at build time.
5. **Demo data:** `API_URL=https://<your-api>.vercel.app python backend/seed.py`

**Free-plan trade-offs.** Neon suspends the database after 5 minutes idle, so the first request after a quiet period waits for it to wake up; Vercel's cold start is much shorter than a sleeping free container. The Hobby plan includes 4 h of Active CPU, 360 GB-hrs of memory and 1 million invocations a month and is for non-commercial use; if a limit is exceeded, Vercel pauses the deployments instead of billing. Password hashing (bcrypt) is the most CPU-hungry thing the API does, and even so the allowance covers tens of thousands of logins a month.

**Local and Docker.** `docker compose up` still works as before: the backend `Dockerfile` runs `alembic upgrade head` and then uvicorn.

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
