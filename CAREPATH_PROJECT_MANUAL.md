# CAREPATH — Project Manual

> **"The right support. The right department. At the right time."**

---

## 1. Project Overview

**CAREPATH** is a university student-support coordination platform developed as a ServiceNow hackathon prototype. It connects students with the appropriate university support departments through structured concern intake, transparent priority classification, explainable AI-assisted routing (with a rules-based fallback), and role-separated case management.

- **Purpose:** Turn unstructured, multi-concern student requests into tracked, prioritized, department-scoped support assignments without losing cross-department visibility.
- **Target Users:** University students seeking support, department support staff handling assigned cases, and university support operations administrators.
- **Core Value Proposition:** Instead of forcing students to guess which office can help—or bouncing them between disconnected inboxes—CAREPATH routes one connected parent request to every relevant department while keeping humans in control of prioritization, notes, appointments, and oversight.

---

## 2. Problem Statement

University students frequently navigate complex academic, financial, wellbeing, accommodation, disability, career, and safety challenges simultaneously. Common institutional friction points include:

- **Unclear entry points:** Students often do not know which campus office handles overlapping issues.
- **Repeated referrals and fragmented communication:** Students must explain the same situation repeatedly across offices.
- **Intake bottlenecks:** In the hackathon problem scenario, students can face up to a **three-week wait for a first appointment** when urgent or severe cases sit in unprioritized general queues alongside routine inquiries.
- **Lack of visibility:** After submitting an inquiry, students often lack a transparent way to see which department received it, why it was routed there, or what happens next.

> **Prototype Note:** The three-week first-appointment wait is part of the problem scenario motivating CAREPATH. This hackathon prototype has not been deployed in production and does not claim measured reductions in institutional wait times.

---

## 3. Solution

CAREPATH addresses these challenges within a single unified web application:

- Accepts **natural-language student concerns** alongside structured urgency context and optional department preferences.
- Assists with **multi-department routing** using Groq AI triage when configured, automatically falling back to deterministic whole-word keyword rules when AI is unavailable.
- Collects **three structured urgency answers** (timeframe, severity, deadline/immediate risk) and classifies every request as **Urgent**, **Priority**, or **Routine** with a readable explanation.
- Flags safety-related, unclear, fallback, or contradictory requests for **human review** independently of their priority label.
- Provides a **department-scoped Staff Workspace** sorted `Urgent → Priority → Routine` (older pending cases first) with status updates, private internal notes, student-visible updates, and appointment scheduling.
- Provides **Public Case Tracking** and a **Student Portal** showing real-time progress without exposing internal staff notes.
- Provides an **Administrator Portal** with distinct parent-request priority metrics, human-review queue assignment, case inspection, department reassignment, staff account management, and date-range analytics.

---

## 4. User Roles

| Role | Routes | Access & Permissions | Strict Boundaries |
|---|---|---|---|
| **Public / Unauthenticated** | `/`, `/track` | View landing page; look up a specific request via Reference ID + Student ID + Registered Email. | Cannot submit requests, browse other students' cases, or see internal staff notes. |
| **Student** | `/student/login`, `/student` | Register/sign in; view Overview, Submit a Concern, My Cases, Case Detail, Notifications, and Profile. | Can view only their own requests; never sees internal staff notes; cannot access staff or admin routes. |
| **Department Staff** | `/staff/login`, `/staff` | Sign in with department credentials; view Overview, Assigned Cases, Priority Queue, and Appointments; update status, add internal or student-visible notes, and schedule appointments. | Strictly scoped to `staff.department_id`; cannot view or modify assignments in other departments (returns HTTP 404). |
| **Administrator** | `/admin/login`, `/admin` | Monitor Overview (Urgent/Priority/Routine/Human Review), inspect All Cases, route unassigned Human Review requests, reassign departments, manage staff accounts, and view Analytics. | Cannot silently bypass human review; single active browser role session enforced per browser. |

---

## 5. Complete Application Workflow

```mermaid
flowchart LR
    A["Student Submits Concern\n(Description + 3 Urgency Questions\n+ Department Preference)"] --> B["Backend Validation & Triage\n(Groq AI or Rules-Based Fallback)"]
    B --> C["Priority & Human Review\n(Urgent / Priority / Routine\n+ Safety Protection)"]
    C --> D["Connected Parent Request\n& Department Assignments\n(SQLite Persistence)"]
    D --> E["Department Staff Workspace\n(Sorted Urgent -> Priority -> Routine\nNotes & Appointments)"]
    D --> F["Administrator Oversight\n(4 Priority Metrics, Review Queue,\nReassignment & Analytics)"]
    E --> G["Student Tracking & Notifications\n(Student-Visible Updates Only)"]
```

1. **Submit:** A signed-in student enters a plain-language concern, answers three urgency questions, and chooses *Recommend departments for me*, *I know which department I need*, or *My preferred department plus additional recommendations*.
2. **Analyze & Route:** FastAPI validates the request against active database departments (`D01`–`D08`), invokes Groq AI (or rules fallback), prevents duplicate department assignments, and enforces mandatory `D07 Safety & Grievance` routing when safety risk is detected.
3. **Prioritize & Flag:** The backend persists final priority, priority explanation, urgency answers, routing metadata, and human-review flags on `StudentRequest` and `selection_source` on each `Assignment`.
4. **Staff Case Handling:** Staff view their department's prioritized queue, update statuses, record private internal notes or student-visible updates, and schedule future appointments.
5. **Student & Admin Visibility:** Students track their case in `/student` or `/track` (seeing only student-visible updates), while administrators oversee cross-department metrics, human-review items, and reassignments in `/admin`.

---

## 6. Priority and Human-Review Logic

Implemented in `backend/app/services/triage.py` (`finalize_analysis` and `_evaluate_urgency_answers`):

- **Urgent:**
  - Triggered by explicit safety-risk terms (`suicide`, `hurt myself`, `self-harm`, `not safe`, `in danger`, `threatened`, `assault`, `violence`), AI `urgency_flag`, AI `Urgent` escalation, or `D07` / `safety_grievance` concern detection.
  - **Protection rule:** Ordinary student urgency answers (e.g., `"No immediate deadline"`, `"Slightly"`, `"No"`) **never downgrade** a safety-related `Urgent` classification.
  - Selecting `"Immediately"` alone without safety indicators does **not** automatically classify a request as `Urgent`.
- **Priority:**
  - Triggered when the student reports **Severely** affected impact, support needed **Immediately** or **Within 1–2 days**, or **Yes** to an important deadline/risk (when Urgent safety criteria do not apply).
  - For legacy API submissions without urgency answers, deterministic department/category priority rules (`D01`, `D02`, `D03`, `D06`, `D08` → `Priority`) apply.
- **Routine:**
  - Triggered when no immediate deadline, severe impact, or safety risk is identified.
- **Human Review (Separate Flag):**
  - Stored independently of priority (`human_review_required` + `human_review_reason`). A case can be `Routine` or `Priority` and still require human review.
  - Triggered when:
    1. Safety risk language or `D07` routing is detected.
    2. Automated routing yields no confident department match (`clarification_required`) when recommendations are requested.
    3. The student selects **"Not sure"** for deadline/immediate risk, or provides missing/contradictory urgency answers (e.g., `"Immediately"` with `"Slightly"` impact and `"No"` deadline/risk, or `"Severely"` affected with `"No immediate deadline"` and `"No"` deadline/risk).
    4. Groq AI fails or is unavailable during an API call (`provider_fallback`).

---

## 7. Department Selection

Students have three options in the submission form (`department_selection_mode`), backed by active rows in the `departments` table (`GET /api/departments`):

1. **Recommend departments for me (`recommend`):** CAREPATH analyzes the description and routes to matched departments (`selection_source = "ai_recommended"`). If no department matches confidently, zero assignments are created and the request enters the Administrator Human Review Queue.
2. **I know which department I need (`selected`):** Assigns the student-selected department(s) (`selection_source = "student_selected"`, or `"both"` if triage also matched them). AI recommendations are still computed and stored separately so staff and students can see additional context without silently discarding the student's choice.
3. **My preferred department plus additional recommendations (`preferred_plus_ai`):** Assigns all student-selected departments plus any additional non-duplicate departments recommended by triage.

**Mandatory Safety Rule:** If triage detects a safety concern (`D07 Safety & Grievance` / `urgency_flag`), `D07` is always routed even if the student only selected a different department. Duplicate department assignments on the same parent request are prevented by both backend deduplication and the database constraint `uq_request_department`.

---

## 8. Technology Stack

- **Frontend:** React 18 (`^18.3.1`), Vite (`^6.2.6`), React Router DOM (`^6.30.0`), Axios (`^1.8.4`), Lucide React (`^0.468.0`), custom SVG branding and CSS design system (`frontend/src/style.css`).
- **Backend:** Python 3.10+, FastAPI (`0.115.12`), Uvicorn (`0.34.2`), SQLAlchemy (`2.0.40`), Pydantic (`2.11.3`), python-dotenv (`1.1.0`), httpx (`0.28.1`).
- **Database:** SQLite (`backend/carepath.db`) via SQLAlchemy ORM with idempotent additive startup column checks (`ensure_additive_columns()`).
- **AI Triage & Fallback:** Groq OpenAI-compatible chat completions endpoint with strict JSON parsing, department allowlist (`D01`–`D08`), and whole-word deterministic rules fallback.
- **Testing:** `pytest` (`8.3.5`), `scripts/verify_backend.py`, Vite production build (`npm run build`), and headless Chrome CDP end-to-end verification.

---

## 9. Project Structure

```text
CAREPATH-2.0/
├── backend/
│   ├── app/
│   │   ├── main.py                # FastAPI app, auth/request/staff/admin endpoints, additive migration
│   │   ├── models.py              # SQLAlchemy models (StudentRequest, Assignment, Staff, Student, etc.)
│   │   ├── schemas.py             # Pydantic validation schemas (RequestCreate, AssignmentOut)
│   │   ├── security.py            # PBKDF2 password hashing & HMAC-signed bearer role tokens
│   │   ├── database.py            # SQLAlchemy engine & session setup
│   │   └── services/triage.py     # Groq AI triage, rules fallback, urgency & priority finalization
│   ├── .env.example               # Environment variable template
│   ├── requirements.txt           # Backend Python dependencies
│   └── carepath.db                # Local SQLite database (preserved across updates)
├── frontend/
│   ├── public/favicon.svg         # CAREPATH custom SVG favicon
│   ├── index.html                 # HTML entry & metadata
│   ├── package.json               # Frontend packages & scripts
│   └── src/
│       ├── auth/                  # AuthContext.jsx, RequireRole.jsx
│       ├── components/            # BrandLogo.jsx (custom SVG emblem), ui.jsx (shared shell & badges)
│       ├── layouts/               # StudentLayout.jsx, StaffLayout.jsx, AdminLayout.jsx
│       ├── pages/                 # LandingPage.jsx, TrackRequestPage.jsx
│       ├── services/api.js        # Axios client & carepath_active_session helpers
│       ├── StudentPortal.jsx      # Student auth, dashboard, intake form, tracking, notifications, profile
│       ├── StaffPortal.jsx        # Staff auth, overview, sorted case queue, case actions, appointments
│       ├── AdminPortal.jsx        # Admin auth, 4 priority metrics, review queue, reassignment, analytics
│       ├── App.jsx                # Route definitions & role guards
│       └── style.css              # Design tokens, Cal.com-inspired layout & responsive rules
├── tests/
│   └── test_carepath.py           # 20 automated backend pytest test cases
├── scripts/
│   ├── verify_backend.py          # Isolated backend integration smoke test
│   ├── run-backend.bat / .sh      # Backend startup helpers
│   └── run-frontend.bat / .sh     # Frontend startup helpers
├── START-CAREPATH.bat             # Windows one-click launcher
├── CAREPATH_PROJECT_MANUAL.md     # This manual
└── README.md                      # Quick-start repository guide
```

---

## 10. Installation and Startup (Windows)

### Prerequisites
- **Python 3.10+**
- **Node.js 18+** (with `npm`)

### 1. Backend Setup
From the repository root (`C:\Users\nared\Downloads\CAREPATH-2.0`):

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `backend\.env` to set your own local secret and optional `GROQ_API_KEY`.

Start the FastAPI backend:

```powershell
.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 2. Frontend Setup
Open a second PowerShell terminal in the repository root:

```powershell
cd frontend
npm install
npm run dev
```

### 3. Access URLs
- **Application:** `http://127.0.0.1:5173`
- **API Health:** `http://127.0.0.1:8000/api/health`
- **Interactive API Docs:** `http://127.0.0.1:8000/docs`

*(Shortcut: double-clicking `START-CAREPATH.bat` automates virtual environment setup, dependency checks, and starting both terminals.)*

---

## 11. Environment Configuration

Configure `backend/.env` using `backend/.env.example` as a template (never commit real secrets or API keys):

| Variable | Purpose | Behavior if Unset / Default |
|---|---|---|
| `CAREPATH_SECRET` | Signs bearer session tokens | Required for consistent token validation across restarts; replace placeholder locally. |
| `GROQ_API_KEY` | Enables Groq AI triage | If empty or provider fails, CAREPATH automatically uses its labelled `rule_based_fallback` and flags human review on provider errors. |
| `GROQ_MODEL` | Groq model identifier | Defaults to `llama-3.3-70b-versatile` with secondary fallback `openai/gpt-oss-20b`. |
| `CAREPATH_ADMIN_USERNAME` | Seeded administrator username | Defaults to `admin` (seeded only if absent). |
| `CAREPATH_ADMIN_NAME` | Administrator display name | Defaults to `CAREPATH Administrator`. |
| `CAREPATH_ADMIN_PASSWORD` | Initial administrator password | Placeholder in `.env.example`; set your own local demo password before first seed. |
| `CAREPATH_DEMO_STAFF_PASSWORD` | Initial password for `staff01`–`staff08` | Placeholder in `.env.example`; set your own local demo password before first seed. |
| `DATABASE_URL` | Database connection URL | Defaults to `sqlite:///.../backend/carepath.db`. Accepts `postgres://`, `postgresql://`, or `postgresql+psycopg://` for PostgreSQL. |
| `CORS_ORIGINS` | Allowed frontend origins | Defaults to `http://localhost:5173,http://127.0.0.1:5173`. Trailing slashes are stripped; `*` is ignored when credentials are enabled. |

### Production Deployment (Render + PostgreSQL + Vercel)

**Backend on Render (`render.yaml`):**
- **Root Directory:** `backend`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Health Check Path:** `/api/health`
- **Required Render Environment Variables:**
  - `DATABASE_URL`: PostgreSQL connection string from Render PostgreSQL
  - `CAREPATH_SECRET`: Strong random secret (generated or set manually)
  - `CORS_ORIGINS`: Exact Vercel frontend URL(s), comma-separated (e.g. `https://your-app.vercel.app`)
  - `GROQ_API_KEY`: Optional Groq API key (leave empty to use rules-based fallback)
  - `GROQ_MODEL`: e.g. `llama-3.3-70b-versatile`
  - `CAREPATH_ADMIN_USERNAME`, `CAREPATH_ADMIN_NAME`, `CAREPATH_ADMIN_PASSWORD`, `CAREPATH_DEMO_STAFF_PASSWORD`: Set strong initial credentials before first boot

**Frontend on Vercel (`frontend/vercel.json`):**
- **Root Directory:** `frontend`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **SPA Rewrite:** Configured in `frontend/vercel.json` so React Router paths resolve to `/index.html`.
- **Required Vercel Environment Variable:**
  - `VITE_API_URL`: Render backend URL including `/api` (e.g. `https://carepath-api.onrender.com/api`)

---

## 12. Testing and Verification

Verified commands run from the project root:

```powershell
# 1. Complete backend test suite (20 tests, isolated temp SQLite DB)
backend\.venv\Scripts\python.exe -m pytest -v tests

# 2. Backend integration smoke test (isolated temp SQLite DB)
backend\.venv\Scripts\python.exe scripts\verify_backend.py

# 3. Frontend production bundle
npm --prefix frontend run build
```

Verified results from the final QA pass:
- **Backend pytest (`tests/test_carepath.py`):** `20/20 passed`.
- **Backend smoke script (`scripts/verify_backend.py`):** `PASS`.
- **Frontend production build (`vite build`):** `PASS` with zero build errors.
- **Browser end-to-end verification (headless Chrome CDP on an isolated copy of `backend/carepath.db`):** `8/8` test groups passed across desktop (`1440px`), laptop (`1280px`), tablet (`768px`), and mobile (`390px` / `375px`) viewports with zero uncaught JS exceptions, zero console errors, zero 5xx responses, and no horizontal overflow.
- **Groq live network inference:** `NOT TESTED` in automated offline runs (`GROQ_API_KEY` left empty); Groq error fallback and output normalization are verified in `test_carepath.py`.

---

## 13. Five-Minute Hackathon Demo Guide

Use separate browser profiles or incognito windows for Student, Staff, and Administrator so all three portals can be shown smoothly (CAREPATH enforces one active role session per browser).

1. **Frame the Problem (0:00–0:45):** Open `/` (`http://127.0.0.1:5173`). Highlight the three-week first-appointment intake bottleneck in the problem scenario, multi-office bouncing, and the CAREPATH workflow preview.
2. **Student Registration & Multi-Concern Submission (0:45–1:45):** Click **Get support** (`/student/login`), register a clearly fictional test student (e.g., `Alex Rivera`, `DEMO2026`, `alex.rivera@university.edu`), open **Submit a Concern**, and submit:
   - Description: *"I cannot pay my tuition fees and rent, and my coursework grades are falling behind ahead of exams next week."*
   - Urgency: `Within 1–2 days` / `Severely` / `Yes`.
   - Department option: `Recommend departments for me` (or `My preferred department plus additional recommendations`).
   - Show the generated reference (`CARE-...`), `Priority` badge + explanation, and multi-department routing to **Financial Support (`D01`)** and **Academic Support (`D02`)**.
3. **Department Staff Case Handling (1:45–3:00):** Sign in as `staff01` on `/staff/login`. Show the prioritized queue (`Urgent → Priority → Routine`, older pending first). Open the new case, show the student's urgency answers and priority explanation, update status to `Under Review`, add a private **Internal Staff Note**, post a **Student-Visible Update**, and schedule a future appointment.
4. **Student Tracking & Privacy Verification (3:00–3:40):** Open `/track` (no login required) with the reference, student ID, and email. Confirm the student-visible update and appointment appear while the internal staff note remains hidden.
5. **Administrator Oversight (3:40–4:45):** Sign in on `/admin/login`. Show the **four real metrics** (`Urgent`, `Priority`, `Routine`, `Human Review` counted once per parent request), open **Review Queue** to show how unclear/safety cases are flagged for human review, inspect a case in **All Cases**, and demonstrate controlled department reassignment.
6. **Close (4:45–5:00):** Reiterate the core principle and prototype boundaries.

---

## 14. Limitations and Future Scope

### Current Prototype Scope & Limitations
- Local hackathon prototype using SQLite; not hardened for public internet deployment.
- No university SSO, student email ownership verification, MFA, or self-service password reset.
- Single active role session enforced in browser `localStorage` rather than server-side multi-device revocation.
- Assistive triage only — not a medical diagnostic tool, clinical risk engine, or emergency dispatch service.
- Analytics reflect actual records in the local database rather than institutional SLA benchmarks.

### Future Scope
- University SSO / SAML / OIDC identity integration.
- Production database migrations (Alembic + PostgreSQL) and audit log retention.
- Configurable SLA timers, automated escalation alerts, and email/SMS notification delivery.
- Formal WCAG accessibility audit and automated AI triage evaluation dataset.

---

## 15. Project Conclusion

CAREPATH demonstrates how transparent triage, structured urgency intake, multi-department case architecture, and strict privacy boundaries can replace disconnected support inboxes with accountable coordination.

**"CAREPATH does not replace university support staff. It helps ensure that student concerns reach the right people, receive appropriate attention and remain visible until action is taken."**
