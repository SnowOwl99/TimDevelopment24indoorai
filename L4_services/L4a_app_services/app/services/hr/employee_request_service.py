"""Employee request service for Loket HR integration."""

import logging
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import settings
from sqlalchemy import text

from app.models.database.hr import (
    EmployeeRequest,
    OnboardingRequest,
)
from app.models.schemas.hr import EmployeeRequestCreateRequest
from app.services.email.mailing_service import MailingService
from app.services.hr.loket_mapper_service import LoketMapperService
from app.services.hr.loket_utils import (
    resolve_loket_employer_id,
    require_l4b_client,
    extract_concept_employee_id,
)

logger = logging.getLogger(__name__)

_DEFAULT_AGE_FOR_SALARY = 25


def _default_salary_mapping():
    """Fallback salary mapping when no DB mapping exists."""
    from types import SimpleNamespace
    return SimpleNamespace(
        base_salary=0,
        holiday_money=0,
        holiday_pay=0,
    )
_ONBOARDING_TOKEN_EXPIRY_DAYS = 30


class EmployeeRequestService:
    """Static methods for employee request lifecycle."""

    @staticmethod
    def create_request(
        db: Session,
        requester_user_id: str,
        data: EmployeeRequestCreateRequest,
    ) -> EmployeeRequest:
        """Create employee request with status pending_approval and trigger new_request event."""
        row = db.execute(
            text("""
                SELECT MappingId, SourceVenueId, SourceVenueName
                FROM um.VenueMappings
                WHERE VenueId = :venue_id AND SourceSystem = 'loket'
            """),
            {"venue_id": str(data.venue_id)},
        ).first()
        if not row:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Venue is not configured for Loket HR (no loket mapping in Venue Management)",
            )

        try:
            req = EmployeeRequest(
                venue_id=data.venue_id,
                request_type=data.request_type,
                requester_user_id=UUID(requester_user_id) if isinstance(requester_user_id, str) else requester_user_id,
                status="pending_approval",
                employee_first_name=data.employee_first_name,
                employee_last_name=data.employee_last_name,
                employee_email=data.employee_email,
                birth_date=data.birth_date,
                employee_type_id=data.employee_type_id,
                employment_type=data.employment_type,
                start_date=data.start_date,
                end_date=data.end_date,
                hours_per_week=data.hours_per_week,
                change_type=data.change_type,
                change_old_value=data.change_old_value,
                change_new_value=data.change_new_value,
                termination_type=data.termination_type,
            )
            db.add(req)
            db.commit()
            db.refresh(req)

            MailingService.trigger_event(
                db,
                "new_request",
                context={
                    "employee_request_id": str(req.employee_request_id),
                    "employee_first_name": req.employee_first_name,
                    "employee_last_name": req.employee_last_name,
                    "venue_id": str(req.venue_id),
                    "request_type": req.request_type,
                },
            )
            return req
        except SQLAlchemyError as e:
            logger.exception("DB error creating employee request: %s", e)
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database error",
            ) from e

    @staticmethod
    async def approve_request(
        db: Session,
        request_id: str,
        approver_user_id: str,
    ) -> EmployeeRequest:
        """Approve request, trigger event, and initiate preboarding if request_type is new."""
        req = db.query(EmployeeRequest).filter(
            EmployeeRequest.employee_request_id == request_id
        ).with_for_update().first()
        if not req:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Request not found",
            )
        if req.status != "pending_approval":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Request cannot be approved (status={req.status})",
            )

        try:
            now = datetime.now(timezone.utc)
            req.approver_user_id = (
                UUID(approver_user_id) if isinstance(approver_user_id, str) else approver_user_id
            )
            req.status = "approved"
            req.approved_at = now
            req.rejected_at = None
            req.rejection_reason = None
            db.commit()
            db.refresh(req)

            context = {
                "employee_request_id": str(req.employee_request_id),
                "employee_first_name": req.employee_first_name,
                "employee_last_name": req.employee_last_name,
                "venue_id": str(req.venue_id),
            }
            MailingService.trigger_event(db, "request_approved", context=context)

            if req.request_type == "new":
                await EmployeeRequestService._initiate_preboarding(db, req)
            elif req.request_type == "extension":
                await EmployeeRequestService._initiate_extension(db, req)
            elif req.request_type == "change":
                await EmployeeRequestService._initiate_change(db, req)
            elif req.request_type == "ending":
                await EmployeeRequestService._initiate_ending(db, req)

            return req
        except SQLAlchemyError as e:
            logger.exception("DB error approving request: %s", e)
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database error",
            ) from e

    @staticmethod
    def reject_request(
        db: Session,
        request_id: str,
        approver_user_id: str,
        reason: str,
    ) -> EmployeeRequest:
        """Reject request and trigger request_rejected event."""
        req = db.query(EmployeeRequest).filter(
            EmployeeRequest.employee_request_id == request_id
        ).first()
        if not req:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Request not found",
            )
        if req.status != "pending_approval":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Request cannot be rejected (status={req.status})",
            )

        try:
            now = datetime.now(timezone.utc)
            req.approver_user_id = (
                UUID(approver_user_id) if isinstance(approver_user_id, str) else approver_user_id
            )
            req.status = "rejected"
            req.rejected_at = now
            req.rejection_reason = reason
            req.approved_at = None
            db.commit()
            db.refresh(req)

            MailingService.trigger_event(
                db,
                "request_rejected",
                context={
                    "employee_request_id": str(req.employee_request_id),
                    "employee_first_name": req.employee_first_name,
                    "employee_last_name": req.employee_last_name,
                    "rejection_reason": reason,
                },
            )
            return req
        except SQLAlchemyError as e:
            logger.exception("DB error rejecting request: %s", e)
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database error",
            ) from e

    @staticmethod
    def list_requests(
        db: Session,
        venue_id: Optional[UUID] = None,
        status_filter: Optional[str] = None,
        request_type: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[EmployeeRequest], int]:
        """Return paginated list of employee requests and total count."""
        q = db.query(EmployeeRequest)
        if venue_id is not None:
            q = q.filter(EmployeeRequest.venue_id == venue_id)
        if status_filter is not None:
            q = q.filter(EmployeeRequest.status == status_filter)
        if request_type is not None:
            q = q.filter(EmployeeRequest.request_type == request_type)
        total = q.count()
        rows = q.order_by(EmployeeRequest.created_at.desc()).offset(offset).limit(limit).all()
        return rows, total

    @staticmethod
    def get_request(db: Session, request_id: str) -> EmployeeRequest:
        """Load request with relationships or raise 404."""
        req = (
            db.query(EmployeeRequest)
            .options(
                # Eager load relationships for response
            )
            .filter(EmployeeRequest.employee_request_id == request_id)
            .first()
        )
        if not req:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Request not found",
            )
        return req

    @staticmethod
    async def _initiate_preboarding(db: Session, request: EmployeeRequest) -> None:
        """Create concept employee in Loket, create onboarding request, send invite."""
        if not request.employee_email:
            logger.error("Employee email is required for new hire onboarding (request %s)", request.employee_request_id)
            request.loket_status = "failed"
            db.commit()
            return

        employer_ext_id = resolve_loket_employer_id(db, request.venue_id)
        if not employer_ext_id:
            logger.error("No Loket mapping for venue %s (request %s)", request.venue_id, request.employee_request_id)
            request.loket_status = "failed"
            db.commit()
            return

        try:
            client = require_l4b_client()
        except RuntimeError:
            logger.error("L4b client not configured; cannot create concept employee")
            request.loket_status = "failed"
            db.commit()
            return

        employee_type_id = str(request.employee_type_id) if request.employee_type_id else None

        salary_mapping = None
        if employee_type_id:
            age = _DEFAULT_AGE_FOR_SALARY
            salary_mapping = LoketMapperService.calculate_salary(
                employee_type_id, age, db
            )

        function_key = None
        if employee_type_id and request.venue_id:
            function_key = LoketMapperService.resolve_function_key(
                employee_type_id, request.venue_id, db
            )

        if not salary_mapping or not function_key:
            logger.warning(
                "Missing salary_mapping or function_key for request %s; using defaults",
                request.employee_request_id,
            )
            if not salary_mapping:
                salary_mapping = _default_salary_mapping()
            if not function_key:
                function_key = "default"

        try:
            payload = LoketMapperService.build_preboarding_payload(
                request, salary_mapping, function_key
            )
            result = await client.loket_create_concept_employee(employer_ext_id, payload)
            concept_id = extract_concept_employee_id(result)
            if not concept_id:
                logger.error("Loket create response missing concept employee ID: %s", result)
                request.loket_status = "failed"
                db.commit()
                return

            token = secrets.token_urlsafe(32)
            expires_at = datetime.now(timezone.utc) + timedelta(days=_ONBOARDING_TOKEN_EXPIRY_DAYS)
            onboarding = OnboardingRequest(
                employee_request_id=request.employee_request_id,
                token=token,
                token_expires_at=expires_at,
            )
            db.add(onboarding)
            request.loket_concept_employee_id = str(concept_id)
            request.loket_status = "invulformulier_verstuurd"
            db.commit()
            db.refresh(request)

            onboarding_url = f"{settings.app_url}/onboarding?token={token}"
            MailingService.trigger_event(
                db,
                "employee_onboarding_invite",
                context={
                    "employee_first_name": request.employee_first_name,
                    "employee_last_name": request.employee_last_name,
                    "onboarding_url": onboarding_url,
                    "employee_email": request.employee_email,
                    "venue_id": str(request.venue_id) if request.venue_id else None,
                },
            )
        except Exception as e:
            logger.exception("Failed to initiate preboarding for request %s: %s", request.employee_request_id, e)
            db.rollback()
            db.refresh(request)
            request.loket_status = "failed"
            db.commit()

    @staticmethod
    async def _initiate_extension(db: Session, request: EmployeeRequest) -> None:
        """For extension: fetch current employment, create concept employee with updated commissionUntilDate."""
        employer_ext_id = resolve_loket_employer_id(db, request.venue_id)
        if not employer_ext_id:
            logger.error("No Loket mapping for venue %s (request %s)", request.venue_id, request.employee_request_id)
            request.loket_status = "failed"
            db.commit()
            return
        if not request.loket_employee_id:
            logger.error("Extension requires existing loket_employee_id for request %s", request.employee_request_id)
            request.loket_status = "failed"
            db.commit()
            return

        try:
            client = require_l4b_client()
        except RuntimeError:
            logger.error("L4b client not configured")
            request.loket_status = "failed"
            db.commit()
            return

        try:
            employments = await client.loket_get_employment_comprehensive(employer_ext_id)
            current = next(
                (e for e in employments if str(e.get("employeeId") or e.get("employee", {}).get("id") or "") == request.loket_employee_id),
                None,
            )
            if not current:
                current = employments[0] if employments else {}
            payload = LoketMapperService.build_extension_payload(request, current)
            result = await client.loket_create_concept_employee(employer_ext_id, payload)
            concept_id = extract_concept_employee_id(result)
            if not concept_id:
                logger.error("Loket extension create missing concept ID: %s", result)
                request.loket_status = "failed"
                db.commit()
                return
            request.loket_concept_employee_id = str(concept_id)
            request.loket_status = "sent_to_loket"
            db.commit()
        except Exception as e:
            logger.exception("Failed to initiate extension for request %s: %s", request.employee_request_id, e)
            db.rollback()
            db.refresh(request)
            request.loket_status = "failed"
            db.commit()

    @staticmethod
    async def _initiate_change(db: Session, request: EmployeeRequest) -> None:
        """For change: create concept employee (contract changes) or direct update (administrative)."""
        employer_ext_id = resolve_loket_employer_id(db, request.venue_id)
        if not employer_ext_id:
            logger.error("No Loket mapping for venue %s (request %s)", request.venue_id, request.employee_request_id)
            request.loket_status = "failed"
            db.commit()
            return

        try:
            client = require_l4b_client()
        except RuntimeError:
            logger.error("L4b client not configured")
            request.loket_status = "failed"
            db.commit()
            return

        change_type = (request.change_type or "").lower()
        contract_requiring = change_type in ("hours", "salary", "function", "employment_type")

        try:
            if contract_requiring:
                employments = await client.loket_get_employment_comprehensive(employer_ext_id)
                current = next(
                    (e for e in employments if str(e.get("employeeId", "")) == (request.loket_employee_id or "")),
                    employments[0] if employments else {},
                )
                payload = LoketMapperService.build_change_payload(request, change_type, current)
                result = await client.loket_create_concept_employee(employer_ext_id, payload)
                concept_id = extract_concept_employee_id(result)
                if concept_id:
                    request.loket_concept_employee_id = str(concept_id)
                    request.loket_status = "sent_to_loket"
            else:
                if request.loket_employee_id:
                    request.loket_status = "processing"
                else:
                    request.loket_status = "failed"
            db.commit()
        except Exception as e:
            logger.exception("Failed to initiate change for request %s: %s", request.employee_request_id, e)
            db.rollback()
            db.refresh(request)
            request.loket_status = "failed"
            db.commit()

    @staticmethod
    async def _initiate_ending(db: Session, request: EmployeeRequest) -> None:
        """For ending: set employment endDate in Loket, verify, set status completed."""
        employer_ext_id = resolve_loket_employer_id(db, request.venue_id)
        if not employer_ext_id or not request.loket_employee_id:
            logger.error("Ending requires Loket mapping and loket_employee_id for request %s", request.employee_request_id)
            request.loket_status = "failed"
            db.commit()
            return
        if not request.end_date:
            logger.error("Ending requires end_date for request %s", request.employee_request_id)
            request.loket_status = "failed"
            db.commit()
            return

        try:
            client = require_l4b_client()
        except RuntimeError:
            logger.error("L4b client not configured")
            request.loket_status = "failed"
            db.commit()
            return

        end_date_str = request.end_date.isoformat()
        try:
            employments = await client.loket_get_employment_comprehensive(employer_ext_id)
            employment = next(
                (e for e in employments if str(e.get("employeeId") or e.get("employee", {}).get("id") or "") == request.loket_employee_id),
                None,
            )
            if not employment:
                employment = next((e for e in employments if not e.get("endDate")), employments[0] if employments else None)
            emp_id = employment.get("id") or employment.get("employmentId") or employment.get("key") if employment else None
            if not emp_id:
                logger.error("Could not find employment ID for ending request %s", request.employee_request_id)
                request.loket_status = "failed"
                db.commit()
                return
            await client.loket_set_employment_end_date(employer_ext_id, str(emp_id), end_date_str)
            request.loket_status = "completed"
            request.status = "completed"
            request.completed_at = datetime.now(timezone.utc)
            db.commit()
        except Exception as e:
            logger.exception("Failed to initiate ending for request %s: %s", request.employee_request_id, e)
            db.rollback()
            db.refresh(request)
            request.loket_status = "failed"
            db.commit()
