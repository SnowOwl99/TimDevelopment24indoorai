"""Kanban board service: boards, streams, tasks CRUD."""
import json
from datetime import date
from typing import List, Optional
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.database import Board, Stream, Task, User
from app.services.kanban.recurrence_instances import get_occurrence_dates_for_range
from app.models.schemas.kanban import (
    BoardResponse,
    StreamResponse,
    StreamCreateRequest,
    TaskResponse,
    TaskCreateRequest,
    TaskUpdateRequest,
)


def _user_display_name(user: Optional[User]) -> Optional[str]:
    if not user:
        return None
    return (user.display_name and user.display_name.strip()) or user.email


def _task_to_response(task: Task) -> TaskResponse:
    owner_name = _user_display_name(task.owner_user) if task.owner_user_id else None
    assignee_name = _user_display_name(task.assignee_user) if task.assignee_user_id else None
    return TaskResponse(
        task_id=task.task_id,
        board_id=task.board_id,
        task_type=task.task_type,
        parent_task_id=task.parent_task_id,
        stream_key=task.stream_key,
        column_id=task.column_id,
        title=task.title,
        context_subtitle=task.context_subtitle,
        owner_user_id=task.owner_user_id,
        assignee_user_id=task.assignee_user_id,
        due_date=task.due_date,
        priority=task.priority,
        blocked=task.blocked,
        recurrence=task.recurrence,
        recurrence_rule=task.recurrence_rule,
        recurrence_series_id=task.recurrence_series_id,
        occurrence_date=task.occurrence_date,
        template_task_id=task.template_task_id,
        linked_objects=task.linked_objects,
        created_at=task.created_at,
        updated_at=task.updated_at,
        batch_id=task.batch_id,
        vendor=task.vendor,
        amount=task.amount,
        pay_period=task.pay_period,
        owner_display_name=owner_name,
        assignee_display_name=assignee_name,
    )


class KanbanService:
    """Service for kanban board, stream, and task operations."""

    @staticmethod
    def get_board_by_slug(db: Session, slug: str) -> Optional[BoardResponse]:
        """Get board by slug (e.g. finance-main)."""
        board = db.query(Board).filter(Board.slug == slug, Board.is_active == True).first()
        if not board:
            return None
        return BoardResponse(
            board_id=board.board_id,
            department_key=board.department_key,
            name=board.name,
            slug=board.slug,
            column_ids=board.column_ids,
            column_labels=board.column_labels,
            is_active=board.is_active,
            created_at=board.created_at,
            updated_at=board.updated_at,
        )

    @staticmethod
    def get_streams(db: Session, board_id: UUID) -> List[StreamResponse]:
        """Get all streams for a board, ordered by sort_order."""
        streams = (
            db.query(Stream)
            .filter(Stream.board_id == board_id)
            .order_by(Stream.sort_order, Stream.stream_key)
            .all()
        )
        return [
            StreamResponse(
                stream_id=s.stream_id,
                board_id=s.board_id,
                stream_key=s.stream_key,
                label=s.label,
                sort_order=s.sort_order,
                created_at=s.created_at,
            )
            for s in streams
        ]

    @staticmethod
    def get_tasks(db: Session, board_id: UUID) -> List[TaskResponse]:
        """Get all tasks for a board (with owner/assignee display names)."""
        tasks = (
            db.query(Task)
            .filter(Task.board_id == board_id)
            .order_by(Task.created_at)
            .all()
        )
        return [_task_to_response(t) for t in tasks]

    @staticmethod
    def create_task(db: Session, board_id: UUID, body: TaskCreateRequest) -> TaskResponse:
        """Create a task (or project/subtask)."""
        linked_json = json.dumps(body.linked_objects) if body.linked_objects else None
        task = Task(
            board_id=board_id,
            task_type=body.task_type,
            parent_task_id=body.parent_task_id,
            stream_key=body.stream_key,
            column_id=body.column_id,
            title=body.title,
            context_subtitle=body.context_subtitle,
            owner_user_id=body.owner_user_id,
            assignee_user_id=body.assignee_user_id,
            due_date=body.due_date,
            priority=body.priority,
            blocked=body.blocked,
            recurrence=body.recurrence,
            recurrence_rule=body.recurrence_rule,
            linked_objects=linked_json,
            batch_id=body.batch_id,
            vendor=body.vendor,
            amount=body.amount,
            pay_period=body.pay_period,
        )
        db.add(task)
        db.commit()
        db.refresh(task)
        return _task_to_response(task)

    @staticmethod
    def get_task(db: Session, task_id: UUID) -> Optional[TaskResponse]:
        """Get a single task by ID."""
        task = db.query(Task).filter(Task.task_id == task_id).first()
        if not task:
            return None
        return _task_to_response(task)

    @staticmethod
    def update_task(db: Session, task_id: UUID, body: TaskUpdateRequest) -> Optional[TaskResponse]:
        """Update a task (partial). If apply_to_all_future=True and task is template, also update future instances."""
        task = db.query(Task).filter(Task.task_id == task_id).first()
        if not task:
            return None
        update_data = body.model_dump(exclude_unset=True)
        apply_to_all_future = update_data.pop("apply_to_all_future", None)
        if "linked_objects" in update_data:
            update_data["linked_objects"] = json.dumps(update_data["linked_objects"]) if update_data["linked_objects"] else None
        for key, value in update_data.items():
            setattr(task, key, value)
        today = date.today()
        if apply_to_all_future and task.recurrence_series_id is None and (task.recurrence or "none").lower() != "none":
            # Never propagate status (column_id) to future instances; each occurrence has its own status.
            instance_fields = {k: v for k, v in update_data.items() if k not in ("recurrence", "recurrence_rule", "column_id")}
            future_instances = (
                db.query(Task)
                .filter(Task.recurrence_series_id == task_id, Task.occurrence_date >= today)
                .all()
            )
            for inst in future_instances:
                for key, value in instance_fields.items():
                    setattr(inst, key, value)
        db.commit()
        db.refresh(task)
        return _task_to_response(task)

    @staticmethod
    def delete_task(
        db: Session,
        task_id: UUID,
        future_only: bool = False,
        current_only: bool = False,
    ) -> bool:
        """Delete a task (and subtasks if project). If template of a recurrence series:
        - future_only=False: delete template and all instances (entire series).
        - future_only=True: delete template and only instances with occurrence_date >= today (past instances kept).
        - current_only=True: delete only current template occurrence, keep all instances.
          (kept instances are detached from the template to satisfy FK constraints)
        For instance tasks, always deletes only that task (and its subtasks if project).
        Must clear TemplateTaskId/RecurrenceSeriesId on any task pointing at the template or its
        subtasks before deleting them, to satisfy FK_kanban_Tasks_TemplateTaskId."""
        task = db.query(Task).filter(Task.task_id == task_id).first()
        if not task:
            return False

        # --- Instance task: delete this instance (and its subtasks if project) only ---
        if task.recurrence_series_id is not None:
            if future_only and task.occurrence_date is not None:
                siblings = (
                    db.query(Task)
                    .filter(
                        Task.recurrence_series_id == task.recurrence_series_id,
                        Task.occurrence_date.isnot(None),
                        Task.occurrence_date >= task.occurrence_date,
                    )
                    .all()
                )
                for sibling in siblings:
                    if sibling.task_type == "project":
                        db.query(Task).filter(Task.parent_task_id == sibling.task_id).delete()
                    db.delete(sibling)
                db.commit()
                return True
            if task.task_type == "project":
                db.query(Task).filter(Task.parent_task_id == task_id).delete()
            db.delete(task)
            db.commit()
            return True

        # --- Template task: get direct subtask ids (referenced by TemplateTaskId on instances) ---
        template_subtask_ids = [
            t.task_id for t in db.query(Task).filter(Task.parent_task_id == task_id).all()
        ]
        ids_to_clear = [task_id] + template_subtask_ids

        today = date.today()
        instances = db.query(Task).filter(Task.recurrence_series_id == task_id).all()
        kept_instances = []
        if current_only:
            kept_instances = instances
            instances = []
        elif future_only:
            kept_instances = [i for i in instances if i.occurrence_date is None or i.occurrence_date < today]
            instances = [i for i in instances if i.occurrence_date is not None and i.occurrence_date >= today]

        # Detach kept instances and clear TemplateTaskId on any task pointing at template or its subtasks
        for kept in kept_instances:
            kept.recurrence_series_id = None
            kept.template_task_id = None
        # Also clear template_task_id on any other task (e.g. instance subtasks) referencing template/subtasks
        db.query(Task).filter(Task.template_task_id.in_(ids_to_clear)).update(
            {Task.template_task_id: None}, synchronize_session=False
        )
        db.flush()

        for inst in instances:
            if inst.task_type == "project":
                db.query(Task).filter(Task.parent_task_id == inst.task_id).delete()
            db.delete(inst)
        # Now safe to delete template's direct subtasks and the template
        db.query(Task).filter(Task.parent_task_id == task_id).delete()
        db.delete(task)
        db.commit()
        return True

    @staticmethod
    def add_stream(db: Session, board_id: UUID, body: StreamCreateRequest) -> Optional[StreamResponse]:
        """Add a stream to a board."""
        board = db.query(Board).filter(Board.board_id == board_id).first()
        if not board:
            return None
        existing = db.query(Stream).filter(Stream.board_id == board_id, Stream.stream_key == body.stream_key).first()
        if existing:
            return None
        max_order = db.query(Stream).filter(Stream.board_id == board_id).count()
        stream = Stream(
            board_id=board_id,
            stream_key=body.stream_key,
            label=body.label,
            sort_order=max_order,
        )
        db.add(stream)
        db.commit()
        db.refresh(stream)
        return StreamResponse(
            stream_id=stream.stream_id,
            board_id=stream.board_id,
            stream_key=stream.stream_key,
            label=stream.label,
            sort_order=stream.sort_order,
            created_at=stream.created_at,
        )

    @staticmethod
    def remove_stream(db: Session, stream_id: int, board_id: UUID) -> bool:
        """Remove a stream from a board (must belong to board)."""
        stream = db.query(Stream).filter(Stream.stream_id == stream_id, Stream.board_id == board_id).first()
        if not stream:
            return False
        db.delete(stream)
        db.commit()
        return True

    @staticmethod
    def generate_recurrence_instances(
        db: Session,
        board_id: UUID,
        task_id: UUID,
        months_ahead: int = 24,
    ) -> List[TaskResponse]:
        """
        Create instance rows for a recurring project (template task).
        Template must be a project with recurrence != 'none' and recurrence_series_id IS NULL.
        Creates one instance project per occurrence date (that does not already exist) and
        copies each template subtask as an instance subtask under that instance project.
        """
        template = (
            db.query(Task)
            .filter(
                Task.task_id == task_id,
                Task.board_id == board_id,
                Task.task_type == "project",
                Task.parent_task_id.is_(None),
            )
            .first()
        )
        if not template:
            return []
        if (template.recurrence or "none").lower() == "none" and not template.recurrence_rule:
            return []
        start = template.due_date
        if not start:
            return []
        existing_instances = (
            db.query(Task.occurrence_date)
            .filter(Task.recurrence_series_id == task_id, Task.occurrence_date.isnot(None))
            .all()
        )
        existing_dates = {r[0] for r in existing_instances if r[0]}
        occurrence_dates = get_occurrence_dates_for_range(
            template.recurrence_rule,
            start,
            months_ahead=months_ahead,
        )
        # Template row represents the first occurrence; do not create a duplicate for start.
        new_dates = [d for d in occurrence_dates if d not in existing_dates and d != start]
        if not new_dates:
            return []
        subtemplates = db.query(Task).filter(Task.parent_task_id == task_id).order_by(Task.created_at).all()
        created: List[TaskResponse] = []
        for occ_date in new_dates:
            instance_project = Task(
                board_id=board_id,
                task_type="project",
                parent_task_id=None,
                stream_key=template.stream_key,
                column_id=template.column_id,
                title=template.title,
                context_subtitle=template.context_subtitle,
                owner_user_id=template.owner_user_id,
                assignee_user_id=template.assignee_user_id,
                due_date=occ_date,
                priority=template.priority,
                blocked=False,
                recurrence="none",
                recurrence_rule=None,
                recurrence_series_id=task_id,
                occurrence_date=occ_date,
                template_task_id=None,
                linked_objects=template.linked_objects,
                batch_id=template.batch_id,
                vendor=template.vendor,
                amount=template.amount,
                pay_period=template.pay_period,
            )
            db.add(instance_project)
            db.flush()
            created.append(_task_to_response(instance_project))
            for st in subtemplates:
                sub_due = st.due_date
                if sub_due and template.due_date and sub_due != template.due_date:
                    try:
                        sub_occ_date = occ_date + (sub_due - template.due_date)
                    except Exception:
                        sub_occ_date = occ_date
                else:
                    sub_occ_date = occ_date
                instance_sub = Task(
                    board_id=board_id,
                    task_type="subtask",
                    parent_task_id=instance_project.task_id,
                    stream_key=st.stream_key,
                    column_id=st.column_id,
                    title=st.title,
                    context_subtitle=st.context_subtitle,
                    owner_user_id=st.owner_user_id,
                    assignee_user_id=st.assignee_user_id,
                    due_date=sub_occ_date,
                    priority=st.priority,
                    blocked=st.blocked,
                    recurrence="none",
                    recurrence_rule=None,
                    recurrence_series_id=None,
                    occurrence_date=None,
                    template_task_id=st.task_id,
                    linked_objects=st.linked_objects,
                    batch_id=st.batch_id,
                    vendor=st.vendor,
                    amount=st.amount,
                    pay_period=st.pay_period,
                )
                db.add(instance_sub)
        db.commit()
        created_responses = []
        for t in created:
            refetched = db.query(Task).filter(Task.task_id == t.task_id).first()
            if refetched:
                created_responses.append(_task_to_response(refetched))
        return created_responses
