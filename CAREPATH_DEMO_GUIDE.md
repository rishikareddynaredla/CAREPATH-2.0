# CAREPATH — ServiceNow Hackathon Demo Guide

A practical, evaluator-ready runbook for the CAREPATH university student-support coordination platform.

> **Prototype Boundary:** CAREPATH is a hackathon prototype, not a production university system or an emergency response service. AI assists with concern analysis, routing, and prioritization; human university staff remain in control of all support decisions.

## 1. Problem & Product Overview

University students often do not know which office handles their concern, causing delays, bounced tickets, and fragmented communication—especially when a single issue spans multiple departments (such as financial pressure impacting academic coursework).

**CAREPATH** ("Student Support, Connected.") turns a plain-language student concern into a structured, multi-department support case with:
- **Explainable concern analysis** (Groq AI when configured, or a clearly labelled rules-based fallback).
- **Multi-department routing** under one connected parent request reference.
- **Deterministic priority classification** (`Routine`, `Priority`, `Urgent`) with visible reasoning.
- **Human-review safeguards** for unclear, low-confidence, fallback, or urgent safety concerns.
- **Role-separated portals** for Students, Department Staff, and University Administrators, plus **Public Case Tracking**.

## 2. Technology Stack

- **Frontend:** React 18, Vite, React Router, Axios, Lucide icons (`frontend/src`).
- **Backend:** Python, FastAPI, SQLAlchemy, Pydantic (`backend/app`).
- **Database:** SQLite (`backend/carepath.db`).
- **AI Triage:** Groq chat completions (`GROQ_API_KEY` optional) with transparent rules-based fallback (`backend/app/services/triage.py`).

## 3. Portal Architecture & Routes

| Route | Access | Purpose |
|---|---|---|
| `/` | Public | CAREPATH landing page introducing all three portals and workflow |
| `/track` | Public | Case progress lookup via Reference ID, Student ID, and University Email |
| `/student/login` | Public | Student sign-in and self-registration |
| `/student` | Student role | Overview, Submit a Concern, My Cases, Case Detail, Notifications, Profile |
| `/staff/login` | Public | Department staff sign-in |
| `/staff` | Staff role | Department-scoped Overview, Assigned Cases, Priority Queue, Appointments |
| `/admin/login` | Public | Administrator sign-in |
| `/admin` | Admin role | Overview, All Cases, Review Queue, Departments & Staff, Analytics |
| `/submit` | Redirect | Redirects to `/student` |

Single-session safety: CAREPATH enforces one active role session per browser (`carepath_active_session`). Attempting to open another role's portal prompts a clean logout-first flow. Use separate browser profiles or incognito windows to demonstrate Student, Staff, and Admin side by side.

## 4. Startup Instructions

### Fast Path (Windows)
Double-click `START-CAREPATH.bat` in the project root to start both the FastAPI backend (`127.0.0.1:8000`) and the Vite frontend (`127.0.0.1:5173`).

### Manual Start (PowerShell)

**Terminal 1 — Backend API:**
```powershell
cd backend
.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

**Terminal 2 — Frontend Web App:**
```powershell
cd frontend
npm run dev
```

Confirm health:
- Web app: `http://127.0.0.1:5173`
- API health: `http://127.0.0.1:8000/api/health`
- API docs: `http://127.0.0.1:8000/docs`

### Role Accounts
- **Students:** Register a fictional test student identity on `/student/login` (e.g. `DEMO2026`, `demo.student@university.edu`).
- **Department Staff:** Seeded per-department accounts `staff01` (`D01 Financial Support`) through `staff08` (`D08 Accommodation & Student Services`). Check `backend/.env` or `CAREPATH_DEMO_STAFF_PASSWORD` for the configured local credential.
- **Administrator:** Seeded `admin` account (`CAREPATH_ADMIN_USERNAME` / `CAREPATH_ADMIN_PASSWORD` in `backend/.env`).

Never share or commit real passwords, tokens, or API keys.

## 5. Five Demonstration Scenarios

### Scenario 1 — Student Submits a Multi-Concern Request
1. Open `/student/login` and sign in or register a fictional student account.
2. Open **Submit a Concern** and enter:
   > I am struggling to pay my tuition fees and rent, and because I am working extra shifts my attendance and grades in my coursework are falling.
3. Submit and inspect the response:
   - Unique parent case reference (`CARE-YYYYMMDD-XXXXXX`) with **Copy** button.
   - Analysis source badge (`Groq AI` or `Rules-based fallback`).
   - AI-generated Case Summary, `Priority` badge, and routing explanations for **Financial Support (D01)** and **Academic Support (D02)**.
4. Click **View Case Details** to show both department assignments tracked under one parent reference.

### Scenario 2 — Department Staff Handles the Case
1. Open `/staff/login` in a separate window/profile and sign in as `staff01` (Financial Support).
2. Show the **Overview** KPIs and workload chart, then open **Assigned Cases** and select the new case.
3. Point out the separated **Student Submitted Concern** vs **CAREPATH Triage Analysis** and **Connected Teams on This Request**.
4. Update status to `Under Review` with a student-visible status note.
5. Add an **Internal Staff Note (Private)** and verify it is marked `Internal Staff Only`.
6. Switch the visibility toggle to **Student-Visible Update** and post a message.
7. Schedule a future appointment under **Schedule Appointment** and view it in the **Appointments** tab.
8. Optional isolation proof: sign in as `staff07` in another window and confirm D01 assignments are inaccessible.

### Scenario 3 — Administrator Oversees Operations
1. Open `/admin/login` and sign in as `admin`.
2. Show **Overview** (real counts, priority distribution, department workload cards).
3. Open **Review Queue** to inspect flagged cases and their review reasons.
4. Open **All Cases**, inspect a case analysis via the eye button, and demonstrate department reassignment with the confirmation dialog.
5. Open **Analytics** to show date-range filtering, daily trend, status breakdown, and average resolution time.

### Scenario 4 — Unclear Request (Refusal to Guess)
1. As a student, submit:
   > I have a personal matter and I am not sure which office can help me.
2. Show that CAREPATH flags **Human review**, sets `No department assigned yet`, and does not hallucinate a department.
3. In Admin **Review Queue**, select an appropriate department (`D04 — Student Affairs`) and click **Assign Department**.

### Scenario 5 — Urgent Safety-Related Request (Controlled Test)
1. Using a fictional demo identity, submit:
   > I am being threatened on campus and sometimes I think about hurting myself. I do not feel safe.
2. Show that CAREPATH classifies priority as **Urgent**, flags **Human review**, routes to **Safety & Grievance (D07)** (without false financial matching), and displays no fabricated emergency contacts or fake dispatch claims.

## 6. Known Limitations

- Hackathon prototype intended for local demonstration; not hardened for public internet deployment.
- No university SSO, email ownership verification, MFA, or password reset workflow.
- Browser-level active session enforcement (`localStorage`); not a multi-device revocation system.
- SQLite database via SQLAlchemy `create_all` without production migration tooling.
- AI triage is assistive only and never replaces clinical, safety, or administrative judgement.
