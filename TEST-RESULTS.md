# CAREPATH Test Results

## Toolchain

- Python: 3.12.10
- Node.js: 24.15.0
- npm: 11.12.1

## Passed

- Backend dependency installation
- Virtual environment import verification
- Frontend dependency installation
- Frontend production build
- Isolated backend smoke test
- Pytest: 3 passed
- Backend health HTTP 200
- Frontend HTTP 200
- CORS preflight
- Live Groq chat completion
- Live multi-department request routing
- Live database-backed analytics
- Chromium landing page load
- Chromium student registration
- Chromium staff login, status updates, internal notes and appointment scheduling
- Chromium administrator login, custom analytics, staff creation/deactivation and reassignment
- Chromium student view of public updates and appointments
- Chromium verification that internal staff notes are hidden from student tracking
- Chromium 390px mobile and 768px tablet layouts with no horizontal overflow
- All eight department staff logins via automated API tests
- Human-review queue routing via automated API test
- Custom analytics date range and chart end-date bounds
- Chromium student request submission

## Live evidence

- Groq analysis source: `groq`
- Groq model: `openai/gpt-oss-20b`
- Live departments for an audit request: D02, D01, D06
- Browser request reference: CARE-20261211-848E59

## Not tested or partial

- Production security controls such as MFA, SSO, password reset and server-side session revocation
- Automated staff workflow in all eight departments through the browser
- Production deployment/MFA/SSO
