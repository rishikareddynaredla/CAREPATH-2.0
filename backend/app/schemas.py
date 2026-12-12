from typing import Literal
from pydantic import BaseModel, Field, field_validator


ALLOWED_TIMEFRAMES = {
    "immediately": "Immediately",
    "within 1-2 days": "Within 1–2 days",
    "within 1–2 days": "Within 1–2 days",
    "within a week": "Within a week",
    "no immediate deadline": "No immediate deadline",
}

ALLOWED_SEVERITIES = {
    "severely": "Severely",
    "moderately": "Moderately",
    "slightly": "Slightly",
}

ALLOWED_DEADLINE_RISK = {
    "yes": "Yes",
    "no": "No",
    "not sure": "Not sure",
}


class RequestCreate(BaseModel):
    student_name: str = Field(min_length=2, max_length=120)
    student_id: str = Field(min_length=2, max_length=64)
    email: str = Field(min_length=5, max_length=254)
    description: str = Field(min_length=10, max_length=10000)
    contact_method: str = Field(default="email", pattern="^(email|phone|portal)$")

    # Simple urgency assessment answers (optional for backward compatibility)
    support_timeframe: str | None = None
    impact_severity: str | None = None
    deadline_or_risk: str | None = None

    # Student department selection
    department_selection_mode: Literal["recommend", "selected", "preferred_plus_ai"] = "recommend"
    selected_departments: list[str] = Field(default_factory=list)

    @field_validator("support_timeframe")
    @classmethod
    def validate_timeframe(cls, v: str | None) -> str | None:
        if v is None or not str(v).strip():
            return None
        key = str(v).strip().lower()
        if key not in ALLOWED_TIMEFRAMES:
            raise ValueError("Invalid support timeframe selection")
        return ALLOWED_TIMEFRAMES[key]

    @field_validator("impact_severity")
    @classmethod
    def validate_severity(cls, v: str | None) -> str | None:
        if v is None or not str(v).strip():
            return None
        key = str(v).strip().lower()
        if key not in ALLOWED_SEVERITIES:
            raise ValueError("Invalid impact severity selection")
        return ALLOWED_SEVERITIES[key]

    @field_validator("deadline_or_risk")
    @classmethod
    def validate_deadline_or_risk(cls, v: str | None) -> str | None:
        if v is None or not str(v).strip():
            return None
        key = str(v).strip().lower()
        if key not in ALLOWED_DEADLINE_RISK:
            raise ValueError("Invalid deadline or risk selection")
        return ALLOWED_DEADLINE_RISK[key]

    @field_validator("selected_departments")
    @classmethod
    def normalize_selected_departments(cls, v: list[str]) -> list[str]:
        cleaned: list[str] = []
        seen: set[str] = set()
        for item in v or []:
            code = str(item or "").strip().upper()
            if code and code not in seen:
                seen.add(code)
                cleaned.append(code)
        return cleaned


class AssignmentOut(BaseModel):
    department_id: str
    department_name: str
    category: str
    reason: str
    status: str
    selection_source: str = "ai_recommended"


class RequestOut(BaseModel):
    reference: str
    student_name: str
    description: str
    human_review_required: bool
    analysis_source: str
    assignments: list[AssignmentOut]
    created_at: str
