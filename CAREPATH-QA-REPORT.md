# CAREPATH QA Report

Audit date: 2026-12-11

## Verification summary

| Area | Status | Evidence |
|---|---|---|
| Python dependencies | PASS | Python 3.12.10; virtual environment installed pinned requirements successfully. |
| Node dependencies | PASS | Node v24.15.0; npm 11.12.1; frontend dependencies installed successfully. |
| Backend startup | PASS | Uvicorn started on 127.0.0.1:8000; `/api/health` returned HTTP 200. |
| Frontend startup | PASS | Vite served on 127.0.0.1:5173 and returned HTTP 200. |
| Frontend production build | PASS | `npm run build` completed successfully. |
| CORS | PASS | Preflight returned `access-control-allow-origin` for 127.0.0.1:5173. |
| Backend smoke test | PASS | Isolated TestClient workflow passed. |
| Pytest | PASS | 5 tests passed. |
| Live Groq | PASS | Live `/api/student/requests` returned `analysis_source: groq` using `openai/gpt-oss-20b`; real test departments D02, D01, D06 were returned. |
| Live analytics | PASS | Database-backed response reported real incoming/assignment totals for a live test request. |
| Browser UI | PASS | Chromium tested landing, student registration/submission, staff updates and appointments, admin analytics/staff/reassignment. |
| Mobile/tablet browser matrix | PASS | 390px mobile and 768px tablet layouts loaded without horizontal overflow. |

## Source-code and runtime distinction

Source inspection identified implementation gaps and they were corrected where feasible. Runtime verification is based only on commands and browser activity recorded in this audit. No feature is marked PASS solely from source inspection.

## Security observations

- Bearer tokens expire after eight hours.
- Passwords use salted PBKDF2-HMAC-SHA256.
- Staff, student and administrator dependencies enforce roles.
- Staff assignment queries enforce department ownership.
- Internal notes are excluded from student tracking responses.
- Existing demo credentials and database are development-only and must be changed before shared deployment.

## Remaining limitations

- No server-side token revocation or secure HttpOnly session cookies.
- No university identity-provider/email ownership verification.
- No password reset, MFA or account lockout/rate limiting.
- No formal accessibility audit or mobile browser test matrix.
- The SQLite database is a local prototype and is not a production database.
