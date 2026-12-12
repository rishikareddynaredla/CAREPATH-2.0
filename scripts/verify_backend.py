"""Isolated CAREPATH backend smoke test. Run: python scripts/verify_backend.py"""
import os, tempfile, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from datetime import datetime, timedelta, timezone

fd, db_path = tempfile.mkstemp(prefix="carepath-smoke-", suffix=".db")
os.close(fd)
os.environ["DATABASE_URL"] = f"sqlite:///{db_path.replace(os.sep, '/')}"
os.environ["CAREPATH_SECRET"] = "isolated-smoke-test-secret-change-this-value"
os.environ["GROQ_API_KEY"] = ""

from fastapi.testclient import TestClient
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.main import app

try:
    with TestClient(app) as client:
        assert client.get("/api/health").status_code == 200
        unauth = client.post("/api/requests", json={"student_name":"Guest User","student_id":"GUEST01","email":"guest@example.edu","description":"I need help with my studies."})
        assert unauth.status_code == 401

        registered = client.post("/api/auth/student/register", json={"full_name":"Demo Student","student_id":"DEMO2026","email":"demo.student@example.edu","password":"StrongPass123!"})
        assert registered.status_code == 201, registered.text
        student_headers = {"Authorization": f"Bearer {registered.json()['access_token']}"}
        submitted = client.post("/api/student/requests", headers=student_headers, json={"student_name":"Demo Student","student_id":"DEMO2026","email":"demo.student@example.edu","description":"I cannot pay my tuition fees and I am falling behind in my classes.","contact_method":"email"})
        assert submitted.status_code == 201, submitted.text
        reference = submitted.json()["reference"]
        targets = {c["suggested_department"] for c in submitted.json()["analysis"]["concerns"]}
        assert {"D01", "D02"}.issubset(targets), targets
        assert client.get("/api/student/requests", headers=student_headers).status_code == 200

        staff_login = client.post("/api/auth/login", json={"username":"staff01","password":"Carepath@123"})
        assert staff_login.status_code == 200, staff_login.text
        staff_headers = {"Authorization": f"Bearer {staff_login.json()['access_token']}"}
        staff_rows = client.get("/api/staff/assignments", headers=staff_headers).json()
        assignment_id = next(x["id"] for x in staff_rows if x["reference"] == reference)
        assert client.patch(f"/api/staff/assignments/{assignment_id}/status", headers=staff_headers, json={"status":"Under Review","message":"Your case is being reviewed.","visible_to_student":True}).status_code == 200
        assert client.post(f"/api/staff/assignments/{assignment_id}/notes", headers=staff_headers, json={"body":"Private internal note","visibility":"internal"}).status_code == 200
        assert client.post(f"/api/staff/assignments/{assignment_id}/notes", headers=staff_headers, json={"body":"We will contact you shortly.","visibility":"student"}).status_code == 200
        appointment = {"scheduled_at":(datetime.now(timezone.utc)+timedelta(days=2)).isoformat(),"location":"Student support office","message":"Bring student ID"}
        assert client.post(f"/api/staff/assignments/{assignment_id}/appointments", headers=staff_headers, json=appointment).status_code == 200
        tracked = client.get(f"/api/requests/track/{reference}", params={"student_id":"DEMO2026","email":"demo.student@example.edu"})
        assert tracked.status_code == 200
        assert all("Private internal note" not in update["message"] for update in tracked.json()["updates"])

        admin_login = client.post("/api/auth/admin/login", json={"username":"admin","password":"Admin@Carepath2026"})
        assert admin_login.status_code == 200, admin_login.text
        admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}
        for endpoint in ("/api/admin/overview", "/api/admin/requests", "/api/admin/staff", "/api/admin/review-queue"):
            assert client.get(endpoint, headers=admin_headers).status_code == 200, endpoint
        unclear = client.post("/api/student/requests", headers=student_headers, json={"student_name":"Demo Student","student_id":"DEMO2026","email":"demo.student@example.edu","description":"I need some support with a personal matter and I am unsure which office to contact.","contact_method":"email"})
        assert unclear.status_code == 201, unclear.text
        queue = client.get("/api/admin/review-queue", headers=admin_headers)
        assert queue.status_code == 200
        queued = next((item for item in queue.json() if item["reference"] == unclear.json()["reference"]), None)
        if queued:
            routed = client.post(f"/api/admin/requests/{queued['id']}/assign", headers=admin_headers, json={"department_id":"D04","reason":"Administrator assigned for human review."})
            assert routed.status_code == 200, routed.text
        assert client.get("/api/admin/overview", headers=student_headers).status_code == 403
        assert client.get("/api/staff/dashboard", headers=admin_headers).status_code == 403
        created = client.post("/api/admin/staff", headers=admin_headers, json={"username":"smoke-staff","display_name":"Smoke Test Staff","department_id":"D04","password":"StaffStrongPass123!"})
        assert created.status_code == 201, created.text
        print("CAREPATH backend smoke test: PASS")
        print("Student authentication, protected request submission, D01+D02 multi-routing, staff workflow, private-note isolation, appointment, admin dashboard/staff provisioning, and role separation verified.")
finally:
    try: os.remove(db_path)
    except OSError: pass
