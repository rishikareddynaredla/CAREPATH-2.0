import os
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


fd, db_path = tempfile.mkstemp(prefix="carepath-pytest-", suffix=".db")
os.close(fd)
os.environ["DATABASE_URL"] = f"sqlite:///{db_path.replace(os.sep, '/')}"
os.environ["CAREPATH_SECRET"] = "pytest-isolated-secret-change-this-value"
os.environ["GROQ_API_KEY"] = ""

import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.main import app
from app.services import triage
from app.security import is_production_environment, require_secure_environment_variable


def test_production_environment_requires_explicit_secure_variables(monkeypatch):
    monkeypatch.setenv("CAREPATH_ENVIRONMENT", "production")
    monkeypatch.delenv("CAREPATH_SECRET", raising=False)
    assert is_production_environment() is True
    with pytest.raises(RuntimeError):
        require_secure_environment_variable("CAREPATH_SECRET", minimum_length=32)

    monkeypatch.setenv("CAREPATH_SECRET", "replace-with-a-long-random-secret")
    with pytest.raises(RuntimeError):
        require_secure_environment_variable("CAREPATH_SECRET", minimum_length=32)

    monkeypatch.setenv("CAREPATH_SECRET", "a" * 32)
    assert len(require_secure_environment_variable("CAREPATH_SECRET", minimum_length=32)) == 32


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as test_client:
        yield test_client
    try:
        os.remove(db_path)
    except OSError:
        pass


def register_student(client):
    response = client.post("/api/auth/student/register", json={
        "full_name": "Test Student",
        "student_id": "TEST2026",
        "email": "test.student@example.edu",
        "password": "StrongPass123!",
    })
    if response.status_code == 409:
        response = client.post("/api/auth/student/login", json={
            "identifier": "TEST2026",
            "password": "StrongPass123!",
        })
    assert response.status_code in (201, 200)
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_health_and_authentication(client):
    assert client.get("/api/health").json()["status"] == "ok"
    assert client.post("/api/requests", json={
        "student_name": "Test Student",
        "student_id": "TEST2026",
        "email": "test.student@example.edu",
        "description": "I need academic and financial support.",
    }).status_code == 401


def test_multi_department_submission_and_ownership(client):
    headers = register_student(client)
    response = client.post("/api/student/requests", headers=headers, json={
        "student_name": "Test Student",
        "student_id": "TEST2026",
        "email": "test.student@example.edu",
        "description": "I cannot pay tuition fees and am falling behind in my classes.",
        "contact_method": "email",
    })
    assert response.status_code == 201
    body = response.json()
    analysis = body["analysis"]
    departments = {item["suggested_department"] for item in analysis["concerns"]}
    assert {"D01", "D02"} <= departments
    assert analysis["case_summary"]
    assert analysis["priority"] in {"Routine","Priority","Urgent"}
    assert analysis["analysis_source"] in {"groq","rule_based_fallback"}
    assert all(item.get("routing_explanation") for item in analysis["concerns"])
    listing = client.get("/api/student/requests", headers=headers)
    assert listing.status_code == 200
    row = next(x for x in listing.json() if x["reference"] == body["reference"])
    assert len(row["assignments"]) >= 2


def test_department_isolation_and_private_notes(client):
    headers = register_student(client)
    submission = client.post("/api/student/requests", headers=headers, json={
        "student_name": "Test Student",
        "student_id": "TEST2026",
        "email": "test.student@example.edu",
        "description": "I need help with course exam dates and coursework.",
        "contact_method": "email",
    })
    reference = submission.json()["reference"]

    staff01 = client.post("/api/auth/login", json={"username": "staff01", "password": "Carepath@123"})
    staff02 = client.post("/api/auth/login", json={"username": "staff02", "password": "Carepath@123"})
    assert staff01.status_code == 200
    assert staff02.status_code == 200

    staff01_headers = {"Authorization": f"Bearer {staff01.json()['access_token']}"}
    staff02_headers = {"Authorization": f"Bearer {staff02.json()['access_token']}"}
    staff01_rows = client.get("/api/staff/assignments", headers=staff01_headers).json()
    academic = next((row for row in staff01_rows if row["reference"] == reference), None)
    if academic is None:
        staff02_rows = client.get("/api/staff/assignments", headers=staff02_headers).json()
        academic = next((row for row in staff02_rows if row["reference"] == reference), None)
    assert academic is not None

    detail_staff = staff02_headers if academic["category"] in ("academic",) else staff01_headers
    wrong_staff = staff01_headers if detail_staff == staff02_headers else staff02_headers
    assert client.get(f"/api/staff/assignments/{academic['id']}", headers=wrong_staff).status_code == 404

    if detail_staff == staff02_headers:
        note = client.post(
            f"/api/staff/assignments/{academic['id']}/notes",
            headers=staff02_headers,
            json={"body": "Internal private note", "visibility": "internal"},
        )
        assert note.status_code == 200
        tracked = client.get(
            f"/api/requests/track/{reference}",
            params={"student_id": "TEST2026", "email": "test.student@example.edu"},
        )
        assert tracked.status_code == 200
        assert all("Internal private note" not in str(item) for item in tracked.json()["updates"])


def test_admin_custom_analytics_and_staff_activation(client):
    login = client.post("/api/auth/admin/login", json={
        "username": "admin",
        "password": "Admin@Carepath2026",
    })
    assert login.status_code == 200
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    analytics = client.get(
        "/api/admin/analytics",
        headers=headers,
        params={"start_date": "2026-12-01", "end_date": "2026-12-11", "days": 30},
    )
    assert analytics.status_code == 200
    body = analytics.json()
    assert "total_requests" in body
    assert "status" in body
    assert "departments" in body
    assert "staff_workload" in body
    assert "incoming_resolved" in body
    assert "resolution_time" in body
    assert body["trend"][0]["date"] == "2026-12-01"
    assert body["trend"][-1]["date"] == "2026-12-11"

    suffix = os.urandom(3).hex()
    created = client.post("/api/admin/staff", headers=headers, json={
        "username": f"pyteststaff{suffix}",
        "display_name": "Pytest Staff",
        "department_id": "D04",
        "password": "StaffStrong123!",
    })
    assert created.status_code == 201
    staff_id = created.json()["id"]
    deactivated = client.patch(
        f"/api/admin/staff/{staff_id}/active",
        headers=headers,
        params={"active": False},
    )
    assert deactivated.status_code == 200
    assert deactivated.json()["active"] is False


def test_all_departments_and_admin_review_routing(client):
    for number in range(1, 9):
        login = client.post("/api/auth/login", json={
            "username": f"staff{number:02d}",
            "password": "Carepath@123",
        })
        assert login.status_code == 200

    headers = register_student(client)
    submitted = client.post("/api/student/requests", headers=headers, json={
        "student_name": "Test Student",
        "student_id": "TEST2026",
        "email": "test.student@example.edu",
        "description": "I have a personal issue but I am not sure which university office can help.",
        "contact_method": "portal",
    })
    assert submitted.status_code == 201
    reference = submitted.json()["reference"]

    admin_login = client.post("/api/auth/admin/login", json={
        "username": "admin",
        "password": "Admin@Carepath2026",
    })
    assert admin_login.status_code == 200
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}
    queue = client.get("/api/admin/review-queue", headers=admin_headers)
    assert queue.status_code == 200
    item = next((row for row in queue.json() if row["reference"] == reference), None)
    assert item is not None

    routed = client.post(
        f"/api/admin/requests/{item['id']}/assign",
        headers=admin_headers,
        json={"department_id": "D04", "reason": "Routed by administrator after unclear concern."},
    )
    assert routed.status_code == 200

def _submit(client, headers, description):
    response = client.post("/api/student/requests", headers=headers, json={
        "student_name": "Test Student",
        "student_id": "TEST2026",
        "email": "test.student@example.edu",
        "description": description,
        "contact_method": "email",
    })
    assert response.status_code == 201, response.text
    return response.json()


def test_priority_classification_rules():
    routine = triage.fallback_analysis("I would like information about career fairs and internship placement.")
    assert routine["priority"] == "Routine"
    assert routine["human_review_required"] is False

    priority = triage.fallback_analysis("I am overwhelmed by exam stress and cannot pay my tuition fees.")
    assert priority["priority"] == "Priority"
    assert priority["urgency_flag"] is False

    # Mixed-case AI categories and a low AI priority must not downgrade a priority concern.
    floored = triage.finalize_analysis(
        {"concerns": [{"category": "Financial", "suggested_department": "D01"}], "priority": "Routine"},
        "I need help with my tuition fees.",
        "groq",
    )
    assert floored["priority"] == "Priority"

    escalated = triage.finalize_analysis(
        {"concerns": [{"category": "Academic", "suggested_department": "D02"}], "priority": "Urgent"},
        "I am struggling with coursework.",
        "groq",
    )
    assert escalated["priority"] == "Urgent"


def test_emotional_language_alone_is_not_urgent():
    analysis = triage.fallback_analysis("I feel sad, lonely, anxious and stressed.")
    assert analysis["priority"] == "Priority"
    assert analysis["urgency_flag"] is False
    assert analysis["priority"] != "Urgent"


def test_explicit_safety_risk_is_urgent_and_reviewed():
    analysis = triage.fallback_analysis("I am being threatened and I want to hurt myself.")
    assert analysis["priority"] == "Urgent"
    assert analysis["urgency_flag"] is True
    assert analysis["human_review_required"] is True
    assert analysis["human_review_reason"]


def test_invalid_ai_department_ids_are_dropped():
    data = {
        "concerns": [
            {"category": "unknown", "suggested_department": "D99", "reason": "invalid"},
            {"category": "financial", "suggested_department": "d01", "reason": "tuition fees", "routing_explanation": "fees"},
            {"category": "duplicate", "suggested_department": "D01", "reason": "duplicate"},
        ],
        "priority": "Routine",
    }
    result = triage.finalize_analysis(data, "I need help with my tuition fees.", "groq")
    assert [item["suggested_department"] for item in result["concerns"]] == ["D01"]
    assert result["analysis_source"] == "groq"


def test_groq_failure_falls_back_with_correct_label(monkeypatch):
    import asyncio

    monkeypatch.setenv("GROQ_API_KEY", "fake-key-for-test")

    class BrokenClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            raise triage.httpx.ConnectError("simulated provider outage")

        async def __aexit__(self, *args):
            return False

    monkeypatch.setattr(triage.httpx, "AsyncClient", BrokenClient)
    result = asyncio.run(triage.analyze_description("I need help paying my tuition fees."))
    assert result["analysis_source"] == "rule_based_fallback"
    assert result["provider_fallback"] is True
    assert result["human_review_required"] is True


def test_staff_priority_filter_and_admin_review_queue(client):
    headers = register_student(client)
    submitted = _submit(client, headers, "I am being threatened and harassed and I do not feel safe.")
    reference = submitted["reference"]
    assert submitted["analysis"]["priority"] == "Urgent"

    staff07 = client.post("/api/auth/login", json={"username": "staff07", "password": "Carepath@123"})
    staff01 = client.post("/api/auth/login", json={"username": "staff01", "password": "Carepath@123"})
    assert staff07.status_code == 200 and staff01.status_code == 200
    staff07_headers = {"Authorization": f"Bearer {staff07.json()['access_token']}"}
    staff01_headers = {"Authorization": f"Bearer {staff01.json()['access_token']}"}

    urgent_rows = client.get("/api/staff/assignments", headers=staff07_headers, params={"priority": "Urgent"}).json()
    row = next((item for item in urgent_rows if item["reference"] == reference), None)
    assert row is not None
    assert row["priority"] == "Urgent"
    assert row["case_summary"]
    routine_rows = client.get("/api/staff/assignments", headers=staff07_headers, params={"priority": "Routine"}).json()
    assert all(item["reference"] != reference for item in routine_rows)

    assert client.get(f"/api/staff/assignments/{row['id']}", headers=staff01_headers).status_code == 404
    assert client.get(f"/api/staff/assignments/{row['id']}", headers=staff07_headers).status_code == 200

    admin_login = client.post("/api/auth/admin/login", json={"username": "admin", "password": "Admin@Carepath2026"})
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}
    queue = client.get("/api/admin/review-queue", headers=admin_headers).json()
    item = next((entry for entry in queue if entry["reference"] == reference), None)
    assert item is not None
    assert item["case_summary"]
    assert item["priority"] == "Urgent"
    assert item["human_review_reason"]
    assert any(entry["department_id"] == "D07" for entry in item["assignments"])


def test_admin_reassignment_preserves_parent_request(client):
    headers = register_student(client)
    submitted = _submit(client, headers, "I cannot pay tuition fees and am falling behind in coursework.")
    reference = submitted["reference"]

    admin_login = client.post("/api/auth/admin/login", json={"username": "admin", "password": "Admin@Carepath2026"})
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}
    rows = client.get("/api/admin/requests", headers=admin_headers, params={"q": reference}).json()
    mine = [item for item in rows if item["reference"] == reference]
    assert len(mine) >= 2
    original_departments = {item["department_id"] for item in mine}
    assert {"D01", "D02"} <= original_departments

    target = next(item for item in mine if item["department_id"] == "D01")
    reassigned = client.post(
        f"/api/admin/assignments/{target['id']}/reassign",
        headers=admin_headers,
        json={"department_id": "D08"},
    )
    assert reassigned.status_code == 200

    after = [item for item in client.get("/api/admin/requests", headers=admin_headers, params={"q": reference}).json() if item["reference"] == reference]
    assert len(after) == len(mine)
    assert {item["department_id"] for item in after} == (original_departments - {"D01"}) | {"D08"}

    tracked = client.get(
        f"/api/requests/track/{reference}",
        params={"student_id": "TEST2026", "email": "test.student@example.edu"},
    )
    assert tracked.status_code == 200
    assert len(tracked.json()["assignments"]) == len(mine)


def test_internal_note_hidden_and_student_update_visible(client):
    headers = register_student(client)
    submitted = _submit(client, headers, "I need help paying my tuition fees.")
    reference = submitted["reference"]

    staff01 = client.post("/api/auth/login", json={"username": "staff01", "password": "Carepath@123"})
    staff_headers = {"Authorization": f"Bearer {staff01.json()['access_token']}"}
    rows = client.get("/api/staff/assignments", headers=staff_headers).json()
    assignment = next(item for item in rows if item["reference"] == reference)

    internal = client.post(
        f"/api/staff/assignments/{assignment['id']}/notes",
        headers=staff_headers,
        json={"body": "INTERNAL-ONLY-XYZ", "visibility": "internal"},
    )
    assert internal.status_code == 200
    visible = client.post(
        f"/api/staff/assignments/{assignment['id']}/notes",
        headers=staff_headers,
        json={"body": "STUDENT-VISIBLE-XYZ", "visibility": "student"},
    )
    assert visible.status_code == 200

    tracked = client.get(
        f"/api/requests/track/{reference}",
        params={"student_id": "TEST2026", "email": "test.student@example.edu"},
    ).json()
    updates = " ".join(item["message"] for item in tracked["updates"])
    assert "INTERNAL-ONLY-XYZ" not in str(tracked)
    assert "STUDENT-VISIBLE-XYZ" in updates


def test_fallback_whole_word_matching_avoids_false_financial_routing():
    result = triage.fallback_analysis("I do not feel safe and I am being threatened on campus.")
    departments = {c["suggested_department"] for c in result["concerns"]}
    assert "D01" not in departments
    assert "D07" in departments
    assert result["priority"] == "Urgent"
    assert result["human_review_required"] is True


def test_fallback_ignores_substrings_from_everyday_words():
    result = triage.fallback_analysis(
        "I feel different from my classmates and my parent is worried. For example, I feel left out."
    )
    departments = {c["suggested_department"] for c in result["concerns"]}
    assert "D01" not in departments
    assert "D02" not in departments
    assert result["clarification_required"] is True


def test_student_login_normalizes_identifier_and_preserves_auth_rules(client):
    reg = client.post("/api/auth/student/register", json={
        "full_name": "Login Case Student",
        "student_id": "AbC123",
        "email": "Case.Student@Example.EDU",
        "password": "StrongPass123!",
    })
    assert reg.status_code == 201

    normal_email = client.post("/api/auth/student/login", json={
        "identifier": "case.student@example.edu",
        "password": "StrongPass123!",
    })
    assert normal_email.status_code == 200

    upper_email = client.post("/api/auth/student/login", json={
        "identifier": "CASE.STUDENT@EXAMPLE.EDU",
        "password": "StrongPass123!",
    })
    assert upper_email.status_code == 200

    mixed_case_id = client.post("/api/auth/student/login", json={
        "identifier": "abc123",
        "password": "StrongPass123!",
    })
    assert mixed_case_id.status_code == 200
    assert mixed_case_id.json()["student"]["student_id"] == "AbC123"

    spaced_id = client.post("/api/auth/student/login", json={
        "identifier": "  AbC123  ",
        "password": "StrongPass123!",
    })
    assert spaced_id.status_code == 200

    wrong_password = client.post("/api/auth/student/login", json={
        "identifier": "abc123",
        "password": "WrongPass123!",
    })
    assert wrong_password.status_code == 401


def test_student_login_rejects_inactive_account(client):
    reg = client.post("/api/auth/student/register", json={
        "full_name": "Inactive Student",
        "student_id": "INACTIVE01",
        "email": "inactive.student@example.edu",
        "password": "StrongPass123!",
    })
    assert reg.status_code in (201, 409)

    from app.database import SessionLocal
    from app.models import Student
    db = SessionLocal()
    try:
        student = db.query(Student).filter(Student.student_id == "INACTIVE01").first()
        assert student is not None
        student.active = False
        db.commit()
    finally:
        db.close()

    res = client.post("/api/auth/student/login", json={
        "identifier": " inactive01 ",
        "password": "StrongPass123!",
    })
    assert res.status_code == 401


def test_urgency_assessment_priority_and_human_review_rules(client):
    headers = register_student(client)

    # 1. Ordinary answers cannot downgrade an explicit safety-related Urgent request
    safety = client.post("/api/student/requests", headers=headers, json={
        "student_name": "Test Student",
        "student_id": "TEST2026",
        "email": "test.student@example.edu",
        "description": "I am being threatened on campus and I do not feel safe.",
        "contact_method": "email",
        "support_timeframe": "No immediate deadline",
        "impact_severity": "Slightly",
        "deadline_or_risk": "No",
    })
    assert safety.status_code == 201
    s_body = safety.json()
    assert s_body["analysis"]["priority"] == "Urgent"
    assert s_body["analysis"]["human_review_required"] is True

    # 2. Severe concern with approaching deadline -> Priority
    severe = client.post("/api/student/requests", headers=headers, json={
        "student_name": "Test Student",
        "student_id": "TEST2026",
        "email": "test.student@example.edu",
        "description": "I need help with my course exam schedule and classes.",
        "contact_method": "email",
        "support_timeframe": "Within 1–2 days",
        "impact_severity": "Severely",
        "deadline_or_risk": "Yes",
    })
    assert severe.status_code == 201
    assert severe.json()["analysis"]["priority"] == "Priority"
    assert "severe impact" in severe.json()["analysis"]["priority_reason"].lower()

    # 3. Ordinary request with no immediate urgency -> Routine
    routine = client.post("/api/student/requests", headers=headers, json={
        "student_name": "Test Student",
        "student_id": "TEST2026",
        "email": "test.student@example.edu",
        "description": "I would like general information about career fairs and CV reviews.",
        "contact_method": "email",
        "support_timeframe": "No immediate deadline",
        "impact_severity": "Slightly",
        "deadline_or_risk": "No",
    })
    assert routine.status_code == 201
    assert routine.json()["analysis"]["priority"] == "Routine"

    # 4. Selecting "Immediately" alone without safety indicators must not become Urgent,
    #    and contradictory answers trigger human review.
    contradictory = client.post("/api/student/requests", headers=headers, json={
        "student_name": "Test Student",
        "student_id": "TEST2026",
        "email": "test.student@example.edu",
        "description": "I would like information about internship workshops.",
        "contact_method": "email",
        "support_timeframe": "Immediately",
        "impact_severity": "Slightly",
        "deadline_or_risk": "No",
    })
    assert contradictory.status_code == 201
    c_body = contradictory.json()
    assert c_body["analysis"]["priority"] == "Priority"
    assert c_body["analysis"]["priority"] != "Urgent"
    assert c_body["analysis"]["human_review_required"] is True

    # 5. "Not sure" triggers human review
    unsure = client.post("/api/student/requests", headers=headers, json={
        "student_name": "Test Student",
        "student_id": "TEST2026",
        "email": "test.student@example.edu",
        "description": "I have a question about career fairs next semester.",
        "contact_method": "email",
        "support_timeframe": "Within a week",
        "impact_severity": "Moderately",
        "deadline_or_risk": "Not sure",
    })
    assert unsure.status_code == 201
    assert unsure.json()["analysis"]["human_review_required"] is True


def test_student_department_selection_and_safety_override(client):
    headers = register_student(client)

    # Selected multiple departments + open to AI recommendations, with duplicate avoidance
    res = client.post("/api/student/requests", headers=headers, json={
        "student_name": "Test Student",
        "student_id": "TEST2026",
        "email": "test.student@example.edu",
        "description": "I cannot pay my tuition fees and need financial guidance.",
        "contact_method": "email",
        "support_timeframe": "Within 1–2 days",
        "impact_severity": "Moderately",
        "deadline_or_risk": "Yes",
        "department_selection_mode": "preferred_plus_ai",
        "selected_departments": ["D01", "D05", "D01"],
    })
    assert res.status_code == 201
    body = res.json()
    routed_depts = [item["department_id"] for item in body["routing"]]
    assert len(routed_depts) == len(set(routed_depts))
    assert {"D01", "D05"} <= set(routed_depts)
    sources = {item["department_id"]: item["selection_source"] for item in body["routing"]}
    assert sources["D01"] == "both"
    assert sources["D05"] == "student_selected"
    assert [d["department_id"] for d in body["student_selected_departments"]] == ["D01", "D05"]
    assert any(d["department_id"] == "D01" for d in body["ai_recommended_departments"])

    # Mandatory safety routing (D07) cannot be overridden when student only selects D05
    safety_override = client.post("/api/student/requests", headers=headers, json={
        "student_name": "Test Student",
        "student_id": "TEST2026",
        "email": "test.student@example.edu",
        "description": "I am being harassed and threatened on campus and do not feel safe.",
        "contact_method": "email",
        "support_timeframe": "No immediate deadline",
        "impact_severity": "Slightly",
        "deadline_or_risk": "No",
        "department_selection_mode": "selected",
        "selected_departments": ["D05"],
    })
    assert safety_override.status_code == 201
    so_body = safety_override.json()
    so_depts = {item["department_id"]: item["selection_source"] for item in so_body["routing"]}
    assert "D05" in so_depts and so_depts["D05"] == "student_selected"
    assert "D07" in so_depts and so_depts["D07"] == "ai_recommended"
    assert so_body["analysis"]["priority"] == "Urgent"

    # Tracking persists urgency answers and department sources
    tracked = client.get(
        f"/api/requests/track/{body['reference']}",
        params={"student_id": "TEST2026", "email": "test.student@example.edu"},
    )
    assert tracked.status_code == 200
    t_body = tracked.json()
    assert t_body["priority"] == "Priority"
    assert t_body["urgency_answers"]["support_timeframe"] == "Within 1–2 days"
    assert len(t_body["student_selected_departments"]) == 2


def test_staff_queue_sorting_and_admin_priority_counts(client):
    headers = register_student(client)

    # Create Routine, Priority, and Urgent requests routed to D08 (and D07 for urgent)
    r_routine = client.post("/api/student/requests", headers=headers, json={
        "student_name": "Test Student",
        "student_id": "TEST2026",
        "email": "test.student@example.edu",
        "description": "General hostel room inquiry for next term.",
        "contact_method": "email",
        "support_timeframe": "No immediate deadline",
        "impact_severity": "Slightly",
        "deadline_or_risk": "No",
        "department_selection_mode": "selected",
        "selected_departments": ["D08"],
    }).json()["reference"]

    r_priority_old = client.post("/api/student/requests", headers=headers, json={
        "student_name": "Test Student",
        "student_id": "TEST2026",
        "email": "test.student@example.edu",
        "description": "Urgent housing and accommodation lease deadline this week.",
        "contact_method": "email",
        "support_timeframe": "Within 1–2 days",
        "impact_severity": "Severely",
        "deadline_or_risk": "Yes",
        "department_selection_mode": "selected",
        "selected_departments": ["D08"],
    }).json()["reference"]

    r_priority_new = client.post("/api/student/requests", headers=headers, json={
        "student_name": "Test Student",
        "student_id": "TEST2026",
        "email": "test.student@example.edu",
        "description": "Need accommodation support within two days.",
        "contact_method": "email",
        "support_timeframe": "Within 1–2 days",
        "impact_severity": "Moderately",
        "deadline_or_risk": "Yes",
        "department_selection_mode": "selected",
        "selected_departments": ["D08"],
    }).json()["reference"]

    r_urgent = client.post("/api/student/requests", headers=headers, json={
        "student_name": "Test Student",
        "student_id": "TEST2026",
        "email": "test.student@example.edu",
        "description": "I am being threatened in my hostel room and am not safe.",
        "contact_method": "email",
        "support_timeframe": "Immediately",
        "impact_severity": "Severely",
        "deadline_or_risk": "Yes",
        "department_selection_mode": "selected",
        "selected_departments": ["D08"],
    }).json()["reference"]

    staff08 = client.post("/api/auth/login", json={"username": "staff08", "password": "Carepath@123"})
    assert staff08.status_code == 200
    s08_headers = {"Authorization": f"Bearer {staff08.json()['access_token']}"}
    queue = client.get("/api/staff/assignments", headers=s08_headers).json()
    refs = [row["reference"] for row in queue]

    # Urgent before Priority, older Priority before newer Priority, Priority before Routine
    assert refs.index(r_urgent) < refs.index(r_priority_old)
    assert refs.index(r_priority_old) < refs.index(r_priority_new)
    assert refs.index(r_priority_new) < refs.index(r_routine)

    # Admin overview counts distinct parent requests without double-counting multi-department assignments
    admin_login = client.post("/api/auth/admin/login", json={"username": "admin", "password": "Admin@Carepath2026"})
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}
    ov = client.get("/api/admin/overview", headers=admin_headers).json()
    pc = ov["priority_counts"]
    assert pc["Urgent"] + pc["Priority"] + pc["Routine"] == ov["requests"]

    # Legacy row backward compatibility: simulate a legacy request with NULL priority & urgency_answers_json
    from app.database import SessionLocal
    from app.models import StudentRequest
    db = SessionLocal()
    try:
        legacy = StudentRequest(
            reference="CARE-LEGACY-0001",
            student_name="Test Student",
            student_id="TEST2026",
            email="test.student@example.edu",
            description="Legacy career inquiry.",
            contact_method="email",
            analysis_source="rule_based_fallback",
            human_review_required=False,
            priority=None,
            urgency_answers_json=None,
            routing_metadata_json=None,
        )
        db.add(legacy)
        db.commit()
    finally:
        db.close()

    tracked_legacy = client.get(
        "/api/requests/track/CARE-LEGACY-0001",
        params={"student_id": "TEST2026", "email": "test.student@example.edu"},
    )
    assert tracked_legacy.status_code == 200
    assert tracked_legacy.json()["urgency_answers"] is None


def test_postgresql_database_url_normalization_and_ddl_compilation():
    from app.database import normalize_database_url, Base
    from sqlalchemy.dialects import postgresql
    from sqlalchemy.schema import CreateTable

    assert normalize_database_url(None).startswith("sqlite:///")
    assert normalize_database_url("").startswith("sqlite:///")
    assert normalize_database_url("postgres://u:p@host:5432/db") == "postgresql+psycopg://u:p@host:5432/db"
    assert normalize_database_url("postgresql://u:p@host:5432/db") == "postgresql+psycopg://u:p@host:5432/db"
    assert normalize_database_url("postgresql+psycopg://u:p@host:5432/db") == "postgresql+psycopg://u:p@host:5432/db"

    # Compile full schema DDL against PostgreSQL dialect and verify all new columns exist
    pg_dialect = postgresql.dialect()
    ddls = {table.name: str(CreateTable(table).compile(dialect=pg_dialect)) for table in Base.metadata.sorted_tables}
    assert "requests" in ddls and "assignments" in ddls
    for col in ("priority", "priority_reason", "human_review_reason", "case_summary", "urgency_answers_json", "routing_metadata_json"):
        assert col in ddls["requests"]
    assert "selection_source" in ddls["assignments"]


def test_bootstrap_credential_sync_and_username_normalization(client, monkeypatch):
    from app.database import SessionLocal
    from app.main import sync_bootstrap_accounts
    from app.models import Administrator, Staff, Student, StudentRequest
    from app.security import verify_password

    headers = register_student(client)
    req_res = client.post("/api/student/requests", headers=headers, json={
        "student_name": "Test Student",
        "student_id": "TEST2026",
        "email": "test.student@example.edu",
        "description": "Tuition support check before bootstrap sync.",
        "contact_method": "email",
    })
    assert req_res.status_code == 201
    existing_ref = req_res.json()["reference"]

    db = SessionLocal()
    try:
        student_before = db.query(Student).filter_by(student_id="TEST2026").first()
        student_hash_before = student_before.password_hash
        req_count_before = db.query(StudentRequest).count()
        staff_count_before = db.query(Staff).count()
        admin_count_before = db.query(Administrator).count()

        # 1. When CAREPATH_SYNC_BOOTSTRAP_PASSWORDS is disabled, changing env vars does NOT alter existing hashes
        monkeypatch.delenv("CAREPATH_SYNC_BOOTSTRAP_PASSWORDS", raising=False)
        monkeypatch.setenv("CAREPATH_ADMIN_PASSWORD", "NewAdminSyncPass!2026")
        monkeypatch.setenv("CAREPATH_DEMO_STAFF_PASSWORD", "NewStaffSyncPass!2026")
        sync_bootstrap_accounts(db)

        assert client.post("/api/auth/admin/login", json={"username": "admin", "password": "NewAdminSyncPass!2026"}).status_code == 401
        assert client.post("/api/auth/login", json={"username": "staff01", "password": "NewStaffSyncPass!2026"}).status_code == 401
        assert client.post("/api/auth/admin/login", json={"username": "admin", "password": "Admin@Carepath2026"}).status_code == 200
        assert client.post("/api/auth/login", json={"username": "staff01", "password": "Carepath@123"}).status_code == 200

        # 2. When CAREPATH_SYNC_BOOTSTRAP_PASSWORDS=TRUE (case-insensitive), existing admin and staff01..staff08 sync
        monkeypatch.setenv("CAREPATH_SYNC_BOOTSTRAP_PASSWORDS", "TRUE")
        monkeypatch.setenv("CAREPATH_ADMIN_USERNAME", "  admin  ")
        sync_bootstrap_accounts(db)

        assert db.query(Administrator).count() == admin_count_before
        assert db.query(Staff).count() == staff_count_before
        assert client.post("/api/auth/admin/login", json={"username": "admin", "password": "Admin@Carepath2026"}).status_code == 401
        assert client.post("/api/auth/login", json={"username": "staff01", "password": "Carepath@123"}).status_code == 401
        assert client.post("/api/auth/admin/login", json={"username": "  ADMIN ", "password": "NewAdminSyncPass!2026"}).status_code == 200
        for num in range(1, 9):
            res = client.post("/api/auth/login", json={"username": f" STAFF{num:02d} ", "password": "NewStaffSyncPass!2026"})
            assert res.status_code == 200

        # 3. Student accounts and requests remain completely untouched
        db.expire_all()
        student_after = db.query(Student).filter_by(student_id="TEST2026").first()
        assert student_after.password_hash == student_hash_before
        assert db.query(StudentRequest).count() == req_count_before
        assert db.query(StudentRequest).filter_by(reference=existing_ref).first() is not None

        # 4. Missing bootstrap accounts are still seeded when sync flag is disabled
        monkeypatch.setenv("CAREPATH_SYNC_BOOTSTRAP_PASSWORDS", "false")
        missing_staff = db.query(Staff).filter_by(username="staff08").first()
        db.delete(missing_staff)
        db.commit()
        sync_bootstrap_accounts(db)
        reseeded = db.query(Staff).filter_by(username="staff08").first()
        assert reseeded is not None
        assert verify_password("NewStaffSyncPass!2026", reseeded.password_hash)

        # Restore defaults inside isolated pytest DB for test independence
        monkeypatch.setenv("CAREPATH_SYNC_BOOTSTRAP_PASSWORDS", "true")
        monkeypatch.setenv("CAREPATH_ADMIN_USERNAME", "admin")
        monkeypatch.setenv("CAREPATH_ADMIN_PASSWORD", "Admin@Carepath2026")
        monkeypatch.setenv("CAREPATH_DEMO_STAFF_PASSWORD", "Carepath@123")
        sync_bootstrap_accounts(db)
    finally:
        db.close()
