"""Kanban board models (kanban.Boards, kanban.Streams, kanban.Tasks)."""
from sqlalchemy import Column, String, Boolean, DateTime, ForeignKey, Integer, Date, Text, CheckConstraint, UniqueConstraint
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.base import Base


class Board(Base):
    """Board model (kanban.Boards)."""

    __tablename__ = "Boards"
    __table_args__ = {"schema": "kanban"}

    board_id = Column("BoardId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    department_key = Column("DepartmentKey", String(64), nullable=False)
    name = Column("Name", String(200), nullable=False)
    slug = Column("Slug", String(64), nullable=True, unique=True)
    column_ids = Column("ColumnIds", String(4000), nullable=False)  # JSON array
    column_labels = Column("ColumnLabels", String(4000), nullable=True)  # JSON object
    is_active = Column("IsActive", Boolean, nullable=False, server_default="1")
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)

    streams = relationship("Stream", back_populates="board", cascade="all, delete-orphan")
    tasks = relationship("Task", back_populates="board", cascade="all, delete-orphan", foreign_keys="Task.board_id")


class Stream(Base):
    """Stream model (kanban.Streams)."""

    __tablename__ = "Streams"
    __table_args__ = (
        UniqueConstraint("BoardId", "StreamKey", name="UQ_kanban_Streams_BoardId_StreamKey"),
        {"schema": "kanban"},
    )

    stream_id = Column("StreamId", Integer, primary_key=True, autoincrement=True)
    board_id = Column("BoardId", UNIQUEIDENTIFIER, ForeignKey("kanban.Boards.BoardId", ondelete="CASCADE"), nullable=False)
    stream_key = Column("StreamKey", String(64), nullable=False)
    label = Column("Label", String(200), nullable=False)
    sort_order = Column("SortOrder", Integer, nullable=False, server_default="0")
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    board = relationship("Board", back_populates="streams")


class Task(Base):
    """Task model (kanban.Tasks) – tasks, projects, subtasks."""

    __tablename__ = "Tasks"
    __table_args__ = (
        CheckConstraint("TaskType IN ('task','project','subtask')", name="CK_kanban_Tasks_TaskType"),
        CheckConstraint("Priority IN ('low','medium','high')", name="CK_kanban_Tasks_Priority"),
        CheckConstraint("Recurrence IN ('none','daily','weekly','monthly','quarterly','yearly')", name="CK_kanban_Tasks_Recurrence"),
        {"schema": "kanban"},
    )

    task_id = Column("TaskId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    board_id = Column("BoardId", UNIQUEIDENTIFIER, ForeignKey("kanban.Boards.BoardId", ondelete="CASCADE"), nullable=False)
    task_type = Column("TaskType", String(32), nullable=False)
    parent_task_id = Column("ParentTaskId", UNIQUEIDENTIFIER, ForeignKey("kanban.Tasks.TaskId", ondelete="NO ACTION"), nullable=True)
    stream_key = Column("StreamKey", String(64), nullable=False)
    column_id = Column("ColumnId", String(64), nullable=False)
    title = Column("Title", String(500), nullable=False)
    context_subtitle = Column("ContextSubtitle", String(500), nullable=True)
    owner_user_id = Column("OwnerUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True)
    assignee_user_id = Column("AssigneeUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True)
    due_date = Column("DueDate", Date, nullable=True)
    priority = Column("Priority", String(32), nullable=False, server_default="medium")
    blocked = Column("Blocked", Boolean, nullable=False, server_default="0")
    recurrence = Column("Recurrence", String(32), nullable=False, server_default="none")
    recurrence_rule = Column("RecurrenceRule", Text, nullable=True)  # JSON: full rule (frequency, anchor, end_condition, etc.)
    recurrence_series_id = Column("RecurrenceSeriesId", UNIQUEIDENTIFIER, ForeignKey("kanban.Tasks.TaskId", ondelete="NO ACTION"), nullable=True)
    occurrence_date = Column("OccurrenceDate", Date, nullable=True)  # for instance tasks: date of this occurrence
    template_task_id = Column("TemplateTaskId", UNIQUEIDENTIFIER, ForeignKey("kanban.Tasks.TaskId", ondelete="NO ACTION"), nullable=True)
    linked_objects = Column("LinkedObjects", Text, nullable=True)  # JSON array
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)
    batch_id = Column("BatchId", String(64), nullable=True)
    vendor = Column("Vendor", String(200), nullable=True)
    amount = Column("Amount", String(64), nullable=True)
    pay_period = Column("PayPeriod", String(64), nullable=True)

    board = relationship("Board", back_populates="tasks", foreign_keys=[board_id])
    parent_task = relationship("Task", remote_side=[task_id], backref="subtasks", foreign_keys=[parent_task_id])
    recurrence_series = relationship("Task", remote_side=[task_id], foreign_keys=[recurrence_series_id])
    template_task = relationship("Task", remote_side=[task_id], foreign_keys=[template_task_id])
    owner_user = relationship("User", foreign_keys=[owner_user_id])
    assignee_user = relationship("User", foreign_keys=[assignee_user_id])
