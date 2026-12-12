# CAREPATH Development Rules
1. Inspect existing code before changing it.
2. Preserve working features; do not silently remove or downgrade them.
3. Never use hardcoded student requests or fake dashboard metrics.
4. All request and assignment state must persist in SQLite.
5. Validate AI output and department IDs on the backend.
6. Clearly distinguish AI-generated output from deterministic fallback output.
7. Do not expose internal notes to students.
8. Enforce authorization on the backend before deployment.
9. Test the complete student-to-department workflow after each milestone.
10. Never claim an unimplemented feature is complete.
11. Every portal must use its own role-specific authenticated session.
12. Student registration is not institutional enrollment verification; document this limitation.
13. Manual administrator routing must create a persisted assignment, history event and student notification.
14. Keep the smoke test isolated from the user's working SQLite database.
