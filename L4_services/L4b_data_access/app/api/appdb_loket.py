"""
App DB Loket read-only endpoints.

Data access layer: queries loket.* tables populated by L5d sync jobs or on-demand fetches.
Used by HR configuration, venue management, and contract management.
"""

import logging
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import text
from typing import Optional

from app.core.config import settings
from app.core.s2s_auth import require_internal_auth
from app.db.session import get_app_db_session

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/appdb/loket",
    tags=["appdb-loket"],
    dependencies=[Depends(require_internal_auth)],
)


def _ensure_app_db():
    if not settings.app_database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="APP_DATABASE_URL not configured",
        )


def _handle_error(prefix: str, error: Exception):
    logger.exception("%s: %s", prefix, error)
    raise HTTPException(status_code=500, detail=f"{prefix}: {error}")


@router.get("/employers")
async def get_employers():
    """List all Loket employers from synced loket.Employers."""
    _ensure_app_db()
    try:
        with get_app_db_session() as db:
            rows = db.execute(text("""
                SELECT
                    CAST(EmployerId AS NVARCHAR(36)) AS employer_id,
                    ExternalEmployerId AS external_employer_id,
                    Name AS name,
                    CountryCode AS country_code,
                    IsActive AS is_active,
                    SyncedAt AS synced_at
                FROM loket.Employers
                WHERE IsActive = 1
                ORDER BY Name
            """)).fetchall()
            return {"data": [dict(r._mapping) for r in rows], "count": len(rows)}
    except HTTPException:
        raise
    except Exception as e:
        _handle_error("Failed to fetch loket employers", e)


@router.get("/payroll-administrations")
async def get_payroll_administrations(employer_id: Optional[str] = Query(None)):
    """List payroll administrations, optionally filtered by employer."""
    _ensure_app_db()
    try:
        with get_app_db_session() as db:
            query = """
                SELECT
                    CAST(pa.AdministrationId AS NVARCHAR(36)) AS administration_id,
                    pa.ExternalAdministrationId AS external_administration_id,
                    CAST(pa.EmployerId AS NVARCHAR(36)) AS employer_id,
                    pa.Name AS name,
                    e.Name AS employer_name,
                    pa.IsActive AS is_active,
                    pa.SyncedAt AS synced_at
                FROM loket.PayrollAdministrations pa
                JOIN loket.Employers e ON e.EmployerId = pa.EmployerId
                WHERE pa.IsActive = 1
            """
            params = {}
            if employer_id:
                query += " AND CAST(pa.EmployerId AS NVARCHAR(36)) = :employer_id"
                params["employer_id"] = employer_id
            query += " ORDER BY e.Name, pa.Name"
            rows = db.execute(text(query), params).fetchall()
            return {"data": [dict(r._mapping) for r in rows], "count": len(rows)}
    except HTTPException:
        raise
    except Exception as e:
        _handle_error("Failed to fetch payroll administrations", e)


@router.get("/functions")
async def get_functions(
    employer_id: Optional[str] = Query(None),
    external_employer_id: Optional[str] = Query(None),
):
    """List Loket functions, optionally filtered by employer (internal or external ID)."""
    _ensure_app_db()
    try:
        with get_app_db_session() as db:
            query = """
                SELECT
                    CAST(f.FunctionId AS NVARCHAR(36)) AS function_id,
                    f.ExternalFunctionId AS external_function_id,
                    CAST(f.EmployerId AS NVARCHAR(36)) AS employer_id,
                    f.Name AS name,
                    f.Code AS code,
                    e.Name AS employer_name,
                    f.IsActive AS is_active
                FROM loket.Functions f
                JOIN loket.Employers e ON e.EmployerId = f.EmployerId
                WHERE f.IsActive = 1
            """
            params = {}
            if external_employer_id:
                query += " AND e.ExternalEmployerId = :ext_eid"
                params["ext_eid"] = external_employer_id
            elif employer_id:
                query += " AND CAST(f.EmployerId AS NVARCHAR(36)) = :employer_id"
                params["employer_id"] = employer_id
            query += " ORDER BY e.Name, f.Name"
            rows = db.execute(text(query), params).fetchall()
            return {"data": [dict(r._mapping) for r in rows], "count": len(rows)}
    except HTTPException:
        raise
    except Exception as e:
        _handle_error("Failed to fetch loket functions", e)


@router.get("/document-templates")
async def get_document_templates(
    employer_id: Optional[str] = Query(None),
    external_employer_id: Optional[str] = Query(None),
):
    """List document templates, optionally filtered by employer (internal or external ID)."""
    _ensure_app_db()
    try:
        with get_app_db_session() as db:
            query = """
                SELECT
                    CAST(dt.TemplateId AS NVARCHAR(36)) AS template_id,
                    dt.ExternalTemplateId AS external_template_id,
                    CAST(dt.EmployerId AS NVARCHAR(36)) AS employer_id,
                    dt.Description AS description,
                    dt.TargetCategory AS target_category,
                    dt.Year AS year,
                    e.Name AS employer_name,
                    dt.IsActive AS is_active
                FROM loket.DocumentTemplates dt
                JOIN loket.Employers e ON e.EmployerId = dt.EmployerId
                WHERE dt.IsActive = 1
            """
            params = {}
            if external_employer_id:
                query += " AND e.ExternalEmployerId = :ext_eid"
                params["ext_eid"] = external_employer_id
            elif employer_id:
                query += " AND CAST(dt.EmployerId AS NVARCHAR(36)) = :employer_id"
                params["employer_id"] = employer_id
            query += " ORDER BY e.Name, dt.Description"
            rows = db.execute(text(query), params).fetchall()
            return {"data": [dict(r._mapping) for r in rows], "count": len(rows)}
    except HTTPException:
        raise
    except Exception as e:
        _handle_error("Failed to fetch document templates", e)
