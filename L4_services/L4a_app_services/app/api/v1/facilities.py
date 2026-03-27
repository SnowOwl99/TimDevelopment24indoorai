"""Facilities API endpoints. S2S auth: called from L3 Gateway."""
from datetime import date
from email.utils import format_datetime
from typing import Optional
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.integrations.blob_storage import BlobRangeNotSatisfiableError
from app.models.schemas.facilities_matrix import (
    MatrixRuleCreateRequest,
    MatrixRuleResponse,
    MatrixRuleUpdateRequest,
    VenueResponderAssignmentResponse,
    VenueResponderAssignmentUpsertRequest,
)
from app.models.schemas.facilities_ticket import (
    TicketApproveRequest,
    TicketCreateRequest,
    TicketInfoRequestAnswerRequest,
    TicketInfoRequestCreateRequest,
    TicketInfoRequestResponse,
    TicketListResponse,
    TicketMessageCreateRequest,
    TicketMessageResponse,
    TicketRejectRequest,
    TicketResponse,
    TicketTimelineResponse,
    TicketUpdateRequest,
)
from app.models.schemas.facilities_preventive import (
    PreventiveInstanceContextResponse,
    PreventiveInstanceListResponse,
    PreventiveInstanceReviewRequest,
    PreventiveInstanceSubmitRequest,
    PreventiveReviewQueueResponse,
    PreventiveScheduleCreateRequest,
    PreventiveScheduleListResponse,
    PreventiveScheduleResponse,
)
from app.models.schemas.facilities_analytics import (
    FacilitiesOverviewAnalyticsResponse,
    FacilitiesSlaPerformanceDetailedResponse,
)
from app.services.facilities.matrix_service import FacilitiesMatrixService
from app.services.facilities.ticket_service import FacilitiesTicketService
from app.services.facilities.preventive_service import FacilitiesPreventiveService
from app.services.facilities.media_service import FacilitiesMediaService
from app.services.facilities.analytics_service import FacilitiesAnalyticsService
from app.models.schemas.facilities_media import (
    UploadSessionCreateRequest,
    UploadSessionResponse,
    UploadSessionPartResponse,
    UploadSessionCompleteRequest,
    UploadSessionCompleteResponse,
)

router = APIRouter(prefix="/facilities", tags=["facilities"])

_FACILITIES_SCHEMA_HINT = (
    "Facilities matrix schema or table may be missing. "
    "Run docs/setup/create-facilities-matrix-schema.sql against the App DB."
)

_FACILITIES_PREVENTIVE_SCHEMA_HINT = (
    "Facilities preventive schema or table may be missing. "
    "Run docs/setup/create-facilities-preventive-schema.sql against the App DB."
)


def _content_disposition_inline(file_name: str) -> str:
    cleaned = file_name.strip().replace('"', "_") or "attachment"
    return f"inline; filename*=UTF-8''{quote(cleaned)}"


def _extract_user_id(req: Request) -> Optional[UUID]:
    """Extract optional actor user id from L3-forwarded header."""
    user_id_header = req.headers.get("X-User-Id")
    if not user_id_header:
        return None
    try:
        return UUID(user_id_header)
    except ValueError:
        return None


def _extract_allowed_venue_ids(req: Request) -> list[UUID]:
    """
    Parse allowed venue IDs from L3-forwarded header.
    Header format: X-Allowed-Venue-Ids: <uuid>,<uuid>,...
    """
    raw = req.headers.get("X-Allowed-Venue-Ids", "")
    if not raw.strip():
        return []
    result: list[UUID] = []
    for token in raw.split(","):
        candidate = token.strip()
        if not candidate:
            continue
        try:
            result.append(UUID(candidate))
        except ValueError:
            continue
    # De-duplicate while preserving order
    deduped: list[UUID] = []
    seen: set[UUID] = set()
    for item in result:
        if item not in seen:
            deduped.append(item)
            seen.add(item)
    return deduped


@router.get(
    "/matrix/rules",
    response_model=list[MatrixRuleResponse],
    status_code=status.HTTP_200_OK,
)
async def list_matrix_rules(
    req: Request,
    category_key: Optional[str] = Query(default=None, max_length=100),
    sub_category_key: Optional[str] = Query(default=None, max_length=100),
    requirement_key: Optional[str] = Query(default=None, max_length=100),
    is_active: Optional[bool] = Query(default=None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> list[MatrixRuleResponse]:
    try:
        return FacilitiesMatrixService.list_rules(
            db=db,
            category_key=category_key,
            sub_category_key=sub_category_key,
            requirement_key=requirement_key,
            is_active=is_active,
        )
    except SQLAlchemyError as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{_FACILITIES_SCHEMA_HINT} Error: {e!s}",
        ) from e


@router.post(
    "/matrix/rules",
    response_model=MatrixRuleResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_matrix_rule(
    req: Request,
    body: MatrixRuleCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> MatrixRuleResponse:
    acting_user_id = _extract_user_id(req)
    try:
        return FacilitiesMatrixService.create_rule(db, body, acting_user_id=acting_user_id)
    except IntegrityError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Rule violates unique/constraint rules: {e!s}",
        ) from e
    except SQLAlchemyError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{_FACILITIES_SCHEMA_HINT} Error: {e!s}",
        ) from e


@router.patch(
    "/matrix/rules/{matrix_rule_id}",
    response_model=MatrixRuleResponse,
    status_code=status.HTTP_200_OK,
)
async def update_matrix_rule(
    req: Request,
    matrix_rule_id: UUID,
    body: MatrixRuleUpdateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> MatrixRuleResponse:
    acting_user_id = _extract_user_id(req)
    try:
        updated = FacilitiesMatrixService.update_rule(
            db, matrix_rule_id, body, acting_user_id=acting_user_id
        )
    except IntegrityError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Update violates unique/constraint rules: {e!s}",
        ) from e
    except SQLAlchemyError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{_FACILITIES_SCHEMA_HINT} Error: {e!s}",
        ) from e

    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Matrix rule not found")
    return updated


@router.delete(
    "/matrix/rules/{matrix_rule_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_matrix_rule(
    req: Request,
    matrix_rule_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> None:
    acting_user_id = _extract_user_id(req)
    try:
        ok = FacilitiesMatrixService.soft_delete_rule(
            db, matrix_rule_id, acting_user_id=acting_user_id
        )
    except SQLAlchemyError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{_FACILITIES_SCHEMA_HINT} Error: {e!s}",
        ) from e
    if not ok:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Matrix rule not found")
    return None


@router.get(
    "/matrix/venue-responder-assignments",
    response_model=list[VenueResponderAssignmentResponse],
    status_code=status.HTTP_200_OK,
)
async def list_venue_responder_assignments(
    req: Request,
    venue_id: Optional[UUID] = Query(default=None),
    resolver_queue: Optional[str] = Query(default=None),
    is_active: Optional[bool] = Query(default=None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> list[VenueResponderAssignmentResponse]:
    try:
        return FacilitiesMatrixService.list_venue_responder_assignments(
            db=db,
            venue_id=venue_id,
            resolver_queue=resolver_queue,
            is_active=is_active,
        )
    except SQLAlchemyError as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{_FACILITIES_SCHEMA_HINT} Error: {e!s}",
        ) from e


@router.post(
    "/matrix/venue-responder-assignments",
    response_model=VenueResponderAssignmentResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upsert_venue_responder_assignment(
    req: Request,
    body: VenueResponderAssignmentUpsertRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> VenueResponderAssignmentResponse:
    acting_user_id = _extract_user_id(req)
    try:
        return FacilitiesMatrixService.upsert_venue_responder_assignment(
            db=db,
            body=body,
            acting_user_id=acting_user_id,
        )
    except IntegrityError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Assignment violates unique/constraint rules: {e!s}",
        ) from e
    except SQLAlchemyError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{_FACILITIES_SCHEMA_HINT} Error: {e!s}",
        ) from e


@router.delete(
    "/matrix/venue-responder-assignments/{assignment_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_venue_responder_assignment(
    req: Request,
    assignment_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> None:
    try:
        ok = FacilitiesMatrixService.delete_venue_responder_assignment(
            db=db,
            assignment_id=assignment_id,
        )
    except SQLAlchemyError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{_FACILITIES_SCHEMA_HINT} Error: {e!s}",
        ) from e
    if not ok:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found")
    return None


@router.get(
    "/preventive/schedules",
    response_model=PreventiveScheduleListResponse,
    status_code=status.HTTP_200_OK,
)
async def list_preventive_schedules(
    req: Request,
    venue_id: Optional[UUID] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    type_filter: Optional[str] = Query(default=None, alias="type"),
    frequency: Optional[str] = Query(default=None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> PreventiveScheduleListResponse:
    try:
        allowed_venue_ids = _extract_allowed_venue_ids(req)
        if not allowed_venue_ids:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")
        if venue_id is not None and venue_id not in allowed_venue_ids:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Venue not in allowed request scope")
        schedules, total = FacilitiesPreventiveService.list_schedules(
            db=db,
            accessible_venue_ids=allowed_venue_ids,
            venue_id=venue_id,
            status=status_filter,
            type=type_filter,
            frequency=frequency,
        )
        return PreventiveScheduleListResponse(schedules=schedules, total=total)
    except HTTPException:
        raise
    except SQLAlchemyError as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{_FACILITIES_PREVENTIVE_SCHEMA_HINT} Error: {e!s}",
        ) from e


@router.get(
    "/preventive/instances",
    response_model=PreventiveInstanceListResponse,
    status_code=status.HTTP_200_OK,
)
async def list_preventive_instances(
    req: Request,
    schedule_id: Optional[UUID] = Query(default=None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> PreventiveInstanceListResponse:
    try:
        allowed_venue_ids = _extract_allowed_venue_ids(req)
        if not allowed_venue_ids:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")
        instances, total = FacilitiesPreventiveService.list_instances(
            db=db,
            accessible_venue_ids=allowed_venue_ids,
            schedule_id=schedule_id,
        )
        return PreventiveInstanceListResponse(instances=instances, total=total)
    except HTTPException:
        raise
    except SQLAlchemyError as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{_FACILITIES_PREVENTIVE_SCHEMA_HINT} Error: {e!s}",
        ) from e


@router.get(
    "/preventive/instances/{instance_id}/context",
    response_model=PreventiveInstanceContextResponse,
    status_code=status.HTTP_200_OK,
)
async def get_preventive_instance_context(
    req: Request,
    instance_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> PreventiveInstanceContextResponse:
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")
    instance = FacilitiesPreventiveService.get_instance_context(
        db=db,
        instance_id=instance_id,
        accessible_venue_ids=allowed_venue_ids,
    )
    if instance is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Preventive instance not found or out of scope")
    return instance


@router.get(
    "/preventive/review-queue",
    response_model=PreventiveReviewQueueResponse,
    status_code=status.HTTP_200_OK,
)
async def list_preventive_review_queue(
    req: Request,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> PreventiveReviewQueueResponse:
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")
    return FacilitiesPreventiveService.list_review_queue(
        db=db,
        accessible_venue_ids=allowed_venue_ids,
    )


@router.post(
    "/preventive/instances/{instance_id}/submit",
    response_model=PreventiveInstanceContextResponse,
    status_code=status.HTTP_200_OK,
)
async def submit_preventive_instance(
    req: Request,
    instance_id: UUID,
    body: PreventiveInstanceSubmitRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> PreventiveInstanceContextResponse:
    acting_user_id = _extract_user_id(req)
    if acting_user_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing or invalid X-User-Id")
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")
    try:
        updated = FacilitiesPreventiveService.submit_instance(
            db=db,
            instance_id=instance_id,
            body=body,
            acting_user_id=acting_user_id,
            accessible_venue_ids=allowed_venue_ids,
        )
    except ValueError as e:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    if updated is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Preventive instance not found or out of scope")
    return updated


@router.post(
    "/preventive/instances/{instance_id}/review",
    response_model=PreventiveInstanceContextResponse,
    status_code=status.HTTP_200_OK,
)
async def review_preventive_instance(
    req: Request,
    instance_id: UUID,
    body: PreventiveInstanceReviewRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> PreventiveInstanceContextResponse:
    acting_user_id = _extract_user_id(req)
    if acting_user_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing or invalid X-User-Id")
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")
    try:
        updated = FacilitiesPreventiveService.review_instance(
            db=db,
            instance_id=instance_id,
            body=body,
            acting_user_id=acting_user_id,
            accessible_venue_ids=allowed_venue_ids,
        )
    except ValueError as e:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    if updated is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Preventive instance not found or out of scope")
    return updated


@router.post(
    "/preventive/schedules",
    response_model=list[PreventiveScheduleResponse],
    status_code=status.HTTP_201_CREATED,
)
async def create_preventive_schedule(
    req: Request,
    body: PreventiveScheduleCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> list[PreventiveScheduleResponse]:
    acting_user_id = _extract_user_id(req)
    if acting_user_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing or invalid X-User-Id")

    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")

    try:
        created = FacilitiesPreventiveService.create_schedules(
            db=db,
            body=body,
            created_by_user_id=acting_user_id,
            accessible_venue_ids=allowed_venue_ids,
        )
        return created
    except ValueError as e:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    except SQLAlchemyError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{_FACILITIES_PREVENTIVE_SCHEMA_HINT} Error: {e!s}",
        ) from e


@router.get(
    "/tickets",
    response_model=TicketListResponse,
    status_code=status.HTTP_200_OK,
)
async def list_tickets(
    req: Request,
    venue_id: Optional[UUID] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> TicketListResponse:
    try:
        allowed_venue_ids = _extract_allowed_venue_ids(req)
        if not allowed_venue_ids:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")
        if venue_id is not None and venue_id not in allowed_venue_ids:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Venue not in allowed request scope")

        tickets, total = FacilitiesTicketService.list_tickets(
            db=db,
            accessible_venue_ids=allowed_venue_ids,
            venue_id=venue_id,
            status=status_filter,
            limit=limit,
            offset=offset,
        )
        return TicketListResponse(tickets=tickets, total=total)
    except HTTPException:
        raise
    except SQLAlchemyError as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Facilities ticketing schema or table may be missing. Error: {e!s}",
        ) from e


@router.get(
    "/analytics/overview",
    response_model=FacilitiesOverviewAnalyticsResponse,
    status_code=status.HTTP_200_OK,
)
async def get_overview_analytics(
    req: Request,
    start_date: date = Query(...),
    end_date: date = Query(...),
    as_of_date: Optional[date] = Query(default=None),
    venue_id: Optional[UUID] = Query(default=None),
    region: Optional[str] = Query(default=None, max_length=100),
    top_n: int = Query(default=5, ge=1, le=20),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> FacilitiesOverviewAnalyticsResponse:
    try:
        allowed_venue_ids = _extract_allowed_venue_ids(req)
        if not allowed_venue_ids:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")
        if venue_id is not None and venue_id not in allowed_venue_ids:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Venue not in allowed request scope")
        effective_as_of = as_of_date or end_date
        if end_date < start_date:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="end_date must be on or after start_date")
        if effective_as_of < start_date:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="as_of_date must be on or after start_date")

        return FacilitiesAnalyticsService.get_overview(
            db=db,
            accessible_venue_ids=allowed_venue_ids,
            start_date=start_date,
            end_date=end_date,
            as_of_date=effective_as_of,
            venue_id=venue_id,
            region=region,
            top_n=top_n,
        )
    except HTTPException:
        raise
    except SQLAlchemyError as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Facilities ticketing schema or table may be missing. Error: {e!s}",
        ) from e


@router.get(
    "/analytics/sla-performance",
    response_model=FacilitiesSlaPerformanceDetailedResponse,
    status_code=status.HTTP_200_OK,
)
async def get_sla_performance_analytics(
    req: Request,
    start_date: date = Query(...),
    end_date: date = Query(...),
    as_of_date: Optional[date] = Query(default=None),
    venue_id: Optional[UUID] = Query(default=None),
    region: Optional[str] = Query(default=None, max_length=100),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> FacilitiesSlaPerformanceDetailedResponse:
    try:
        allowed_venue_ids = _extract_allowed_venue_ids(req)
        if not allowed_venue_ids:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")
        if venue_id is not None and venue_id not in allowed_venue_ids:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Venue not in allowed request scope")
        effective_as_of = as_of_date or end_date
        if end_date < start_date:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="end_date must be on or after start_date")
        if effective_as_of < start_date:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="as_of_date must be on or after start_date")
        return FacilitiesAnalyticsService.get_sla_performance(
            db=db,
            accessible_venue_ids=allowed_venue_ids,
            start_date=start_date,
            end_date=end_date,
            as_of_date=effective_as_of,
            venue_id=venue_id,
            region=region,
        )
    except HTTPException:
        raise
    except SQLAlchemyError as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Facilities ticketing schema or table may be missing. Error: {e!s}",
        ) from e


@router.post(
    "/tickets",
    response_model=TicketResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_ticket(
    req: Request,
    body: TicketCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> TicketResponse:
    acting_user_id = _extract_user_id(req)
    if acting_user_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing or invalid X-User-Id")
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")
    if body.venue_id not in allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Venue not in allowed request scope")

    try:
        return FacilitiesTicketService.create_ticket(
            db=db,
            body=body,
            requested_by_user_id=acting_user_id,
        )
    except (ValueError, RuntimeError) as e:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    except IntegrityError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Ticket violates unique/constraint rules: {e!s}",
        ) from e
    except SQLAlchemyError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Facilities ticketing schema or table may be missing. Error: {e!s}",
        ) from e


@router.patch(
    "/tickets/{ticket_id}",
    response_model=TicketResponse,
    status_code=status.HTTP_200_OK,
)
async def update_ticket(
    req: Request,
    ticket_id: UUID,
    body: TicketUpdateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> TicketResponse:
    acting_user_id = _extract_user_id(req)
    if acting_user_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing or invalid X-User-Id")
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")

    try:
        updated = FacilitiesTicketService.update_ticket(
            db=db,
            ticket_id=ticket_id,
            body=body,
            acting_user_id=acting_user_id,
            accessible_venue_ids=allowed_venue_ids,
        )
    except (ValueError, RuntimeError) as e:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    except IntegrityError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Ticket violates unique/constraint rules: {e!s}",
        ) from e
    except SQLAlchemyError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Facilities ticketing schema or table may be missing. Error: {e!s}",
        ) from e
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ticket not found or out of scope")
    return updated


@router.get(
    "/tickets/{ticket_id}/timeline",
    response_model=TicketTimelineResponse,
    status_code=status.HTTP_200_OK,
)
async def get_ticket_timeline(
    req: Request,
    ticket_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> TicketTimelineResponse:
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")

    timeline = FacilitiesTicketService.get_ticket_timeline(
        db=db,
        ticket_id=ticket_id,
        accessible_venue_ids=allowed_venue_ids,
    )
    if timeline is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ticket not found or out of scope")
    return timeline


@router.get(
    "/tickets/{ticket_id}/messages",
    response_model=list[TicketMessageResponse],
    status_code=status.HTTP_200_OK,
)
async def list_ticket_messages(
    req: Request,
    ticket_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> list[TicketMessageResponse]:
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")

    messages = FacilitiesTicketService.list_ticket_messages(
        db=db,
        ticket_id=ticket_id,
        accessible_venue_ids=allowed_venue_ids,
    )
    if messages is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ticket not found or out of scope")
    return messages


@router.post(
    "/tickets/{ticket_id}/messages",
    response_model=TicketMessageResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_ticket_message(
    req: Request,
    ticket_id: UUID,
    body: TicketMessageCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> TicketMessageResponse:
    acting_user_id = _extract_user_id(req)
    if acting_user_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing or invalid X-User-Id")
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")

    try:
        created = FacilitiesTicketService.create_ticket_message(
            db=db,
            ticket_id=ticket_id,
            body=body,
            acting_user_id=acting_user_id,
            accessible_venue_ids=allowed_venue_ids,
        )
    except (ValueError, RuntimeError) as e:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    if created is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ticket not found or out of scope")
    return created


@router.get(
    "/tickets/{ticket_id}/info-requests",
    response_model=list[TicketInfoRequestResponse],
    status_code=status.HTTP_200_OK,
)
async def list_ticket_info_requests(
    req: Request,
    ticket_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> list[TicketInfoRequestResponse]:
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")

    rows = FacilitiesTicketService.list_ticket_info_requests(
        db=db,
        ticket_id=ticket_id,
        accessible_venue_ids=allowed_venue_ids,
    )
    if rows is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ticket not found or out of scope")
    return rows


@router.get(
    "/tickets/{ticket_id}/issue-attachments/{attachment_id}/content",
    status_code=status.HTTP_200_OK,
)
async def stream_issue_attachment_content(
    req: Request,
    ticket_id: UUID,
    attachment_id: UUID,
    range_header: Optional[str] = Header(default=None, alias="Range"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")
    try:
        content = FacilitiesTicketService.get_issue_attachment_content(
            db=db,
            ticket_id=ticket_id,
            attachment_id=attachment_id,
            accessible_venue_ids=allowed_venue_ids,
            range_header=range_header,
        )
    except BlobRangeNotSatisfiableError as e:
        raise HTTPException(
            status_code=status.HTTP_416_REQUESTED_RANGE_NOT_SATISFIABLE,
            detail="Requested range not satisfiable",
            headers={"Content-Range": f"bytes */{e.total_size}"},
        ) from e
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)
        ) from e
    except FileNotFoundError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e),
        ) from e
    except RuntimeError as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(e)
        ) from e
    if content is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Issue attachment not found or out of scope",
        )
    headers = {
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": _content_disposition_inline(content.original_file_name),
        "Content-Length": str(content.content_length),
    }
    if content.content_range is not None:
        headers["Content-Range"] = content.content_range
    if content.etag:
        headers["ETag"] = content.etag
    if content.last_modified is not None:
        headers["Last-Modified"] = format_datetime(content.last_modified)

    return StreamingResponse(
        content=content.chunks,
        status_code=content.status_code,
        media_type=content.content_type,
        headers=headers,
    )


@router.get(
    "/tickets/{ticket_id}/info-request-attachments/{attachment_id}/content",
    status_code=status.HTTP_200_OK,
)
async def stream_info_request_attachment_content(
    req: Request,
    ticket_id: UUID,
    attachment_id: UUID,
    range_header: Optional[str] = Header(default=None, alias="Range"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")
    try:
        content = FacilitiesTicketService.get_info_request_attachment_content(
            db=db,
            ticket_id=ticket_id,
            attachment_id=attachment_id,
            accessible_venue_ids=allowed_venue_ids,
            range_header=range_header,
        )
    except BlobRangeNotSatisfiableError as e:
        raise HTTPException(
            status_code=status.HTTP_416_REQUESTED_RANGE_NOT_SATISFIABLE,
            detail="Requested range not satisfiable",
            headers={"Content-Range": f"bytes */{e.total_size}"},
        ) from e
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)
        ) from e
    except FileNotFoundError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e),
        ) from e
    except RuntimeError as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(e)
        ) from e
    if content is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Info-request attachment not found or out of scope",
        )
    headers = {
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": _content_disposition_inline(content.original_file_name),
        "Content-Length": str(content.content_length),
    }
    if content.content_range is not None:
        headers["Content-Range"] = content.content_range
    if content.etag:
        headers["ETag"] = content.etag
    if content.last_modified is not None:
        headers["Last-Modified"] = format_datetime(content.last_modified)

    return StreamingResponse(
        content=content.chunks,
        status_code=content.status_code,
        media_type=content.content_type,
        headers=headers,
    )


@router.post(
    "/tickets/{ticket_id}/info-requests",
    response_model=TicketInfoRequestResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_ticket_info_request(
    req: Request,
    ticket_id: UUID,
    body: TicketInfoRequestCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> TicketInfoRequestResponse:
    acting_user_id = _extract_user_id(req)
    if acting_user_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing or invalid X-User-Id")
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")

    try:
        created = FacilitiesTicketService.create_ticket_info_request(
            db=db,
            ticket_id=ticket_id,
            body=body,
            acting_user_id=acting_user_id,
            accessible_venue_ids=allowed_venue_ids,
        )
    except ValueError as e:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    if created is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ticket not found or out of scope")
    return created


@router.post(
    "/tickets/{ticket_id}/info-requests/{info_request_id}/answer",
    response_model=TicketInfoRequestResponse,
    status_code=status.HTTP_200_OK,
)
async def answer_ticket_info_request(
    req: Request,
    ticket_id: UUID,
    info_request_id: UUID,
    body: TicketInfoRequestAnswerRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> TicketInfoRequestResponse:
    acting_user_id = _extract_user_id(req)
    if acting_user_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing or invalid X-User-Id")
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")

    try:
        updated = FacilitiesTicketService.answer_ticket_info_request(
            db=db,
            ticket_id=ticket_id,
            info_request_id=info_request_id,
            body=body,
            acting_user_id=acting_user_id,
            accessible_venue_ids=allowed_venue_ids,
        )
    except ValueError as e:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Info request not found or out of scope",
        )
    return updated


@router.post(
    "/tickets/{ticket_id}/approve",
    response_model=TicketResponse,
    status_code=status.HTTP_200_OK,
)
async def approve_ticket(
    req: Request,
    ticket_id: UUID,
    body: TicketApproveRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> TicketResponse:
    acting_user_id = _extract_user_id(req)
    if acting_user_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing or invalid X-User-Id")
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")
    try:
        updated = FacilitiesTicketService.approve_ticket(
            db=db,
            ticket_id=ticket_id,
            body=body,
            acting_user_id=acting_user_id,
            accessible_venue_ids=allowed_venue_ids,
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ticket not found, out of scope, not done, or already approved by this role",
        )
    return updated


@router.post(
    "/tickets/{ticket_id}/reject",
    response_model=TicketResponse,
    status_code=status.HTTP_200_OK,
)
async def reject_ticket(
    req: Request,
    ticket_id: UUID,
    body: TicketRejectRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> TicketResponse:
    acting_user_id = _extract_user_id(req)
    if acting_user_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing or invalid X-User-Id")
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")
    updated = FacilitiesTicketService.reject_ticket(
        db=db,
        ticket_id=ticket_id,
        body=body,
        acting_user_id=acting_user_id,
        accessible_venue_ids=allowed_venue_ids,
    )
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ticket not found, out of scope, or not done",
        )
    return updated


# ============================================================================
# Media Upload Endpoints
# ============================================================================

@router.post(
    "/media/upload-sessions",
    response_model=UploadSessionResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_upload_session(
    req: Request,
    body: UploadSessionCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> UploadSessionResponse:
    acting_user_id = _extract_user_id(req)
    if acting_user_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing or invalid X-User-Id")
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")
    try:
        return FacilitiesMediaService.create_upload_session(
            db=db,
            body=body,
            acting_user_id=acting_user_id,
            accessible_venue_ids=allowed_venue_ids,
        )
    except ValueError as e:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    except SQLAlchemyError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Database error: {e!s}",
        ) from e


@router.get(
    "/media/upload-sessions/{session_id}",
    response_model=UploadSessionResponse,
    status_code=status.HTTP_200_OK,
)
async def get_upload_session(
    req: Request,
    session_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> UploadSessionResponse:
    acting_user_id = _extract_user_id(req)
    if acting_user_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing or invalid X-User-Id")
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")
    try:
        return FacilitiesMediaService.get_upload_session(
            db=db,
            upload_session_id=session_id,
            acting_user_id=acting_user_id,
            accessible_venue_ids=allowed_venue_ids,
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e)) from e


@router.put(
    "/media/upload-sessions/{session_id}/parts/{part_no}",
    response_model=UploadSessionPartResponse,
    status_code=status.HTTP_200_OK,
)
async def upload_part(
    req: Request,
    session_id: UUID,
    part_no: int,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> UploadSessionPartResponse:
    acting_user_id = _extract_user_id(req)
    if acting_user_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing or invalid X-User-Id")
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")
    
    if part_no < 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Part number must be non-negative")
    
    # Read raw body bytes
    body_bytes = await req.body()
    if not body_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Request body is empty")
    
    checksum_sha256 = req.headers.get("x-checksum-sha256")
    
    try:
        return FacilitiesMediaService.upload_part(
            db=db,
            upload_session_id=session_id,
            part_no=part_no,
            content_bytes=body_bytes,
            acting_user_id=acting_user_id,
            accessible_venue_ids=allowed_venue_ids,
            checksum_sha256=checksum_sha256,
        )
    except ValueError as e:
        db.rollback()
        message = str(e)
        if "not found" in message.lower():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=message) from e
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=message) from e
    except SQLAlchemyError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Database error: {e!s}",
        ) from e


@router.post(
    "/media/upload-sessions/{session_id}/complete",
    response_model=UploadSessionCompleteResponse,
    status_code=status.HTTP_200_OK,
)
async def complete_upload_session(
    req: Request,
    session_id: UUID,
    body: UploadSessionCompleteRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> UploadSessionCompleteResponse:
    acting_user_id = _extract_user_id(req)
    if acting_user_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing or invalid X-User-Id")
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")
    try:
        return FacilitiesMediaService.complete_upload_session(
            db=db,
            upload_session_id=session_id,
            acting_user_id=acting_user_id,
            accessible_venue_ids=allowed_venue_ids,
        )
    except ValueError as e:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    except SQLAlchemyError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Database error: {e!s}",
        ) from e


@router.delete(
    "/media/upload-sessions/{session_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def abort_upload_session(
    req: Request,
    session_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> None:
    acting_user_id = _extract_user_id(req)
    if acting_user_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing or invalid X-User-Id")
    allowed_venue_ids = _extract_allowed_venue_ids(req)
    if not allowed_venue_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No allowed venues in request scope")
    try:
        FacilitiesMediaService.abort_upload_session(
            db=db,
            upload_session_id=session_id,
            acting_user_id=acting_user_id,
            accessible_venue_ids=allowed_venue_ids,
        )
    except ValueError as e:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e)) from e
    except SQLAlchemyError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Database error: {e!s}",
        ) from e
