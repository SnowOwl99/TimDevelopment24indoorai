"""HR Dashboard API — headcount, contract expiry, onboarding pipeline, salary overview."""

from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.services.hr.dashboard_service import HRDashboardService
from sqlalchemy.orm import Session

router = APIRouter(prefix="/hr/dashboard", tags=["hr", "dashboard"])


@router.get("/headcount")
async def get_headcount(
    venue_id: Optional[UUID] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Headcount by venue, contract type, employment type."""
    vid = str(venue_id) if venue_id else None
    return HRDashboardService.get_headcount(db, venue_id=vid)


@router.get("/contract-expiry")
async def get_contract_expiry(
    days_ahead: int = Query(90, ge=1, le=365),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Upcoming contract expirations within days_ahead."""
    return HRDashboardService.get_contract_expiry_calendar(db, days_ahead=days_ahead)


@router.get("/onboarding-pipeline")
async def get_onboarding_pipeline(
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Onboarding pipeline counts by loket_status."""
    return HRDashboardService.get_onboarding_pipeline(db)


@router.get("/salary-overview")
async def get_salary_overview(
    venue_id: Optional[UUID] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Salary distribution by venue/employee type."""
    vid = str(venue_id) if venue_id else None
    return HRDashboardService.get_salary_overview(db, venue_id=vid)
