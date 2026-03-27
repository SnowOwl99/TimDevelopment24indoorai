"""Facilities preventive maintenance service."""

from calendar import monthrange
from datetime import date, datetime, timezone
from typing import Optional
from uuid import UUID

from sqlalchemy.orm import Session, joinedload

from app.models.database.facilities_preventive import (
    PreventiveChecklistItem,
    PreventiveInstance,
    PreventiveInstanceSubmission,
    PreventiveInstanceSubmissionAttachment,
    PreventiveInstanceSubmissionItem,
    PreventiveSchedule,
)
from app.models.database.venue import Venue
from app.models.schemas.facilities_preventive import (
    PreventiveChecklistItemResponse,
    PreventiveInstanceContextResponse,
    PreventiveInstanceReviewRequest,
    PreventiveInstanceSubmissionResponse,
    PreventiveInstanceSubmitRequest,
    PreventiveInstanceResponse,
    PreventiveReviewQueueResponse,
    PreventiveScheduleCreateRequest,
    PreventiveScheduleResponse,
    PreventiveSubmissionAttachmentResponse,
    PreventiveSubmissionChecklistItemResponse,
)


def _add_months(value: date, months: int) -> date:
    year = value.year + ((value.month - 1 + months) // 12)
    month = ((value.month - 1 + months) % 12) + 1
    day = min(value.day, monthrange(year, month)[1])
    return date(year, month, day)


def _next_due_date(start: date, frequency: str, interval: int, step: int) -> date:
    if frequency == "daily":
        return start.fromordinal(start.toordinal() + (interval * step))
    if frequency == "weekly":
        return start.fromordinal(start.toordinal() + (7 * interval * step))
    if frequency == "monthly":
        return _add_months(start, interval * step)
    if frequency == "quarterly":
        return _add_months(start, 3 * interval * step)
    return _add_months(start, 12 * interval * step)


class FacilitiesPreventiveService:
    @staticmethod
    def _submission_sort_key(row: PreventiveInstanceSubmission) -> datetime:
        return row.submitted_at or datetime.min

    @staticmethod
    def _recurrence_rule_label(frequency: str, interval: int) -> str:
        if interval <= 1:
            return f"Every {frequency}"
        return f"Every {interval} {frequency}s"

    @staticmethod
    def _instance_status(row: PreventiveInstance) -> str:
        if row.status in {"todo", "in_progress", "under_review", "approved", "completed"}:
            return row.status
        today = date.today()
        if row.due_date < today:
            return "overdue"
        if row.due_date == today:
            return "due"
        return "scheduled"

    @staticmethod
    def _to_schedule_response(row: PreventiveSchedule) -> PreventiveScheduleResponse:
        checklist_items = sorted(
            row.checklist_items or [],
            key=lambda item: (item.sort_order, item.created_at),
        )
        payload = {
            "id": row.schedule_id,
            "name": row.name,
            "type": row.type,
            "venue_id": row.venue_id,
            "venue_name": row.venue.name if row.venue is not None else None,
            "area": row.area,
            "frequency": row.frequency,
            "interval": row.interval,
            "recurrence_rule": row.recurrence_rule,
            "region": row.venue.region if row.venue is not None else None,
            "status": row.status,
            "start_date": row.start_date,
            "end_date": row.end_date,
            "checklist_template": [
                PreventiveChecklistItemResponse(
                    id=item.checklist_item_id,
                    label=item.label,
                    required=bool(item.is_required),
                    sort_order=item.sort_order,
                )
                for item in checklist_items
            ],
            "assigned_to_name": (
                row.assigned_to_user.display_name if row.assigned_to_user is not None else None
            ),
            "created_at": row.created_at,
        }
        return PreventiveScheduleResponse.model_validate(payload)

    @staticmethod
    def _to_submission_response(
        row: PreventiveInstanceSubmission,
    ) -> PreventiveInstanceSubmissionResponse:
        checklist_items = sorted(
            row.checklist_entries or [],
            key=lambda item: (item.sort_order, item.created_at),
        )
        attachments = sorted(
            row.attachments or [],
            key=lambda attachment: attachment.uploaded_at,
        )
        payload = {
            "submission_id": row.submission_id,
            "instance_id": row.instance_id,
            "submission_status": row.submission_status,
            "submitted_by_user_id": row.submitted_by_user_id,
            "submitted_by_name": (
                row.submitted_by_user.display_name if row.submitted_by_user is not None else None
            ),
            "submitted_at": row.submitted_at,
            "submit_comment": row.submit_comment,
            "reviewed_by_user_id": row.reviewed_by_user_id,
            "reviewed_by_name": (
                row.reviewed_by_user.display_name if row.reviewed_by_user is not None else None
            ),
            "reviewed_at": row.reviewed_at,
            "review_comment": row.review_comment,
            "return_to_state": row.return_to_state,
            "checklist_items": [
                PreventiveSubmissionChecklistItemResponse(
                    submission_item_id=item.submission_item_id,
                    checklist_item_id=item.checklist_item_id,
                    label=item.label_snapshot,
                    required=bool(item.is_required),
                    checked=bool(item.is_checked),
                    note=item.note,
                    sort_order=item.sort_order,
                )
                for item in checklist_items
            ],
            "attachments": [
                PreventiveSubmissionAttachmentResponse(
                    attachment_id=attachment.attachment_id,
                    file_name=attachment.file_name,
                    content_type=attachment.content_type,
                    file_data_url=attachment.file_data_url,
                    uploaded_by_user_id=attachment.uploaded_by_user_id,
                    uploaded_by_name=(
                        attachment.uploaded_by_user.display_name
                        if attachment.uploaded_by_user is not None
                        else None
                    ),
                    uploaded_at=attachment.uploaded_at,
                )
                for attachment in attachments
            ],
        }
        return PreventiveInstanceSubmissionResponse.model_validate(payload)

    @staticmethod
    def _to_instance_response(row: PreventiveInstance) -> PreventiveInstanceResponse:
        latest_submission = None
        if row.submissions:
            latest_submission = max(
                row.submissions,
                key=FacilitiesPreventiveService._submission_sort_key,
            )
        payload = {
            "id": row.instance_id,
            "schedule_id": row.schedule_id,
            "due_date": row.due_date,
            "status": FacilitiesPreventiveService._instance_status(row),
            "completed_at": row.completed_at,
            "completed_by_name": (
                row.completed_by_user.display_name if row.completed_by_user is not None else None
            ),
            "ticket_id": row.ticket_id,
            "schedule_name": row.schedule.name if row.schedule is not None else None,
            "venue_id": row.schedule.venue_id if row.schedule is not None else None,
            "venue_name": (
                row.schedule.venue.name
                if row.schedule is not None and row.schedule.venue is not None
                else None
            ),
            "area": row.schedule.area if row.schedule is not None else None,
            "submitted_at": latest_submission.submitted_at if latest_submission is not None else None,
            "submitted_by_name": (
                latest_submission.submitted_by_user.display_name
                if latest_submission is not None and latest_submission.submitted_by_user is not None
                else None
            ),
        }
        return PreventiveInstanceResponse.model_validate(payload)

    @staticmethod
    def _generate_instances_for_schedule(db: Session, schedule: PreventiveSchedule) -> None:
        horizon_end = _add_months(schedule.start_date, schedule.generate_horizon_months)
        if schedule.end_date is not None and schedule.end_date < horizon_end:
            horizon_end = schedule.end_date

        existing_due_dates = {
            row.due_date
            for row in (
                db.query(PreventiveInstance)
                .filter(PreventiveInstance.schedule_id == schedule.schedule_id)
                .all()
            )
        }

        step = 0
        while True:
            due_date = _next_due_date(
                start=schedule.start_date,
                frequency=schedule.frequency,
                interval=schedule.interval,
                step=step,
            )
            if due_date > horizon_end:
                break
            if due_date not in existing_due_dates:
                db.add(
                    PreventiveInstance(
                        schedule_id=schedule.schedule_id,
                        due_date=due_date,
                        status="scheduled",
                        completed_at=None,
                        completed_by_user_id=None,
                        ticket_id=None,
                    )
                )
            step += 1

    @staticmethod
    def list_schedules(
        db: Session,
        accessible_venue_ids: list[UUID],
        venue_id: Optional[UUID] = None,
        status: Optional[str] = None,
        type: Optional[str] = None,
        frequency: Optional[str] = None,
    ) -> tuple[list[PreventiveScheduleResponse], int]:
        query = (
            db.query(PreventiveSchedule)
            .options(
                joinedload(PreventiveSchedule.venue),
                joinedload(PreventiveSchedule.assigned_to_user),
                joinedload(PreventiveSchedule.checklist_items),
            )
            .filter(PreventiveSchedule.venue_id.in_(accessible_venue_ids))
        )
        if venue_id is not None:
            query = query.filter(PreventiveSchedule.venue_id == venue_id)
        if status is not None:
            query = query.filter(PreventiveSchedule.status == status)
        if type is not None:
            query = query.filter(PreventiveSchedule.type == type)
        if frequency is not None:
            query = query.filter(PreventiveSchedule.frequency == frequency)

        total = query.count()
        rows = (
            query.order_by(PreventiveSchedule.created_at.desc(), PreventiveSchedule.schedule_id.desc())
            .all()
        )
        return [FacilitiesPreventiveService._to_schedule_response(row) for row in rows], total

    @staticmethod
    def list_instances(
        db: Session,
        accessible_venue_ids: list[UUID],
        schedule_id: Optional[UUID] = None,
    ) -> tuple[list[PreventiveInstanceResponse], int]:
        query = (
            db.query(PreventiveInstance)
            .join(PreventiveSchedule, PreventiveSchedule.schedule_id == PreventiveInstance.schedule_id)
            .options(
                joinedload(PreventiveInstance.completed_by_user),
                joinedload(PreventiveInstance.schedule).joinedload(PreventiveSchedule.venue),
                joinedload(PreventiveInstance.submissions).joinedload(
                    PreventiveInstanceSubmission.submitted_by_user
                ),
            )
            .filter(PreventiveSchedule.venue_id.in_(accessible_venue_ids))
        )
        if schedule_id is not None:
            query = query.filter(PreventiveInstance.schedule_id == schedule_id)

        total = query.count()
        rows = query.order_by(PreventiveInstance.due_date.asc()).all()
        return [FacilitiesPreventiveService._to_instance_response(row) for row in rows], total

    @staticmethod
    def get_instance_context(
        db: Session,
        instance_id: UUID,
        accessible_venue_ids: list[UUID],
    ) -> Optional[PreventiveInstanceContextResponse]:
        instance = (
            db.query(PreventiveInstance)
            .join(PreventiveSchedule, PreventiveSchedule.schedule_id == PreventiveInstance.schedule_id)
            .options(
                joinedload(PreventiveInstance.schedule).joinedload(
                    PreventiveSchedule.checklist_items
                ),
                joinedload(PreventiveInstance.schedule).joinedload(PreventiveSchedule.venue),
                joinedload(PreventiveInstance.submissions)
                .joinedload(PreventiveInstanceSubmission.checklist_entries),
                joinedload(PreventiveInstance.submissions)
                .joinedload(PreventiveInstanceSubmission.attachments)
                .joinedload(PreventiveInstanceSubmissionAttachment.uploaded_by_user),
                joinedload(PreventiveInstance.submissions).joinedload(
                    PreventiveInstanceSubmission.submitted_by_user
                ),
                joinedload(PreventiveInstance.submissions).joinedload(
                    PreventiveInstanceSubmission.reviewed_by_user
                ),
            )
            .filter(
                PreventiveInstance.instance_id == instance_id,
                PreventiveSchedule.venue_id.in_(accessible_venue_ids),
            )
            .first()
        )
        if instance is None:
            return None

        checklist_items = sorted(
            instance.schedule.checklist_items if instance.schedule is not None else [],
            key=lambda item: (item.sort_order, item.created_at),
        )
        latest_submission = None
        if instance.submissions:
            latest_submission = max(
                instance.submissions,
                key=FacilitiesPreventiveService._submission_sort_key,
            )
        return PreventiveInstanceContextResponse(
            instance=FacilitiesPreventiveService._to_instance_response(instance),
            checklist_template=[
                PreventiveChecklistItemResponse(
                    id=item.checklist_item_id,
                    label=item.label,
                    required=bool(item.is_required),
                    sort_order=item.sort_order,
                )
                for item in checklist_items
            ],
            latest_submission=(
                FacilitiesPreventiveService._to_submission_response(latest_submission)
                if latest_submission is not None
                else None
            ),
        )

    @staticmethod
    def submit_instance(
        db: Session,
        instance_id: UUID,
        body: PreventiveInstanceSubmitRequest,
        acting_user_id: UUID,
        accessible_venue_ids: list[UUID],
    ) -> Optional[PreventiveInstanceContextResponse]:
        instance = (
            db.query(PreventiveInstance)
            .join(PreventiveSchedule, PreventiveSchedule.schedule_id == PreventiveInstance.schedule_id)
            .options(joinedload(PreventiveInstance.schedule).joinedload(PreventiveSchedule.checklist_items))
            .filter(
                PreventiveInstance.instance_id == instance_id,
                PreventiveSchedule.venue_id.in_(accessible_venue_ids),
            )
            .first()
        )
        if instance is None:
            return None
        if FacilitiesPreventiveService._instance_status(instance) in {"under_review", "approved", "completed"}:
            raise ValueError("Instance is not open for submission")

        if len(body.checklist_items) == 0:
            raise ValueError("Checklist items are required for submission")

        required_unchecked = [
            item.label for item in body.checklist_items if item.required and not item.checked
        ]
        if required_unchecked:
            raise ValueError("All required checklist items must be checked before submission")

        submission = PreventiveInstanceSubmission(
            instance_id=instance_id,
            submission_status="submitted",
            submitted_by_user_id=acting_user_id,
            submit_comment=(body.comment.strip() if body.comment else None),
            reviewed_by_user_id=None,
            reviewed_at=None,
            review_comment=None,
            return_to_state=None,
        )
        db.add(submission)
        db.flush()

        for item in body.checklist_items:
            db.add(
                PreventiveInstanceSubmissionItem(
                    submission_id=submission.submission_id,
                    checklist_item_id=item.checklist_item_id,
                    label_snapshot=item.label.strip(),
                    is_required=item.required,
                    is_checked=item.checked,
                    note=item.note.strip() if item.note else None,
                    sort_order=item.sort_order,
                )
            )
        for attachment in body.attachments:
            db.add(
                PreventiveInstanceSubmissionAttachment(
                    submission_id=submission.submission_id,
                    file_name=attachment.file_name.strip(),
                    content_type=attachment.content_type.strip() if attachment.content_type else None,
                    file_data_url=attachment.file_data_url.strip(),
                    uploaded_by_user_id=acting_user_id,
                )
            )

        instance.status = "under_review"
        instance.completed_at = None
        instance.completed_by_user_id = None
        db.commit()
        return FacilitiesPreventiveService.get_instance_context(
            db=db,
            instance_id=instance_id,
            accessible_venue_ids=accessible_venue_ids,
        )

    @staticmethod
    def review_instance(
        db: Session,
        instance_id: UUID,
        body: PreventiveInstanceReviewRequest,
        acting_user_id: UUID,
        accessible_venue_ids: list[UUID],
    ) -> Optional[PreventiveInstanceContextResponse]:
        instance = (
            db.query(PreventiveInstance)
            .join(PreventiveSchedule, PreventiveSchedule.schedule_id == PreventiveInstance.schedule_id)
            .options(joinedload(PreventiveInstance.submissions))
            .filter(
                PreventiveInstance.instance_id == instance_id,
                PreventiveSchedule.venue_id.in_(accessible_venue_ids),
            )
            .first()
        )
        if instance is None:
            return None

        if not instance.submissions:
            raise ValueError("Instance has no submission to review")
        latest_submission = max(
            instance.submissions,
            key=FacilitiesPreventiveService._submission_sort_key,
        )
        if latest_submission.submission_status != "submitted":
            raise ValueError("Latest submission is already reviewed")

        if body.decision == "approve":
            latest_submission.submission_status = "approved"
            latest_submission.reviewed_by_user_id = acting_user_id
            latest_submission.reviewed_at = datetime.now(timezone.utc)
            latest_submission.review_comment = (
                body.review_comment.strip() if body.review_comment else None
            )
            latest_submission.return_to_state = None
            # DB constraint CK_facilities_PreventiveInstances_CompletedAt requires
            # completion fields to align with a completed instance state.
            instance.status = "completed"
            instance.completed_at = datetime.now(timezone.utc)
            instance.completed_by_user_id = acting_user_id
        else:
            if not body.review_comment or not body.review_comment.strip():
                raise ValueError("Rejection requires a review_comment")
            if body.return_to_state is None:
                raise ValueError("Rejection requires return_to_state (todo or in_progress)")
            latest_submission.submission_status = "rejected"
            latest_submission.reviewed_by_user_id = acting_user_id
            latest_submission.reviewed_at = datetime.now(timezone.utc)
            latest_submission.review_comment = body.review_comment.strip()
            latest_submission.return_to_state = body.return_to_state
            instance.status = body.return_to_state
            instance.completed_at = None
            instance.completed_by_user_id = None

        db.commit()
        return FacilitiesPreventiveService.get_instance_context(
            db=db,
            instance_id=instance_id,
            accessible_venue_ids=accessible_venue_ids,
        )

    @staticmethod
    def list_review_queue(
        db: Session,
        accessible_venue_ids: list[UUID],
    ) -> PreventiveReviewQueueResponse:
        rows = (
            db.query(PreventiveInstance)
            .join(PreventiveSchedule, PreventiveSchedule.schedule_id == PreventiveInstance.schedule_id)
            .filter(
                PreventiveSchedule.venue_id.in_(accessible_venue_ids),
                PreventiveInstance.status == "under_review",
            )
            .order_by(PreventiveInstance.updated_at.desc())
            .all()
        )
        items: list[PreventiveInstanceContextResponse] = []
        for row in rows:
            ctx = FacilitiesPreventiveService.get_instance_context(
                db=db,
                instance_id=row.instance_id,
                accessible_venue_ids=accessible_venue_ids,
            )
            if ctx is not None:
                items.append(ctx)
        return PreventiveReviewQueueResponse(items=items, total=len(items))

    @staticmethod
    def create_schedules(
        db: Session,
        body: PreventiveScheduleCreateRequest,
        created_by_user_id: UUID,
        accessible_venue_ids: list[UUID],
    ) -> list[PreventiveScheduleResponse]:
        if body.apply_to_all_venues:
            target_venue_ids = accessible_venue_ids
        else:
            if body.venue_id is None:
                raise ValueError("venue_id is required when apply_to_all_venues is false")
            if body.venue_id not in accessible_venue_ids:
                raise ValueError("venue_id is outside allowed scope")
            target_venue_ids = [body.venue_id]

        if len(target_venue_ids) == 0:
            raise ValueError("No accessible venues available for this user")

        if body.end_date is not None and body.end_date < body.start_date:
            raise ValueError("end_date must be on or after start_date")

        existing_venues = {
            row.venue_id
            for row in (
                db.query(Venue.venue_id)
                .filter(Venue.venue_id.in_(target_venue_ids), Venue.is_active == True)  # noqa: E712
                .all()
            )
        }
        missing_or_inactive = [venue_id for venue_id in target_venue_ids if venue_id not in existing_venues]
        if missing_or_inactive:
            raise ValueError("One or more selected venues do not exist or are inactive")

        created_schedule_ids: list[UUID] = []
        for venue_id in target_venue_ids:
            schedule = PreventiveSchedule(
                venue_id=venue_id,
                name=body.name.strip(),
                type=body.type,
                area=body.area.strip(),
                frequency=body.frequency,
                interval=body.interval,
                recurrence_rule=FacilitiesPreventiveService._recurrence_rule_label(
                    body.frequency,
                    body.interval,
                ),
                start_date=body.start_date,
                end_date=body.end_date,
                generate_horizon_months=body.generate_horizon_months,
                status="active",
                assigned_to_user_id=None,
                created_by_user_id=created_by_user_id,
            )
            db.add(schedule)
            db.flush()

            for index, item in enumerate(body.checklist_template):
                db.add(
                    PreventiveChecklistItem(
                        schedule_id=schedule.schedule_id,
                        label=item.label.strip(),
                        is_required=item.required,
                        sort_order=index,
                    )
                )

            FacilitiesPreventiveService._generate_instances_for_schedule(db, schedule)
            created_schedule_ids.append(schedule.schedule_id)

        db.commit()
        rows = (
            db.query(PreventiveSchedule)
            .options(
                joinedload(PreventiveSchedule.venue),
                joinedload(PreventiveSchedule.assigned_to_user),
                joinedload(PreventiveSchedule.checklist_items),
            )
            .filter(PreventiveSchedule.schedule_id.in_(created_schedule_ids))
            .order_by(PreventiveSchedule.created_at.desc())
            .all()
        )
        return [FacilitiesPreventiveService._to_schedule_response(row) for row in rows]
