"""Pydantic schemas for the side-jobs v2 domain."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


Template = Literal["drawing", "calculation", "fieldwork", "photo_report", "general"]
Mode = Literal["named", "open", "broadcast"]
AssignmentKind = Literal["individual", "group"]
SelectionMode = Literal["first_come", "manual_pick", "contest"]
PaymentRule = Literal["single_winner", "split_top_n", "equal_all_accepted"]


class ToolRequirement(BaseModel):
    tool_slug: str
    min_level: int = Field(ge=1, le=5)
    must: bool = False


class CompensationInfo(BaseModel):
    amount: int | None = None
    currency: str = "RUB"
    note: str | None = None
    late_fee_pct_per_day: float = Field(5.0, ge=0, le=100)
    late_fee_cap_pct: float = Field(30.0, ge=0, le=100)


class SubmissionRequirementsModel(BaseModel):
    min_files: int = Field(0, ge=0, le=20)
    min_photos: int = Field(0, ge=0, le=50)
    require_geo: bool = False
    require_exif: bool = False
    require_summary: bool = False
    allowed_kinds: list[str] = Field(default_factory=list)
    allowed_mime: list[str] = Field(default_factory=list)


class SideJobCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    description: str = Field(min_length=10, max_length=5000)
    template: Template = "general"
    mode: Mode = "named"
    assignment_kind: AssignmentKind = "individual"
    selection_mode: SelectionMode = "first_come"
    payment_rule: PaymentRule = "single_winner"
    winner_count: int = Field(1, ge=1, le=50)
    student_id: str | None = None
    documentation_section: str | None = None
    tool_requirements: list[ToolRequirement] = Field(default_factory=list)
    submission_requirements: SubmissionRequirementsModel | None = None
    deadline: datetime | None = None
    total_budget: Decimal | None = None
    currency: str = Field("RUB", min_length=3, max_length=3)
    compensation: CompensationInfo = Field(default_factory=CompensationInfo)


class SideJobUpdate(BaseModel):
    title: str | None = Field(None, min_length=2, max_length=200)
    description: str | None = Field(None, min_length=10)
    documentation_section: str | None = None
    tool_requirements: list[ToolRequirement] | None = None
    submission_requirements: SubmissionRequirementsModel | None = None
    deadline: datetime | None = None
    total_budget: Decimal | None = None
    compensation: CompensationInfo | None = None


_OVERDUE_STATUSES = {'IN_PROGRESS', 'SUBMITTED', 'REVIEW', 'REVISION', 'MATCHING'}


class SideJobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    employer_id: str
    title: str
    description: str
    template: str
    mode: str
    assignment_kind: str
    selection_mode: str
    payment_rule: str
    winner_count: int
    total_budget: Decimal | None
    currency: str
    documentation_section: str | None
    tool_requirements: list[dict[str, Any]]
    submission_requirements: dict[str, Any]
    deadline: datetime | None
    compensation: dict[str, Any]
    status: str
    risk_score: int
    terms_version: str
    assigned_student_id: str | None
    overdue_at: datetime | None = None
    late_breach_count: int = 0
    student_archived_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    is_overdue: bool = False
    late_fee_pct: float = 0.0
    # Transient: T-Bank PaymentURL returned right after create when funding is due.
    payment_url: str | None = None

    @field_validator('is_overdue', mode='before')
    @classmethod
    def _compute_overdue(cls, v: Any, info) -> bool:
        data = info.data
        status = data.get('status')
        if status not in _OVERDUE_STATUSES:
            return False
        overdue_at = data.get('overdue_at')
        if overdue_at is not None:
            return True
        deadline = data.get('deadline')
        if deadline is None:
            return False
        from datetime import datetime as _dt, timezone as _tz
        ref = deadline if deadline.tzinfo else deadline.replace(tzinfo=_tz.utc)
        return ref < _dt.now(_tz.utc)

    @field_validator('late_fee_pct', mode='before')
    @classmethod
    def _compute_late_fee_pct(cls, v: Any, info) -> float:
        data = info.data
        if not data.get('is_overdue'):
            return 0.0
        from app.services.side_job_late_fee import calc_late_fee_pct
        from types import SimpleNamespace
        snap = SimpleNamespace(
            overdue_at=data.get('overdue_at') or data.get('deadline'),
            compensation=data.get('compensation') or {},
        )
        return calc_late_fee_pct(snap)


class TransitionRequest(BaseModel):
    new_status: str


class AcceptOptions(BaseModel):
    discount_pct: float = Field(0, ge=0, le=100)
    new_deadline: datetime | None = None
    note: str | None = Field(None, max_length=500)


OverdueAction = Literal["accept_with_compensation", "request_revision", "refuse"]


class OverdueActionRequest(BaseModel):
    action: OverdueAction
    custom_discount_pct: float | None = Field(None, ge=0, le=100)
    revision_note: str | None = Field(None, max_length=500)
    new_deadline: datetime | None = None


class InvitationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    side_job_id: str
    student_id: str
    status: str
    invited_at: datetime
    responded_at: datetime | None
    expires_at: datetime | None


class HandshakeSignRequest(BaseModel):
    otp_code: str = Field(pattern=r"^\d{6}$")


class HandshakeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    side_job_id: str
    party: str
    accepted_at: datetime
    ip: str | None
    terms_version: str
    document_hash: str | None = None
    platform_signature: str | None = None
    signer_name: str | None = None
    signer_email: str | None = None

    @field_validator("ip", mode="before")
    @classmethod
    def coerce_ip(cls, v: object) -> str | None:
        return str(v) if v is not None else None


class BulkActionRequest(BaseModel):
    ids: list[str]
    action: str = Field(pattern="^(cancel|publish|delete)$")


class RatingCreate(BaseModel):
    ratee_id: str
    score: int = Field(ge=1, le=5)
    comment: str | None = Field(None, max_length=1000)


class RatingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    side_job_id: str
    rater_id: str
    ratee_id: str
    score: int
    comment: str | None
    created_at: datetime


class ApplicationCreate(BaseModel):
    cover_note: str | None = Field(None, max_length=1000)


class ApplicationReview(BaseModel):
    action: Literal["accept", "reject"]


class ApplicationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    side_job_id: str
    student_id: str
    cover_note: str | None
    status: str
    applied_at: datetime
    reviewed_at: datetime | None


class AssigneeAdd(BaseModel):
    student_id: str
    role: str | None = Field(None, max_length=100)
    share_pct: Decimal | None = Field(None, ge=Decimal("0"), le=Decimal("100"))


class AssigneeUpdate(BaseModel):
    role: str | None = Field(None, max_length=100)
    share_pct: Decimal | None = Field(None, ge=Decimal("0"), le=Decimal("100"))


class AssigneeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    side_job_id: str
    student_id: str
    role: str | None
    share_pct: Decimal | None
    joined_at: datetime
    left_at: datetime | None


class SubmissionAttachmentIn(BaseModel):
    s3_key: str = Field(min_length=1, max_length=500)
    filename: str = Field(min_length=1, max_length=300)
    kind: Literal["drawing", "calculation", "photo", "document", "geo", "other"] = "other"
    mime: str = Field(min_length=1, max_length=120)
    size_bytes: int = Field(ge=0)
    sha256: str | None = Field(None, min_length=64, max_length=64)
    exif: dict[str, Any] | None = None
    geo: dict[str, Any] | None = None


class SubmissionDraft(BaseModel):
    summary: str | None = Field(None, max_length=5000)
    time_spent_minutes: int | None = Field(None, ge=0, le=10_000)
    attachments: list[SubmissionAttachmentIn] = Field(default_factory=list)


class SubmissionFinalize(SubmissionDraft):
    pass


class SubmissionScore(BaseModel):
    score: int = Field(ge=1, le=10)


class SubmissionAward(BaseModel):
    award_amount: Decimal = Field(ge=Decimal("0"))


class SubmissionRevisionRequest(BaseModel):
    note: str = Field(min_length=2, max_length=2000)


class AttachmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    submission_id: int | None
    side_job_id: str
    s3_key: str
    filename: str
    kind: str
    mime: str
    size_bytes: int
    sha256: str | None
    exif: dict[str, Any] | None
    geo: dict[str, Any] | None
    uploaded_by: str
    created_at: datetime
    url: str | None = None


class SubmissionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    side_job_id: str
    student_id: str
    version: int
    summary: str | None
    time_spent_minutes: int | None
    is_final: bool
    submitted_at: datetime | None
    score: int | None
    is_winner: bool
    award_amount: Decimal | None
    awarded_at: datetime | None
    revision_note: str | None
    created_at: datetime


DisputeCategory = Literal["quality", "deadline", "scope", "payment", "behaviour", "other"]
DisputeOutcome = Literal[
    "refund_full", "refund_partial", "pay_in_full", "split", "reassign", "no_action"
]


class DisputeCreate(BaseModel):
    category: DisputeCategory = "other"
    description: str = Field(min_length=10, max_length=3000)
    evidence_attachments: list[int] = Field(default_factory=list, max_length=10)


class DisputeResolve(BaseModel):
    resolution_text: str = Field(min_length=10, max_length=2000)
    resolution_outcome: DisputeOutcome
    refund_amount: Decimal | None = Field(None, ge=Decimal("0"))


class DisputeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    side_job_id: str
    initiator_id: str
    category: str
    description: str
    evidence_attachments: list[int]
    status: str
    assigned_admin_id: str | None
    resolution_outcome: str | None
    resolution_text: str | None
    created_at: datetime
    resolved_at: datetime | None


class WalletOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    user_id: str
    kind: str
    currency: str
    balance: Decimal
    hold_balance: Decimal


class EscrowTransactionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    side_job_id: str
    op_type: str
    amount: Decimal
    currency: str
    from_user_id: str | None
    to_user_id: str | None
    status: str
    t_bank_payment_id: str | None
    created_at: datetime


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: str
    kind: str
    title: str
    body: str | None
    link_url: str | None
    payload: dict[str, Any]
    is_read: bool
    created_at: datetime
    read_at: datetime | None


class SideJobNotifJobCount(BaseModel):
    """Per-job unread breakdown by source tab."""

    total: int = 0
    chat: int = 0
    submissions: int = 0
    other: int = 0


class SideJobNotifSummary(BaseModel):
    total: int
    per_job: dict[str, SideJobNotifJobCount]
    recent: list[NotificationOut]


class AdminForceState(BaseModel):
    new_status: str = Field(min_length=2, max_length=20)
    reason: str | None = Field(None, max_length=1000)


class ReputationOut(BaseModel):
    user_id: str
    avg_score: float | None
    total_ratings: int
    jobs_rated: int
    closed_count: int
    winner_count: int
    winner_rate: float | None
    on_time_rate: float | None
    dispute_lost_rate: float
