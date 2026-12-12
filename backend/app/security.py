"""Signed, expiring bearer sessions for student, staff and administrator roles."""
import base64, hashlib, hmac, json, os, time, secrets
from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session
from .database import get_db
from .models import Staff, Student, Administrator

def is_production_environment() -> bool:
    environment = os.getenv("CAREPATH_ENVIRONMENT", "local").strip().lower()
    return environment in {"production", "prod"} or os.getenv("RENDER", "").strip().lower() == "true"

def require_secure_environment_variable(name: str, minimum_length: int = 1) -> str:
    value = os.getenv(name, "").strip()
    lowered = value.lower()
    insecure_placeholders = {"replace", "replace-me", "changeme", "change-me"}
    if (
        not value
        or len(value) < minimum_length
        or lowered in insecure_placeholders
        or lowered.startswith("replace-with")
    ):
        raise RuntimeError(
            f"{name} must be set to a secure value when running in production"
        )
    return value

if is_production_environment():
    CAREPATH_SECRET = require_secure_environment_variable("CAREPATH_SECRET", minimum_length=32)
    SECRET = CAREPATH_SECRET.encode()
else:
    # Local-only convenience. Production startup rejects this fallback.
    SECRET = os.getenv("CAREPATH_SECRET", "").encode()
    if not SECRET:
        SECRET = hashlib.sha256(b"CAREPATH-LOCAL-ONLY-CHANGE-ME").digest()

def hash_password(value: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", value.encode(), salt.encode(), 310000).hex()
    return f"{salt}${digest}"

def verify_password(value: str, stored: str) -> bool:
    try:
        salt, digest = stored.split("$", 1)
        candidate = hashlib.pbkdf2_hmac("sha256", value.encode(), salt.encode(), 310000).hex()
        return hmac.compare_digest(candidate, digest)
    except Exception:
        return False

def issue_token(role: str, subject_id: int) -> str:
    payload = base64.urlsafe_b64encode(json.dumps({"sub": subject_id, "role": role, "exp": int(time.time()) + 8 * 3600}).encode()).decode().rstrip("=")
    sig = hmac.new(SECRET, payload.encode(), hashlib.sha256).hexdigest()
    return payload + "." + sig

def token_payload(authorization: str) -> dict:
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "Sign-in required")
    try:
        payload, sig = authorization[7:].split(".", 1)
        expected = hmac.new(SECRET, payload.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected): raise ValueError()
        data = json.loads(base64.urlsafe_b64decode(payload + "=" * ((4-len(payload)%4)%4)))
        if data["exp"] < time.time(): raise ValueError()
        return data
    except Exception:
        raise HTTPException(401, "Invalid or expired session")

def current_staff(authorization: str = Header(default=""), db: Session = Depends(get_db)) -> Staff:
    data = token_payload(authorization)
    if data.get("role") != "staff": raise HTTPException(403, "Department staff access required")
    user = db.get(Staff, int(data["sub"]))
    if not user or not user.active: raise HTTPException(401, "Staff account is inactive")
    return user

def current_student(authorization: str = Header(default=""), db: Session = Depends(get_db)) -> Student:
    data = token_payload(authorization)
    if data.get("role") != "student": raise HTTPException(403, "Student account access required")
    user = db.get(Student, int(data["sub"]))
    if not user or not user.active: raise HTTPException(401, "Student account is inactive")
    return user

def current_admin(authorization: str = Header(default=""), db: Session = Depends(get_db)) -> Administrator:
    data = token_payload(authorization)
    if data.get("role") != "admin": raise HTTPException(403, "Administrator access required")
    user = db.get(Administrator, int(data["sub"]))
    if not user or not user.active: raise HTTPException(401, "Administrator account is inactive")
    return user
