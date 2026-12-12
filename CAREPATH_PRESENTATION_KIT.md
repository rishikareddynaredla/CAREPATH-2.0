# CAREPATH — ServiceNow Hackathon Presentation Kit

Structured pitch script, talking points, architecture highlights, and evaluator Q&A. Pair with [CAREPATH_DEMO_GUIDE.md](CAREPATH_DEMO_GUIDE.md).

## 1. Core Product Message

> "CAREPATH does not replace university support staff. It ensures that a student's concern reaches the right people, with transparent reasoning, appropriate prioritization, and a human in control."

## 2. Suggested 4-Minute Presentation Flow

| Time | Focus | What to Show & Say |
|---|---|---|
| 0:00–0:40 | **Landing Page & Problem** | Open `/`. Explain how students face fragmented university offices. Highlight the three separated portals (Student, Department Staff, Administration) and Public Case Tracking. |
| 0:40–1:30 | **Student Portal & Multi-Concern Triage** | Sign in at `/student/login`. Submit Scenario 1 (tuition + rent + coursework). Highlight one parent case reference routing to both Financial Support (`D01`) and Academic Support (`D02`), with explainable reasons, priority badge, and analysis source label (`Groq AI` or `Rules-based fallback`). |
| 1:30–2:20 | **Department Staff Workspace & Privacy** | Sign in at `/staff/login` (`staff01`). Show department-scoped KPIs, Priority Queue, and case detail. Update status, add a private **Internal Staff Note**, post a **Student-Visible Update**, and schedule an appointment. |
| 2:20–2:55 | **Public Tracking & Privacy Verification** | Open `/track` (no auth required) with the reference, student ID, and email. Confirm the student update and appointment appear while the internal staff note stays completely private. |
| 2:55–3:40 | **Administration Oversight & Human Review** | Sign in at `/admin/login`. Show real-time Overview, Review Queue (unclear request Scenario 4 with no guessed department, plus urgent safety escalation Scenario 5), case reassignment confirmation, and live Analytics. |
| 3:40–4:00 | **Reliability & Close** | Summarize graceful fallback when AI is unavailable, deterministic priority floors, and strict role isolation. Close with the core product message. |

## 3. Architecture & Technical Differentiators

- **Three Independent Portals:** Dedicated login screens, sidebar navigation, role guards (`RequireRole`), and conflict-aware session management (`AuthContext` + `carepath_active_session`).
- **One Connected Parent Case:** A single `StudentRequest` spawns department-scoped `Assignment` rows, preserving cross-team context while maintaining strict per-department staff authorization.
- **Explainable & Bounded Triage:** Groq AI output is validated against a strict department allowlist (`D01`–`D08`). Invalid IDs are discarded, safety-related language sets `Urgent` + `human_review_required` deterministically, and unclear requests remain unassigned in the Admin Review Queue rather than guessing.
- **Transparent Fallback:** If `GROQ_API_KEY` is absent or the provider fails, CAREPATH automatically falls back to whole-word deterministic rules and labels the output `Rules-based fallback`.
- **Privacy by Design:** Staff notes carry explicit `internal` vs `student` visibility; student and public tracking endpoints query only `student`-visible notes, status history, and appointments.

## 4. Role Summaries

- **Student (`/student`):** Overview metrics, natural-language concern submission, AI routing breakdown, My Cases, Case Detail timeline, Notifications, and Profile.
- **Department Staff (`/staff`):** Department-scoped Overview, Assigned Cases master-detail workspace, Priority Queue, internal vs student-visible notes, status updates, and Appointment scheduling.
- **Administrator (`/admin`):** Institutional Overview, All Cases register with inspection modal and reassignment, Human Review Queue, Departments & Staff access management, and time-range Analytics.

## 5. Known Prototype Limitations (Be Transparent with Evaluators)

- Local demonstration prototype using SQLite (`backend/carepath.db`); not public-internet hardened.
- No university SSO, email ownership verification, MFA, or password reset.
- Single active role session per browser tab/storage.
- Assistive triage only — not an emergency dispatch service or clinical/medical system.

## 6. Evaluator Q&A Cheat Sheet

**Q: Why not just build a student support chatbot?**
A: A chatbot reply creates no operational accountability. CAREPATH converts unstructured concerns into tracked parent cases, department-scoped assignments, status histories, appointments, and administrator oversight.

**Q: What happens if the LLM hallucinates a department or fails mid-demo?**
A: Every department ID is validated against the active university allowlist (`D01`–`D08`). If Groq is unreachable or returns malformed JSON, CAREPATH automatically switches to the rules-based fallback, labels the analysis source transparently, and flags human review.

**Q: Can an LLM accidentally downgrade an urgent safety issue?**
A: No. Explicit safety terms and `D07 Safety & Grievance` routing apply a deterministic `Urgent` priority floor and mandatory `human_review_required` flag in `finalize_analysis`.

**Q: How do you prevent internal staff notes from leaking to students?**
A: Notes have explicit `visibility` (`internal` or `student`). Public tracking and student endpoints filter strictly on `visibility == "student"`, verified by automated backend and browser regression tests.
