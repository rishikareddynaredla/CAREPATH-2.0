from contextlib import asynccontextmanager
from datetime import datetime, timezone, timedelta
import hashlib, json, os, secrets
from dotenv import load_dotenv
load_dotenv(os.path.join(os.path.dirname(os.path.dirname(__file__)), ".env"))
from fastapi import FastAPI, Depends, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload
from sqlalchemy.exc import IntegrityError
from sqlalchemy import func, text
from .database import Base, engine, get_db
from .models import Department, StudentRequest, Assignment, Staff, Student, Administrator, StatusHistory, Note, Appointment, Notification
from .schemas import RequestCreate
from .services.triage import analyze_description, finalize_analysis
from .security import (
    issue_token,
    current_staff,
    current_student,
    current_admin,
    hash_password,
    verify_password,
    is_production_environment,
    require_secure_environment_variable,
)

DEPARTMENTS=[("D01","Financial Support"),("D02","Academic Support"),("D03","Counselling & Wellbeing"),("D04","Student Affairs"),("D05","Career & Placement"),("D06","Disability Support"),("D07","Safety & Grievance"),("D08","Accommodation & Student Services")]
STATUSES=["Assigned","Under Review","Awaiting Student Information","Appointment Scheduled","In Progress","Resolved","Closed"]
PRIORITY_RANK={"Urgent":0,"Priority":1,"Routine":2}

def ensure_additive_columns():
    if engine.url.get_backend_name() != "sqlite":
        return
    with engine.begin() as conn:
        req_cols={row[1] for row in conn.execute(text("PRAGMA table_info(requests)")).fetchall()}
        for col, ddl in [
            ("priority", "VARCHAR(20)"),
            ("priority_reason", "TEXT"),
            ("human_review_reason", "TEXT"),
            ("case_summary", "TEXT"),
            ("urgency_answers_json", "TEXT"),
            ("routing_metadata_json", "TEXT"),
        ]:
            if col not in req_cols:
                conn.execute(text(f"ALTER TABLE requests ADD COLUMN {col} {ddl}"))
        asgn_cols={row[1] for row in conn.execute(text("PRAGMA table_info(assignments)")).fetchall()}
        if "selection_source" not in asgn_cols:
            conn.execute(text("ALTER TABLE assignments ADD COLUMN selection_source VARCHAR(32) NOT NULL DEFAULT 'ai_recommended'"))

def sync_bootstrap_accounts(db: Session):
    production_mode = is_production_environment()
    if production_mode:
        demo_staff_password = require_secure_environment_variable(
            "CAREPATH_DEMO_STAFF_PASSWORD", minimum_length=10
        )
        admin_password = require_secure_environment_variable(
            "CAREPATH_ADMIN_PASSWORD", minimum_length=10
        )
    else:
        demo_staff_password = os.getenv("CAREPATH_DEMO_STAFF_PASSWORD", "Carepath@123")
        admin_password = os.getenv("CAREPATH_ADMIN_PASSWORD", "Admin@Carepath2026")

    sync_passwords = os.getenv("CAREPATH_SYNC_BOOTSTRAP_PASSWORDS", "").strip().lower() == "true"

    for did, name in DEPARTMENTS:
        if not db.get(Department, did):
            db.add(Department(id=did, name=name))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()

    # Explicit demo accounts, one per department; change passwords before any shared deployment.
    for did, name in DEPARTMENTS:
        username = f"staff{did[-2:]}"
        existing_staff = db.query(Staff).filter(func.lower(Staff.username) == username.lower()).first()
        if not existing_staff:
            db.add(
                Staff(
                    username=username,
                    password_hash=hash_password(demo_staff_password),
                    display_name=f"{name} Staff",
                    department_id=did,
                )
            )
        elif sync_passwords and not verify_password(demo_staff_password, existing_staff.password_hash):
            existing_staff.password_hash = hash_password(demo_staff_password)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()

    admin_user = (os.getenv("CAREPATH_ADMIN_USERNAME") or "admin").strip() or "admin"
    existing_admin = db.query(Administrator).filter(func.lower(Administrator.username) == admin_user.lower()).first()
    if not existing_admin:
        db.add(
            Administrator(
                username=admin_user,
                display_name=(os.getenv("CAREPATH_ADMIN_NAME") or "CAREPATH Administrator").strip() or "CAREPATH Administrator",
                password_hash=hash_password(admin_password),
            )
        )
    elif sync_passwords and not verify_password(admin_password, existing_admin.password_hash):
        existing_admin.password_hash = hash_password(admin_password)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    ensure_additive_columns()
    with Session(engine) as db:
        sync_bootstrap_accounts(db)
    yield

app=FastAPI(title="CAREPATH API",version="0.3.0",lifespan=lifespan)
cors_origins=[origin.strip().rstrip("/") for origin in os.getenv("CORS_ORIGINS","http://localhost:5173,http://127.0.0.1:5173").split(",") if origin.strip() and origin.strip() != "*"]
app.add_middleware(CORSMiddleware,allow_origins=cors_origins,allow_credentials=True,allow_methods=["*"],allow_headers=["*"])

class LoginIn(BaseModel):
    username:str
    password:str
class StudentRegisterIn(BaseModel):
    full_name:str=Field(min_length=2,max_length=120)
    student_id:str=Field(min_length=3,max_length=64)
    email:str=Field(min_length=5,max_length=254)
    password:str=Field(min_length=10,max_length=128)
class StudentLoginIn(BaseModel):
    identifier:str=Field(min_length=3,max_length=254)
    password:str
class ReassignIn(BaseModel):
    department_id:str
class AdminRouteIn(BaseModel):
    department_id:str
    reason:str=Field(min_length=3,max_length=1000)
class StaffCreateIn(BaseModel):
    username:str=Field(min_length=3,max_length=80)
    display_name:str=Field(min_length=2,max_length=120)
    department_id:str
    password:str=Field(min_length=10,max_length=128)
class AdminLoginIn(BaseModel):
    username:str
    password:str
class StatusIn(BaseModel):
    status:str
    message:str=""
    visible_to_student:bool=True
class NoteIn(BaseModel):
    body:str=Field(min_length=2,max_length=4000)
    visibility:str="internal"
class AppointmentIn(BaseModel):
    scheduled_at:datetime
    location:str=Field(min_length=2,max_length=250)
    message:str=""
class ReadIn(BaseModel):
    email:str

def _safe_json(raw:str|None):
    if not raw:
        return None
    try:
        return json.loads(raw)
    except (TypeError, json.JSONDecodeError):
        return None

def _hydrate_request_data(record:StudentRequest, assignments:list[Assignment]):
    urgency_answers=_safe_json(record.urgency_answers_json)
    routing_meta=_safe_json(record.routing_metadata_json)
    if record.priority:
        priority=record.priority
        priority_reason=record.priority_reason or ""
        case_summary=record.case_summary or ""
        human_review_reason=record.human_review_reason
        if record.human_review_required and not human_review_reason:
            human_review_reason="A staff member should review this request."
        analysis={
            "case_summary":case_summary,
            "concerns":[{"category":a.category,"suggested_department":a.department_id,"department_name":a.department.name if a.department else a.department_id,"reason":a.reason,"routing_explanation":a.reason} for a in assignments],
            "priority":priority,
            "priority_reason":priority_reason,
            "urgency_flag":priority=="Urgent",
            "human_review_required":record.human_review_required,
            "human_review_reason":human_review_reason,
            "analysis_source":record.analysis_source,
        }
    else:
        analysis=finalize_analysis(
            {"concerns":[{"category":a.category,"suggested_department":a.department_id,"reason":a.reason,"routing_explanation":a.reason} for a in assignments],"human_review_required":record.human_review_required},
            record.description,
            record.analysis_source,
            urgency_answers=urgency_answers,
            has_student_selected_departments=bool(routing_meta and routing_meta.get("student_selected_departments")),
        )
        if record.human_review_required and not analysis.get("human_review_reason"):
            analysis["human_review_reason"]="A staff member should review this request."
    if not routing_meta:
        routing_meta={
            "selection_mode":"recommend",
            "student_selected_departments":[],
            "ai_recommended_departments":[
                {"department_id":a.department_id,"department_name":a.department.name if a.department else a.department_id,"category":a.category,"reason":a.reason}
                for a in assignments if getattr(a,"selection_source","ai_recommended") in ("ai_recommended","both")
            ],
        }
    return {
        "analysis":analysis,
        "urgency_answers":urgency_answers,
        "department_selection_mode":routing_meta.get("selection_mode","recommend"),
        "student_selected_departments":routing_meta.get("student_selected_departments",[]),
        "ai_recommended_departments":routing_meta.get("ai_recommended_departments",[]),
    }

@app.get("/api/health")
def health(): return {"status":"ok","service":"CAREPATH API","version":"0.3.0"}
@app.get("/api/departments")
def departments(db:Session=Depends(get_db)):
    return [{"id":d.id,"name":d.name} for d in db.query(Department).filter_by(active=True).order_by(Department.id).all()]

@app.post("/api/auth/student/register", status_code=201)
def student_register(payload:StudentRegisterIn,db:Session=Depends(get_db)):
    email=payload.email.strip().lower(); sid=payload.student_id.strip()
    if "@" not in email: raise HTTPException(400,"Enter a valid university email address")
    if db.query(Student).filter((Student.email==email)|(Student.student_id==sid)).first():
        raise HTTPException(409,"An account already exists for this email or student ID")
    student=Student(full_name=payload.full_name.strip(),student_id=sid,email=email,password_hash=hash_password(payload.password))
    db.add(student); db.commit(); db.refresh(student)
    return {"access_token":issue_token("student",student.id),"token_type":"bearer","student":{"id":student.id,"name":student.full_name,"student_id":student.student_id,"email":student.email}}

@app.post("/api/auth/student/login")
def student_login(payload:StudentLoginIn,db:Session=Depends(get_db)):
    ident=payload.identifier.strip()
    ident_lower=ident.lower()
    student=db.query(Student).filter((func.lower(Student.email)==ident_lower)|(func.lower(Student.student_id)==ident_lower),Student.active==True).first()
    if not student or not verify_password(payload.password,student.password_hash): raise HTTPException(401,"Incorrect student ID/email or password")
    return {"access_token":issue_token("student",student.id),"token_type":"bearer","student":{"id":student.id,"name":student.full_name,"student_id":student.student_id,"email":student.email}}

@app.get("/api/auth/student/me")
def student_me(student:Student=Depends(current_student)):
    return {"id":student.id,"name":student.full_name,"student_id":student.student_id,"email":student.email}

@app.post("/api/auth/admin/login")
def admin_login(payload:AdminLoginIn,db:Session=Depends(get_db)):
    username=payload.username.strip()
    admin=db.query(Administrator).filter(func.lower(Administrator.username)==username.lower(),Administrator.active==True).first()
    if not admin or not verify_password(payload.password,admin.password_hash): raise HTTPException(401,"Incorrect administrator username or password")
    return {"access_token":issue_token("admin",admin.id),"token_type":"bearer","admin":{"id":admin.id,"name":admin.display_name,"username":admin.username}}

@app.get("/api/auth/admin/me")
def admin_me(admin:Administrator=Depends(current_admin)):
    return {"id":admin.id,"name":admin.display_name,"username":admin.username}

@app.post("/api/auth/login")
def login(payload:LoginIn,db:Session=Depends(get_db)):
    username=payload.username.strip()
    staff=db.query(Staff).filter(func.lower(Staff.username)==username.lower(),Staff.active==True).first()
    if not staff or not verify_password(payload.password,staff.password_hash): raise HTTPException(401,"Incorrect username or password")
    department=db.get(Department,staff.department_id)
    return {"access_token":issue_token("staff", staff.id),"token_type":"bearer","staff":{"id":staff.id,"name":staff.display_name,"department_id":staff.department_id,"department_name":department.name if department else dict(DEPARTMENTS).get(staff.department_id)}}
@app.get("/api/auth/me")
def me(staff:Staff=Depends(current_staff),db:Session=Depends(get_db)):
    d=db.get(Department,staff.department_id)
    return {"id":staff.id,"name":staff.display_name,"department_id":staff.department_id,"department_name":d.name}

async def create_request_record(payload:RequestCreate,db:Session):
    active_depts={d.id:d for d in db.query(Department).filter_by(active=True).order_by(Department.id).all()}
    mode=payload.department_selection_mode
    selected_ids=payload.selected_departments
    for did in selected_ids:
        if did not in active_depts:
            raise HTTPException(400,f"Unknown or inactive department: {did}")
    if mode in ("selected","preferred_plus_ai") and not selected_ids:
        raise HTTPException(400,"Please select at least one department or choose department recommendations.")

    has_urgency_input=any(v is not None for v in (payload.support_timeframe,payload.impact_severity,payload.deadline_or_risk))
    urgency_answers=None
    if has_urgency_input:
        urgency_answers={
            "support_timeframe":payload.support_timeframe,
            "impact_severity":payload.impact_severity,
            "deadline_or_risk":payload.deadline_or_risk,
        }

    analysis=await analyze_description(
        payload.description,
        urgency_answers=urgency_answers,
        has_student_selected_departments=bool(selected_ids),
    )

    if mode=="selected" and not analysis["concerns"] and selected_ids and "clarify the concern" in (analysis.get("case_summary") or ""):
        dept_names=", ".join(active_depts[did].name for did in selected_ids[:3])
        analysis["case_summary"]=f"Student submitted a support request directed to {dept_names}."

    ai_concerns=analysis["concerns"]
    ai_by_dept={c["suggested_department"]:c for c in ai_concerns}
    student_selected_meta=[{"department_id":did,"department_name":active_depts[did].name} for did in selected_ids]
    ai_recommended_meta=[
        {
            "department_id":c["suggested_department"],
            "department_name":c["department_name"],
            "category":c["category"],
            "reason":c.get("routing_explanation") or c.get("reason"),
        }
        for c in ai_concerns if c["suggested_department"] in active_depts
    ]

    routing_meta={
        "selection_mode":mode,
        "student_selected_departments":student_selected_meta,
        "ai_recommended_departments":ai_recommended_meta,
    }

    stamp=datetime.now(timezone.utc).strftime("%Y%m%d")
    reference=f"CARE-{stamp}-{secrets.token_hex(3).upper()}"
    while db.query(StudentRequest).filter_by(reference=reference).first():
        reference=f"CARE-{stamp}-{secrets.token_hex(3).upper()}"

    record=StudentRequest(
        reference=reference,
        student_name=payload.student_name.strip(),
        student_id=payload.student_id.strip(),
        email=payload.email.strip().lower(),
        description=payload.description.strip(),
        contact_method=payload.contact_method,
        analysis_source=analysis["analysis_source"],
        human_review_required=analysis["human_review_required"],
        priority=analysis["priority"],
        priority_reason=analysis["priority_reason"],
        human_review_reason=analysis.get("human_review_reason"),
        case_summary=analysis["case_summary"],
        urgency_answers_json=json.dumps(urgency_answers) if urgency_answers else None,
        routing_metadata_json=json.dumps(routing_meta),
    )
    db.add(record); db.flush()

    planned=[]
    seen_depts=set()

    def add_planned(dept_id:str, category:str, reason:str, source:str):
        if dept_id in active_depts and dept_id not in seen_depts:
            seen_depts.add(dept_id)
            planned.append((dept_id,category,reason,source))

    if mode in ("selected","preferred_plus_ai"):
        for did in selected_ids:
            if did in ai_by_dept:
                c=ai_by_dept[did]
                add_planned(did,c["category"],f"Selected by student and matched by CAREPATH triage: {c.get('routing_explanation') or c.get('reason')}","both")
            else:
                add_planned(did,"student_selected",f"Selected directly by student during request submission ({active_depts[did].name}).","student_selected")
        if mode=="preferred_plus_ai":
            for c in ai_concerns:
                add_planned(c["suggested_department"],c["category"],c.get("routing_explanation") or c.get("reason") or "Routed by CAREPATH triage.","ai_recommended")
        else:
            # Mandatory safety routing cannot be bypassed by student preference.
            for c in ai_concerns:
                if c["suggested_department"]=="D07" or c.get("category")=="safety_grievance":
                    add_planned(c["suggested_department"],c["category"],c.get("routing_explanation") or c.get("reason") or "Mandatory safety routing by CAREPATH triage.","ai_recommended")
    else:
        for c in ai_concerns:
            add_planned(c["suggested_department"],c["category"],c.get("routing_explanation") or c.get("reason") or "Routed by CAREPATH triage.","ai_recommended")

    routed=[]
    for did,category,reason,source in planned:
        department=active_depts[did]
        if not db.query(Assignment).filter_by(request_id=record.id,department_id=department.id).first():
            assignment=Assignment(request_id=record.id,department_id=department.id,category=category,reason=reason,selection_source=source)
            db.add(assignment); db.flush()
            db.add(StatusHistory(assignment_id=assignment.id,old_status="Submitted",new_status="Assigned",message=f"Request routed to {department.name}: {assignment.reason}",visible_to_student=True))
            db.add(Notification(request_id=record.id,assignment_id=assignment.id,message=f"Your request was routed to {department.name}."))
            routed.append({"department_id":department.id,"department_name":department.name,"category":category,"reason":assignment.reason,"selection_source":source})

    if not routed:
        db.add(Notification(request_id=record.id,message=analysis.get("human_review_reason") or "Your request was received and is awaiting human review."))
    db.commit()
    return {
        "reference":reference,
        "analysis":analysis,
        "routing":routed,
        "urgency_answers":urgency_answers,
        "department_selection_mode":mode,
        "student_selected_departments":student_selected_meta,
        "ai_recommended_departments":ai_recommended_meta,
        "message":"Request submitted and saved.",
    }

def validate_student_payload(payload:RequestCreate,student:Student):
    if payload.student_id.strip().lower()!=student.student_id.lower() or payload.email.strip().lower()!=student.email.lower() or payload.student_name.strip().lower()!=student.full_name.lower():
        raise HTTPException(403,"Submitted student details must match your signed-in account")

@app.post("/api/requests",status_code=201)
async def create_request(payload:RequestCreate,student:Student=Depends(current_student),db:Session=Depends(get_db)):
    validate_student_payload(payload,student)
    return await create_request_record(payload,db)

@app.post("/api/student/requests",status_code=201)
async def student_create_request(payload:RequestCreate,student:Student=Depends(current_student),db:Session=Depends(get_db)):
    validate_student_payload(payload,student)
    return await create_request_record(payload,db)

@app.get("/api/student/requests")
def student_requests(student:Student=Depends(current_student),db:Session=Depends(get_db)):
    rows=db.query(StudentRequest).filter_by(student_id=student.student_id).order_by(StudentRequest.created_at.desc()).all()
    out=[]
    for r in rows:
        assignments=db.query(Assignment).options(joinedload(Assignment.department)).filter_by(request_id=r.id).all()
        hydrated=_hydrate_request_data(r,assignments)
        analysis=hydrated["analysis"]
        out.append({
            "reference":r.reference,
            "description":r.description,
            "created_at":r.created_at.isoformat(),
            "analysis_source":r.analysis_source,
            "human_review_required":r.human_review_required,
            "case_summary":analysis["case_summary"],
            "priority":analysis["priority"],
            "priority_reason":analysis["priority_reason"],
            "human_review_reason":analysis["human_review_reason"],
            "urgency_answers":hydrated["urgency_answers"],
            "department_selection_mode":hydrated["department_selection_mode"],
            "student_selected_departments":hydrated["student_selected_departments"],
            "ai_recommended_departments":hydrated["ai_recommended_departments"],
            "assignments":[
                {"department_id":a.department_id,"department_name":a.department.name,"category":a.category,"reason":a.reason,"status":a.status,"selection_source":getattr(a,"selection_source","ai_recommended")}
                for a in assignments
            ],
        })
    return out

@app.get("/api/student/notifications")
def student_notifications(student:Student=Depends(current_student),db:Session=Depends(get_db)):
    rows=db.query(Notification).join(StudentRequest).filter(StudentRequest.student_id==student.student_id).order_by(Notification.created_at.desc()).limit(100).all()
    return [{"id":n.id,"message":n.message,"created_at":n.created_at.isoformat(),"read":n.read,"reference":n.request.reference} for n in rows]

@app.get("/api/requests/track/{reference}")
def track_request(reference:str,student_id:str,email:str,db:Session=Depends(get_db)):
    record=db.query(StudentRequest).options(joinedload(StudentRequest.assignments).joinedload(Assignment.department),joinedload(StudentRequest.assignments).joinedload(Assignment.history),joinedload(StudentRequest.assignments).joinedload(Assignment.appointments)).filter_by(reference=reference).first()
    if not record or record.student_id.lower()!=student_id.strip().lower() or record.email.lower()!=email.strip().lower():
        raise HTTPException(404,"Request not found. Check the reference, student ID and email.")
    assignments=[]
    for a in record.assignments:
        assignments.append({"department_id":a.department_id,"department_name":a.department.name,"category":a.category,"reason":a.reason,"status":a.status,"selection_source":getattr(a,"selection_source","ai_recommended"),"history":[{"status":h.new_status,"message":h.message,"created_at":h.created_at.isoformat(),"visible":h.visible_to_student} for h in sorted(a.history,key=lambda x:x.created_at) if h.visible_to_student],"appointments":[{"scheduled_at":x.scheduled_at.isoformat(),"location":x.location,"message":x.message} for x in a.appointments]})
    statuses=[a["status"] for a in assignments]
    overall="Awaiting Human Review" if record.human_review_required and not statuses else ("Resolved" if statuses and all(s in ["Resolved","Closed"] for s in statuses) else ("In Progress" if any(s in ["In Progress","Appointment Scheduled","Under Review"] for s in statuses) else "Received"))
    notes=db.query(Note).join(Assignment).filter(Assignment.request_id==record.id,Note.visibility=="student").order_by(Note.created_at).all()
    notifications=db.query(Notification).filter_by(request_id=record.id).order_by(Notification.created_at.desc()).all()
    hydrated=_hydrate_request_data(record,record.assignments)
    analysis=hydrated["analysis"]
    analysis["human_review_required"]=record.human_review_required
    return {
        "reference":record.reference,
        "student_name":record.student_name,
        "description":record.description,
        "human_review_required":record.human_review_required,
        "analysis_source":record.analysis_source,
        "created_at":record.created_at.isoformat(),
        "overall_status":overall,
        "case_summary":analysis["case_summary"],
        "priority":analysis["priority"],
        "priority_reason":analysis["priority_reason"],
        "human_review_reason":analysis["human_review_reason"],
        "urgency_answers":hydrated["urgency_answers"],
        "department_selection_mode":hydrated["department_selection_mode"],
        "student_selected_departments":hydrated["student_selected_departments"],
        "ai_recommended_departments":hydrated["ai_recommended_departments"],
        "analysis":analysis,
        "assignments":assignments,
        "updates":[{"message":n.body,"created_at":n.created_at.isoformat()} for n in notes],
        "notifications":[{"message":n.message,"created_at":n.created_at.isoformat()} for n in notifications],
    }

def owned_assignment(assignment_id:int,staff:Staff,db:Session):
    a=db.query(Assignment).options(joinedload(Assignment.request),joinedload(Assignment.department),joinedload(Assignment.history),joinedload(Assignment.notes),joinedload(Assignment.appointments)).filter_by(id=assignment_id,department_id=staff.department_id).first()
    if not a: raise HTTPException(404,"Assignment not found")
    return a

@app.get("/api/staff/dashboard")
def dashboard(staff:Staff=Depends(current_staff),db:Session=Depends(get_db)):
    base=db.query(Assignment).filter_by(department_id=staff.department_id)
    return {"department":staff.department.name,"total":base.count(),"new":base.filter(Assignment.status=="Assigned").count(),"under_review":base.filter(Assignment.status=="Under Review").count(),"in_progress":base.filter(Assignment.status.in_(["In Progress","Appointment Scheduled","Awaiting Student Information"])).count(),"resolved":base.filter(Assignment.status.in_(["Resolved","Closed"])).count(),"human_review":db.query(StudentRequest).join(Assignment).filter(Assignment.department_id==staff.department_id,StudentRequest.human_review_required==True).count()}

@app.get("/api/staff/analytics")
def staff_analytics(days:int=Query(default=14,ge=7,le=90),staff:Staff=Depends(current_staff),db:Session=Depends(get_db)):
    since=datetime.now(timezone.utc)-timedelta(days=days)
    rows=db.query(Assignment).join(StudentRequest).filter(Assignment.department_id==staff.department_id,StudentRequest.created_at>=since).all()
    return {"days":days,"total":len(rows),"status":{status:sum(1 for row in rows if row.status==status) for status in STATUSES},"categories":[{"category":category,"count":sum(1 for row in rows if row.category==category)} for category in sorted({row.category for row in rows})]}

@app.get("/api/staff/assignments")
def staff_assignments(status:str|None=None,priority:str|None=None,staff:Staff=Depends(current_staff),db:Session=Depends(get_db)):
    q=db.query(Assignment).options(joinedload(Assignment.request),joinedload(Assignment.department)).filter_by(department_id=staff.department_id)
    if status: q=q.filter_by(status=status)
    rows=q.order_by(Assignment.created_at.asc()).all()
    out=[]
    for a in rows:
        parent_assignments=db.query(Assignment).options(joinedload(Assignment.department)).filter_by(request_id=a.request_id).all()
        hydrated=_hydrate_request_data(a.request,parent_assignments)
        analysis=hydrated["analysis"]
        row={
            "id":a.id,
            "reference":a.request.reference,
            "student_name":a.request.student_name,
            "student_id":a.request.student_id,
            "email":a.request.email,
            "category":a.category,
            "selection_source":getattr(a,"selection_source","ai_recommended"),
            "description":a.request.description,
            "case_summary":analysis["case_summary"],
            "priority":analysis["priority"],
            "priority_reason":analysis["priority_reason"],
            "human_review_reason":analysis["human_review_reason"],
            "urgency_answers":hydrated["urgency_answers"],
            "department_selection_mode":hydrated["department_selection_mode"],
            "student_selected_departments":hydrated["student_selected_departments"],
            "ai_recommended_departments":hydrated["ai_recommended_departments"],
            "status":a.status,
            "department_id":a.department_id,
            "department_name":a.department.name,
            "reason":a.reason,
            "human_review_required":a.request.human_review_required,
            "analysis_source":a.request.analysis_source,
            "created_at":a.request.created_at.isoformat(),
            "_sort_key":(
                PRIORITY_RANK.get(analysis["priority"],2),
                1 if a.status in ("Resolved","Closed") else 0,
                a.created_at.timestamp() if a.created_at else 0.0,
                a.id,
            ),
        }
        if priority and row["priority"].lower()!=priority.lower():
            continue
        out.append(row)
    out.sort(key=lambda item: item["_sort_key"])
    for item in out:
        item.pop("_sort_key", None)
    return out

@app.get("/api/staff/assignments/{assignment_id}")
def assignment_detail(assignment_id:int,staff:Staff=Depends(current_staff),db:Session=Depends(get_db)):
    a=owned_assignment(assignment_id,staff,db)
    parent_assignments=db.query(Assignment).options(joinedload(Assignment.department)).filter_by(request_id=a.request_id).order_by(Assignment.id).all()
    hydrated=_hydrate_request_data(a.request,parent_assignments)
    analysis=hydrated["analysis"]
    analysis["human_review_required"]=a.request.human_review_required
    return {
        "id":a.id,
        "reference":a.request.reference,
        "student_name":a.request.student_name,
        "student_id":a.request.student_id,
        "email":a.request.email,
        "description":a.request.description,
        "category":a.category,
        "reason":a.reason,
        "selection_source":getattr(a,"selection_source","ai_recommended"),
        "status":a.status,
        "human_review_required":a.request.human_review_required,
        "analysis_source":a.request.analysis_source,
        "case_summary":analysis["case_summary"],
        "priority":analysis["priority"],
        "priority_reason":analysis["priority_reason"],
        "human_review_reason":analysis["human_review_reason"],
        "urgency_answers":hydrated["urgency_answers"],
        "department_selection_mode":hydrated["department_selection_mode"],
        "student_selected_departments":hydrated["student_selected_departments"],
        "ai_recommended_departments":hydrated["ai_recommended_departments"],
        "analysis":analysis,
        "related_assignments":[
            {"department_id":x.department_id,"department_name":x.department.name,"category":x.category,"reason":x.reason,"status":x.status,"selection_source":getattr(x,"selection_source","ai_recommended")}
            for x in parent_assignments
        ],
        "history":[{"old_status":h.old_status,"new_status":h.new_status,"message":h.message,"created_at":h.created_at.isoformat()} for h in sorted(a.history,key=lambda x:x.created_at)],
        "notes":[{"id":n.id,"body":n.body,"visibility":n.visibility,"created_at":n.created_at.isoformat()} for n in sorted(a.notes,key=lambda x:x.created_at)],
        "appointments":[{"id":p.id,"scheduled_at":p.scheduled_at.isoformat(),"location":p.location,"message":p.message} for p in a.appointments],
    }

@app.patch("/api/staff/assignments/{assignment_id}/status")
def update_status(assignment_id:int,payload:StatusIn,staff:Staff=Depends(current_staff),db:Session=Depends(get_db)):
    if payload.status not in STATUSES: raise HTTPException(400,"Unsupported status")
    a=owned_assignment(assignment_id,staff,db); old=a.status
    a.status=payload.status
    db.add(StatusHistory(assignment_id=a.id,old_status=old,new_status=payload.status,message=payload.message,visible_to_student=payload.visible_to_student))
    if payload.message and payload.visible_to_student: db.add(Notification(request_id=a.request_id,assignment_id=a.id,message=payload.message))
    db.commit()
    return {"success":True,"status":a.status}

@app.post("/api/staff/assignments/{assignment_id}/notes")
def add_note(assignment_id:int,payload:NoteIn,staff:Staff=Depends(current_staff),db:Session=Depends(get_db)):
    if payload.visibility not in ["internal","student"]: raise HTTPException(400,"Visibility must be internal or student")
    a=owned_assignment(assignment_id,staff,db)
    note=Note(assignment_id=a.id,staff_id=staff.id,body=payload.body,visibility=payload.visibility); db.add(note)
    if payload.visibility=="student": db.add(Notification(request_id=a.request_id,assignment_id=a.id,message=payload.body))
    db.commit()
    return {"success":True,"id":note.id}

@app.post("/api/staff/assignments/{assignment_id}/appointments")
def create_appointment(assignment_id:int,payload:AppointmentIn,staff:Staff=Depends(current_staff),db:Session=Depends(get_db)):
    a=owned_assignment(assignment_id,staff,db)
    scheduled_utc=payload.scheduled_at.astimezone(timezone.utc) if payload.scheduled_at.tzinfo else payload.scheduled_at.replace(tzinfo=timezone.utc)
    if scheduled_utc<datetime.now(timezone.utc): raise HTTPException(400,"Appointment must be in the future")
    item=Appointment(assignment_id=a.id,scheduled_at=scheduled_utc,location=payload.location,message=payload.message)
    old_status=a.status
    a.status="Appointment Scheduled"
    db.add(item); db.add(StatusHistory(assignment_id=a.id,old_status=old_status,new_status=a.status,message="Appointment scheduled",visible_to_student=True))
    db.add(Notification(request_id=a.request_id,assignment_id=a.id,message=f"Appointment scheduled: {payload.scheduled_at.isoformat()} at {payload.location}"))
    db.commit()
    return {"success":True,"id":item.id}

@app.get("/api/staff/notifications")
def staff_notifications(staff:Staff=Depends(current_staff),db:Session=Depends(get_db)):
    rows=db.query(Notification).join(Assignment,Notification.assignment_id==Assignment.id).filter(Assignment.department_id==staff.department_id).order_by(Notification.created_at.desc()).limit(50).all()
    return [{"id":n.id,"message":n.message,"created_at":n.created_at.isoformat(),"read":n.read} for n in rows]


# University administration: cross-department oversight and account management.
@app.get("/api/admin/overview")
def admin_overview(admin:Administrator=Depends(current_admin),db:Session=Depends(get_db)):
    all_requests=db.query(StudentRequest).options(joinedload(StudentRequest.assignments).joinedload(Assignment.department)).all()
    total=len(all_requests)
    priority_counts={"Urgent":0,"Priority":0,"Routine":0}
    for req in all_requests:
        hydrated=_hydrate_request_data(req,req.assignments)
        p=hydrated["analysis"]["priority"]
        priority_counts[p]=priority_counts.get(p,0)+1
    assignments=db.query(Assignment)
    departments=[]
    for d in db.query(Department).filter_by(active=True).order_by(Department.id).all():
        q=assignments.filter(Assignment.department_id==d.id)
        departments.append({"id":d.id,"name":d.name,"total":q.count(),"open":q.filter(Assignment.status.notin_(["Resolved","Closed"])).count(),"resolved":q.filter(Assignment.status.in_(["Resolved","Closed"])).count()})
    return {
        "requests":total,
        "assignments":assignments.count(),
        "open":assignments.filter(Assignment.status.notin_(["Resolved","Closed"])).count(),
        "resolved":assignments.filter(Assignment.status.in_(["Resolved","Closed"])).count(),
        "students":db.query(Student).count(),
        "staff":db.query(Staff).filter_by(active=True).count(),
        "human_review":sum(1 for r in all_requests if r.human_review_required),
        "priority_counts":priority_counts,
        "departments":departments,
    }

@app.get("/api/admin/analytics")
def admin_analytics(days:int=Query(default=30,ge=7,le=180),start_date:str|None=None,end_date:str|None=None,admin:Administrator=Depends(current_admin),db:Session=Depends(get_db)):
    now=datetime.now(timezone.utc)
    custom_range=bool(start_date and end_date)
    if start_date and end_date:
        try:
            since=datetime.strptime(start_date,"%Y-%m-%d").replace(tzinfo=timezone.utc)
            until=datetime.strptime(end_date,"%Y-%m-%d").replace(tzinfo=timezone.utc)+timedelta(days=1)
        except ValueError:
            raise HTTPException(400,"start_date and end_date must use YYYY-MM-DD")
        if until <= since:
            raise HTTPException(400,"end_date must be on or after start_date")
        selected_days=max(1,(until-since).days)
    else:
        since=now-timedelta(days=days)
        until=now
        selected_days=days
    requests=db.query(StudentRequest).options(joinedload(StudentRequest.assignments).joinedload(Assignment.department)).filter(StudentRequest.created_at>=since,StudentRequest.created_at<until).all()
    assignments=db.query(Assignment).join(StudentRequest).filter(StudentRequest.created_at>=since,StudentRequest.created_at<until).all()
    status_counts={s:sum(1 for a in assignments if a.status==s) for s in STATUSES}
    department_rows=[]
    for d in db.query(Department).filter_by(active=True).order_by(Department.id).all():
        items=[a for a in assignments if a.department_id==d.id]
        department_rows.append({"department":d.name,"id":d.id,"total":len(items),"open":sum(a.status not in ["Resolved","Closed"] for a in items),"resolved":sum(a.status in ["Resolved","Closed"] for a in items)})
    trend=[]
    for offset in range(selected_days-1,-1,-1):
        subtract=offset+1 if custom_range else offset
        day=(until-timedelta(days=subtract)).date()
        trend.append({"date":day.isoformat(),"label":day.strftime("%d %b"),"requests":sum(1 for r in requests if r.created_at.date()==day)})
    resolved=[a for a in assignments if a.status in ["Resolved","Closed"]]
    resolution_hours=[(a.updated_at-a.created_at).total_seconds()/3600 for a in resolved if a.updated_at and a.created_at]
    monthly={}
    for request in requests:
        key=request.created_at.strftime("%Y-%m")
        monthly[key]=monthly.get(key,0)+1
    priority_counts={
        "urgent":sum(1 for request in requests if request.human_review_required),
        "standard":sum(1 for request in requests if not request.human_review_required),
    }
    priority_breakdown={"Urgent":0,"Priority":0,"Routine":0}
    for req in requests:
        p=_hydrate_request_data(req,req.assignments)["analysis"]["priority"]
        priority_breakdown[p]=priority_breakdown.get(p,0)+1
    staff_rows=db.query(Staff).filter_by(active=True).all()
    staff_workload=[]
    for staff in staff_rows:
        count=sum(1 for assignment in assignments if assignment.department_id==staff.department_id)
        staff_workload.append({"name":staff.display_name,"department_id":staff.department_id,"count":count})
    return {
        "days":selected_days,
        "total_requests":len(requests),
        "total_assignments":len(assignments),
        "status":status_counts,
        "departments":department_rows,
        "trend":trend,
        "monthly_trend":[{"month":month,"requests":count} for month,count in sorted(monthly.items())],
        "priority":priority_counts,
        "priority_breakdown":priority_breakdown,
        "human_review":sum(1 for r in requests if r.human_review_required),
        "resolved_requests":len(resolved),
        "incoming_resolved":{"incoming":len(requests),"resolved":len(resolved)},
        "resolution_time":{"average_hours":round(sum(resolution_hours)/len(resolution_hours),1) if resolution_hours else 0,"resolved_count":len(resolved)},
        "staff_workload":sorted(staff_workload,key=lambda row:(-row["count"],row["name"]))
    }

@app.get("/api/admin/requests")
def admin_requests(status:str|None=None,department_id:str|None=None,q:str|None=None,admin:Administrator=Depends(current_admin),db:Session=Depends(get_db)):
    query=db.query(Assignment).options(joinedload(Assignment.request),joinedload(Assignment.department))
    if status: query=query.filter(Assignment.status==status)
    if department_id: query=query.filter(Assignment.department_id==department_id)
    if q:
        term=f"%{q.strip()}%"
        query=query.join(StudentRequest).filter((StudentRequest.reference.ilike(term))|(StudentRequest.student_name.ilike(term))|(StudentRequest.student_id.ilike(term)))
    rows=query.order_by(Assignment.created_at.desc()).limit(500).all()
    cache={}
    out=[]
    for a in rows:
        req=a.request
        if req.id not in cache:
            parent=db.query(Assignment).options(joinedload(Assignment.department)).filter_by(request_id=req.id).all()
            cache[req.id]=_hydrate_request_data(req,parent)
        hydrated=cache[req.id]
        analysis=hydrated["analysis"]
        out.append({
            "id":a.id,
            "reference":req.reference,
            "student_name":req.student_name,
            "student_id":req.student_id,
            "department_id":a.department_id,
            "department_name":a.department.name,
            "category":a.category,
            "selection_source":getattr(a,"selection_source","ai_recommended"),
            "status":a.status,
            "priority":analysis["priority"],
            "case_summary":analysis["case_summary"],
            "priority_reason":analysis["priority_reason"],
            "human_review_required":req.human_review_required,
            "human_review_reason":analysis["human_review_reason"],
            "urgency_answers":hydrated["urgency_answers"],
            "department_selection_mode":hydrated["department_selection_mode"],
            "student_selected_departments":hydrated["student_selected_departments"],
            "ai_recommended_departments":hydrated["ai_recommended_departments"],
            "created_at":a.created_at.isoformat(),
        })
    return out

@app.get("/api/admin/staff")
def admin_staff(admin:Administrator=Depends(current_admin),db:Session=Depends(get_db)):
    rows=db.query(Staff).order_by(Staff.department_id,Staff.display_name).all()
    return [{"id":s.id,"username":s.username,"name":s.display_name,"department_id":s.department_id,"department_name":s.department.name,"active":s.active} for s in rows]

@app.post("/api/admin/staff",status_code=201)
def admin_create_staff(payload:StaffCreateIn,admin:Administrator=Depends(current_admin),db:Session=Depends(get_db)):
    if not db.get(Department,payload.department_id): raise HTTPException(400,"Unknown department")
    uname=payload.username.strip()
    if db.query(Staff).filter(func.lower(Staff.username)==uname.lower()).first(): raise HTTPException(409,"Username already exists")
    user=Staff(username=uname,display_name=payload.display_name.strip(),department_id=payload.department_id,password_hash=hash_password(payload.password))
    db.add(user); db.commit(); db.refresh(user)
    return {"id":user.id,"username":user.username,"department_id":user.department_id}

@app.patch("/api/admin/staff/{staff_id}/active")
def admin_set_staff_active(staff_id:int,active:bool,admin:Administrator=Depends(current_admin),db:Session=Depends(get_db)):
    user=db.get(Staff,staff_id)
    if not user: raise HTTPException(404,"Staff account not found")
    user.active=active; db.commit()
    return {"success":True,"active":user.active}

@app.get("/api/admin/departments")
def admin_departments(admin:Administrator=Depends(current_admin),db:Session=Depends(get_db)):
    return [{"id":d.id,"name":d.name,"active":d.active} for d in db.query(Department).order_by(Department.id).all()]


@app.post("/api/admin/assignments/{assignment_id}/reassign")
def admin_reassign_assignment(assignment_id:int,payload:ReassignIn,admin:Administrator=Depends(current_admin),db:Session=Depends(get_db)):
    assignment=db.query(Assignment).options(joinedload(Assignment.request)).filter_by(id=assignment_id).first()
    target=db.get(Department,payload.department_id)
    if not assignment: raise HTTPException(404,"Assignment not found")
    if not target or not target.active: raise HTTPException(400,"Choose an active department")
    if assignment.department_id==target.id: return {"success":True,"department_id":target.id}
    if db.query(Assignment).filter_by(request_id=assignment.request_id,department_id=target.id).first():
        raise HTTPException(409,"This request already has an assignment in that department")
    old_department=assignment.department.name
    old_status=assignment.status
    assignment.department_id=target.id
    assignment.status="Assigned"
    db.add(StatusHistory(assignment_id=assignment.id,old_status=old_status,new_status="Assigned",message=f"Administrator reassigned case from {old_department} to {target.name}",visible_to_student=True))
    db.add(Notification(request_id=assignment.request_id,assignment_id=assignment.id,message=f"Your support request is now being handled by {target.name}."))
    db.commit()
    return {"success":True,"department_id":target.id,"department_name":target.name}


@app.get("/api/admin/review-queue")
def admin_review_queue(admin:Administrator=Depends(current_admin),db:Session=Depends(get_db)):
    rows=db.query(StudentRequest).options(joinedload(StudentRequest.assignments).joinedload(Assignment.department)).filter(StudentRequest.human_review_required==True).order_by(StudentRequest.created_at.desc()).limit(250).all()
    out=[]
    for r in rows:
        assignments=sorted(r.assignments,key=lambda x:x.created_at)
        hydrated=_hydrate_request_data(r,assignments)
        analysis=hydrated["analysis"]
        out.append({
            "id":r.id,
            "reference":r.reference,
            "student_name":r.student_name,
            "student_id":r.student_id,
            "description":r.description,
            "case_summary":analysis["case_summary"],
            "priority":analysis["priority"],
            "priority_reason":analysis["priority_reason"],
            "human_review_required":r.human_review_required,
            "human_review_reason":analysis["human_review_reason"],
            "urgency_answers":hydrated["urgency_answers"],
            "department_selection_mode":hydrated["department_selection_mode"],
            "student_selected_departments":hydrated["student_selected_departments"],
            "ai_recommended_departments":hydrated["ai_recommended_departments"],
            "analysis_source":r.analysis_source,
            "created_at":r.created_at.isoformat(),
            "assignments":[
                {"id":a.id,"department_id":a.department_id,"department_name":a.department.name,"category":a.category,"reason":a.reason,"status":a.status,"selection_source":getattr(a,"selection_source","ai_recommended")}
                for a in assignments
            ],
        })
    return out

@app.post("/api/admin/requests/{request_id}/assign")
def admin_route_unassigned_request(request_id:int,payload:AdminRouteIn,admin:Administrator=Depends(current_admin),db:Session=Depends(get_db)):
    record=db.get(StudentRequest,request_id)
    department=db.get(Department,payload.department_id)
    if not record: raise HTTPException(404,"Request not found")
    if not department or not department.active: raise HTTPException(400,"Choose an active department")
    if db.query(Assignment).filter_by(request_id=record.id,department_id=department.id).first(): raise HTTPException(409,"This department already has an assignment")
    assignment=Assignment(request_id=record.id,department_id=department.id,category="Human review",reason=payload.reason,status="Assigned",selection_source="admin_assigned")
    db.add(assignment); db.flush()
    db.add(StatusHistory(assignment_id=assignment.id,old_status="Awaiting Human Review",new_status="Assigned",message=f"Administrator routed request to {department.name}",visible_to_student=True))
    db.add(Notification(request_id=record.id,assignment_id=assignment.id,message=f"Your request has been assigned to {department.name} for review."))
    db.commit()
    return {"success":True,"assignment_id":assignment.id,"department_name":department.name}
