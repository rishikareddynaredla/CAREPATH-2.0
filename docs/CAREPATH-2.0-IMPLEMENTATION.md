# CAREPATH 2.0 — Hackathon build notes

## Delivered experience

| Area | Included in this build |
|---|---|
| Student | Registration/login, personal dashboard, authenticated submissions, request history, tracking timeline, appointment display, in-app notifications |
| Department | Login, department-isolated assignments, status filters, search, request details, status history, internal/student notes, appointment scheduling |
| Administration | Separate login, cross-department metrics, assignment register, search/filter, human-review queue, manual routing, reassignment, staff provisioning and activation control |
| AI | Groq-based multi-intent triage, department allow-list validation, explicit rules fallback, human-review flagging |
| Security | PBKDF2 password hashes, signed expiring role-specific tokens, backend role checks, department scoping, authenticated student request ownership |

## Important design choices

- A student request is the parent case. Each relevant department receives a separate assignment.
- Student account identity is checked server-side when a request is submitted.
- Students cannot call staff or admin APIs with their role token.
- Department staff cannot retrieve assignments outside their own department.
- Internal notes are not returned by student tracking endpoints.
- Unrouted requests are visible in the administrator human-review queue for explicit manual routing.
- AI is assistive only. It cannot diagnose, make eligibility decisions, or replace staff review.

## Authentication boundary

This is real application-level password authentication for a hackathon environment: account records, salted PBKDF2 hashes, role claims, HMAC signature verification, expiration, and server-side authorization. Student self-registration is not proof of university enrollment or email ownership. Institutional SSO, verified invitations, email confirmation, MFA, password recovery, login throttling, and secure HttpOnly cookie sessions remain pre-deployment requirements.

## Test evidence

The isolated `scripts/verify_backend.py` test runs through student registration and protected submission, multi-concern routing to D01/D02, student request listing/tracking, staff status and note operations, private-note isolation, appointment scheduling, administrator APIs and role separation. The source JSX was syntax-transpiled with the installed TypeScript compiler. A full Vite production build could not be executed in the packaging environment because npm dependency installation timed out.

## Interactive analytics and browser session update

- The browser now stores a single active CAREPATH session (`carepath_active_session`) with its role. Signing into Student, Department, or Administration replaces the prior role's browser session. Existing portal tabs listen for same-tab and cross-tab session changes and clear their protected view when another role signs in.
- API requests use only the active session token. Legacy role-specific token keys are cleared when setting or clearing a session.
- `/api/admin/analytics?days=7|30|90|180` returns database-derived daily request counts, assignment status counts, department workload and human-review totals. The administrator dashboard visualizes these with a trend line and workload/status bars.
- `/api/staff/analytics?days=7|14|30|90` returns department-scoped status and category aggregates. The staff workspace displays a workload snapshot.
- Analytics show zero/empty states when the selected period has no records; no demo data is inserted into charts.

Verification in this build: Python compile check and `scripts/verify_backend.py` passed. Frontend production build could not be run in this environment because `npm install` timed out; run `npm install` and `npm run build` locally before the event.
