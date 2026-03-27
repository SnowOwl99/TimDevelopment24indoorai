"""Facilities preventive maintenance models."""

from sqlalchemy import Boolean, CheckConstraint, Column, Date, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.base import Base


class PreventiveSchedule(Base):
    __tablename__ = "PreventiveSchedules"
    __table_args__ = (
        CheckConstraint(
            "[Type] IN ('maintenance','inspection','safety','cleaning','vendor')",
            name="CK_facilities_PreventiveSchedules_Type",
        ),
        CheckConstraint(
            "Frequency IN ('daily','weekly','monthly','quarterly','yearly')",
            name="CK_facilities_PreventiveSchedules_Frequency",
        ),
        CheckConstraint(
            "[Status] IN ('active','paused','archived')",
            name="CK_facilities_PreventiveSchedules_Status",
        ),
        CheckConstraint(
            "[Interval] >= 1 AND [Interval] <= 99",
            name="CK_facilities_PreventiveSchedules_Interval",
        ),
        CheckConstraint(
            "GenerateHorizonMonths >= 1 AND GenerateHorizonMonths <= 60",
            name="CK_facilities_PreventiveSchedules_Horizon",
        ),
        {"schema": "facilities"},
    )

    schedule_id = Column("ScheduleId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    venue_id = Column("VenueId", UNIQUEIDENTIFIER, ForeignKey("um.Venues.VenueId"), nullable=False)
    name = Column("Name", String(200), nullable=False)
    type = Column("Type", String(32), nullable=False)
    area = Column("Area", String(200), nullable=False, server_default="General")
    frequency = Column("Frequency", String(32), nullable=False)
    interval = Column("Interval", Integer, nullable=False, server_default="1")
    recurrence_rule = Column("RecurrenceRule", String(500), nullable=False)
    start_date = Column("StartDate", Date, nullable=False)
    end_date = Column("EndDate", Date, nullable=True)
    generate_horizon_months = Column("GenerateHorizonMonths", Integer, nullable=False, server_default="12")
    status = Column("Status", String(32), nullable=False, server_default="active")
    assigned_to_user_id = Column("AssignedToUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True)
    created_by_user_id = Column("CreatedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=False)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column(
        "UpdatedAt",
        DateTime(timezone=True),
        server_default=func.sysutcdatetime(),
        onupdate=func.sysutcdatetime(),
        nullable=False,
    )

    venue = relationship("Venue")
    assigned_to_user = relationship("User", foreign_keys=[assigned_to_user_id])
    created_by_user = relationship("User", foreign_keys=[created_by_user_id])
    checklist_items = relationship(
        "PreventiveChecklistItem",
        back_populates="schedule",
        cascade="all, delete-orphan",
    )
    instances = relationship(
        "PreventiveInstance",
        back_populates="schedule",
        cascade="all, delete-orphan",
    )


class PreventiveChecklistItem(Base):
    __tablename__ = "PreventiveChecklistItems"
    __table_args__ = ({"schema": "facilities"},)

    checklist_item_id = Column("ChecklistItemId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    schedule_id = Column(
        "ScheduleId",
        UNIQUEIDENTIFIER,
        ForeignKey("facilities.PreventiveSchedules.ScheduleId", ondelete="CASCADE"),
        nullable=False,
    )
    label = Column("Label", String(500), nullable=False)
    is_required = Column("IsRequired", Boolean, nullable=False, server_default="0")
    sort_order = Column("SortOrder", Integer, nullable=False, server_default="0")
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    schedule = relationship("PreventiveSchedule", back_populates="checklist_items")


class PreventiveInstance(Base):
    __tablename__ = "PreventiveInstances"
    __table_args__ = (
        CheckConstraint(
            "[Status] IN ('scheduled','due','overdue','todo','in_progress','under_review','approved','completed')",
            name="CK_facilities_PreventiveInstances_Status",
        ),
        {"schema": "facilities"},
    )

    instance_id = Column("InstanceId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    schedule_id = Column(
        "ScheduleId",
        UNIQUEIDENTIFIER,
        ForeignKey("facilities.PreventiveSchedules.ScheduleId", ondelete="CASCADE"),
        nullable=False,
    )
    due_date = Column("DueDate", Date, nullable=False)
    status = Column("Status", String(32), nullable=False, server_default="scheduled")
    completed_at = Column("CompletedAt", DateTime(timezone=True), nullable=True)
    completed_by_user_id = Column("CompletedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True)
    ticket_id = Column("TicketId", UNIQUEIDENTIFIER, ForeignKey("facilities.Tickets.TicketId"), nullable=True)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column(
        "UpdatedAt",
        DateTime(timezone=True),
        server_default=func.sysutcdatetime(),
        onupdate=func.sysutcdatetime(),
        nullable=False,
    )

    schedule = relationship("PreventiveSchedule", back_populates="instances")
    completed_by_user = relationship("User", foreign_keys=[completed_by_user_id])
    ticket = relationship("Ticket")
    submissions = relationship(
        "PreventiveInstanceSubmission",
        back_populates="instance",
        cascade="all, delete-orphan",
    )


class PreventiveInstanceSubmission(Base):
    __tablename__ = "PreventiveInstanceSubmissions"
    __table_args__ = (
        CheckConstraint(
            "SubmissionStatus IN ('submitted','approved','rejected')",
            name="CK_facilities_PreventiveInstanceSubmissions_Status",
        ),
        CheckConstraint(
            "ReturnToState IS NULL OR ReturnToState IN ('todo','in_progress')",
            name="CK_facilities_PreventiveInstanceSubmissions_ReturnToState",
        ),
        {"schema": "facilities"},
    )

    submission_id = Column("SubmissionId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    instance_id = Column(
        "InstanceId",
        UNIQUEIDENTIFIER,
        ForeignKey("facilities.PreventiveInstances.InstanceId", ondelete="CASCADE"),
        nullable=False,
    )
    submission_status = Column("SubmissionStatus", String(32), nullable=False, server_default="submitted")
    submitted_by_user_id = Column("SubmittedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=False)
    submitted_at = Column("SubmittedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    submit_comment = Column("SubmitComment", String(2000), nullable=True)
    reviewed_by_user_id = Column("ReviewedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True)
    reviewed_at = Column("ReviewedAt", DateTime(timezone=True), nullable=True)
    review_comment = Column("ReviewComment", String(2000), nullable=True)
    return_to_state = Column("ReturnToState", String(32), nullable=True)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    instance = relationship("PreventiveInstance", back_populates="submissions")
    submitted_by_user = relationship("User", foreign_keys=[submitted_by_user_id])
    reviewed_by_user = relationship("User", foreign_keys=[reviewed_by_user_id])
    checklist_entries = relationship(
        "PreventiveInstanceSubmissionItem",
        back_populates="submission",
        cascade="all, delete-orphan",
    )
    attachments = relationship(
        "PreventiveInstanceSubmissionAttachment",
        back_populates="submission",
        cascade="all, delete-orphan",
    )


class PreventiveInstanceSubmissionItem(Base):
    __tablename__ = "PreventiveInstanceSubmissionItems"
    __table_args__ = ({"schema": "facilities"},)

    submission_item_id = Column("SubmissionItemId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    submission_id = Column(
        "SubmissionId",
        UNIQUEIDENTIFIER,
        ForeignKey("facilities.PreventiveInstanceSubmissions.SubmissionId", ondelete="CASCADE"),
        nullable=False,
    )
    checklist_item_id = Column(
        "ChecklistItemId",
        UNIQUEIDENTIFIER,
        ForeignKey("facilities.PreventiveChecklistItems.ChecklistItemId"),
        nullable=True,
    )
    label_snapshot = Column("LabelSnapshot", String(500), nullable=False)
    is_required = Column("IsRequired", Boolean, nullable=False, server_default="0")
    is_checked = Column("IsChecked", Boolean, nullable=False, server_default="0")
    note = Column("Note", String(1000), nullable=True)
    sort_order = Column("SortOrder", Integer, nullable=False, server_default="0")
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    submission = relationship("PreventiveInstanceSubmission", back_populates="checklist_entries")
    checklist_item = relationship("PreventiveChecklistItem")


class PreventiveInstanceSubmissionAttachment(Base):
    __tablename__ = "PreventiveInstanceSubmissionAttachments"
    __table_args__ = ({"schema": "facilities"},)

    attachment_id = Column("AttachmentId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    submission_id = Column(
        "SubmissionId",
        UNIQUEIDENTIFIER,
        ForeignKey("facilities.PreventiveInstanceSubmissions.SubmissionId", ondelete="CASCADE"),
        nullable=False,
    )
    file_name = Column("FileName", String(255), nullable=False)
    content_type = Column("ContentType", String(255), nullable=True)
    file_data_url = Column("FileDataUrl", Text, nullable=False)
    uploaded_by_user_id = Column("UploadedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=False)
    uploaded_at = Column("UploadedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    submission = relationship("PreventiveInstanceSubmission", back_populates="attachments")
    uploaded_by_user = relationship("User", foreign_keys=[uploaded_by_user_id])
