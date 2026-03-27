"""
App DB SpendCloud read-only endpoints.

Data access layer: queries spendcloud.* tables populated by L5d sync jobs.
No business logic here — parameterized queries and aggregates only.
"""

import logging
from datetime import date
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import text

from app.core.config import settings
from app.core.s2s_auth import require_internal_auth
from app.db.session import get_app_db_session

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/appdb/spendcloud",
    tags=["appdb-spendcloud"],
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


def _in_clause(prefix: str, values: List[Any]) -> tuple[str, Dict[str, Any]]:
    """Build a parameterized IN clause."""
    if not values:
        return "1=0", {}
    params = {f"{prefix}_{i}": v for i, v in enumerate(values)}
    placeholders = ", ".join(f":{k}" for k in params)
    return f"({placeholders})", params


# -----------------------------------------------------------------------
# Response models
# -----------------------------------------------------------------------

class InvoiceRow(BaseModel):
    invoice_id: Optional[str] = None
    source_id: int
    administration_name: Optional[str] = None
    relation_name: Optional[str] = None
    invoice_date: Optional[date] = None
    journal_number: Optional[str] = None
    payment_reference: Optional[str] = None
    our_payment_reference: Optional[str] = None
    status_description: Optional[str] = None
    status_id: Optional[int] = None
    total_amount: Optional[float] = None
    total_amount_ex_vat: Optional[float] = None
    vat_amount: Optional[float] = None


class AdministrationRow(BaseModel):
    administration_id: Optional[str] = None
    source_id: int
    number: Optional[str] = None
    export_number: Optional[str] = None
    name: str


class RelationRow(BaseModel):
    relation_id: Optional[str] = None
    source_id: int
    number: Optional[str] = None
    name: str
    vat_number: Optional[str] = None
    coc_number: Optional[str] = None
    city: Optional[str] = None


class SpendCloudSummary(BaseModel):
    total_invoices: int = 0
    total_value: float = 0
    total_vat: float = 0
    unique_vendors: int = 0
    unique_administrations: int = 0
    last_synced_at: Optional[str] = None


# -----------------------------------------------------------------------
# Endpoints
# -----------------------------------------------------------------------

@router.get("/invoices")
async def get_invoices(
    date_from: Optional[date] = None,
    date_to: Optional[date] = None,
    administration_id: Optional[int] = None,
    status_id: Optional[int] = None,
    limit: int = Query(default=500, le=10000),
    offset: int = Query(default=0, ge=0),
):
    """List invoices from synced spendcloud data with optional filters."""
    _ensure_app_db()
    try:
        with get_app_db_session() as db:
            where_parts = ["1=1"]
            params: Dict[str, Any] = {"limit": limit, "offset": offset}

            if date_from:
                where_parts.append("i.InvoiceDate >= :date_from")
                params["date_from"] = str(date_from)
            if date_to:
                where_parts.append("i.InvoiceDate <= :date_to")
                params["date_to"] = str(date_to)
            if administration_id:
                where_parts.append("i.AdministrationSourceId = :admin_id")
                params["admin_id"] = administration_id
            if status_id:
                where_parts.append("i.InvoiceStatusId = :status_id")
                params["status_id"] = status_id

            where = " AND ".join(where_parts)

            rows = db.execute(text(f"""
                SELECT
                    CAST(i.InvoiceId AS NVARCHAR(36)) AS invoice_id,
                    i.SourceId AS source_id,
                    a.Name AS administration_name,
                    r.Name AS relation_name,
                    i.InvoiceDate AS invoice_date,
                    i.JournalNumber AS journal_number,
                    i.PaymentReference AS payment_reference,
                    i.OurPaymentReference AS our_payment_reference,
                    s.Description AS status_description,
                    i.InvoiceStatusId AS status_id,
                    i.TotalAmount AS total_amount,
                    i.TotalAmountExVat AS total_amount_ex_vat,
                    i.VatAmount AS vat_amount
                FROM spendcloud.Invoices i
                LEFT JOIN spendcloud.Administrations a ON i.AdministrationSourceId = a.SourceId
                LEFT JOIN spendcloud.Relations r ON i.RelationSourceId = r.SourceId
                LEFT JOIN spendcloud.InvoiceStatuses s ON i.InvoiceStatusId = s.SourceId
                WHERE {where}
                ORDER BY i.InvoiceDate DESC
                OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY
            """), params).fetchall()

            return {
                "data": [dict(r._mapping) for r in rows],
                "count": len(rows),
                "offset": offset,
                "limit": limit,
            }
    except HTTPException:
        raise
    except Exception as e:
        _handle_error("spendcloud invoices", e)


def _parse_int_list(value: Optional[str]) -> List[int]:
    """Parse comma-separated string into list of ints; empty or None returns []."""
    if not value or not value.strip():
        return []
    return [int(x.strip()) for x in value.split(",") if x.strip().isdigit()]


@router.get("/invoices/by-payment-refs")
async def get_invoices_by_payment_refs(
    refs: str = Query(..., description="Comma-separated payment references to look up"),
    administration_source_id: Optional[str] = Query(
        None,
        description="Optional comma-separated AdministrationSourceId(s) to filter by venue (administration)",
    ),
    relation_source_id: Optional[str] = Query(
        None,
        description="Optional comma-separated RelationSourceId(s) to filter by creditor (relation)",
    ),
):
    """Look up invoices by payment reference. Uses LTRIM/RTRIM on column for whitespace; collation is case-insensitive. Used for reminder reconciliation."""
    _ensure_app_db()
    ref_list = [r.strip() for r in refs.split(",") if r.strip()]
    if not ref_list:
        return {"data": [], "count": 0}

    admin_ids = _parse_int_list(administration_source_id)
    rel_ids = _parse_int_list(relation_source_id)

    try:
        with get_app_db_session() as db:
            in_sql, params = _in_clause("ref", ref_list)
            # Index-friendly: no LOWER() on column (Latin1_General_CI_AS is case-insensitive). LTRIM/RTRIM on column handles DB whitespace.
            where_parts = [f"LTRIM(RTRIM(i.PaymentReference)) IN {in_sql}"]
            if admin_ids:
                admin_placeholders = ", ".join(f":admin_{j}" for j in range(len(admin_ids)))
                where_parts.append(f"i.AdministrationSourceId IN ({admin_placeholders})")
                for j, aid in enumerate(admin_ids):
                    params[f"admin_{j}"] = aid
            if rel_ids:
                rel_placeholders = ", ".join(f":rel_{j}" for j in range(len(rel_ids)))
                where_parts.append(f"i.RelationSourceId IN ({rel_placeholders})")
                for j, rid in enumerate(rel_ids):
                    params[f"rel_{j}"] = rid
            where_sql = " AND ".join(where_parts)

            rows = db.execute(text(f"""
                SELECT
                    CAST(i.InvoiceId AS NVARCHAR(36)) AS invoice_id,
                    i.SourceId AS source_id,
                    i.AdministrationSourceId AS administration_source_id,
                    i.RelationSourceId AS relation_source_id,
                    a.Name AS administration_name,
                    r.Name AS relation_name,
                    i.InvoiceDate AS invoice_date,
                    i.JournalNumber AS journal_number,
                    i.PaymentReference AS payment_reference,
                    i.InvoiceStatusId AS status_id,
                    s.Description AS status_description,
                    i.TotalAmount AS total_amount
                FROM spendcloud.Invoices i
                LEFT JOIN spendcloud.Administrations a ON i.AdministrationSourceId = a.SourceId
                LEFT JOIN spendcloud.Relations r ON i.RelationSourceId = r.SourceId
                LEFT JOIN spendcloud.InvoiceStatuses s ON i.InvoiceStatusId = s.SourceId
                WHERE {where_sql}
            """), params).fetchall()

            return {
                "data": [dict(r._mapping) for r in rows],
                "count": len(rows),
            }
    except HTTPException:
        raise
    except Exception as e:
        _handle_error("spendcloud payment ref lookup", e)


@router.get("/administrations")
async def get_administrations():
    """List all SpendCloud administrations (venue entities)."""
    _ensure_app_db()
    try:
        with get_app_db_session() as db:
            rows = db.execute(text("""
                SELECT
                    CAST(AdministrationId AS NVARCHAR(36)) AS administration_id,
                    SourceId AS source_id,
                    Number AS number,
                    ExportNumber AS export_number,
                    Name AS name
                FROM spendcloud.Administrations
                WHERE Active = 1
                ORDER BY Number
            """)).fetchall()
            return {"data": [dict(r._mapping) for r in rows], "count": len(rows)}
    except HTTPException:
        raise
    except Exception as e:
        _handle_error("spendcloud administrations", e)


@router.get("/relations")
async def get_relations(
    search: Optional[str] = None,
    limit: int = Query(default=100, le=1000),
):
    """List creditor/vendor relations."""
    _ensure_app_db()
    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {"limit": limit}
            where = "Active = 1 AND Deleted = 0"
            if search:
                where += " AND (Name LIKE :search OR VatNumber LIKE :search OR Number LIKE :search)"
                params["search"] = f"%{search}%"

            rows = db.execute(text(f"""
                SELECT TOP (:limit)
                    CAST(RelationId AS NVARCHAR(36)) AS relation_id,
                    SourceId AS source_id,
                    Number AS number,
                    Name AS name,
                    VatNumber AS vat_number,
                    CocNumber AS coc_number,
                    City AS city
                FROM spendcloud.Relations
                WHERE {where}
                ORDER BY Name
            """), params).fetchall()
            return {"data": [dict(r._mapping) for r in rows], "count": len(rows)}
    except HTTPException:
        raise
    except Exception as e:
        _handle_error("spendcloud relations", e)


@router.get("/summary")
async def get_summary():
    """Aggregate summary stats from synced spendcloud data."""
    _ensure_app_db()
    try:
        with get_app_db_session() as db:
            row = db.execute(text("""
                SELECT
                    COUNT(*) AS total_invoices,
                    COALESCE(SUM(TotalAmount), 0) AS total_value,
                    COALESCE(SUM(VatAmount), 0) AS total_vat,
                    COUNT(DISTINCT RelationSourceId) AS unique_vendors,
                    COUNT(DISTINCT AdministrationSourceId) AS unique_administrations,
                    MAX(LastSyncedAt) AS last_synced_at
                FROM spendcloud.Invoices
            """)).fetchone()

            if row is None:
                return SpendCloudSummary()
            m = dict(row._mapping)
            m["last_synced_at"] = str(m["last_synced_at"]) if m.get("last_synced_at") else None
            return m
    except HTTPException:
        raise
    except Exception as e:
        _handle_error("spendcloud summary", e)
