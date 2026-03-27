"""
Staff Mix Optimizer — L4a internal endpoints.

Prefix: /workforce/analytics/staff-mix
All endpoints require S2S auth and resolve venue scope (defense in depth).
Wraps L4b responses in a consistent {meta, data} envelope.
"""

import logging
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.integrations.l4b_client import get_l4b_client
from app.services.workforce.display_resolver import resolve_employee_display_names
from app.services.workforce.venue_scope_resolver import (
    resolve_venue_ids_to_nostradamus_office_ids,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/workforce/analytics/staff-mix", tags=["staff-mix"])

try:
    import httpx
except ImportError:
    httpx = None  # type: ignore[assignment]


def _l4b_error_to_http(e: Exception, context: str = "staff mix") -> HTTPException:
    if httpx is not None and isinstance(e, (httpx.ConnectError, httpx.NetworkError)):
        return HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="L4b unreachable")
    return HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Error fetching {context}: {e}")


def _require_l4b():
    client = get_l4b_client()
    if not client:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="L4b not configured")
    return client


def _build_accountant_ids(
    resolved_venue_ids: Optional[List[str]],
    resolved_office_id: Optional[str],
    had_scope: bool,
) -> Optional[List[str]]:
    ids = list(resolved_venue_ids) if resolved_venue_ids else []
    if resolved_office_id and resolved_office_id not in ids:
        ids.append(resolved_office_id)
    if ids:
        return ids
    return [] if had_scope else None


def _meta(venue_ids, start_date, end_date, granularity=None):
    m = {"venue_ids": venue_ids or [], "start_date": start_date, "end_date": end_date}
    if granularity:
        m["granularity"] = granularity
    return m


@router.get("/summary")
async def get_summary(
    start_date: str = Query(...),
    end_date: str = Query(...),
    granularity: str = Query("monthly"),
    venue_ids: Optional[str] = Query(None, description="Comma-separated venue IDs"),
    office_id: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    venue_list = [v.strip() for v in venue_ids.split(",") if v.strip()] if venue_ids else None
    had_scope = bool(venue_list or office_id)
    resolved_vids, resolved_oid = resolve_venue_ids_to_nostradamus_office_ids(
        db, venue_ids=venue_list, office_id=office_id,
    )
    accountant_ids = _build_accountant_ids(resolved_vids, resolved_oid, had_scope)
    if accountant_ids is not None and len(accountant_ids) == 0:
        return {"meta": _meta(venue_list, start_date, end_date, granularity), "data": {"periods": []}}
    try:
        client = _require_l4b()
        data = await client.fetch_staff_mix_summary(start_date, end_date, granularity, accountant_ids)
        return {"meta": _meta(venue_list, start_date, end_date, granularity), "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Staff mix summary failed: %s", e)
        raise _l4b_error_to_http(e, "staff mix summary")


@router.get("/compliance")
async def get_compliance(
    start_date: str = Query(...),
    end_date: str = Query(...),
    granularity: str = Query("monthly"),
    venue_ids: Optional[str] = Query(None),
    office_id: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    venue_list = [v.strip() for v in venue_ids.split(",") if v.strip()] if venue_ids else None
    had_scope = bool(venue_list or office_id)
    resolved_vids, resolved_oid = resolve_venue_ids_to_nostradamus_office_ids(
        db, venue_ids=venue_list, office_id=office_id,
    )
    accountant_ids = _build_accountant_ids(resolved_vids, resolved_oid, had_scope)
    if accountant_ids is not None and len(accountant_ids) == 0:
        return {"meta": _meta(venue_list, start_date, end_date, granularity), "data": {"periods": [], "shift_coverage_matrix": [], "simulator_aggregates": {}, "upcoming_risk_flags": []}}
    try:
        client = _require_l4b()
        data = await client.fetch_staff_mix_compliance(start_date, end_date, granularity, accountant_ids)
        return {"meta": _meta(venue_list, start_date, end_date, granularity), "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Staff mix compliance failed: %s", e)
        raise _l4b_error_to_http(e, "staff mix compliance")


@router.get("/retention")
async def get_retention(
    start_date: str = Query(...),
    end_date: str = Query(...),
    venue_ids: Optional[str] = Query(None),
    office_id: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    venue_list = [v.strip() for v in venue_ids.split(",") if v.strip()] if venue_ids else None
    had_scope = bool(venue_list or office_id)
    resolved_vids, resolved_oid = resolve_venue_ids_to_nostradamus_office_ids(
        db, venue_ids=venue_list, office_id=office_id,
    )
    accountant_ids = _build_accountant_ids(resolved_vids, resolved_oid, had_scope)
    if accountant_ids is not None and len(accountant_ids) == 0:
        return {"meta": _meta(venue_list, start_date, end_date), "data": {"hiring_mix": [], "retention_cohorts": [], "absence_by_age_band": []}}
    try:
        client = _require_l4b()
        data = await client.fetch_staff_mix_retention(start_date, end_date, accountant_ids)
        return {"meta": _meta(venue_list, start_date, end_date), "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Staff mix retention failed: %s", e)
        raise _l4b_error_to_http(e, "staff mix retention")


@router.get("/employees")
async def get_employees(
    start_date: str = Query(...),
    end_date: str = Query(...),
    venue_ids: Optional[str] = Query(None),
    office_id: Optional[str] = Query(None),
    limit: int = Query(200, ge=1, le=1000),
    offset: int = Query(0, ge=0),
    sort_by: str = Query("age_band"),
    sort_dir: str = Query("asc"),
    age_band_filter: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    venue_list = [v.strip() for v in venue_ids.split(",") if v.strip()] if venue_ids else None
    had_scope = bool(venue_list or office_id)
    resolved_vids, resolved_oid = resolve_venue_ids_to_nostradamus_office_ids(
        db, venue_ids=venue_list, office_id=office_id,
    )
    accountant_ids = _build_accountant_ids(resolved_vids, resolved_oid, had_scope)
    if accountant_ids is not None and len(accountant_ids) == 0:
        return {"meta": _meta(venue_list, start_date, end_date), "data": {"rows": [], "total": 0, "limit": limit, "offset": offset}}
    try:
        client = _require_l4b()
        data = await client.fetch_staff_mix_employees(
            start_date, end_date, accountant_ids, limit, offset, sort_by, sort_dir, age_band_filter,
        )
        rows = data.get("rows", []) if isinstance(data, dict) else []
        employee_ids = [str(r.get("employee_id", "")) for r in rows if isinstance(r, dict) and r.get("employee_id")]
        employee_names = resolve_employee_display_names(db, employee_ids) if employee_ids else {}
        if employee_names:
            for row in rows:
                if not isinstance(row, dict):
                    continue
                eid = str(row.get("employee_id", "")).lower()
                row["employee_display_name"] = employee_names.get(eid, "Employee")
        return {"meta": _meta(venue_list, start_date, end_date), "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Staff mix employees failed: %s", e)
        raise _l4b_error_to_http(e, "staff mix employees")
