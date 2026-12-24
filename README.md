# QueuePulse

Live appointment & queue management platform built to serve both a **Web Admin/Staff Dashboard** (Next.js + TypeScript) and a **Mobile Visitor App** (Flutter) from a unified **FastAPI + PostgreSQL** backend.

## Architecture

- **`backend/`**: FastAPI, SQLAlchemy 2.0, PostgreSQL (`psycopg` driver, SQLite fallback for local dev), JWT authentication + RBAC (`user`, `staff`, `admin`), WebSockets for live queue updates, and `pytest` integration tests.
- **`web/`**: Next.js 15 + React 19 + TypeScript staff/admin and visitor dashboard with live WebSocket queue updates.
- **`mobile/`**: Flutter (Material 3) mobile app for browsing centers, booking tokens, tracking live ETA via WebSockets, and cancelling waiting tokens.

## 1. Backend Quickstart (`FastAPI`)

```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

Swagger UI: `http://127.0.0.1:8000/docs`

### Using PostgreSQL
Copy `backend/.env.example` to `backend/.env` and set:
```text
DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:5432/queuepulse
```

### Run Backend Tests
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

## 2. Web Dashboard Quickstart (`Next.js + TypeScript`)

```powershell
cd web
npm.cmd install
npm.cmd run dev
```

Open `http://127.0.0.1:3000`. Optionally create `web/.env.local` from `web/.env.local.example` to customize `NEXT_PUBLIC_API_URL`.

## 3. Mobile App Quickstart (`Flutter`)

```powershell
cd mobile
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:8000
```

*(For a physical device on the same LAN, replace `10.0.2.2` with your computer's local IP address.)*

## Core API Endpoints

- `POST /api/v1/auth/register` & `POST /api/v1/auth/login` — JWT auth with role support (`user`, `staff`, `admin`)
- `GET /api/v1/centers` & `POST /api/v1/centers` — Service center discovery & creation
- `POST /api/v1/centers/{center_id}/counters` — Counter setup (staff/admin)
- `GET /api/v1/centers/{center_id}/queue` — Live queue state, serving tokens, waiting list, and ETA
- `POST /api/v1/centers/{center_id}/tokens` — Book next sequential queue token (duplicate-safe)
- `POST /api/v1/counters/{counter_id}/call-next` — Advance queue to next waiting token
- `PATCH /api/v1/tokens/{token_id}/status` — Mark token `completed` or `no_show`
- `POST /api/v1/tokens/{token_id}/cancel` — Cancel waiting token
- `WS /ws/centers/{center_id}` — Real-time queue event stream
