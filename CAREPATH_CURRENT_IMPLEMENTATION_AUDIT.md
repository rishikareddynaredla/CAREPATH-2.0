# CAREPATH Current Implementation Audit

**Date:** 2026-12-12
**Auditor mode:** Static code inspection + safe local execution (no source edits, no DB reset/destructive data changes)
**Scope:** Current workspace at `C:\Users\nared\Downloads\CAREPATH-2.0`

## 1. Executive Summary

CAREPATH is a working local hackathon prototype with a React/Vite frontend, FastAPI backend, SQLite/SQLAlchemy persistence, and a Groq-first triage service with rules fallback. Core demo flows are implemented: student register/login, authenticated request submission, AI/rules analysis, multi-department assignment creation, staff department-scoped case handling (status/notes/appointments), student tracking/notifications view, and admin overview/analytics/staff provisioning/review-queue routing.

Evidence of working core backend paths: `python scripts/verify_backend.py` passed (isolated temp DB) and `python -m pytest -q` passed (`5 passed, 1 warning`). Frontend production build passed (`npm run build`). No destructive tests were run against `backend/carepath.db`.

Main gaps/risks: no real Groq live inference verified (no key used; fallback exercised), no migrations/rate limiting/password reset/email verification, student profile management missing, notification read/state APIs missing, admin student/department/role management is partial, browser-level manual UX/accessibility not verified, and some security hardening is prototype-grade (default local secret fallback, token in localStorage, no server-side revocation).

## 2. Project Architecture

| Area | Observed | Evidence |
|---|---|---|
| Frontend | React 18.3.1 + Vite 6.2.6 + React Router 6.30.0 + Axios 1.8.4 + lucide-react | `frontend/package.json` |
| Backend | FastAPI 0.115.12 (requirements), Uvicorn 0.34.2, Pydantic 2.11.3 | `backend/requirements.txt`; app created in `backend/app/main.py:79` |
| Database/ORM | SQLite default (`backend/carepath.db`), SQLAlchemy 2.0.40 ORM, `create_all` on startup | `backend/app/database.py:9-13`, `backend/app/main.py:22-38` |
| AI provider | Groq chat completions API (`https://api.groq.com/openai/v1/chat/completions`) via `httpx`; rules fallback | `backend/app/services/triage.py:77-146` |
| Auth | Custom signed bearer token (HMAC-SHA256, 8h expiry), PBKDF2-SHA256 password hashes; role checks for student/staff/admin | `backend/app/security.py:13-78` |
| API structure | Single FastAPI app, REST `/api/*`, no separate routers (all endpoints in `main.py`) | `backend/app/main.py` (36 route decorators) |
| Frontend structure | SPA routes: `/`, `/submit`, `/track`, `/staff`, `/student`, `/admin`; API client in `services/api.js` | `frontend/src/App.jsx:85-94`, `frontend/src/services/api.js` |
| Startup | Windows-first `START-CAREPATH.bat` + `scripts/run-backend.bat`/`run-frontend.bat`; manual commands in README | `START-CAREPATH.bat`, `scripts/*.bat`, `README.md` |
| Config/env | `.env.example` present; `.env` exists (not read); `.gitignore` ignores `.env`, `*.db`, `node_modules`, `.venv`, `dist` | `backend/.env.example`, `.gitignore` |
| External integrations | Groq (optional). No email/SMS/push/real university SSO/payment/calendar integrations | codebase search / `triage.py` only external call |

**Architecture consistency check (requested):** Consistent with React+Vite frontend, FastAPI backend, SQLite database, Groq AI integration. Minor note: installed venv packages are newer than pinned requirements (e.g. fastapi 0.167.0 / pydantic 2.14.4 / httpx 0.29.0 observed by `pip show`).

## 3. Project Folder Structure

```text
CAREPATH-2.0/
  backend/
    app/
      main.py                # FastAPI app, lifespan seed, all API endpoints
      models.py              # SQLAlchemy models
      schemas.py             # Pydantic request/response schemas (partially used)
      security.py            # hashing + token + role dependencies
      database.py            # engine/session/Base
      services/triage.py     # Groq + rules fallback triage
    .env.example
    .env                     # present (contents not inspected)
    carepath.db              # existing SQLite DB (not modified)
    requirements.txt
  frontend/
    src/
      App.jsx                # routes, home/track/staff UI
      StudentPortal.jsx      # student auth/dashboard/submit/detail/notifications
      AdminPortal.jsx        # admin auth/dashboard/analytics/requests/staff
      services/api.js        # axios client + session storage
      main.jsx, style.css
    package.json, vite.config.js, index.html
  scripts/
    run-backend.bat, run-frontend.bat, start-*.sh, diagnose.bat, verify_backend.py
  tests/test_carepath.py     # pytest integration tests (isolated temp DB)
  docs/                      # architecture/ERD/pitch/demo docs
  START-CAREPATH.bat, README.md, *.md reports
```

## 4. Student Portal Feature Audit

| Feature | Status | Evidence / File Path | Backend Support | Frontend Support | Test Result | Notes |
|---|---|---|---|---|---|---|
| Student registration | COMPLETE | `backend/app/main.py:87-95` (`/api/auth/student/register`, uniqueness check, hash, token); `frontend/src/StudentPortal.jsx:9,13` | Yes | Yes | PASS | `verify_backend.py` + pytest register/login paths pass. |
| Student login/logout | COMPLETE | Login `main.py:97-102`; logout clears local session `StudentPortal.jsx:10`, `services/api.js:9-12` | Yes | Yes | PASS (login) / UNVERIFIED (browser logout UX) | Logout is client-side token clear only. |
| Input validation | PARTIAL | Backend Pydantic/Field checks `main.py:51-60`, `schemas.py:3-8`; frontend `required/minLength/maxLength` `StudentPortal.jsx:13,15` | Yes | Yes | PASS (basic) | No email format beyond basic string + `@` check server-side; no password complexity policy. |
| Password hashing/storage | COMPLETE | PBKDF2-SHA256 salted hash `security.py:13-25`; stored as `password_hash` in `models.py:100-107` | Yes | N/A | PASS (indirect) | No plaintext storage observed. |
| Session persistence after refresh | COMPLETE | Token/session in `localStorage` (`SESSION_KEY`) and reload fetches `/auth/student/me` `StudentPortal.jsx:8` | Yes (token auth) | Yes | UNVERIFIED | Code supports it; no browser refresh test executed. |
| Student dashboard | COMPLETE | `StudentPortal.jsx:14` overview/stats/cards; data from `/student/requests`, `/student/notifications` | Yes | Yes | UNVERIFIED | Render not browser-tested. |
| Dashboard statistics | PARTIAL | Counts computed client-side from requests/notifications `StudentPortal.jsx:14` | Partial | Yes | UNVERIFIED | No dedicated backend stats endpoint; "active support" logic is frontend-derived. |
| Submit new support request | COMPLETE | `POST /api/student/requests` `main.py:158-161`; form submit `StudentPortal.jsx:11,15` | Yes | Yes | PASS | Also duplicate endpoint `/api/requests` exists (`main.py:153-156`). |
| Natural-language problem description | COMPLETE | Free-text `description` field required; sent to triage `main.py:129-147`, `StudentPortal.jsx:15` | Yes | Yes | PASS | |
| Request category selection (if present) | MISSING | No category field in request schema/UI; category comes from AI/rules only | N/A | No | N/A | `RequestCreate` has no category (`schemas.py`). |
| AI-based request analysis | PARTIAL | `analyze_description()` called on submit `main.py:129`; Groq call/fallback in `triage.py` | Yes | Yes (result shown) | PASS (fallback path) | Live Groq inference not verified. |
| AI-generated summary | MISSING | No summary field produced/stored/displayed; only concerns/reason/flags | No | No | N/A | |
| AI-generated severity/priority | PARTIAL | `urgency_flag`/`human_review_required` produced (`triage.py`) and stored (`human_review_required`) | Partial | Partial | PASS (flag storage) | No explicit severity/priority score/label model. |
| AI-generated department recommendations | COMPLETE | Concerns include `suggested_department`/reason; stored as assignments; shown in submission/tracking | Yes | Yes | PASS | |
| Multiple-department routing | COMPLETE | Loop creates assignment per concern; unique `(request_id,department_id)` `main.py:136-144`, `models.py:46-49` | Yes | Yes | PASS | Smoke/pytest assert D01+D02. |
| Request reference ID generation | COMPLETE | `CARE-YYYYMMDD-<hex>` with collision check `main.py:131-135` | Yes | Yes | PASS | |
| Request tracking | COMPLETE | Public tracking endpoint by reference+student_id+email `main.py:177-189`; UI `App.jsx:41-49` | Yes | Yes | UNVERIFIED (browser) | Also student-portal detail uses same endpoint (`StudentPortal.jsx:12`). |
| Request status display | COMPLETE | Assignment statuses + overall status computed in tracking; shown in student/staff/admin UIs | Yes | Yes | PASS (backend path) | |
| Request history/timeline | COMPLETE | `StatusHistory` records created on routing/status/appointment/reassign; tracking returns visible history | Yes | Yes | PASS | |
| Department assignment visibility | COMPLETE | Student request list/detail shows departments/statuses `StudentPortal.jsx:14,16` | Yes | Yes | PASS | |
| Student-specific request isolation | COMPLETE | Student list filtered by signed-in `student_id`; tracking requires matching student_id+email; submit validates identity | Yes | Yes | PASS | No cross-student test case, but code enforces ownership. |
| Notifications | PARTIAL | Notifications created and list endpoint exists `main.py:172-175`; student UI displays them | Yes | Yes | PASS (list) | No mark-read endpoint/UI; no real-time push. |
| Appointment booking/management (if implemented) | PARTIAL | Staff can create appointments (`main.py:232-242`); student can view appointments in timeline | Yes (staff create/view) | Partial (student view only) | PASS (create) | No student booking/reschedule/cancel. |
| Profile management | MISSING | No profile update endpoint/UI; only `/auth/student/me` read | No | No | N/A | |
| Navigation and error handling | PARTIAL | Routes/nav exist; API errors mapped via `apiErrorMessage`; loading/empty states present | Yes | Yes | UNVERIFIED | No browser/manual UX run. |

## 5. Department / Staff Portal Audit

| Feature | Status | Evidence / File Path | Backend Support | Frontend Support | Test Result | Notes |
|---|---|---|---|---|---|---|
| Staff login/logout | COMPLETE | `/api/auth/login`, `/api/auth/me` `main.py:118-128`; staff UI login/logout `App.jsx:55-72` | Yes | Yes | PASS | |
| Department-specific access | COMPLETE | `owned_assignment()` filters by `staff.department_id` `main.py:191-194`; dashboard/assignments filtered by department | Yes | Yes | PASS | pytest checks wrong department gets 404. |
| Staff dashboard | COMPLETE | `/api/staff/dashboard` stats `main.py:195-198`; UI cards `App.jsx:72-75` | Yes | Yes | UNVERIFIED | |
| Department workload statistics | PARTIAL | Dashboard counts + `/api/staff/analytics` by status/categories `main.py:199-203`; UI shows status bars | Yes | Yes | UNVERIFIED | No trend/resolution time chart in staff UI. |
| Assigned request list | COMPLETE | `/api/staff/assignments` `main.py:205-210`; list UI with status filter/search `App.jsx:76` | Yes | Yes | PASS | |
| Request details | COMPLETE | `/api/staff/assignments/{id}` returns request/history/notes/appointments `main.py:211-214`; detail panel `App.jsx:76-81` | Yes | Yes | PASS | |
| Viewing AI-generated analysis | PARTIAL | Staff sees category/reason/human_review flag; not raw AI confidence/source/model | Yes (stored reason/category) | Partial | UNVERIFIED | No explicit "AI summary/confidence" panel. |
| Viewing student-submitted information | COMPLETE | Detail includes name/id/email/description `main.py:214`, `App.jsx:76` | Yes | Yes | PASS | |
| Updating request status | COMPLETE | `PATCH /api/staff/assignments/{id}/status` validates allowed statuses and writes history/optional notification `main.py:215-223` | Yes | Yes | PASS | |
| Adding internal notes | COMPLETE | `POST .../notes` with visibility internal/student `main.py:224-231` | Yes | Yes | PASS | |
| Adding responses/updates visible to students | COMPLETE | Student-visible note creates Notification and appears in tracking updates `main.py:228-229`, tracking returns notes where visibility student `main.py:187-189` | Yes | Yes | PASS | Private note isolation verified. |
| Request history | COMPLETE | Status history + notes + appointments shown in detail/tracking | Yes | Yes | PASS | |
| Appointment management | PARTIAL | Staff can schedule appointment; status auto-set to Appointment Scheduled; notification/history created `main.py:232-242` | Yes | Partial | PASS | No list/manage/cancel/reschedule endpoint/UI. |
| Filtering and searching requests | PARTIAL | Status filter and client-side text search in staff UI `App.jsx:76`; backend supports status query only | Partial | Partial | UNVERIFIED | No backend search, no date/priority filters. |
| Notifications | BACKEND_ONLY | `/api/staff/notifications` exists `main.py:244-247`; no staff UI call/use found | Yes | No | UNVERIFIED | |
| Prevent unauthorized access to other departments' requests | COMPLETE | `owned_assignment` and filtered queries enforce department ownership | Yes | N/A | PASS | |
| Correct synchronization with student portal | PARTIAL | Student tracking/notifications read same DB records; status/visible notes/appointments reflected | Yes | Yes | PASS (API) | No realtime updates; manual refresh needed. |

## 6. Admin Portal Audit

| Feature | Status | Evidence / File Path | Backend Support | Frontend Support | Test Result | Notes |
|---|---|---|---|---|---|---|
| Admin authentication | COMPLETE | `/api/auth/admin/login`, `/api/auth/admin/me` `main.py:108-116`; AdminPortal login `AdminPortal.jsx:8-16` | Yes | Yes | PASS | |
| Admin dashboard | COMPLETE | `/api/admin/overview` + analytics + department cards `main.py:251-260`, `AdminPortal.jsx:18` | Yes | Yes | PASS (endpoint) | |
| Total students | COMPLETE | Overview returns `students` count from DB `main.py:259` | Yes | Yes | PASS | |
| Total requests | COMPLETE | `requests` count from DB `main.py:253,259` | Yes | Yes | PASS | |
| Pending requests | PARTIAL | "Open assignments" count shown (`status not in Resolved/Closed`) `main.py:259` | Yes | Yes | PASS | Not labeled as "pending requests"; semantics differ. |
| Resolved requests | COMPLETE | Resolved assignments count `main.py:259` | Yes | Yes | PASS | |
| Department workload | COMPLETE | Per-department totals/open/resolved in overview and analytics `main.py:256-258,279-283` | Yes | Yes | PASS | |
| Department-wise analytics | COMPLETE | `/api/admin/analytics` returns departments/status/trend/monthly/resolution/staff_workload `main.py:261-319` | Yes | Yes | PASS | |
| Charts/visualizations | COMPLETE | SVG trend chart + bars in AdminPortal `AdminPortal.jsx:18` (uses live analytics data) | Yes | Yes | UNVERIFIED | Chart rendering not browser-tested. |
| Staff management | PARTIAL | List/create/deactivate staff implemented `main.py:332-350`, `AdminPortal.jsx:11-12,20` | Yes | Yes | PASS | No edit/reset-password/delete/role change. |
| Student management | MISSING | No admin student list/detail/edit/disable endpoints or UI | No | No | N/A | Only total student count. |
| Request management | PARTIAL | Admin can list/filter/search requests, reassign assignment, route unassigned review queue `main.py:321-395`, `AdminPortal.jsx:13-15,19` | Yes | Yes | PASS | No direct status/note edit, no request delete/merge, no detail drill-down. |
| Department management | MISSING/BACKEND_ONLY | Departments are seeded/listed read-only; no create/update/deactivate admin API/UI | Partial | No | N/A | |
| User role management | PARTIAL | Only staff active/inactive toggle and staff creation; no admin role CRUD / no student role controls | Partial | Partial | PASS (toggle/create) | |
| Search, filtering, sorting | PARTIAL | Search `q`, filter by department/status supported backend; UI has search+department filter; no sort controls | Partial | Partial | PASS (search API) | |
| Administrative actions and permissions | PARTIAL | Admin-only dependencies on admin endpoints; can reassign and route review queue | Yes | Yes | PASS | No audit log UI; no granular permissions. |
| Analytics use actual DB data or hardcoded/demo values | COMPLETE (DB-derived) | Analytics queries `StudentRequest`/`Assignment`/`Staff` for selected period; no hardcoded chart arrays | Yes | Yes | PASS | Empty DB would yield zeros; seeded demo staff affects staff list/count only. |

## 7. AI/Groq Integration Audit

| Check | Status | Evidence | Notes |
|---|---|---|---|
| Groq genuinely integrated in code | COMPLETE | `backend/app/services/triage.py:77-115` posts to Groq chat completions with Bearer key | Code path exists. |
| Correct API endpoint | COMPLETE | `https://api.groq.com/openai/v1/chat/completions` (`triage.py:79`) | |
| Model configurable | COMPLETE | `GROQ_MODEL` env var, default `llama-3.3-70b-versatile`; optional fallback to `openai/gpt-oss-20b` (`triage.py:85-88`) | |
| API key read from env | COMPLETE | `os.getenv("GROQ_API_KEY","").strip()` (`triage.py:81`) | |
| Key exposed to frontend/logs | NOT OBSERVED | Frontend has no Groq key references (`frontend/src/services/api.js` only API base/token); backend does not log key | Cannot prove absence in all runtime logs, but no code path prints it. |
| Prompt designed for student support triage | COMPLETE | `SYSTEM_PROMPT` constrains classification-only, JSON schema, dept mapping, safety flags (`triage.py:19-33`) | |
| Structured response expected/parsed | COMPLETE | Requests `response_format: {"type":"json_object"}`; parses JSON; validates concern objects/departments (`triage.py:100-145`) | |
| Invalid AI responses handled | COMPLETE | JSON/key/type/value errors caught; fallback used (`triage.py:148-155`) | |
| Timeouts/API errors handled | COMPLETE | 25s timeout; handles HTTPStatusError/Timeout/Transport/RequestError (`triage.py:78,146-155`) | |
| Retries implemented | PARTIAL | Tries configured model then optional `openai/gpt-oss-20b`; not retry-on-same-model/backoff | Limited fallback-attempt strategy. |
| Rules-based fallback exists | COMPLETE | `fallback_analysis()` keyword/urgent-term rules (`triage.py:35-75`) | |
| Fallback distinguishable from real AI | COMPLETE | `analysis_source` = `groq` or `rule_based_fallback`; provider fallback metadata fields on failure (`triage.py:74,145,157-159`) | |
| AI recommendations used by routing | COMPLETE | `create_request_record()` uses `analysis["concerns"]` to create assignments (`main.py:129-144`) | |
| Supports one request to multiple departments | COMPLETE | Iterates concerns, dedup by existing assignment unique constraint (`main.py:136-144`) | |
| Real Groq request executable in current environment | UNVERIFIED | `.env` exists but was not read; tests/smoke ran with `GROQ_API_KEY=""` and exercised fallback | No live call executed. |

**Required separate reporting:**
A. AI integration code exists: **YES** (`backend/app/services/triage.py`).
B. AI configuration exists: **PARTIAL/YES** (`backend/.env.example` defines `GROQ_API_KEY`/`GROQ_MODEL`; `backend/.env` exists but contents not inspected).
C. AI request can be executed: **UNVERIFIED** (code path is executable, but live key/network/service availability not verified).
D. Actual live AI inference has been successfully verified: **NO (UNVERIFIED/NOT EXECUTED).**

## 8. Request Routing and Workflow Audit

**Lifecycle trace (code):** Student submits (`StudentPortal.jsx:11` -> `POST /api/student/requests`) -> backend validates identity (`main.py:149-156`) -> `analyze_description()` (`main.py:129`) -> concerns mapped to departments -> `Assignment` rows + initial `StatusHistory` + `Notification` created (`main.py:136-145`) -> staff sees department-filtered assignments (`main.py:205-214`) -> staff updates status/note/appointment (`main.py:215-242`) -> DB commit stores updates -> student sees in `/api/student/requests` and `/api/requests/track/{reference}` (`main.py:163-189`, `StudentPortal.jsx:12,14,16`).

| Workflow check | Status | Evidence | Notes |
|---|---|---|---|
| Department mapping | COMPLETE | Rules and AI prompt both use D01-D08 (`triage.py`) | |
| Multi-department assignment | COMPLETE | Concern loop creates multiple assignments | |
| Duplicate assignment prevention | COMPLETE | DB unique `(request_id,department_id)` and code check before insert | |
| Status transitions | PARTIAL | Allowed statuses enforced; no transition state machine (any allowed->any allowed) | Flexible but permissive. |
| Priority handling | PARTIAL | `human_review_required`/`urgency_flag` only; no priority field | |
| Request ownership | COMPLETE | Student identity match enforced on submit; track requires matching student ID+email | |
| Department authorization | COMPLETE | `owned_assignment` + staff queries scoped by department | |
| History tracking | COMPLETE | StatusHistory on assignment creation, status update, appointment, admin reassignment/route | |
| Database persistence | COMPLETE | SQLAlchemy commit/SQLite file; restart-safe by design | Not runtime restart-tested. |
| Correct student/staff/admin visibility | PARTIAL | Role checks present; student sees visible history/student notes; staff sees own dept; admin sees cross-dept | Staff notifications endpoint exists but unused in UI. |

**Broken/weak links:** no real-time sync; no notification read ACK; admin cannot drill into full request detail UI (list/reassign only); track endpoint is unauthenticated but protected by reference+ID+email knowledge (acceptable for demo, weaker than account-only access).

## 9. Database Audit

| Table/Model | Purpose | Key fields / relationships | Evidence |
|---|---|---|---|
| `departments` | Support departments | PK `id` (D01-D08), `name`, `active`; has assignments | `models.py:9-15` |
| `requests` (`StudentRequest`) | Student-submitted case | PK `id`, unique `reference`, student identity, description, analysis_source, human_review_required; has assignments/notifications | `models.py:17-30` |
| `staff` | Department staff accounts | PK `id`, unique `username`, `password_hash`, FK `department_id`, active | `models.py:32-40` |
| `assignments` | Request routed to department | PK `id`, FKs `request_id`,`department_id`, category/reason/status, timestamps; unique request+department | `models.py:42-58` |
| `status_history` | Assignment status audit trail | FK `assignment_id`, old/new status, message, visible_to_student | `models.py:60-70` |
| `notes` | Staff notes (internal/student-visible) | FKs `assignment_id`,`staff_id`, body, visibility | `models.py:72-81` |
| `appointments` | Scheduled support appointments | FK `assignment_id`, scheduled_at, location, message | `models.py:83-92` |
| `notifications` | Student/staff-visible notifications | FKs `request_id`, optional `assignment_id`, message, read | `models.py:94-103` |
| `students` | Student accounts | unique `student_id`, unique `email`, `password_hash`, active | `models.py:105-114` |
| `administrators` | Admin accounts | unique `username`, `password_hash`, active | `models.py:116-124` |

**DB checks:** primary/foreign keys present in models; unique constraints present for reference/usernames/student identity/request-department. Passwords stored as PBKDF2 hashes. SQLite DB file exists (`backend/carepath.db`). Demo seeding occurs on startup for departments/staff/admin (`main.py:22-38`).

**Risks/gaps:** no Alembic/migration system (only `create_all`); no explicit SQLite FK enforcement pragma shown; no cascade/delete strategy beyond ORM relationship cascades; no uniqueness for appointments/notifications beyond IDs; no audit table for admin actions; no DB backup/retention policy; `ReadIn` schema unused and notification `read` never updated. Restart survival not runtime-tested but SQLite persistence is configured.

## 10. Authentication and Security Audit

| Area | Status | Evidence | Notes |
|---|---|---|---|
| Password hashing | COMPLETE | PBKDF2-HMAC-SHA256, 310k iterations, per-password salt (`security.py:13-25`) | Good baseline. |
| Authentication | COMPLETE | Login endpoints issue signed bearer token; `/me` endpoints validate token/role | |
| Authorization / RBAC | COMPLETE (basic) | `current_student/staff/admin` role checks (`security.py:58-77`) | |
| Student data isolation | COMPLETE | Student list scoped by `student.student_id`; tracking requires matching ID+email; submit validates payload identity | |
| Department data isolation | COMPLETE | Staff assignment queries scoped to `department_id`; `owned_assignment` enforces | |
| Admin-only operations | COMPLETE | Admin endpoints depend on `current_admin` | |
| Session/token handling | PARTIAL | Signed token with 8h expiry in localStorage (`api.js`, `security.py:27-31`) | No refresh token, no server-side revocation, XSS can steal localStorage token. |
| Hardcoded credentials | PARTIAL | Demo defaults in code/env example (`Carepath@123`, `Admin@Carepath2026`) | Documented as demo-only; should be changed before shared deployment. |
| Hardcoded secrets | PARTIAL | Fallback local secret hash when `CAREPATH_SECRET` missing (`security.py:9-11`) | Convenient but unsafe outside local demo. |
| Env variable handling | PARTIAL | `.env.example` provided; `load_dotenv()` loads backend `.env`; `.env` gitignored | `.env` exists (not inspected). |
| CORS | PARTIAL | Origins from env, defaults localhost 5173 only; credentials/methods/headers permissive (`main.py:80`) | Safe-ish for local demo. |
| SQL injection risk | LOW | SQLAlchemy ORM parameterized queries used throughout | Raw SQL not observed. |
| Input validation | PARTIAL | Pydantic length/pattern checks; some fields validated manually | No rate/abuse limits; description max 10000. |
| XSS risk | LOW/MEDIUM | React renders text; no `dangerouslySetInnerHTML` observed | LocalStorage token increases XSS impact. |
| Error leakage | PARTIAL | Controlled HTTPException messages; generic fallbacks; no stack traces returned by design | Provider errors mapped to internal fallback codes. |
| Unauthenticated endpoints | PRESENT (intentional/limited) | `/api/health`, `/api/departments`, auth login/register endpoints, `/api/requests/track/{reference}` (needs matching student ID+email) | Track endpoint is public but requires identifiers. |
| Rate limiting | MISSING | No limiter middleware/dependency | Brute-force/spam risk. |
| Sensitive data exposure | PARTIAL | Password hashes not returned; notes filtered for student visibility in tracking | Student/staff emails/IDs returned to authorized roles; no audit redaction policy. |

## 11. Frontend Quality Audit

| Area | Status | Evidence | Notes |
|---|---|---|---|
| React component structure | PARTIAL | Route-level components in `App.jsx`; separate `StudentPortal.jsx` and `AdminPortal.jsx`; shared API service | `App.jsx` is large/monolithic (contains Home/Track/Staff). |
| Routing | COMPLETE | BrowserRouter + Routes for `/`, `/submit`, `/track`, `/staff`, `/student`, `/admin`, wildcard | `main.jsx`, `App.jsx:85-94` |
| Responsive design | UNVERIFIED | CSS file exists (`style.css`) but responsiveness not browser-tested | |
| Loading states | PARTIAL | Busy flags on submit/sign-in/search (`StudentPortal.jsx`, `App.jsx`) | Not universal for all fetches. |
| Empty states | COMPLETE | Empty requests/notifications/review queue/messages present | |
| Error states | COMPLETE/PARTIAL | Error banners/messages shown; API error normalization in `api.js` | |
| Form validation | PARTIAL | HTML required/minLength/maxLength + backend validation | No rich inline field errors. |
| API error handling | COMPLETE | Axios interceptor clears session on 401; `apiErrorMessage` handles FastAPI detail shapes | |
| Navigation | COMPLETE | Header links + portal side nav/buttons | |
| Buttons/links | UNVERIFIED | Present in code; no manual click-through | |
| Modal interactions | MISSING | No modal components found | |
| Search and filters | PARTIAL | Staff local search+status filter; admin search+department filter and review queue | No sorting/pagination controls. |
| Charts | COMPLETE (code) | Admin SVG line chart and bar visualizations rendered from analytics data | No chart library; custom SVG/CSS. |
| Accessibility basics | PARTIAL | Labels/semantic headings/buttons/aria-labels in some places (`AdminPortal.jsx` date inputs) | No formal audit/keyboard/screen-reader test. |
| Console errors | UNVERIFIED | No browser run | |
| Broken/non-functional UI elements | UNVERIFIED | None obvious from static inspection; build passes | |
| Hardcoded placeholder data | PARTIAL | Demo credentials shown in staff login notice (`App.jsx:56`) | Not fake analytics data. |
| Inconsistent design/unfinished screens | PARTIAL | Styling exists but UX consistency not manually verified | `/submit` route duplicates student portal entry point. |

## 12. Backend API Inventory

| Method | Route | Purpose | Auth | Main request data | Main response | DB ops | Frontend caller | Status |
|---|---|---|---|---|---|---|---|---|
| GET | `/api/health` | Health check | No | none | status/service/version | none | none found | COMPLETE |
| GET | `/api/departments` | List active departments | No | none | department list | read Department | none found | COMPLETE |
| POST | `/api/auth/student/register` | Student registration | No | full_name/student_id/email/password | token + student | read/write Student | `StudentPortal.jsx` | COMPLETE |
| POST | `/api/auth/student/login` | Student login | No | identifier/password | token + student | read Student | `StudentPortal.jsx` | COMPLETE |
| GET | `/api/auth/student/me` | Current student | Student | none | student profile | read Student | `StudentPortal.jsx` | COMPLETE |
| POST | `/api/auth/admin/login` | Admin login | No | username/password | token + admin | read Administrator | `AdminPortal.jsx` | COMPLETE |
| GET | `/api/auth/admin/me` | Current admin | Admin | none | admin profile | read Administrator | `AdminPortal.jsx` | COMPLETE |
| POST | `/api/auth/login` | Staff login | No | username/password | token + staff | read Staff/Department | `App.jsx` | COMPLETE |
| GET | `/api/auth/me` | Current staff | Staff | none | staff profile | read Staff/Department | `App.jsx` | COMPLETE |
| POST | `/api/requests` | Create request (student-authenticated) | Student | RequestCreate | reference/analysis/message | read/write Request/Assignment/History/Notification | none found (frontend uses `/student/requests`) | COMPLETE/BACKEND_ONLY |
| POST | `/api/student/requests` | Create request for signed-in student | Student | RequestCreate | reference/analysis/message | read/write Request/Assignment/History/Notification | `StudentPortal.jsx` | COMPLETE |
| GET | `/api/student/requests` | List student's requests | Student | none | request summaries + assignments | read Request/Assignment | `StudentPortal.jsx` | COMPLETE |
| GET | `/api/student/notifications` | List student notifications | Student | none | notifications | read Notification/Request | `StudentPortal.jsx` | COMPLETE |
| GET | `/api/requests/track/{reference}` | Track request by reference+identity | No (identity match) | query student_id,email | tracking detail | read Request/Assignment/History/Note/Notification | `App.jsx`, `StudentPortal.jsx` | COMPLETE |
| GET | `/api/staff/dashboard` | Staff dashboard stats | Staff | none | counts | read Assignment/Request | `App.jsx` | COMPLETE |
| GET | `/api/staff/analytics` | Staff analytics | Staff | days | status/category totals | read Assignment/Request | `App.jsx` | COMPLETE |
| GET | `/api/staff/assignments` | Staff assignment list | Staff | optional status | assignments list | read Assignment/Request | `App.jsx` | COMPLETE |
| GET | `/api/staff/assignments/{assignment_id}` | Staff assignment detail | Staff | assignment_id | detail/history/notes/appointments | read Assignment+relations | `App.jsx` | COMPLETE |
| PATCH | `/api/staff/assignments/{assignment_id}/status` | Update assignment status | Staff | status/message/visible_to_student | success/status | read/write Assignment/History/Notification | `App.jsx` | COMPLETE |
| POST | `/api/staff/assignments/{assignment_id}/notes` | Add staff note | Staff | body/visibility | success/id | read/write Note/Notification | `App.jsx` | COMPLETE |
| POST | `/api/staff/assignments/{assignment_id}/appointments` | Schedule appointment | Staff | scheduled_at/location/message | success/id | read/write Appointment/History/Notification/Assignment | `App.jsx` | COMPLETE |
| GET | `/api/staff/notifications` | Staff notifications | Staff | none | notifications | read Notification/Assignment | none found | BACKEND_ONLY |
| GET | `/api/admin/overview` | Admin overview stats | Admin | none | overview metrics | read Request/Assignment/Student/Staff/Department | `AdminPortal.jsx` | COMPLETE |
| GET | `/api/admin/analytics` | Admin analytics | Admin | days/start_date/end_date | analytics payload | read Request/Assignment/Department/Staff | `AdminPortal.jsx` | COMPLETE |
| GET | `/api/admin/requests` | Admin assignment search/list | Admin | status/department_id/q | assignments list | read Assignment/Request/Department | `AdminPortal.jsx` | COMPLETE |
| GET | `/api/admin/staff` | List staff accounts | Admin | none | staff list | read Staff/Department | `AdminPortal.jsx` | COMPLETE |
| POST | `/api/admin/staff` | Create staff account | Admin | username/display_name/department_id/password | id/username/department_id | read Department/Staff, write Staff | `AdminPortal.jsx` | COMPLETE |
| PATCH | `/api/admin/staff/{staff_id}/active` | Activate/deactivate staff | Admin | active query | success/active | read/write Staff | `AdminPortal.jsx` | COMPLETE |
| GET | `/api/admin/departments` | List departments | Admin | none | departments | read Department | `AdminPortal.jsx` | COMPLETE |
| POST | `/api/admin/assignments/{assignment_id}/reassign` | Reassign assignment to department | Admin | department_id | success/department | read/write Assignment/History/Notification | `AdminPortal.jsx` | COMPLETE |
| GET | `/api/admin/review-queue` | Unassigned requests needing human review | Admin | none | queue items | read StudentRequest | `AdminPortal.jsx` | COMPLETE |
| POST | `/api/admin/requests/{request_id}/assign` | Route unassigned request | Admin | department_id/reason | success/assignment | read/write Request/Assignment/History/Notification | `AdminPortal.jsx` | COMPLETE |

## 13. Test Execution Results

| Test | Result | Evidence / Error |
|---|---|---|
| Backend syntax/compile | PASS | `python -m compileall backend/app` completed (compiled modules listed; exit 0). |
| Backend dependency check | PASS (environment) | `backend/.venv` present; `pip show` reported fastapi/uvicorn/sqlalchemy/pydantic/python-dotenv/httpx/pytest installed (versions newer than requirements pins). |
| Backend startup | UNVERIFIED | Not started as a long-running server; startup scripts inspected only. |
| Database initialization | PASS (code + smoke) | `lifespan` runs `Base.metadata.create_all` and seeds departments/staff/admin (`main.py:22-38`); smoke test on temp DB passed. |
| Frontend dependency check | PASS | `node --version` v25.8.1, `npm --version` 11.11.0; `frontend/node_modules` exists. |
| Frontend production build | PASS | `npm run build` in `frontend` succeeded (`vite v6.4.6`, built in 1.58s). |
| Frontend lint/typecheck | UNVERIFIED | No lint/typecheck script configured in `frontend/package.json` (scripts: dev/build/preview/check). |
| API integration / smoke | PASS | `backend\.venv\Scripts\python.exe scripts\verify_backend.py` => `CAREPATH backend smoke test: PASS` (isolated temp DB). Warning: StarletteDeprecationWarning about httpx/testclient. |
| Existing automated tests (pytest) | PASS | `backend\.venv\Scripts\python.exe -m pytest -q` => `5 passed, 1 warning in 1.95s`. |
| Groq live inference | UNVERIFIED | No live call executed; smoke/pytest set `GROQ_API_KEY=""` and use fallback. |
| Browser/manual UI flow | UNVERIFIED | No browser automation executed; UI behavior inferred from code/build only. |

## 14. Bugs and Known Issues

| Severity | Issue | Evidence | Impact |
|---|---|---|---|
| P2 | Duplicate request-create endpoints | `/api/requests` and `/api/student/requests` both create requests (`main.py:153-162`) | API surface confusion / maintenance drift. |
| P2 | Staff notifications API unused | `/api/staff/notifications` exists (`main.py:244-247`) but no frontend call | Dead/incomplete feature; staff cannot see notification feed in UI. |
| P2 | Notification "read" state not implemented | `Notification.read` field exists (`models.py:101`), but no endpoint updates it; `ReadIn` schema unused (`main.py:78-79`) | Notifications cannot be acknowledged/managed. |
| P2 | Venv dependency drift vs requirements | `pip show` shows fastapi 0.167.0/pydantic 2.14.4/httpx 0.29.0 while requirements pin older versions | Reproducibility risk; behavior may differ across machines. |
| P2 | Deprecation warning in tests | pytest/smoke output shows StarletteDeprecationWarning about `httpx` with `starlette.testclient` | Test/tooling debt; may break on future upgrades. |
| P3 | No explicit SQLite foreign-key pragma | `database.py` creates engine with `check_same_thread` only for SQLite | FK enforcement/cascade behavior may be weaker than expected in SQLite runtime. |
| P3 | Public tracking endpoint relies on ID+email knowledge | `/api/requests/track/{reference}` unauthenticated (`main.py:177`) | Acceptable demo tradeoff but weaker than account-only access. |
| P3 | Local fallback secret | default secret hash when `CAREPATH_SECRET` missing (`security.py:9-11`) | Unsafe if reused outside local demo. |

## 15. Missing Features

- Student profile management (view/edit password/email/name) - no API/UI.
- Student notification read/clear management.
- Student appointment booking/reschedule/cancel (student can only view scheduled appointments).
- Admin student management (list/search/disable/reset).
- Admin department management (create/edit/disable).
- Admin request detail view and note/status actions from admin console.
- Password reset / email verification / MFA / SSO.
- Rate limiting / lockout / audit log persistence.
- Schema migrations (Alembic) and backup/restore tooling.
- Real-time updates (WebSocket/SSE/polling strategy).
- Automated lint/typecheck/CI configuration.

## 16. Partially Implemented Features

- AI analysis: code/config/fallback complete; live Groq success unverified.
- Priority/severity: urgency/human-review flags exist, but no full priority model/workflow.
- Student dashboard stats: derived client-side, no backend aggregate endpoint.
- Staff analytics/filtering: basic status/category analytics and UI filters; no rich reporting/export.
- Admin request management: list/filter/reassign/review-queue route exists; no full case management.
- Staff/admin notifications: backend staff notifications exist but no UI; read-state missing.
- Security hardening: baseline auth/hashing/RBAC present; missing production controls.
- Session model: browser localStorage single-active-role guard, not server-side session revocation.

## 17. Features Requiring Manual Verification

- Browser UX flows (register/login/logout/refresh persistence/navigation).
- Actual form behavior and visual responsiveness on mobile/desktop.
- Staff workflow end-to-end in UI (status/note/appointment) against running backend.
- Admin analytics charts rendering and filter interactions in browser.
- CORS behavior in running frontend+backend.
- Real Groq API inference with a valid key and network access.
- Backend startup via `START-CAREPATH.bat`/scripts on a clean Windows machine.
- SQLite restart persistence in a live running session.
- Accessibility (keyboard navigation, screen reader, contrast).

## 18. Hackathon Demo Readiness

**What is demo-ready (local):** core 3-portal flow exists and backend-tested; frontend builds; seeded demo accounts; README/start scripts present; fallback works without Groq key.

**What can fail in demo:** first-run dependency install needs internet; venv/package drift may cause environment mismatch; no browser E2E verification in this audit; Groq live demo unverified; localStorage role-session model can confuse multi-tab demos; no rate limiting/prod hardening.

**Clean-machine readiness:** **UNVERIFIED** (not executed). Scripts and README are present and plausible for Windows, but no clean-environment install/start run was performed.

## 19. Overall Implementation Score

| Area | Score (0-10) | Rationale |
|---|---:|---|
| Student portal | 7.5 | Core auth/submit/track/history/notifications work; missing profile/read-state/booking. |
| Staff portal | 7.5 | Good case workflow and isolation; missing richer management/notifications UI. |
| Admin portal | 7.0 | Useful overview/analytics/staff/review queue; missing student/dept/role depth. |
| AI integration | 6.5 | Solid fallback + structured integration; live Groq not verified. |
| Routing/workflow | 8.0 | End-to-end routing and multi-dept assignment implemented. |
| Database/design | 7.0 | Clear schema and constraints; no migrations/audit hardening. |
| Security | 5.5 | Baseline controls present; prototype-level session/secret/rate-limit posture. |
| Frontend quality | 7.0 | Functional structure/build passes; manual UX/a11y unverified. |
| Testing/demo readiness | 7.0 | Good automated backend smoke/pytest/build; no browser/E2E/live AI/clean-machine run. |
| **Overall** | **7.0 / 10** | Strong hackathon prototype, not production-ready. |

## 20. Recommended Next Development Steps

### P0 — Critical
- None observed that block local demo startup/build/core API flows in current workspace.

### P1 — High
1. **Verify and harden AI live path** - run a real Groq request with valid key, capture evidence, and add UI indicator/tests for provider success/failure; files: `backend/app/services/triage.py`, `backend/app/main.py`, `frontend/src/StudentPortal.jsx`, `tests/`.
2. **Harden auth/session for shared demos** - require strong `CAREPATH_SECRET`, add logout-all/server-side invalidation or shorter-lived sessions, consider HttpOnly cookie; files: `backend/app/security.py`, `backend/app/main.py`, `frontend/src/services/api.js`.
3. **Add rate limiting and login abuse protection** - protect auth and request-submission endpoints; files: `backend/app/main.py`, dependencies/config.
4. **Add migration strategy** - introduce Alembic or explicit migration/versioning; files: `backend/` schema/migration setup.

### P2 — Medium
1. **Complete notification lifecycle** - add mark-read endpoint/UI for student/staff; wire staff notifications panel; files: `backend/app/main.py`, `models.py`, `frontend/src/App.jsx`, `StudentPortal.jsx`.
2. **Add student profile/password management** - basic profile and password change endpoints/UI; files: `backend/app/main.py`, `frontend/src/StudentPortal.jsx`.
3. **Expand admin case management** - request detail view, student list, department management, audit trail; files: `backend/app/main.py`, `frontend/src/AdminPortal.jsx`.
4. **Reduce API duplication/drift** - consolidate `/api/requests` and `/api/student/requests`; align requirements and venv pins; files: `backend/app/main.py`, `backend/requirements.txt`.

### P3 — Low
1. **Improve frontend maintainability** - split `App.jsx` into pages/components; add lint/typecheck.
2. **Add browser E2E tests** - Playwright/Cypress for 3-role flows.
3. **Accessibility and responsive QA** - keyboard/focus/contrast checks, responsive QA.

## Feature Status Table (Comprehensive)

| Feature | Status | Evidence / File Path | Backend Support | Frontend Support | Test Result | Notes |
|---|---|---|---|---|---|---|
| React+Vite frontend | COMPLETE | `frontend/package.json`, `frontend/vite.config.js`, `frontend/src/main.jsx` | N/A | Yes | PASS (build) | Vite build passed. |
| FastAPI backend | COMPLETE | `backend/app/main.py` (`FastAPI`, routes) | Yes | N/A | PASS | Smoke/pytest passed. |
| SQLite + SQLAlchemy | COMPLETE | `backend/app/database.py`, `backend/app/models.py`, `backend/carepath.db` | Yes | N/A | PASS | DB init via create_all. |
| Groq integration code | COMPLETE | `backend/app/services/triage.py` | Yes | N/A | PASS (fallback path) | Live call not verified. |
| Rules fallback | COMPLETE | `fallback_analysis()` in `triage.py` | Yes | Yes | PASS | Used when no key. |
| Environment config | PARTIAL | `backend/.env.example`, `backend/app/main.py` loads dotenv, `.env` exists | Yes | Partial | UNVERIFIED | `.env` not inspected. |
| Startup scripts/docs | COMPLETE | `START-CAREPATH.bat`, `scripts/*`, `README.md` | N/A | N/A | UNVERIFIED | Not run end-to-end. |
| Student registration | COMPLETE | `main.py:87-95`, `StudentPortal.jsx` | Yes | Yes | PASS | |
| Student login | COMPLETE | `main.py:97-102`, `StudentPortal.jsx` | Yes | Yes | PASS | |
| Student logout | COMPLETE | `StudentPortal.jsx` logout + `api.js clearSession` | N/A | Yes | UNVERIFIED | Client-side only. |
| Student profile read (`/me`) | COMPLETE | `main.py:104-106`, `StudentPortal.jsx` | Yes | Yes | PASS | |
| Student profile management | MISSING | no update endpoint/UI | No | No | N/A | |
| Request submission (student) | COMPLETE | `main.py:158-162`, `StudentPortal.jsx` | Yes | Yes | PASS | |
| Request category selection | MISSING | no schema/UI field | No | No | N/A | |
| AI/rules request analysis | PARTIAL | `main.py:129`, `triage.py` | Yes | Yes | PASS/UNVERIFIED | Live Groq unverified. |
| AI summary | MISSING | no summary field | No | No | N/A | |
| Severity/priority | PARTIAL | `urgency_flag`/`human_review_required` | Partial | Partial | PASS | No priority enum/queue. |
| Department recommendations | COMPLETE | concern `suggested_department`/reason | Yes | Yes | PASS | |
| Multi-department routing | COMPLETE | assignments loop + unique constraint | Yes | Yes | PASS | D01+D02 verified. |
| Reference ID generation | COMPLETE | `main.py:131-135` | Yes | Yes | PASS | |
| Student request history/list | COMPLETE | `main.py:163-170`, `StudentPortal.jsx` | Yes | Yes | PASS | |
| Student tracking by ref+ID+email | COMPLETE | `main.py:177-189`, `App.jsx` Track | Yes | Yes | UNVERIFIED | |
| Student notifications list | COMPLETE | `main.py:172-175`, `StudentPortal.jsx` | Yes | Yes | PASS | |
| Notification read/update | MISSING | `read` field exists but no API/UI | No | No | N/A | |
| Student appointment view | COMPLETE | tracking includes appointments; detail shows them | Yes | Yes | PASS (API) | |
| Student appointment booking/manage | MISSING | staff-only creation | No | No | N/A | |
| Staff login/logout | COMPLETE | `main.py:118-128`, `App.jsx` | Yes | Yes | PASS | |
| Staff department scoping | COMPLETE | `owned_assignment`, filtered queries | Yes | Yes | PASS | |
| Staff dashboard stats | COMPLETE | `main.py:195-198`, `App.jsx` | Yes | Yes | UNVERIFIED | |
| Staff analytics | PARTIAL | `main.py:199-203`, `App.jsx` | Yes | Yes | UNVERIFIED | Basic only. |
| Staff assignment list/detail | COMPLETE | `main.py:205-214`, `App.jsx` | Yes | Yes | PASS | |
| Staff status update | COMPLETE | `main.py:215-223`, `App.jsx` | Yes | Yes | PASS | |
| Staff internal/student notes | COMPLETE | `main.py:224-231`, `App.jsx` | Yes | Yes | PASS | Private note isolation verified. |
| Staff appointment scheduling | PARTIAL | `main.py:232-242`, `App.jsx` | Yes | Partial | PASS | No manage/cancel. |
| Staff notifications | BACKEND_ONLY | `main.py:244-247` | Yes | No | UNVERIFIED | No UI consumer. |
| Admin login/logout | COMPLETE | `main.py:108-116`, `AdminPortal.jsx` | Yes | Yes | PASS | |
| Admin overview metrics | COMPLETE | `main.py:251-260`, `AdminPortal.jsx` | Yes | Yes | PASS | |
| Admin analytics (DB-backed) | COMPLETE | `main.py:261-319`, `AdminPortal.jsx` | Yes | Yes | PASS | |
| Admin charts | COMPLETE | `AdminPortal.jsx` SVG/bars from analytics | Yes | Yes | UNVERIFIED | Browser not tested. |
| Admin requests search/filter | PARTIAL | `main.py:321-330`, `AdminPortal.jsx` | Yes | Yes | PASS | No sorting/pagination UI. |
| Admin reassign assignment | COMPLETE | `main.py:357-374`, `AdminPortal.jsx` | Yes | Yes | UNVERIFIED | |
| Admin review queue routing | COMPLETE | `main.py:376-395`, `AdminPortal.jsx` | Yes | Yes | PASS | |
| Admin staff create/list/deactivate | COMPLETE | `main.py:332-350`, `AdminPortal.jsx` | Yes | Yes | PASS | |
| Admin student management | MISSING | no endpoints/UI | No | No | N/A | Count only. |
| Admin department management | MISSING | list/read only | Partial | No | N/A | Seeded departments only. |
| Admin role management | PARTIAL | staff activation only | Partial | Partial | PASS | No granular roles. |
| Role-based access control | COMPLETE | `security.py` role deps + endpoint deps | Yes | N/A | PASS | |
| CORS configured | PARTIAL | `main.py:80` localhost defaults | Yes | N/A | UNVERIFIED | |
| Rate limiting | MISSING | no middleware | No | N/A | N/A | |
| Migrations | MISSING | `create_all` only | No | N/A | N/A | |

## Final Priority List (Actionable)

| Priority | Item | Why it matters | Likely files | What success looks like |
|---|---|---|---|---|
| P1 | Verify live Groq inference | AI is a core product claim; currently unproven live | `backend/app/services/triage.py`, `.env`, `tests/` | Real request returns `analysis_source=="groq"` with valid structured concerns; evidence captured. |
| P1 | Harden secret/session handling | Default secret/localStorage token is risky beyond local demo | `backend/app/security.py`, `frontend/src/services/api.js`, `backend/app/main.py` | Secret required in non-local mode; session expiry/revocation strategy documented/implemented. |
| P1 | Add auth/request rate limiting | Prevents brute force/spam in demos/public exposure | `backend/app/main.py`, backend deps | Login/request endpoints throttled with clear 429 responses. |
| P1 | Introduce migrations | Schema changes will break `create_all`-only deployments | `backend/` + Alembic config | Schema upgrades apply without DB loss. |
| P2 | Implement notification read state | Users cannot manage notification backlog | `backend/app/main.py`, `frontend/src/StudentPortal.jsx`, `App.jsx` | Mark-read endpoint/UI updates `Notification.read` and UI reflects it. |
| P2 | Complete admin case/student management | Admin role is oversight-focused but incomplete | `backend/app/main.py`, `frontend/src/AdminPortal.jsx` | Admin can view student/case details and manage departments/users safely. |
| P2 | Consolidate duplicate request endpoints | Avoids API drift | `backend/app/main.py`, frontend API calls/tests | One canonical request-create endpoint; tests/docs updated. |
| P2 | Add E2E browser tests | Current verification lacks UI interaction coverage | `frontend/`, test setup | Automated browser flow covers student submit, staff update, admin review/routing. |
| P3 | Frontend refactor/lint/typecheck | Maintainability and quality | `frontend/src/*`, package scripts | Components split; lint/typecheck scripts pass. |
| P3 | Accessibility/responsive QA | Hackathon usability and polish | `frontend/src/style.css`, components | Keyboard/mobile/manual audit issues resolved. |

**Audit limitation:** This report is evidence-based on static inspection and safe local command execution. No live browser interaction, no clean-machine install, and no real Groq network inference were performed.
