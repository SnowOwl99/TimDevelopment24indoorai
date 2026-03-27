"""
Bureau de Wit (BDW) analytics endpoints.

Internal endpoints for L3 Gateway to fetch BDW inspection/audit data.
L3 sends venue_ids that are already BDW LocationId strings (resolved via
venue-access).  This layer passes them through to L4b for SQL filtering.
"""

import logging
from datetime import date
from typing import Optional, List

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.s2s_auth import require_internal_auth
from app.integrations.l4b_client import get_l4b_client

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/internal/bdw-analytics", tags=["bdw-analytics"])

MAX_DATE_RANGE_DAYS = 365


def _require_l4b():
    client = get_l4b_client()
    if not client:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="L4b Data Access not configured",
        )
    return client


def _resolve_bdw_scope(
    venue_ids: Optional[List[str]],
) -> Optional[List[str]]:
    """Pass through BDW location IDs from L3.

    L3 already resolves user venues to BDW LocationId strings via the
    venue-access endpoint (getUserAccessibleOfficeIds with source_system=
    'bureau-de-wit').  No re-resolution needed here — just pass them through
    to L4b.

    Returns None only when no venue_ids were provided (= unrestricted).
    Returns [] when the user explicitly has zero accessible venues.
    """
    if venue_ids is None:
        return None
    return venue_ids


@router.get("/audit-reports")
async def get_audit_reports(
    start_date: date = Query(...),
    end_date: date = Query(...),
    venue_ids: Optional[List[str]] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    service_id: str = Depends(require_internal_auth),
):
    l4b = _require_l4b()
    location_ids = _resolve_bdw_scope(venue_ids)
    try:
        return await l4b.fetch_bdw_audit_reports(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            location_ids=location_ids,
            page=page,
            page_size=page_size,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("BDW audit-reports failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Failed to fetch BDW audit reports")


@router.get("/latest-audit-per-venue")
async def get_latest_audit_per_venue(
    start_date: date = Query(...),
    end_date: date = Query(...),
    venue_ids: Optional[List[str]] = Query(None),
    service_id: str = Depends(require_internal_auth),
):
    l4b = _require_l4b()
    location_ids = _resolve_bdw_scope(venue_ids)
    try:
        return await l4b.fetch_bdw_latest_audit_per_venue(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            location_ids=location_ids,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("BDW latest-audit-per-venue failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Failed to fetch BDW latest audit per venue")


@router.get("/section-scores")
async def get_section_scores(
    start_date: date = Query(...),
    end_date: date = Query(...),
    venue_ids: Optional[List[str]] = Query(None),
    service_id: str = Depends(require_internal_auth),
):
    l4b = _require_l4b()
    location_ids = _resolve_bdw_scope(venue_ids)
    try:
        return await l4b.fetch_bdw_section_scores(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            location_ids=location_ids,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("BDW section-scores failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Failed to fetch BDW section scores")


@router.get("/problem-questions")
async def get_problem_questions(
    start_date: date = Query(...),
    end_date: date = Query(...),
    venue_ids: Optional[List[str]] = Query(None),
    colors: str = Query("RED,YELLOW"),
    action_status: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    service_id: str = Depends(require_internal_auth),
):
    l4b = _require_l4b()
    location_ids = _resolve_bdw_scope(venue_ids)
    try:
        return await l4b.fetch_bdw_problem_questions(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            location_ids=location_ids,
            colors=colors,
            action_status=action_status,
            page=page,
            page_size=page_size,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("BDW problem-questions failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Failed to fetch BDW problem questions")


@router.get("/venue-category-matrix")
async def get_venue_category_matrix(
    start_date: date = Query(...),
    end_date: date = Query(...),
    venue_ids: Optional[List[str]] = Query(None),
    service_id: str = Depends(require_internal_auth),
):
    l4b = _require_l4b()
    location_ids = _resolve_bdw_scope(venue_ids)
    try:
        return await l4b.fetch_bdw_venue_category_matrix(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            location_ids=location_ids,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("BDW venue-category-matrix failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Failed to fetch BDW venue category matrix")


@router.get("/venue-topic-matrix")
async def get_venue_topic_matrix(
    start_date: date = Query(...),
    end_date: date = Query(...),
    chapter_key: str = Query(...),
    venue_ids: Optional[List[str]] = Query(None),
    service_id: str = Depends(require_internal_auth),
):
    l4b = _require_l4b()
    location_ids = _resolve_bdw_scope(venue_ids)
    try:
        return await l4b.fetch_bdw_venue_topic_matrix(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            chapter_key=chapter_key,
            location_ids=location_ids,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("BDW venue-topic-matrix failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Failed to fetch BDW venue topic matrix")


@router.get("/venue-question-matrix")
async def get_venue_question_matrix(
    start_date: date = Query(...),
    end_date: date = Query(...),
    topic_key: str = Query(...),
    venue_ids: Optional[List[str]] = Query(None),
    service_id: str = Depends(require_internal_auth),
):
    l4b = _require_l4b()
    location_ids = _resolve_bdw_scope(venue_ids)
    try:
        return await l4b.fetch_bdw_venue_question_matrix(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            topic_key=topic_key,
            location_ids=location_ids,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("BDW venue-question-matrix failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Failed to fetch BDW venue question matrix")


@router.get("/venue-trend-summary")
async def get_venue_trend_summary(
    end_date: date = Query(...),
    venue_ids: Optional[List[str]] = Query(None),
    service_id: str = Depends(require_internal_auth),
):
    l4b = _require_l4b()
    location_ids = _resolve_bdw_scope(venue_ids)
    try:
        return await l4b.fetch_bdw_venue_trend_summary(
            end_date=end_date.isoformat(),
            location_ids=location_ids,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("BDW venue-trend-summary failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Failed to fetch BDW venue trend summary")


@router.get("/score-trend")
async def get_score_trend(
    start_date: date = Query(...),
    end_date: date = Query(...),
    venue_ids: Optional[List[str]] = Query(None),
    group_by: str = Query("month"),
    service_id: str = Depends(require_internal_auth),
):
    l4b = _require_l4b()
    location_ids = _resolve_bdw_scope(venue_ids)
    try:
        return await l4b.fetch_bdw_score_trend(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            location_ids=location_ids,
            group_by=group_by,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("BDW score-trend failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Failed to fetch BDW score trend")


@router.get("/topic-questions")
async def get_topic_questions(
    start_date: date = Query(...),
    end_date: date = Query(...),
    topic_key: str = Query(...),
    venue_ids: Optional[List[str]] = Query(None),
    service_id: str = Depends(require_internal_auth),
):
    l4b = _require_l4b()
    location_ids = _resolve_bdw_scope(venue_ids)
    try:
        return await l4b.fetch_bdw_topic_questions(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            topic_key=topic_key,
            location_ids=location_ids,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("BDW topic-questions failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Failed to fetch BDW topic questions")


@router.get("/question-venue-scores")
async def get_question_venue_scores(
    start_date: date = Query(...),
    end_date: date = Query(...),
    question_key: str = Query(...),
    venue_ids: Optional[List[str]] = Query(None),
    service_id: str = Depends(require_internal_auth),
):
    l4b = _require_l4b()
    location_ids = _resolve_bdw_scope(venue_ids)
    try:
        return await l4b.fetch_bdw_question_venue_scores(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            question_key=question_key,
            location_ids=location_ids,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("BDW question-venue-scores failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Failed to fetch BDW question venue scores")


@router.get("/color-distribution")
async def get_color_distribution(
    start_date: date = Query(...),
    end_date: date = Query(...),
    venue_ids: Optional[List[str]] = Query(None),
    group_by: str = Query("month"),
    service_id: str = Depends(require_internal_auth),
):
    l4b = _require_l4b()
    location_ids = _resolve_bdw_scope(venue_ids)
    try:
        return await l4b.fetch_bdw_color_distribution(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            location_ids=location_ids,
            group_by=group_by,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("BDW color-distribution failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Failed to fetch BDW color distribution")
