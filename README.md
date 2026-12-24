# QueuePulse

Live appointment & queue management platform built to serve both a **Web Admin/Staff Dashboard** (Next.js + TypeScript) and a **Mobile Visitor App** (Flutter) from a unified **FastAPI + PostgreSQL** backend.

## Interface & Output Demo

![QueuePulse Staff & Visitor Dashboard](docs/screenshots/dashboard.png)

*Shown above: Staff view for **City Health Clinic** managing two active service counters (`Consultation Desk 1`, `Vitals Desk 2`), currently serving `Token #1`, tracking waiting queue `Token #2`, and managing scheduled appointment slots.*

## Key Engineering Highlights

- **Double-Booking & Concurrency Protection:** Atomic slot reservation and sequential token issuance prevent two visitors from claiming the same appointment slot or queue number concurrently.
- **Real-Time Live Queue (`WebSockets`):** Broadcasts queue updates (`WS /ws/centers/{center_id}`) when tokens are booked, called next, completed, cancelled, or marked no-show.
- **Role-Based Access Control (RBAC):** Separate JWT-authenticated workflows for `user` (visitors booking tokens/slots), `staff` (calling next, managing counters/slots), and `admin`.
- **Cross-Platform Clients:** Responsive Next.js 15 + TypeScript staff/visitor dashboard paired with a Material 3 Flutter mobile app.

## Architecture

- **`backend/`**: FastAPI, SQLAlchemy 2.0, PostgreSQL (`psycopg` driver with SQLite fallback for local dev), JWT auth + RBAC, WebSocket broadcaster, and `pytest` integration tests (`6/6` passing).
- **`web/`**: Next.js 15 + React 19 + TypeScript staff/admin & visitor dashboard.
- **`mobile/`**: Flutter (Material 3) visitor app for browsing centers, booking tokens, tracking live ETA, and cancelling waiting tokens.

## 1. Backend Quickstart (`FastAPI`)

```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pytest -v
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

Swagger UI: `http://127.0.0.1:8000/docs`

### Using PostgreSQL
Copy `backend/.env.example` to `backend/.env` and set:
```text
DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:5432/queuepulse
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

*(For a physical device on the same LAN, replace `10.0.2.2` with your machine's local IP address.)*

## Core API Endpoints

- `POST /api/v1/auth/register` & `POST /api/v1/auth/login` — JWT auth with role support (`user`, `staff`, `admin`)
- `GET /api/v1/centers` & `POST /api/v1/centers` — Service center discovery & creation
- `POST /api/v1/centers/{center_id}/counters` — Counter setup (`staff`/`admin`)
- `GET /api/v1/centers/{center_id}/queue` — Live queue state, serving tokens, waiting list, and ETA
- `POST /api/v1/centers/{center_id}/tokens` — Book next sequential queue token (duplicate-safe)
- `POST /api/v1/counters/{counter_id}/call-next` — Advance queue to next waiting token
- `PATCH /api/v1/tokens/{token_id}/status` — Mark token `completed` or `no_show`
- `POST /api/v1/tokens/{token_id}/cancel` — Cancel waiting token
- `WS /ws/centers/{center_id}` — Real-time queue event stream
