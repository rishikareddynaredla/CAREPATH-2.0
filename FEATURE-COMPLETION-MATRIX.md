# CAREPATH Feature Completion Matrix

| Feature | Status | Evidence |
|---|---|---|
| Student registration/login/logout | PASS | Pytest and browser registration completed. |
| Password hashing | PASS | PBKDF2 implementation and login tests passed. |
| Student request submission | PASS | API and browser submission returned references. |
| Multiple concern routing | PASS | Live Groq routed D01/D02/D06 scenarios. |
| Unique request references | PASS | References generated and returned in live submissions. |
| Request tracking/timeline | PASS | Smoke test tracking and browser UI exercised. |
| Student privacy/ownership | PASS | Student matching and role tests passed. |
| Staff authentication | PASS | Demo staff login passed. |
| Eight departments | PASS | Seed data and department endpoints returned configured departments. |
| Staff case updates/appointments | PASS | Smoke test passed status, notes and appointment workflows. |
| Internal note isolation | PASS | Student tracking test confirmed private note exclusion. |
| Department isolation | PASS | Pytest checked cross-department assignment access. |
| Administrator overview | PASS | Live API overview and browser server startup passed. |
| Staff creation/activation | PASS | Smoke test staff creation passed. |
| Reassignment/human review queue | PASS | Smoke test routing and reassignment implementation passed. |
| Live Groq inference | PASS | Real Groq 200 response and D01/D02/D06 routing verified. |
| Rules fallback | PASS | Source implementation and isolated fallback tests passed. |
| Department/priority analytics | PASS | Database-backed analytics API added and live totals verified. |
| Custom analytics date range | PASS | Pytest and Chromium custom 2026-12-01 through 2026-12-11 range passed; chart labels include both bounds. |
| Startup batch script | PASS | Existing script repaired and dependency/server flow verified manually. |
| Diagnostic batch script | PASS | Script exists and reports environment dependencies. |
| Browser desktop testing | PASS | Chromium landing and student portal registration/submission passed. |
| Staff/admin browser workflows | PASS | Chromium exercised staff updates, internal/public notes, appointments, admin analytics, staff creation/deactivation and reassignment. |
| Student-visible updates/privacy | PASS | Chromium confirmed public updates and appointments; internal note was absent. |
| Tablet/mobile testing | PASS | Chromium 390px and 768px layouts loaded without horizontal overflow. |
| Production security deployment | NOT IMPLEMENTED | Prototype limitations are documented. |
