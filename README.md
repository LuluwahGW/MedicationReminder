# Medication Reminder

A full-stack medication management app: a **FastAPI + SQLAlchemy** REST API with JWT
authentication for users, medications, reminders, and caregiver–patient links, plus a
React frontend (built with Lovable). Everything lives in this repository: the API in
`backend/` and the web app source in `frontend/`. The backend can also serve the built web app
on the same URL as the API (see Getting started). The original vanilla HTML/JS frontend is
kept in `archive/frontend-vanilla/`.

![status](https://github.com/LuluwahGW/MedicationReminderBackEnd/actions/workflows/ci.yml/badge.svg)

## Features

- **Authentication** — registration with password-strength rules, JWT bearer tokens
  (`PyJWT`), bcrypt password hashing (`passlib`).
- **Medications** — full CRUD per user, plus archive / unarchive; every query is scoped
  to the authenticated owner.
- **Reminders** — CRUD linked to a medication, with `ONCE` / `DAILY` / `WEEKLY` /
  `MONTHLY` frequency; a reminder can only be created against a medication you own.
  A one-time reminder marked taken is cleared after its day ends (Undo works until then), and a
  medication left with no reminders moves to Archived rather than being deleted.
- **Email reminders** — a background loop in the API emails the user when a dose is due, once
  per dose, even if the app is closed (users can switch it off on the Account page).
- **AI assistant (MCP)** — Claude (or any MCP client) can list your medications and reminders
  and mark a dose as taken.
- **Caregivers** — a patient creates a single-use invite link; the caregiver must sign in
  and accept before getting a read-only view of the patient's active medications.
- **Motivational messages** — random message endpoint, seeded from a committed JSON file
  that is synced into the database on startup (no manual seeding step).
- **Tested** — pytest suite covering auth, ownership isolation, and the main flows; run
  automatically in CI on every push.

## Tech stack

| Layer    | Choice |
|----------|--------|
| API      | FastAPI, Pydantic v2 |
| ORM / DB | SQLAlchemy 2, SQLite by default (`DATABASE_URL` swaps in Postgres/MySQL) |
| Auth     | JWT (`PyJWT`), bcrypt (`passlib`) |
| Config   | `python-dotenv` |
| Tests    | pytest, Starlette `TestClient` |
| CI       | GitHub Actions |
| Frontend | React + TypeScript (TanStack Start, Tailwind), built with Lovable, in `frontend/` · original vanilla HTML/JS in `archive/frontend-vanilla/` |

## Project structure

```
MedicationReminderBackEnd/
├── backend/
│   ├── main.py                     # app factory, lifespan, /login, /me, health
│   ├── mcpServer.py                # MCP server for AI assistants (stdio)
│   ├── requirements.txt
│   ├── Dockerfile
│   ├── pytest.ini
│   ├── .env.example
│   ├── database_utilis_related/    # engine/session, ORM models, auth utils
│   ├── user_related/               # register, update, delete account
│   ├── medications_related/        # medication CRUD + archive
│   ├── reminders_related/          # reminder CRUD
│   ├── caregiver_related/          # invite links + caregiver/patient views
│   ├── motivationtext_related/     # random messages + motivation_quotes.json
│   ├── static/                     # built React app (git-ignored; made by the build script)
│   └── tests/
├── frontend/                       # React web app source (Lovable) — npm run dev
├── scripts/build-frontend.sh       # builds frontend/ into backend/static/
├── archive/frontend-vanilla/       # original plain HTML/JS frontend (still works)
└── .github/workflows/ci.yml
```

## Getting started

### Backend

```bash
cd backend
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt

cp .env.example .env
# set SECRET_KEY in .env — generate one with:
python -c "import secrets; print(secrets.token_urlsafe(32))"

uvicorn main:app --reload
```

API: <http://127.0.0.1:8000> · interactive API docs: <http://127.0.0.1:8000/docs>

The database (SQLite file) and tables are created automatically on first run. Without a built
frontend, `/` returns a small JSON status message.

### Frontend

The source is in `frontend/` (React + TypeScript, TanStack Start in SPA mode, Tailwind).

To run the whole app on one URL, build it into `backend/static/` (needs Node.js) and start the
backend; then open <http://127.0.0.1:8000>. API routes (`/login`, `/medications/...`, `/docs`)
take precedence, and page URLs like `/dashboard` fall back to the app:

```bash
./scripts/build-frontend.sh        # builds with the API on the same origin
```

To develop with hot reload (start the backend first):

```bash
cd frontend && npm install && npm run dev
```

The dev server runs on `http://localhost:8080` (Vite picks the next free port if it is busy);
with no CORS settings the backend accepts any `localhost` port. By default the dev app calls the API at `http://127.0.0.1:8000`; set
`VITE_API_BASE_URL` to use another address. To host the
frontend on a different domain, set `CORS_ORIGINS` (comma-separated) and/or
`CORS_ORIGIN_REGEX` on the backend. Login is form-encoded (`username`, `password`); other
requests use `Authorization: Bearer <token>`. Tests: `cd frontend && npm test`.

To use the archived vanilla frontend instead, set `FRONTEND_DIR=../archive/frontend-vanilla` in
`.env`, or serve it with a separate static server (e.g. VS Code Live Server):
serve `archive/frontend-vanilla/` on
port 5500 — the page then calls the API at `http://127.0.0.1:8000`, which is on the CORS
allow-list:

```bash
cd archive/frontend-vanilla && python -m http.server 5500 --bind 127.0.0.1
```

### Email reminders

The backend sends a reminder email when a dose is due. It is **off until email is configured**
in `backend/.env` (see `.env.example`). Try it without an email account first:

```bash
# in backend/.env
MAIL_BACKEND=console        # prints each reminder email in the server terminal
```

For real email, set the SMTP variables (for Gmail: `SMTP_HOST=smtp.gmail.com`, port 587,
your address as `SMTP_USERNAME`, and an
[app password](https://support.google.com/accounts/answer/185833) as `SMTP_PASSWORD`), then check them:

```bash
cd backend && ../.venv/bin/python -m reminders_related.delivery --send-test you@example.com
```

How it behaves:
- Reminder times are wall-clock times with no timezone. They are compared with this
  computer's local time, or `REMINDER_TIMEZONE` if set.
- Each dose is emailed once (`reminders.last_notified_at`). Recurring reminders email again
  at the next dose; editing a reminder's time or frequency resets it.
- Nothing is sent for doses already marked taken, archived medications, or users who turned
  reminder emails off. Doses missed by more than `REMINDER_GRACE_MINUTES` (default 60), for
  example while the server was off, are skipped.
- It only runs while the backend is running, in a single process. With several workers, run
  the loop in just one of them.

### AI assistant (MCP)

`backend/mcpServer.py` is an [MCP](https://modelcontextprotocol.io) server. It lets an AI
assistant such as Claude Code work with your medications in plain language ("which reminders
are due?", "I took my Vitamin D").

| Tool | What it does |
|---|---|
| `whoami` | Shows which account the server is using |
| `list_medications` | Your medications (archived ones on request) |
| `list_reminders` | Each reminder with the status of its current dose: taken, due or upcoming |
| `mark_taken` | Marks the current dose taken, like the Taken button (the only tool that changes data) |

It runs locally over stdio: the assistant starts it as a subprocess, so nothing is exposed on
the network. It uses the same database and rules as the API. Choose the account with
`MEDREMINDER_USER_EMAIL`. To connect it to Claude Code, run from the repository root:

```bash
claude mcp add medication-reminder -e MEDREMINDER_USER_EMAIL=you@example.com -- "$PWD/.venv/bin/python" "$PWD/backend/mcpServer.py"
```

### Docker

```bash
cd backend
docker build -t medication-reminder .
docker run -p 8000:8000 -e SECRET_KEY=$(python -c "import secrets;print(secrets.token_urlsafe(32))") medication-reminder
```

### Deploying

Any host that can run a Python web process works (Render, Railway, Fly.io, a VPS, ...).

- **Build:** `pip install -r backend/requirements.txt`
- **Start:** `cd backend && uvicorn main:app --host 0.0.0.0 --port $PORT`
- **Environment variables:**
  - `SECRET_KEY` (required) — signs login tokens.
  - `DATABASE_URL` — use PostgreSQL for data that must survive restarts; the default SQLite
    file is lost on hosts with an ephemeral disk.
  - `CORS_ORIGINS` / `CORS_ORIGIN_REGEX` — only if the frontend is on a different domain.
- **Frontend:** either host `frontend/` separately and build it with `VITE_API_BASE_URL` set to
  the API's URL, or run `./scripts/build-frontend.sh` and let the backend serve it.

## Tests

```bash
cd backend && pytest
```

## API overview

Protected routes require an `Authorization: Bearer <token>` header.

| Method & path | Description |
|---|---|
| `POST /users/register` | Create an account |
| `POST /login` | Get a JWT (form-encoded: `username`, `password`) |
| `GET /me` | Current user |
| `PATCH /users/me` · `DELETE /users/me` | Update / delete own account |
| `POST /medications/` · `GET /medications/me` · `GET /medications/archived` | Create / list |
| `GET /medications/{id}` · `PUT /medications/{id}` · `DELETE /medications/{id}` | Read / update / delete one |
| `PUT /medications/archive/{id}` | Archive |
| `POST /reminders/` · `GET /reminders/` | Create / list own reminders |
| `PATCH /reminders/{id}` · `DELETE /reminders/{id}` | Update / delete |
| `POST /caregivers/invite-links` | Create a single-use, 7-day invite link to give to a caregiver |
| `GET /caregivers/invite-links/{token}` · `POST /caregivers/invite-links/{token}/accept` | Caregiver previews who invited them / accepts (grants access) |
| `GET /caregivers/me` · `DELETE /caregivers/{cg_id}` | List my caregivers + status / remove a caregiver |
| `GET /caregivers/me/patients` · `GET /caregivers/patients/{id}/medications` | Caregiver views (accepted links only) |
| `GET /motivation/random` | Random motivational message |

## Roadmap

- Reminders by push notification or SMS, and an n8n workflow as an alternative delivery path.
- Alembic migrations instead of `create_all`.
- Move `/login` and auth helpers into a dedicated `auth` module.
