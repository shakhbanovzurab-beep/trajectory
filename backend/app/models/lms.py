"""LMS data model: courses, modules, lessons, steps, enrollments, progress,
submissions, cohorts, certificates, XP/streak stats, event log.

Single-file module by project convention (see models/shop.py).

ondelete policy:
- CASCADE where the child is meaningless without its parent
  (progress / review_comment without its submission).
- SET NULL where the row should survive the parent going away
  (certificate referencing a deleted mentor as author).
"""

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.sql import func

from app.database import Base


class LMSCourse(Base):
    __tablename__ = "lms_courses"

    id = Column(Integer, primary_key=True, autoincrement=True)
    slug = Column(String(80), unique=True, nullable=False, index=True)
    title = Column(String(200), nullable=False)
    subtitle = Column(String(400), nullable=True)
    description = Column(Text, nullable=True)
    cover_url = Column(String, nullable=True)
    tags = Column(JSONB, nullable=False, server_default="[]")
    difficulty = Column(String(20), nullable=False, server_default="intermediate")
    duration_hours = Column(Integer, nullable=False, server_default="20")
    status = Column(String(20), nullable=False, server_default="draft")
    is_pro_only = Column(Boolean, nullable=False, server_default="true")
    sort_order = Column(Integer, nullable=False, server_default="100")
    created_by = Column(String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())
    published_at = Column(DateTime, nullable=True)


class LMSModule(Base):
    __tablename__ = "lms_modules"

    id = Column(Integer, primary_key=True, autoincrement=True)
    course_id = Column(
        Integer, ForeignKey("lms_courses.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    slug = Column(String(80), nullable=False)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    sort_order = Column(Integer, nullable=False, server_default="100")
    created_at = Column(DateTime, server_default=func.now())

    __table_args__ = (UniqueConstraint("course_id", "slug", name="uq_lms_module_slug"),)


class LMSLesson(Base):
    __tablename__ = "lms_lessons"

    id = Column(Integer, primary_key=True, autoincrement=True)
    module_id = Column(
        Integer, ForeignKey("lms_modules.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    slug = Column(String(80), nullable=False)
    title = Column(String(200), nullable=False)
    summary = Column(Text, nullable=True)
    sort_order = Column(Integer, nullable=False, server_default="100")
    created_at = Column(DateTime, server_default=func.now())

    __table_args__ = (UniqueConstraint("module_id", "slug", name="uq_lms_lesson_slug"),)


class LMSStep(Base):
    __tablename__ = "lms_steps"

    id = Column(Integer, primary_key=True, autoincrement=True)
    lesson_id = Column(
        Integer, ForeignKey("lms_lessons.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    slug = Column(String(80), nullable=False)
    title = Column(String(200), nullable=False)
    # video | reading | quiz | code_task | notebook | project | peer_review
    step_type = Column(String(20), nullable=False)
    content = Column(JSONB, nullable=False, server_default="{}")
    sort_order = Column(Integer, nullable=False, server_default="100")
    xp_reward = Column(Integer, nullable=False, server_default="10")
    estimated_minutes = Column(Integer, nullable=False, server_default="10")
    is_graded = Column(Boolean, nullable=False, server_default="false")
    requires_mentor = Column(Boolean, nullable=False, server_default="false")
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    __table_args__ = (UniqueConstraint("lesson_id", "slug", name="uq_lms_step_slug"),)


class LMSCohort(Base):
    __tablename__ = "lms_cohorts"

    id = Column(Integer, primary_key=True, autoincrement=True)
    course_id = Column(
        Integer, ForeignKey("lms_courses.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    slug = Column(String(80), nullable=False)
    name = Column(String(200), nullable=False)
    channel_id = Column(Integer, ForeignKey("channels.id", ondelete="SET NULL"), nullable=True)
    starts_at = Column(DateTime, nullable=True)
    ends_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, server_default=func.now())

    __table_args__ = (UniqueConstraint("course_id", "slug", name="uq_lms_cohort_slug"),)


class LMSEnrollment(Base):
    __tablename__ = "lms_enrollments"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    course_id = Column(
        Integer, ForeignKey("lms_courses.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    cohort_id = Column(Integer, ForeignKey("lms_cohorts.id", ondelete="SET NULL"), nullable=True)
    status = Column(String(20), nullable=False, server_default="active")
    enrolled_at = Column(DateTime, server_default=func.now())
    completed_at = Column(DateTime, nullable=True)

    __table_args__ = (UniqueConstraint("user_id", "course_id", name="uq_lms_enrollment"),)


class LMSProgress(Base):
    __tablename__ = "lms_progress"

    id = Column(Integer, primary_key=True, autoincrement=True)
    enrollment_id = Column(
        Integer, ForeignKey("lms_enrollments.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    step_id = Column(
        Integer, ForeignKey("lms_steps.id", ondelete="CASCADE"), nullable=False,
    )
    state = Column(String(20), nullable=False, server_default="not_started")
    score = Column(Integer, nullable=True)
    attempts = Column(Integer, nullable=False, server_default="0")
    data = Column(JSONB, nullable=False, server_default="{}")
    started_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    __table_args__ = (UniqueConstraint("enrollment_id", "step_id", name="uq_lms_progress"),)


class LMSMentorAssignment(Base):
    __tablename__ = "lms_mentor_assignments"

    id = Column(Integer, primary_key=True, autoincrement=True)
    cohort_id = Column(Integer, ForeignKey("lms_cohorts.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    role = Column(String(20), nullable=False, server_default="primary")
    created_at = Column(DateTime, server_default=func.now())

    __table_args__ = (UniqueConstraint("cohort_id", "user_id", name="uq_lms_mentor_assign"),)


class LMSCourseAuthor(Base):
    __tablename__ = "lms_course_authors"

    id = Column(Integer, primary_key=True, autoincrement=True)
    course_id = Column(Integer, ForeignKey("lms_courses.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    role = Column(String(20), nullable=False, server_default="owner")
    created_at = Column(DateTime, server_default=func.now())

    __table_args__ = (UniqueConstraint("course_id", "user_id", name="uq_lms_course_author"),)


class LMSSubmission(Base):
    __tablename__ = "lms_submissions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    enrollment_id = Column(
        Integer, ForeignKey("lms_enrollments.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    step_id = Column(Integer, ForeignKey("lms_steps.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String(20), nullable=False, server_default="pending")
    content = Column(JSONB, nullable=False, server_default="{}")
    artifact_s3_key = Column(String, nullable=True)
    auto_grade_result = Column(JSONB, nullable=True)
    grader_status = Column(String(20), nullable=False, server_default="none")
    runtime_ms = Column(Integer, nullable=True)
    mentor_id = Column(String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    mentor_feedback = Column(Text, nullable=True)
    sla_deadline = Column(DateTime, nullable=True)
    created_at = Column(DateTime, server_default=func.now(), index=True)
    reviewed_at = Column(DateTime, nullable=True)


class LMSReviewComment(Base):
    __tablename__ = "lms_review_comments"

    id = Column(Integer, primary_key=True, autoincrement=True)
    submission_id = Column(
        Integer, ForeignKey("lms_submissions.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    author_id = Column(String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    parent_id = Column(
        Integer, ForeignKey("lms_review_comments.id", ondelete="CASCADE"), nullable=True,
    )
    file_path = Column(String, nullable=True)
    line_number = Column(Integer, nullable=True)
    cell_index = Column(Integer, nullable=True)
    body = Column(Text, nullable=False)
    resolved_at = Column(DateTime, nullable=True)
    resolved_by = Column(String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, server_default=func.now())


class LMSGraderJob(Base):
    __tablename__ = "lms_grader_jobs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    submission_id = Column(
        Integer, ForeignKey("lms_submissions.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    language = Column(String(20), nullable=False)
    status = Column(String(20), nullable=False, server_default="queued")
    stdout = Column(Text, nullable=True)
    stderr = Column(Text, nullable=True)
    exit_code = Column(Integer, nullable=True)
    runtime_ms = Column(Integer, nullable=True)
    memory_kb = Column(Integer, nullable=True)
    verdict = Column(JSONB, nullable=True)
    queued_at = Column(DateTime, server_default=func.now())
    started_at = Column(DateTime, nullable=True)
    finished_at = Column(DateTime, nullable=True, index=True)


class LMSGitRepo(Base):
    __tablename__ = "lms_git_repos"

    id = Column(Integer, primary_key=True, autoincrement=True)
    enrollment_id = Column(
        Integer, ForeignKey("lms_enrollments.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    step_id = Column(Integer, ForeignKey("lms_steps.id", ondelete="CASCADE"), nullable=False)
    repo_path = Column(String, nullable=False)
    clone_url = Column(String, nullable=False)
    default_branch = Column(String(40), nullable=False, server_default="main")
    created_at = Column(DateTime, server_default=func.now())

    __table_args__ = (UniqueConstraint("enrollment_id", "step_id", name="uq_lms_git_repo"),)


class LMSPeerAssignment(Base):
    __tablename__ = "lms_peer_assignments"

    id = Column(Integer, primary_key=True, autoincrement=True)
    submission_id = Column(
        Integer, ForeignKey("lms_submissions.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    reviewer_id = Column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    status = Column(String(20), nullable=False, server_default="pending")
    rubric_scores = Column(JSONB, nullable=False, server_default="{}")
    overall_score = Column(Integer, nullable=True)
    feedback = Column(Text, nullable=True)
    due_at = Column(DateTime, nullable=True)
    assigned_at = Column(DateTime, server_default=func.now())
    submitted_at = Column(DateTime, nullable=True)

    __table_args__ = (
        UniqueConstraint("submission_id", "reviewer_id", name="uq_lms_peer_assign"),
    )


class LMSPlagiarismMatch(Base):
    __tablename__ = "lms_plagiarism_matches"

    id = Column(Integer, primary_key=True, autoincrement=True)
    step_id = Column(
        Integer, ForeignKey("lms_steps.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    submission_a_id = Column(
        Integer, ForeignKey("lms_submissions.id", ondelete="CASCADE"), nullable=False,
    )
    submission_b_id = Column(
        Integer, ForeignKey("lms_submissions.id", ondelete="CASCADE"), nullable=False,
    )
    similarity = Column(Integer, nullable=False)
    method = Column(String(20), nullable=False, server_default="winnowing")
    reviewed = Column(Boolean, nullable=False, server_default="false")
    created_at = Column(DateTime, server_default=func.now(), index=True)

    __table_args__ = (
        UniqueConstraint(
            "submission_a_id", "submission_b_id", name="uq_lms_plagiarism_pair",
        ),
    )


class LMSStepVersion(Base):
    __tablename__ = "lms_step_versions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    step_id = Column(
        Integer, ForeignKey("lms_steps.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    label = Column(String(80), nullable=False)
    content = Column(JSONB, nullable=False)
    weight = Column(Integer, nullable=False, server_default="100")
    is_control = Column(Boolean, nullable=False, server_default="false")
    is_active = Column(Boolean, nullable=False, server_default="true")
    created_by = Column(String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    archived_at = Column(DateTime, nullable=True)


class LMSStepExposure(Base):
    __tablename__ = "lms_step_exposures"

    id = Column(Integer, primary_key=True, autoincrement=True)
    step_id = Column(
        Integer, ForeignKey("lms_steps.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    version_id = Column(
        Integer, ForeignKey("lms_step_versions.id", ondelete="CASCADE"), nullable=False,
    )
    assigned_at = Column(DateTime, server_default=func.now())

    __table_args__ = (UniqueConstraint("step_id", "user_id", name="uq_lms_step_exposure"),)


class LMSMedia(Base):
    __tablename__ = "lms_media"

    id = Column(Integer, primary_key=True, autoincrement=True)
    course_id = Column(
        Integer, ForeignKey("lms_courses.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    uploaded_by = Column(String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    s3_key = Column(String, nullable=False, unique=True)
    mime_type = Column(String(80), nullable=False)
    byte_size = Column(Integer, nullable=False, server_default="0")
    filename = Column(String(255), nullable=False)
    alt = Column(String(400), nullable=True)
    width = Column(Integer, nullable=True)
    height = Column(Integer, nullable=True)
    created_at = Column(DateTime, server_default=func.now(), index=True)


class LMSCertificate(Base):
    __tablename__ = "lms_certificates"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    course_id = Column(Integer, ForeignKey("lms_courses.id", ondelete="CASCADE"), nullable=False)
    certificate_code = Column(String(32), nullable=False, unique=True)
    pdf_s3_key = Column(String, nullable=True)
    issued_at = Column(DateTime, server_default=func.now())

    __table_args__ = (UniqueConstraint("user_id", "course_id", name="uq_lms_certificate"),)


class LMSUserStats(Base):
    __tablename__ = "lms_user_stats"

    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    total_xp = Column(Integer, nullable=False, server_default="0")
    current_streak_days = Column(Integer, nullable=False, server_default="0")
    longest_streak_days = Column(Integer, nullable=False, server_default="0")
    last_activity_date = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())


class LMSNote(Base):
    __tablename__ = "lms_notes"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    course_id = Column(
        Integer, ForeignKey("lms_courses.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    step_id = Column(Integer, ForeignKey("lms_steps.id", ondelete="CASCADE"), nullable=False)
    text = Column(Text, nullable=False)
    context = Column(Text, nullable=True)
    created_at = Column(DateTime, server_default=func.now(), index=True)


class LMSEvent(Base):
    __tablename__ = "lms_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    event_type = Column(String(50), nullable=False, index=True)
    entity_type = Column(String(30), nullable=True)
    entity_id = Column(Integer, nullable=True)
    meta = Column(JSONB, nullable=False, server_default="{}")
    created_at = Column(DateTime, server_default=func.now(), index=True)
