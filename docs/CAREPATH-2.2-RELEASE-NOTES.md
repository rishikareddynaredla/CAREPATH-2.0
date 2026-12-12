# CAREPATH 2.2 release notes

## First-run reliability
- Added an explicit Vite React configuration and strict local development ports.
- Added a visible pre-React startup screen and a React render error boundary so a failed UI render is no longer an unexplained blank page.
- Added a Windows first-run launcher that provisions the backend virtual environment, installs backend/frontend dependencies, creates the local `.env` from the example, starts both services and opens the app.
- Added standalone backend/frontend launch scripts and a Windows diagnostics script.
- Rewrote setup documentation with prerequisites, troubleshooting, database backup/reset guidance and verification commands.

## Existing product capabilities retained
- Student registration/login, request submission, tracking, notifications and appointment visibility.
- Staff department-scoped case management, status changes, notes and appointments.
- Administrator cross-department oversight, staff management, human-review routing and analytics.
- API-backed administrator trend/status/department charts and department workload visualisation.
- Shared active browser role session with cross-tab clearing.

## Verification
- `python scripts/verify_backend.py`: PASS (isolated temporary SQLite database).
- Python backend syntax: PASS.
- ZIP integrity: verified before release.
- Frontend production build: NOT VERIFIED in this build environment; npm package installation timed out repeatedly. Run `npm install` then `npm run build` on the target machine before demo day.

This release does not claim production-grade identity assurance or server-side session revocation.
