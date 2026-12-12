# CAREPATH — University Student Support Coordination Platform

> **"The right support. The right department. At the right time."**

CAREPATH is a full-stack hackathon prototype built with **React 18 + Vite** and **Python FastAPI + SQLAlchemy + SQLite** that helps students reach the right university support departments, classifies request urgency transparently, and gives staff and administrators role-separated case management tools.

For complete architecture, priority rules, workflow diagrams, environment details, and a five-minute demo script, see **[CAREPATH_PROJECT_MANUAL.md](CAREPATH_PROJECT_MANUAL.md)**.

---

## Key Capabilities

- **Public Landing & Case Tracking (`/`, `/track`):** Explains the CAREPATH workflow and lets students look up request progress using their Case Reference, Student ID, and University Email without exposing internal staff notes.
- **Student Portal (`/student/login`, `/student`):** Student registration/login, natural-language concern intake, three structured urgency questions, three department-selection modes (`Recommend departments for me`, `I know which department I need`, `My preferred department plus additional recommendations`), case tracking, notifications, and profile view.
- **Department Staff Portal (`/staff/login`, `/staff`):** Department-scoped workspace with `Urgent → Priority → Routine` queue ordering (older pending cases first), urgency & routing context, status updates, clearly separated internal vs student-visible notes, and appointment scheduling.
- **Administrator Portal (`/admin/login`, `/admin`):** Real-time parent-request metrics (`Urgent`, `Priority`, `Routine`, `Human Review`), human-review queue assignment, cross-department case inspection & reassignment, staff provisioning, and date-range analytics.
- **Safe AI Triage & Fallback:** Optional Groq AI integration with automatic whole-word rules-based fallback, deterministic safety escalation (`D07 Safety & Grievance`), and transparent analysis-source labeling.

---

## Quick Start (Windows)

### Option A: One-Click Launcher
Double-click `START-CAREPATH.bat` in the project root to set up the virtual environment, install missing dependencies, and launch both servers.

### Option B: Manual Startup

**1. Backend Terminal (`http://127.0.0.1:8000`):**
```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env   # first run only; configure local secrets & optional GROQ_API_KEY
.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

**2. Frontend Terminal (`http://127.0.0.1:5173`):**
```powershell
cd frontend
npm install
npm run dev
```

---

## Role Accounts (Local Demo)

- **Students:** Register any fictional test student account on `/student/login`.
- **Department Staff:** Seeded usernames `staff01` (`D01 Financial Support`) through `staff08` (`D08 Accommodation & Student Services`). Local seeded credentials are configured via `backend/.env` (see `backend/.env.example`).
- **Administrator:** Seeded username configured via `CAREPATH_ADMIN_USERNAME` and `CAREPATH_ADMIN_PASSWORD` in `backend/.env` (see `backend/.env.example`).

CAREPATH enforces one active role session per browser (`carepath_active_session`). Use separate browser profiles or incognito windows to demonstrate Student, Staff, and Admin portals side by side.

---

## Verification Commands

```powershell
# Backend test suite (isolated temp SQLite DB)
backend\.venv\Scripts\python.exe -m pytest -v tests

# Backend integration smoke check (isolated temp SQLite DB)
backend\.venv\Scripts\python.exe scripts\verify_backend.py

# Frontend production build
npm --prefix frontend run build
```

---

## Deployment (Vercel + Render + PostgreSQL)

- **Backend config:** [render.yaml](render.yaml) (`rootDir: backend`, `buildCommand: pip install -r requirements.txt`, `startCommand: uvicorn app.main:app --host 0.0.0.0 --port $PORT`, `healthCheckPath: /api/health`, `psycopg[binary]` driver).
- **Frontend config:** [frontend/vercel.json](frontend/vercel.json) (SPA rewrite to `/index.html`).
- **Environment variables:**
  - **Render:** `DATABASE_URL` (PostgreSQL), `CAREPATH_SECRET`, `CORS_ORIGINS` (exact Vercel origin), `GROQ_API_KEY` (optional), `GROQ_MODEL`, `CAREPATH_ADMIN_USERNAME`, `CAREPATH_ADMIN_PASSWORD`, `CAREPATH_DEMO_STAFF_PASSWORD`.
  - **Vercel:** `VITE_API_URL` (e.g. `https://<your-render-service>.onrender.com/api`).

See Section 11 of [CAREPATH_PROJECT_MANUAL.md](CAREPATH_PROJECT_MANUAL.md) for complete setup details.

---

## Prototype Notice

CAREPATH is a local hackathon prototype, not a production identity platform or emergency response service. See Section 14 of [CAREPATH_PROJECT_MANUAL.md](CAREPATH_PROJECT_MANUAL.md) for limitations and future work.
