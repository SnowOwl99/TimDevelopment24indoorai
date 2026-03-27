"""
App DB Exact Online read-only endpoints.

Data access layer: queries exact.* tables populated by L5d sync jobs.
Used by venue management and other frontends to list Exact divisions.
"""

import logging
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text

from app.core.config import settings
from app.core.s2s_auth import require_internal_auth
from app.db.session import get_app_db_session

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/appdb/exact",
    tags=["appdb-exact"],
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


@router.get("/divisions")
async def get_divisions():
    """List all Exact Online divisions from synced exact.Divisions."""
    _ensure_app_db()
    try:
        with get_app_db_session() as db:
            rows = db.execute(text("""
                SELECT
                    CAST(DivisionId AS NVARCHAR(36)) AS division_id,
                    SourceId AS source_id,
                    DivisionCode AS division_code,
                    DivisionName AS division_name,
                    Description AS description,
                    Country AS country,
                    Currency AS currency,
                    Status AS status
                FROM exact.Divisions
                ORDER BY DivisionCode
            """)).fetchall()
            return {"data": [dict(r._mapping) for r in rows], "count": len(rows)}
    except HTTPException:
        raise
    except Exception as e:
        _handle_error("exact divisions", e)


@router.get("/divisions/by-id/{division_id}")
async def get_division_by_id(division_id: str):
    """
    Get one Exact division by DivisionId (GUID).
    Used to resolve VenueMapping.source_venue_id (Exact DivisionId) to DivisionCode.
    """
    _ensure_app_db()
    try:
        with get_app_db_session() as db:
            row = db.execute(
                text("""
                SELECT
                    CAST(DivisionId AS NVARCHAR(36)) AS division_id,
                    SourceId AS source_id,
                    DivisionCode AS division_code,
                    DivisionName AS division_name,
                    Description AS description,
                    Country AS country,
                    Currency AS currency,
                    Status AS status
                FROM exact.Divisions
                WHERE DivisionId = CAST(:division_id AS UNIQUEIDENTIFIER)
                """),
                {"division_id": division_id.strip()},
            ).fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Division not found")
            return {"data": dict(row._mapping)}
    except HTTPException:
        raise
    except Exception as e:
        _handle_error("exact division by id", e)


@router.get("/accounts")
async def get_accounts(
    division_code: int,
    name: str | None = None,
    code: str | None = None,
    suppliers_only: bool = True,
):
    """
    List Exact Accounts for a division. Optional filters: name, code.
    Default suppliers_only=True for creditor lookup (IsSupplier=1).
    """
    _ensure_app_db()
    try:
        with get_app_db_session() as db:
            sql = """
                SELECT
                    CAST(AccountId AS NVARCHAR(36)) AS account_id,
                    CAST(ExactId AS NVARCHAR(36)) AS exact_id,
                    DivisionCode AS division_code,
                    Code AS code,
                    Name AS name,
                    IsSupplier AS is_supplier,
                    Status AS status
                FROM exact.Accounts
                WHERE DivisionCode = :division_code
            """
            params: dict = {"division_code": division_code}
            if suppliers_only:
                sql += " AND IsSupplier = 1"
            if name and name.strip():
                sql += " AND LTRIM(RTRIM(Name)) = LTRIM(RTRIM(:name))"
                params["name"] = name.strip()
            if code and code.strip():
                sql += " AND LTRIM(RTRIM(Code)) = LTRIM(RTRIM(:code))"
                params["code"] = code.strip()
            sql += " ORDER BY Name"
            rows = db.execute(text(sql), params).fetchall()
            return {"data": [dict(r._mapping) for r in rows], "count": len(rows)}
    except HTTPException:
        raise
    except Exception as e:
        _handle_error("exact accounts", e)


@router.get("/purchase-invoices")
async def get_purchase_invoices(
    division_code: int,
    supplier: str | None = None,
    refs: str | None = None,
):
    """
    List Exact PurchaseInvoices for a division. Optional: filter by supplier (GUID),
    refs (comma-separated) matched against PaymentReference or YourRef.
    Used for reminder reconciliation (invoice received/paid).
    """
    _ensure_app_db()
    try:
        with get_app_db_session() as db:
            sql = """
                SELECT
                    CAST(PurchaseInvoiceId AS NVARCHAR(36)) AS purchase_invoice_id,
                    CAST(ExactId AS NVARCHAR(36)) AS exact_id,
                    DivisionCode AS division_code,
                    CAST(Supplier AS NVARCHAR(36)) AS supplier,
                    EntryNumber AS entry_number,
                    PaymentReference AS payment_reference,
                    YourRef AS your_ref,
                    Status AS status,
                    Amount AS amount,
                    InvoiceDate AS invoice_date,
                    DueDate AS due_date
                FROM exact.PurchaseInvoices
                WHERE DivisionCode = :division_code
            """
            params: dict = {"division_code": division_code}
            if supplier and supplier.strip():
                sql += " AND Supplier = CAST(:supplier AS UNIQUEIDENTIFIER)"
                params["supplier"] = supplier.strip()
            if refs and refs.strip():
                ref_list = [r.strip() for r in refs.split(",") if r.strip()]
                if ref_list:
                    placeholders = ", ".join(f":ref_{i}" for i in range(len(ref_list)))
                    sql += f" AND (LTRIM(RTRIM(ISNULL(PaymentReference,''))) IN ({placeholders}) OR LTRIM(RTRIM(ISNULL(YourRef,''))) IN ({placeholders}))"
                    for i, r in enumerate(ref_list):
                        params[f"ref_{i}"] = r
            sql += " ORDER BY InvoiceDate DESC"
            rows = db.execute(text(sql), params).fetchall()
            return {"data": [dict(r._mapping) for r in rows], "count": len(rows)}
    except HTTPException:
        raise
    except Exception as e:
        _handle_error("exact purchase-invoices", e)


@router.get("/transaction-lines")
async def get_transaction_lines(
    division_code: int,
    supplier: str | None = None,
    refs: str | None = None,
    gl_account_code: str | None = None,
):
    """
    List Exact TransactionLines for a division. Optional: filter by supplier (Account GUID or
    AccountCode), refs (comma-separated) matched against YourRef (Uw ref. = creditor invoice number) only,
    gl_account_code (e.g. 1600 = creditors subadministration).
    Used for reminder reconciliation when PurchaseInvoices is empty or as primary source.
    Division is linked via venue management (um.VenueMappings, source_system='exact').
    """
    _ensure_app_db()
    try:
        with get_app_db_session() as db:
            sql = """
                SELECT
                    CAST(TransactionLineId AS NVARCHAR(36)) AS transaction_line_id,
                    CAST(ExactId AS NVARCHAR(36)) AS exact_id,
                    DivisionCode AS division_code,
                    CAST(EntryID AS NVARCHAR(36)) AS entry_id,
                    EntryNumber AS entry_number,
                    PaymentReference AS payment_reference,
                    YourRef AS your_ref,
                    Description AS description,
                    CAST(Account AS NVARCHAR(36)) AS account,
                    AccountCode AS account_code,
                    AccountName AS account_name,
                    AmountDC AS amount_dc,
                    FinancialYear AS financial_year,
                    FinancialPeriod AS financial_period,
                    Status AS status,
                    Date AS date,
                    GLAccountCode AS gl_account_code
                FROM exact.TransactionLines
                WHERE DivisionCode = :division_code
            """
            params: dict = {"division_code": division_code}
            if gl_account_code and gl_account_code.strip():
                sql += " AND LTRIM(RTRIM(ISNULL(GLAccountCode,''))) = LTRIM(RTRIM(:gl_account_code))"
                params["gl_account_code"] = gl_account_code.strip()
            if supplier and supplier.strip():
                s = supplier.strip()
                # Allow GUID or numeric AccountCode
                if s.replace("-", "").replace("{", "").replace("}", "").isalnum() and len(s) > 10:
                    sql += " AND Account = CAST(:supplier AS UNIQUEIDENTIFIER)"
                    params["supplier"] = s
                else:
                    sql += " AND LTRIM(RTRIM(ISNULL(AccountCode,''))) = LTRIM(RTRIM(:supplier))"
                    params["supplier"] = s
            if refs and refs.strip():
                ref_list = [r.strip() for r in refs.split(",") if r.strip()]
                if ref_list:
                    placeholders = ", ".join(f":ref_{i}" for i in range(len(ref_list)))
                    # Match reminder invoice numbers to Exact's YourRef (Uw ref.) only.
                    sql += f" AND LTRIM(RTRIM(ISNULL(YourRef,''))) IN ({placeholders})"
                    for i, r in enumerate(ref_list):
                        params[f"ref_{i}"] = r
            sql += " ORDER BY Date DESC, EntryNumber DESC"
            rows = db.execute(text(sql), params).fetchall()
            return {"data": [dict(r._mapping) for r in rows], "count": len(rows)}
    except HTTPException:
        raise
    except Exception as e:
        _handle_error("exact transaction-lines", e)
