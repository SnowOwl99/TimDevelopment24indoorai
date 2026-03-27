"""Exact Online analytics API endpoints.

All endpoints query synced exact.* tables in L5a (Azure SQL).
Division scoping: division_ids parameter (DivisionId GUIDs from um.VenueMappings)
restricts results to the caller's accessible divisions (enforced at L3).

Permission: exact.read (enforced at L3 gateway)
"""

import logging
from datetime import datetime
from decimal import Decimal
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import text

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/exact-analytics", tags=["exact-analytics"])

MAX_PAGE_SIZE = 5000
DEFAULT_PAGE_SIZE = 500

_IC_SUBQUERY = """EXISTS (
    SELECT 1 FROM exact.Divisions d
    WHERE LEN(LTRIM(RTRIM(d.DivisionName))) >= 5
      AND LOWER({alias}.{col}) LIKE '%' + LOWER(LTRIM(RTRIM(d.DivisionName))) + '%'
)"""


def _ic_filter(intercompany: Optional[str], alias: str = "a", name_col: str = "Name") -> str:
    """Return SQL fragment to include/exclude intercompany accounts.

    Matches account name against known division names (substring, min 5 chars).
    Franchise venues (Monkey Town, Street Jump, etc.) are NOT intercompany —
    only accounts whose name contains an actual division name qualify.

    Use name_col='AccountName' for PayablesList/ReceivablesList tables,
    name_col='Name' (default) for exact.Accounts.
    """
    if intercompany == "only":
        return f" AND {_IC_SUBQUERY.format(alias=alias, col=name_col)}"
    if intercompany == "exclude":
        return f" AND NOT {_IC_SUBQUERY.format(alias=alias, col=name_col)}"
    return ""


def _serialize(v: Any) -> Any:
    if isinstance(v, Decimal):
        return str(v)
    if isinstance(v, datetime):
        return v.isoformat()
    if isinstance(v, bytes):
        return v.hex()
    return v


def _rows(result) -> List[Dict[str, Any]]:
    cols = list(result.keys())
    return [{k: _serialize(v) for k, v in zip(cols, row)} for row in result.fetchall()]


_DIV_RESOLVE_SQL = (
    "(SELECT d.DivisionCode FROM exact.Divisions d "
    "WHERE CAST(d.DivisionId AS NVARCHAR(100)) IN "
    "(SELECT LTRIM(RTRIM(value)) FROM STRING_SPLIT(:division_ids, ',')))"
)


def _div_clause(division_ids: Optional[str], alias: str = "t") -> tuple[str, dict]:
    """Build a WHERE clause filtering by DivisionCode via DivisionId GUIDs.

    L3 passes DivisionId GUIDs (from um.VenueMappings SourceVenueId).
    We resolve them to DivisionCode integers through exact.Divisions.
    """
    if not division_ids or not division_ids.strip():
        return "", {}
    return (
        f"AND {alias}.DivisionCode IN {_DIV_RESOLVE_SQL}",
        {"division_ids": division_ids},
    )


def _sync_meta(db) -> Dict[str, Any]:
    """Last sync metadata for Exact data."""
    row = db.execute(text(
        "SELECT TOP 1 jr.FinishedAtUtc, DATEDIFF(SECOND, jr.StartedAtUtc, jr.FinishedAtUtc) AS DurationS "
        "FROM jobs.JobRuns jr "
        "JOIN jobs.JobDefinitions jd ON jd.JobDefinitionId = jr.JobDefinitionId "
        "WHERE jd.JobType LIKE 'exact.sync.%' AND jr.Status = 'succeeded' "
        "ORDER BY jr.FinishedAtUtc DESC"
    )).first()
    return {
        "data_as_of": row[0].isoformat() if row and row[0] else None,
        "last_sync_duration_s": row[1] if row else None,
    }


# ===================================================================
# Reference Data
# ===================================================================

@router.get("/divisions")
def list_divisions(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Accessible Exact divisions with entity counts."""
    div_clause, div_params = _div_clause(division_ids, "d")
    rows = _rows(db.execute(text(f"""
        SELECT d.DivisionCode, d.DivisionName, d.Description, d.Country, d.Currency,
               d.VATNumber, d.Status,
               (SELECT COUNT(*) FROM exact.Accounts a WHERE a.DivisionCode = d.DivisionCode) AS AccountCount,
               (SELECT COUNT(*) FROM exact.TransactionLines t WHERE t.DivisionCode = d.DivisionCode) AS TransactionCount,
               d.LastSyncedAt
        FROM exact.Divisions d
        WHERE 1=1 {div_clause}
        ORDER BY d.DivisionName
    """), {**div_params}))
    return {"data": rows, "meta": _sync_meta(db)}


@router.get("/gl-accounts")
def list_gl_accounts(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    balance_type: Optional[str] = Query(None, description="B=Balance, W=P&L"),
    type_filter: Optional[int] = Query(None, alias="type", description="12=Revenue,20=Cost,30=Asset,40=Liability"),
    search: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Chart of accounts across accessible divisions."""
    div_clause, params = _div_clause(division_ids, "g")

    filters = ""
    if balance_type:
        filters += " AND g.BalanceType = :balance_type"
        params["balance_type"] = balance_type
    if type_filter is not None:
        filters += " AND g.Type = :type_filter"
        params["type_filter"] = type_filter
    if search:
        filters += " AND (g.Code LIKE :search OR g.Description LIKE :search)"
        params["search"] = f"%{search}%"

    rows = _rows(db.execute(text(f"""
        SELECT g.DivisionCode, g.Code, g.Description, g.BalanceSide, g.BalanceType,
               g.Type, g.TypeDescription, g.IsBlocked, g.Costcenter, g.Costunit,
               g.VATCode, g.SearchCode
        FROM exact.GLAccounts g
        WHERE 1=1 {div_clause} {filters}
        ORDER BY g.DivisionCode, g.Code
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


@router.get("/journals")
def list_journals(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Journal definitions."""
    div_clause, params = _div_clause(division_ids, "j")
    rows = _rows(db.execute(text(f"""
        SELECT j.DivisionCode, j.Code, j.Description, j.Type, j.Currency,
               j.GLAccountCode, j.BankAccountIBAN, j.IsBlocked
        FROM exact.Journals j
        WHERE 1=1 {div_clause}
        ORDER BY j.DivisionCode, j.Code
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


@router.get("/financial-periods")
def list_financial_periods(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    year: Optional[int] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Financial periods for accessible divisions."""
    div_clause, params = _div_clause(division_ids, "fp")
    year_filter = ""
    if year:
        year_filter = " AND fp.FinYear = :year"
        params["year"] = year
    rows = _rows(db.execute(text(f"""
        SELECT fp.DivisionCode, fp.FinYear, fp.FinPeriod, fp.StartDate, fp.EndDate
        FROM exact.FinancialPeriods fp
        WHERE 1=1 {div_clause} {year_filter}
        ORDER BY fp.DivisionCode, fp.FinYear DESC, fp.FinPeriod
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


# ===================================================================
# Creditor & Debtor (Relations) Analysis
# ===================================================================

@router.get("/creditors")
def list_creditors(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    search: Optional[str] = Query(None),
    intercompany: Optional[str] = Query(None, description="'only' or 'exclude'"),
    limit: int = Query(DEFAULT_PAGE_SIZE, le=MAX_PAGE_SIZE),
    offset: int = Query(0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Supplier/creditor accounts with open balance from PayablesList."""
    div_clause, params = _div_clause(division_ids, "a")
    pl_div_clause = ""
    if division_ids and division_ids.strip():
        pl_div_clause = f"AND pl.DivisionCode IN {_DIV_RESOLVE_SQL}"
    ic_clause = _ic_filter(intercompany)
    search_filter = ""
    if search:
        search_filter = " AND (a.Name LIKE :search OR a.Code LIKE :search)"
        params["search"] = f"%{search}%"
    params["limit"] = limit
    params["offset"] = offset

    rows = _rows(db.execute(text(f"""
        SELECT a.DivisionCode, a.Code, a.Name, a.SearchCode,
               a.VATNumber, a.City, a.Country, a.Status, a.Blocked,
               a.PaymentConditionPurchase, a.GLAccountPurchase, a.GLAP,
               a.PurchaseCurrency, a.CreditLinePurchase, a.DiscountPurchase,
               COALESCE(pl.OpenBalance, 0) AS OpenBalance,
               COALESCE(pl.InvoiceCount, 0) AS TransactionCount,
               pl.OldestInvoiceDate AS OldestOpenDate,
               pl.LatestInvoiceDate AS LatestDate,
               pl.LatestInvoiceNumber
        FROM exact.Accounts a
        LEFT JOIN (
            SELECT p.DivisionCode, p.AccountCode,
                   SUM(p.Amount) AS OpenBalance,
                   COUNT(*) AS InvoiceCount,
                   MIN(p.InvoiceDate) AS OldestInvoiceDate,
                   MAX(p.InvoiceDate) AS LatestInvoiceDate,
                   MAX(p.InvoiceNumber) AS LatestInvoiceNumber
            FROM exact.PayablesList p
            WHERE 1=1 {pl_div_clause}
            GROUP BY p.DivisionCode, p.AccountCode
        ) pl ON pl.DivisionCode = a.DivisionCode AND pl.AccountCode = a.Code
        WHERE a.IsSupplier = 1 {div_clause} {search_filter} {ic_clause}
        ORDER BY CASE WHEN COALESCE(pl.OpenBalance, 0) <> 0 THEN 0 ELSE 1 END,
                 ABS(COALESCE(pl.OpenBalance, 0)) DESC, a.Name
        OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


@router.get("/creditors/{account_code}/transactions")
def creditor_transactions(
    account_code: str,
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    financial_year: Optional[int] = Query(None),
    financial_period: Optional[int] = Query(None),
    status: Optional[int] = Query(None, description="20=Open, 50=Processed"),
    limit: int = Query(DEFAULT_PAGE_SIZE, le=MAX_PAGE_SIZE),
    offset: int = Query(0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Transaction lines for a specific creditor (by AccountCode)."""
    div_clause, params = _div_clause(division_ids, "t")
    params["account_code"] = account_code
    params["limit"] = limit
    params["offset"] = offset

    filters = ""
    if financial_year:
        filters += " AND t.FinancialYear = :fy"
        params["fy"] = financial_year
    if financial_period:
        filters += " AND t.FinancialPeriod = :fp"
        params["fp"] = financial_period
    if status is not None:
        filters += " AND t.Status = :status"
        params["status"] = status

    rows = _rows(db.execute(text(f"""
        SELECT t.DivisionCode, t.EntryID, t.EntryNumber, t.Date,
               t.FinancialYear, t.FinancialPeriod,
               t.GLAccountCode, t.GLAccountDescription,
               t.AccountCode, t.AccountName,
               t.AmountDC, t.AmountFC, t.Currency,
               t.JournalCode, t.JournalDescription,
               t.Type, t.Status, t.Description,
               t.InvoiceNumber, t.DueDate, t.PaymentReference,
               t.YourRef, t.CostCenter, t.CostUnit, t.VATCode, t.VATPercentage
        FROM exact.TransactionLines t
        WHERE t.AccountCode = :account_code {div_clause} {filters}
        ORDER BY t.Date DESC, t.EntryNumber
        OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


@router.get("/debtors")
def list_debtors(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    search: Optional[str] = Query(None),
    intercompany: Optional[str] = Query(None, description="'only' or 'exclude'"),
    limit: int = Query(DEFAULT_PAGE_SIZE, le=MAX_PAGE_SIZE),
    offset: int = Query(0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Customer/debtor accounts with open balance from ReceivablesList."""
    div_clause, params = _div_clause(division_ids, "a")
    rl_div_clause = ""
    if division_ids and division_ids.strip():
        rl_div_clause = f"AND rl.DivisionCode IN {_DIV_RESOLVE_SQL}"
    ic_clause = _ic_filter(intercompany)
    search_filter = ""
    if search:
        search_filter = " AND (a.Name LIKE :search OR a.Code LIKE :search)"
        params["search"] = f"%{search}%"
    params["limit"] = limit
    params["offset"] = offset

    rows = _rows(db.execute(text(f"""
        SELECT a.DivisionCode, a.Code, a.Name, a.SearchCode,
               a.VATNumber, a.City, a.Country, a.Status, a.Blocked,
               a.PaymentConditionSales, a.GLAccountSales, a.GLAR,
               a.SalesCurrency, a.CreditLineSales, a.DiscountSales,
               COALESCE(rl.OpenBalance, 0) AS OpenBalance,
               COALESCE(rl.InvoiceCount, 0) AS TransactionCount,
               rl.OldestInvoiceDate AS OldestOpenDate,
               rl.LatestInvoiceDate AS LatestDate,
               rl.LatestInvoiceNumber
        FROM exact.Accounts a
        LEFT JOIN (
            SELECT r.DivisionCode, r.AccountCode,
                   SUM(r.Amount) AS OpenBalance,
                   COUNT(*) AS InvoiceCount,
                   MIN(r.InvoiceDate) AS OldestInvoiceDate,
                   MAX(r.InvoiceDate) AS LatestInvoiceDate,
                   MAX(r.InvoiceNumber) AS LatestInvoiceNumber
            FROM exact.ReceivablesList r
            WHERE 1=1 {rl_div_clause}
            GROUP BY r.DivisionCode, r.AccountCode
        ) rl ON rl.DivisionCode = a.DivisionCode AND rl.AccountCode = a.Code
        WHERE a.IsSales = 1 {div_clause} {search_filter} {ic_clause}
        ORDER BY CASE WHEN COALESCE(rl.OpenBalance, 0) <> 0 THEN 0 ELSE 1 END,
                 ABS(COALESCE(rl.OpenBalance, 0)) DESC, a.Name
        OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


@router.get("/debtors/{account_code}/transactions")
def debtor_transactions(
    account_code: str,
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    financial_year: Optional[int] = Query(None),
    financial_period: Optional[int] = Query(None),
    status: Optional[int] = Query(None, description="20=Open, 50=Processed"),
    limit: int = Query(DEFAULT_PAGE_SIZE, le=MAX_PAGE_SIZE),
    offset: int = Query(0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Transaction lines for a specific debtor (by AccountCode)."""
    div_clause, params = _div_clause(division_ids, "t")
    params["account_code"] = account_code
    params["limit"] = limit
    params["offset"] = offset

    filters = ""
    if financial_year:
        filters += " AND t.FinancialYear = :fy"
        params["fy"] = financial_year
    if financial_period:
        filters += " AND t.FinancialPeriod = :fp"
        params["fp"] = financial_period
    if status is not None:
        filters += " AND t.Status = :status"
        params["status"] = status

    rows = _rows(db.execute(text(f"""
        SELECT t.DivisionCode, t.EntryID, t.EntryNumber, t.Date,
               t.FinancialYear, t.FinancialPeriod,
               t.GLAccountCode, t.GLAccountDescription,
               t.AccountCode, t.AccountName,
               t.AmountDC, t.AmountFC, t.Currency,
               t.JournalCode, t.JournalDescription,
               t.Type, t.Status, t.Description,
               t.InvoiceNumber, t.DueDate, t.PaymentReference,
               t.YourRef, t.CostCenter, t.CostUnit, t.VATCode, t.VATPercentage
        FROM exact.TransactionLines t
        WHERE t.AccountCode = :account_code {div_clause} {filters}
        ORDER BY t.Date DESC, t.EntryNumber
        OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


# ===================================================================
# Transaction Lines Analysis
# ===================================================================

@router.get("/transactions")
def list_transactions(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    financial_year: Optional[int] = Query(None),
    financial_period: Optional[int] = Query(None),
    gl_account_code: Optional[str] = Query(None),
    account_code: Optional[str] = Query(None),
    journal_code: Optional[str] = Query(None),
    type_filter: Optional[int] = Query(None, alias="type"),
    status: Optional[int] = Query(None),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    search: Optional[str] = Query(None, description="Search in Description, YourRef, InvoiceNumber"),
    limit: int = Query(DEFAULT_PAGE_SIZE, le=MAX_PAGE_SIZE),
    offset: int = Query(0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Full transaction line search with comprehensive filtering."""
    div_clause, params = _div_clause(division_ids, "t")
    params["limit"] = limit
    params["offset"] = offset
    filters = ""

    if financial_year:
        filters += " AND t.FinancialYear = :fy"
        params["fy"] = financial_year
    if financial_period:
        filters += " AND t.FinancialPeriod = :fp"
        params["fp"] = financial_period
    if gl_account_code:
        filters += " AND t.GLAccountCode = :gl_code"
        params["gl_code"] = gl_account_code
    if account_code:
        filters += " AND t.AccountCode = :acc_code"
        params["acc_code"] = account_code
    if journal_code:
        filters += " AND t.JournalCode = :jrn_code"
        params["jrn_code"] = journal_code
    if type_filter is not None:
        filters += " AND t.Type = :type_filter"
        params["type_filter"] = type_filter
    if status is not None:
        filters += " AND t.Status = :status"
        params["status"] = status
    if date_from:
        filters += " AND t.Date >= :date_from"
        params["date_from"] = date_from
    if date_to:
        filters += " AND t.Date <= :date_to"
        params["date_to"] = date_to
    if search:
        filters += " AND (t.Description LIKE :search OR t.YourRef LIKE :search OR t.InvoiceNumber LIKE :search)"
        params["search"] = f"%{search}%"

    rows = _rows(db.execute(text(f"""
        SELECT t.DivisionCode, t.EntryID, t.EntryNumber, t.Date,
               t.FinancialYear, t.FinancialPeriod,
               t.GLAccountCode, t.GLAccountDescription,
               t.AccountCode, t.AccountName,
               t.AmountDC, t.AmountFC, t.AmountVATFC, t.Currency, t.ExchangeRate,
               t.JournalCode, t.JournalDescription,
               t.LineNumber, t.LineType, t.Type, t.Status,
               t.Description, t.InvoiceNumber, t.DueDate,
               t.PaymentReference, t.YourRef,
               t.CostCenter, t.CostUnit, t.VATCode, t.VATPercentage
        FROM exact.TransactionLines t
        WHERE 1=1 {div_clause} {filters}
        ORDER BY t.Date DESC, t.EntryNumber, t.LineNumber
        OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


@router.get("/transactions/by-gl-account")
def transactions_by_gl_account(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    financial_year: Optional[int] = Query(None),
    financial_period_from: Optional[int] = Query(None),
    financial_period_to: Optional[int] = Query(None),
    balance_type: Optional[str] = Query(None, description="B=Balance, W=P&L"),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Transaction totals grouped by GL account — trial balance view."""
    div_clause, params = _div_clause(division_ids, "t")
    filters = ""
    if financial_year:
        filters += " AND t.FinancialYear = :fy"
        params["fy"] = financial_year
    if financial_period_from:
        filters += " AND t.FinancialPeriod >= :fp_from"
        params["fp_from"] = financial_period_from
    if financial_period_to:
        filters += " AND t.FinancialPeriod <= :fp_to"
        params["fp_to"] = financial_period_to

    balance_join = ""
    balance_filter = ""
    if balance_type:
        balance_join = " JOIN exact.GLAccounts g ON g.DivisionCode = t.DivisionCode AND g.Code = t.GLAccountCode"
        balance_filter = " AND g.BalanceType = :balance_type"
        params["balance_type"] = balance_type

    rows = _rows(db.execute(text(f"""
        SELECT t.DivisionCode, t.GLAccountCode, t.GLAccountDescription,
               SUM(CASE WHEN t.AmountDC > 0 THEN t.AmountDC ELSE 0 END) AS TotalDebit,
               SUM(CASE WHEN t.AmountDC < 0 THEN ABS(t.AmountDC) ELSE 0 END) AS TotalCredit,
               SUM(t.AmountDC) AS NetAmount,
               COUNT(*) AS LineCount
        FROM exact.TransactionLines t
        {balance_join}
        WHERE 1=1 {div_clause} {filters} {balance_filter}
        GROUP BY t.DivisionCode, t.GLAccountCode, t.GLAccountDescription
        ORDER BY t.DivisionCode, t.GLAccountCode
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


@router.get("/transactions/by-period")
def transactions_by_period(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    financial_year: Optional[int] = Query(None),
    gl_account_code: Optional[str] = Query(None),
    account_code: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Monthly transaction totals — for time-series charts."""
    div_clause, params = _div_clause(division_ids, "t")
    filters = ""
    if financial_year:
        filters += " AND t.FinancialYear = :fy"
        params["fy"] = financial_year
    if gl_account_code:
        filters += " AND t.GLAccountCode = :gl_code"
        params["gl_code"] = gl_account_code
    if account_code:
        filters += " AND t.AccountCode = :acc_code"
        params["acc_code"] = account_code

    rows = _rows(db.execute(text(f"""
        SELECT t.DivisionCode, t.FinancialYear, t.FinancialPeriod,
               SUM(CASE WHEN t.AmountDC > 0 THEN t.AmountDC ELSE 0 END) AS TotalDebit,
               SUM(CASE WHEN t.AmountDC < 0 THEN ABS(t.AmountDC) ELSE 0 END) AS TotalCredit,
               SUM(t.AmountDC) AS NetAmount,
               COUNT(*) AS LineCount
        FROM exact.TransactionLines t
        WHERE 1=1 {div_clause} {filters}
        GROUP BY t.DivisionCode, t.FinancialYear, t.FinancialPeriod
        ORDER BY t.DivisionCode, t.FinancialYear, t.FinancialPeriod
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


@router.get("/transactions/by-journal")
def transactions_by_journal(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    financial_year: Optional[int] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Transaction totals grouped by journal type."""
    div_clause, params = _div_clause(division_ids, "t")
    filters = ""
    if financial_year:
        filters += " AND t.FinancialYear = :fy"
        params["fy"] = financial_year

    rows = _rows(db.execute(text(f"""
        SELECT t.DivisionCode, t.JournalCode, t.JournalDescription,
               SUM(CASE WHEN t.AmountDC > 0 THEN t.AmountDC ELSE 0 END) AS TotalDebit,
               SUM(CASE WHEN t.AmountDC < 0 THEN ABS(t.AmountDC) ELSE 0 END) AS TotalCredit,
               SUM(t.AmountDC) AS NetAmount,
               COUNT(*) AS LineCount
        FROM exact.TransactionLines t
        WHERE 1=1 {div_clause} {filters}
        GROUP BY t.DivisionCode, t.JournalCode, t.JournalDescription
        ORDER BY t.DivisionCode, t.JournalCode
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


@router.get("/transactions/by-cost-center")
def transactions_by_cost_center(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    financial_year: Optional[int] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Transaction totals grouped by cost center."""
    div_clause, params = _div_clause(division_ids, "t")
    filters = ""
    if financial_year:
        filters += " AND t.FinancialYear = :fy"
        params["fy"] = financial_year

    rows = _rows(db.execute(text(f"""
        SELECT t.DivisionCode, COALESCE(t.CostCenter, '(none)') AS CostCenter,
               COALESCE(cc.Description, '(no description)') AS CostCenterDescription,
               SUM(CASE WHEN t.AmountDC > 0 THEN t.AmountDC ELSE 0 END) AS TotalDebit,
               SUM(CASE WHEN t.AmountDC < 0 THEN ABS(t.AmountDC) ELSE 0 END) AS TotalCredit,
               SUM(t.AmountDC) AS NetAmount,
               COUNT(*) AS LineCount
        FROM exact.TransactionLines t
        LEFT JOIN exact.CostCenters cc
            ON cc.DivisionCode = t.DivisionCode AND cc.Code = t.CostCenter
        WHERE 1=1 {div_clause} {filters}
        GROUP BY t.DivisionCode, t.CostCenter, cc.Description
        ORDER BY t.DivisionCode, t.CostCenter
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


# ===================================================================
# Reporting Balance
# ===================================================================

@router.get("/reporting-balance")
def reporting_balance(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    reporting_year: Optional[int] = Query(None),
    reporting_period: Optional[int] = Query(None),
    gl_account_code: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Period-level reporting balance from Exact — official GL balances."""
    div_clause, params = _div_clause(division_ids, "rb")
    filters = ""
    if reporting_year:
        filters += " AND rb.ReportingYear = :year"
        params["year"] = reporting_year
    if reporting_period:
        filters += " AND rb.ReportingPeriod = :period"
        params["period"] = reporting_period
    if gl_account_code:
        filters += " AND rb.GLAccountCode = :gl_code"
        params["gl_code"] = gl_account_code

    rows = _rows(db.execute(text(f"""
        SELECT rb.DivisionCode, rb.ReportingYear, rb.ReportingPeriod,
               rb.GLAccountCode, rb.GLAccountDescription,
               rb.BalanceType, rb.Amount, rb.AmountCredit, rb.AmountDebit,
               rb.Count, rb.CostCenterCode, rb.CostCenterDescription,
               rb.CostUnitCode, rb.CostUnitDescription, rb.Status, rb.Type
        FROM exact.ReportingBalance rb
        WHERE 1=1 {div_clause} {filters}
        ORDER BY rb.DivisionCode, rb.ReportingYear, rb.ReportingPeriod, rb.GLAccountCode
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


@router.get("/reporting-balance/summary")
def reporting_balance_summary(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    reporting_year: Optional[int] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Aggregated reporting balance per GL account (across periods within a year)."""
    div_clause, params = _div_clause(division_ids, "rb")
    year_filter = ""
    if reporting_year:
        year_filter = " AND rb.ReportingYear = :year"
        params["year"] = reporting_year

    rows = _rows(db.execute(text(f"""
        SELECT rb.DivisionCode, rb.GLAccountCode, rb.GLAccountDescription, rb.BalanceType,
               SUM(rb.Amount) AS TotalAmount,
               SUM(rb.AmountCredit) AS TotalCredit,
               SUM(rb.AmountDebit) AS TotalDebit,
               SUM(rb.Count) AS TotalCount
        FROM exact.ReportingBalance rb
        WHERE 1=1 {div_clause} {year_filter}
        GROUP BY rb.DivisionCode, rb.GLAccountCode, rb.GLAccountDescription, rb.BalanceType
        ORDER BY rb.DivisionCode, rb.GLAccountCode
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


@router.get("/trial-balance")
def trial_balance(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    reporting_year: int = Query(...),
    reporting_period: int = Query(...),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Trial balance for a specific period — all GL accounts with debit/credit."""
    div_clause, params = _div_clause(division_ids, "rb")
    params["year"] = reporting_year
    params["period"] = reporting_period

    rows = _rows(db.execute(text(f"""
        SELECT rb.DivisionCode, rb.GLAccountCode, rb.GLAccountDescription,
               rb.BalanceType, rb.Amount, rb.AmountCredit, rb.AmountDebit, rb.Count
        FROM exact.ReportingBalance rb
        WHERE rb.ReportingYear = :year AND rb.ReportingPeriod = :period
          {div_clause}
        ORDER BY rb.DivisionCode, rb.GLAccountCode
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


# ===================================================================
# Aging Payables / Receivables
# ===================================================================

@router.get("/aging/payables")
def aging_payables(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    search: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Aging payables snapshot — creditor aging buckets."""
    div_clause, params = _div_clause(division_ids, "ap")
    search_filter = ""
    if search:
        search_filter = " AND (ap.AccountName LIKE :search OR ap.AccountCode LIKE :search)"
        params["search"] = f"%{search}%"

    rows = _rows(db.execute(text(f"""
        SELECT ap.DivisionCode, ap.AccountCode, ap.AccountName,
               ap.AgeGroup1Amount, ap.AgeGroup1Description,
               ap.AgeGroup2Amount, ap.AgeGroup2Description,
               ap.AgeGroup3Amount, ap.AgeGroup3Description,
               ap.AgeGroup4Amount, ap.AgeGroup4Description,
               ap.TotalAmount, ap.CurrencyCode, ap.SnapshotDate
        FROM exact.AgingPayables ap
        WHERE 1=1 {div_clause} {search_filter}
        ORDER BY ap.TotalAmount DESC
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


@router.get("/aging/receivables")
def aging_receivables(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    search: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Aging receivables snapshot — debtor aging buckets."""
    div_clause, params = _div_clause(division_ids, "ar")
    search_filter = ""
    if search:
        search_filter = " AND (ar.AccountName LIKE :search OR ar.AccountCode LIKE :search)"
        params["search"] = f"%{search}%"

    rows = _rows(db.execute(text(f"""
        SELECT ar.DivisionCode, ar.AccountCode, ar.AccountName,
               ar.AgeGroup1Amount, ar.AgeGroup1Description,
               ar.AgeGroup2Amount, ar.AgeGroup2Description,
               ar.AgeGroup3Amount, ar.AgeGroup3Description,
               ar.AgeGroup4Amount, ar.AgeGroup4Description,
               ar.TotalAmount, ar.CurrencyCode, ar.SnapshotDate
        FROM exact.AgingReceivables ar
        WHERE 1=1 {div_clause} {search_filter}
        ORDER BY ar.TotalAmount DESC
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


# ===================================================================
# Invoice Analysis
# ===================================================================

@router.get("/purchase-invoices")
def list_purchase_invoices(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    financial_year: Optional[int] = Query(None),
    status: Optional[int] = Query(None),
    supplier: Optional[str] = Query(None, description="Supplier GUID or name search"),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    search: Optional[str] = Query(None, description="Search in YourRef, Description, EntryNumber"),
    limit: int = Query(DEFAULT_PAGE_SIZE, le=MAX_PAGE_SIZE),
    offset: int = Query(0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Purchase invoices with full filtering."""
    div_clause, params = _div_clause(division_ids, "pi")
    params["limit"] = limit
    params["offset"] = offset
    filters = ""

    if financial_year:
        filters += " AND pi.FinancialYear = :fy"
        params["fy"] = financial_year
    if status is not None:
        filters += " AND pi.Status = :status"
        params["status"] = status
    if supplier:
        filters += " AND (CAST(pi.Supplier AS NVARCHAR(100)) LIKE :supplier OR pi.Description LIKE :supplier)"
        params["supplier"] = f"%{supplier}%"
    if date_from:
        filters += " AND pi.InvoiceDate >= :date_from"
        params["date_from"] = date_from
    if date_to:
        filters += " AND pi.InvoiceDate <= :date_to"
        params["date_to"] = date_to
    if search:
        filters += " AND (pi.YourRef LIKE :search OR pi.Description LIKE :search OR pi.EntryNumber LIKE :search)"
        params["search"] = f"%{search}%"

    rows = _rows(db.execute(text(f"""
        SELECT pi.DivisionCode, pi.EntryNumber, pi.Supplier,
               pi.Amount, pi.AmountDC, pi.VATAmount, pi.Currency, pi.ExchangeRate,
               pi.InvoiceDate, pi.DueDate, pi.Journal,
               pi.FinancialYear, pi.FinancialPeriod,
               pi.Status, pi.Type, pi.PaymentCondition,
               pi.PaymentReference, pi.YourRef, pi.Description, pi.Remarks
        FROM exact.PurchaseInvoices pi
        WHERE 1=1 {div_clause} {filters}
        ORDER BY pi.InvoiceDate DESC
        OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


@router.get("/sales-invoices")
def list_sales_invoices(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    financial_year: Optional[int] = Query(None),
    status: Optional[int] = Query(None),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    limit: int = Query(DEFAULT_PAGE_SIZE, le=MAX_PAGE_SIZE),
    offset: int = Query(0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Sales invoices with full filtering."""
    div_clause, params = _div_clause(division_ids, "si")
    params["limit"] = limit
    params["offset"] = offset
    filters = ""

    if financial_year:
        filters += " AND si.FinancialYear = :fy"
        params["fy"] = financial_year
    if status is not None:
        filters += " AND si.Status = :status"
        params["status"] = status
    if date_from:
        filters += " AND si.InvoiceDate >= :date_from"
        params["date_from"] = date_from
    if date_to:
        filters += " AND si.InvoiceDate <= :date_to"
        params["date_to"] = date_to
    if search:
        filters += " AND (si.YourRef LIKE :search OR si.Description LIKE :search OR si.InvoiceNumber LIKE :search)"
        params["search"] = f"%{search}%"

    rows = _rows(db.execute(text(f"""
        SELECT si.DivisionCode, si.InvoiceNumber, si.Customer,
               si.Amount, si.AmountDC, si.VATAmount, si.Currency, si.ExchangeRate,
               si.InvoiceDate, si.DueDate, si.Journal,
               si.FinancialYear, si.FinancialPeriod,
               si.Status, si.Type, si.PaymentCondition,
               si.PaymentReference, si.YourRef, si.Description, si.Remarks
        FROM exact.SalesInvoices si
        WHERE 1=1 {div_clause} {filters}
        ORDER BY si.InvoiceDate DESC
        OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


# ===================================================================
# Payments & Receivables Cash Flow
# ===================================================================

@router.get("/payments")
def list_payments(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    account_code: Optional[str] = Query(None),
    status: Optional[int] = Query(None),
    limit: int = Query(DEFAULT_PAGE_SIZE, le=MAX_PAGE_SIZE),
    offset: int = Query(0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Payment records (cash outflows to suppliers)."""
    div_clause, params = _div_clause(division_ids, "p")
    params["limit"] = limit
    params["offset"] = offset
    filters = ""

    if date_from:
        filters += " AND p.EntryDate >= :date_from"
        params["date_from"] = date_from
    if date_to:
        filters += " AND p.EntryDate <= :date_to"
        params["date_to"] = date_to
    if account_code:
        filters += " AND p.AccountCode = :acc_code"
        params["acc_code"] = account_code
    if status is not None:
        filters += " AND p.Status = :status"
        params["status"] = status

    rows = _rows(db.execute(text(f"""
        SELECT p.DivisionCode, p.AccountCode, p.AccountName,
               p.AmountDC, p.AmountFC, p.Currency,
               p.EntryDate, p.InvoiceDate, p.DueDate,
               p.InvoiceNumber, p.Status, p.PaymentMethod,
               p.PaymentReference, p.PaymentCondition,
               p.BankAccountNumber, p.YourRef,
               p.GLAccountCode, p.TransactionAmountDC
        FROM exact.Payments p
        WHERE 1=1 {div_clause} {filters}
        ORDER BY p.EntryDate DESC
        OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


@router.get("/receivable-entries")
def list_receivable_entries(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    account_code: Optional[str] = Query(None),
    is_fully_paid: Optional[bool] = Query(None),
    limit: int = Query(DEFAULT_PAGE_SIZE, le=MAX_PAGE_SIZE),
    offset: int = Query(0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Receivable entries (cash inflows from customers)."""
    div_clause, params = _div_clause(division_ids, "r")
    params["limit"] = limit
    params["offset"] = offset
    filters = ""

    if date_from:
        filters += " AND r.EntryDate >= :date_from"
        params["date_from"] = date_from
    if date_to:
        filters += " AND r.EntryDate <= :date_to"
        params["date_to"] = date_to
    if account_code:
        filters += " AND r.AccountCode = :acc_code"
        params["acc_code"] = account_code
    if is_fully_paid is not None:
        filters += " AND r.IsFullyPaid = :paid"
        params["paid"] = 1 if is_fully_paid else 0

    rows = _rows(db.execute(text(f"""
        SELECT r.DivisionCode, r.AccountCode, r.AccountName,
               r.AmountDC, r.AmountFC, r.Currency,
               r.EntryDate, r.InvoiceDate, r.DueDate,
               r.InvoiceNumber, r.Status, r.PaymentMethod,
               r.PaymentReference, r.PaymentCondition,
               r.BankAccountNumber, r.YourRef,
               r.GLAccountCode, r.TransactionAmountDC,
               r.IsFullyPaid, r.LastPaymentDate
        FROM exact.Receivables r
        WHERE 1=1 {div_clause} {filters}
        ORDER BY r.EntryDate DESC
        OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


# ===================================================================
# VAT Analysis
# ===================================================================

@router.get("/vat-summary")
def vat_summary(
    division_ids: Optional[str] = Query(None, description="Comma-separated DivisionId GUIDs from VenueMappings"),
    financial_year: Optional[int] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """VAT totals by code and period — for VAT return analysis."""
    div_clause, params = _div_clause(division_ids, "t")
    filters = ""
    if financial_year:
        filters += " AND t.FinancialYear = :fy"
        params["fy"] = financial_year

    rows = _rows(db.execute(text(f"""
        SELECT t.DivisionCode, t.FinancialYear, t.FinancialPeriod,
               t.VATCode, v.Description AS VATDescription, v.Percentage AS VATPercentage,
               SUM(t.AmountVATFC) AS TotalVAT,
               SUM(t.AmountDC) AS TotalBase,
               COUNT(*) AS LineCount
        FROM exact.TransactionLines t
        LEFT JOIN exact.VATCodes v
            ON v.DivisionCode = t.DivisionCode AND v.Code = t.VATCode
        WHERE t.VATCode IS NOT NULL AND t.VATCode != '' {div_clause} {filters}
        GROUP BY t.DivisionCode, t.FinancialYear, t.FinancialPeriod,
                 t.VATCode, v.Description, v.Percentage
        ORDER BY t.DivisionCode, t.FinancialYear, t.FinancialPeriod, t.VATCode
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


# ===================================================================
# PayablesList / ReceivablesList (open invoices)
# ===================================================================

@router.get("/open-payables")
def list_open_payables(
    division_ids: Optional[str] = Query(None),
    intercompany: Optional[str] = Query(None, description="'only' or 'exclude'"),
    search: Optional[str] = Query(None),
    limit: int = Query(MAX_PAGE_SIZE, le=MAX_PAGE_SIZE),
    offset: int = Query(0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Individual open payable invoices from exact.PayablesList."""
    div_clause, params = _div_clause(division_ids, "p")
    ic_clause = _ic_filter(intercompany, alias="p", name_col="AccountName")
    search_filter = ""
    if search:
        search_filter = " AND (p.AccountName LIKE :search OR p.AccountCode LIKE :search)"
        params["search"] = f"%{search}%"
    params["limit"] = limit
    params["offset"] = offset

    rows = _rows(db.execute(text(f"""
        SELECT p.DivisionCode,
               COALESCE(
                   NULLIF(LTRIM(RTRIM(d.DivisionName)), N''),
                   CAST(p.DivisionCode AS NVARCHAR(20))
               ) AS DivisionName,
               p.AccountCode, p.AccountName,
               p.Amount, p.AmountInTransit, p.CurrencyCode,
               p.Description, p.DueDate, p.InvoiceDate,
               p.EntryNumber, p.InvoiceNumber, p.YourRef,
               DATEDIFF(DAY, p.DueDate, GETUTCDATE()) AS DaysOverdue,
               p.SnapshotDate
        FROM exact.PayablesList p
        LEFT JOIN exact.Divisions d ON d.DivisionCode = p.DivisionCode
        WHERE 1=1 {div_clause} {search_filter} {ic_clause}
        ORDER BY p.DueDate ASC
        OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


@router.get("/open-receivables")
def list_open_receivables(
    division_ids: Optional[str] = Query(None),
    intercompany: Optional[str] = Query(None, description="'only' or 'exclude'"),
    search: Optional[str] = Query(None),
    limit: int = Query(MAX_PAGE_SIZE, le=MAX_PAGE_SIZE),
    offset: int = Query(0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Individual open receivable invoices from exact.ReceivablesList."""
    div_clause, params = _div_clause(division_ids, "r")
    ic_clause = _ic_filter(intercompany, alias="r", name_col="AccountName")
    search_filter = ""
    if search:
        search_filter = " AND (r.AccountName LIKE :search OR r.AccountCode LIKE :search)"
        params["search"] = f"%{search}%"
    params["limit"] = limit
    params["offset"] = offset

    rows = _rows(db.execute(text(f"""
        SELECT r.DivisionCode,
               COALESCE(
                   NULLIF(LTRIM(RTRIM(d.DivisionName)), N''),
                   CAST(r.DivisionCode AS NVARCHAR(20))
               ) AS DivisionName,
               r.AccountCode, r.AccountName,
               r.Amount, r.AmountInTransit, r.CurrencyCode,
               r.Description, r.DueDate, r.InvoiceDate,
               r.EntryNumber, r.InvoiceNumber, r.YourRef,
               DATEDIFF(DAY, r.DueDate, GETUTCDATE()) AS DaysOverdue,
               r.SnapshotDate
        FROM exact.ReceivablesList r
        LEFT JOIN exact.Divisions d ON d.DivisionCode = r.DivisionCode
        WHERE 1=1 {div_clause} {search_filter} {ic_clause}
        ORDER BY r.DueDate ASC
        OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY
    """), params))
    return {"data": rows, "meta": _sync_meta(db)}


@router.get("/aging-buckets/payables")
def aging_buckets_payables(
    division_ids: Optional[str] = Query(None),
    intercompany: Optional[str] = Query(None, description="'only', 'exclude', or None for separate IC/Trade rows"),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Aging buckets computed from PayablesList invoices with weekly granularity.

    Returns arrears buckets (overdue) and future buckets (not yet due),
    with separate Trade / IC / Total rows when intercompany is not filtered.
    """
    div_clause, params = _div_clause(division_ids, "p")

    rows = _rows(db.execute(text(f"""
        SELECT p.DivisionCode, p.AccountCode, p.AccountName,
               p.Amount, p.CurrencyCode, p.DueDate,
               DATEDIFF(DAY, CAST(GETUTCDATE() AS DATE), CAST(p.DueDate AS DATE)) AS DaysToDue,
               CASE WHEN EXISTS (
                   SELECT 1 FROM exact.Divisions d
                   WHERE LEN(LTRIM(RTRIM(d.DivisionName))) >= 5
                     AND LOWER(p.AccountName) LIKE '%' + LOWER(LTRIM(RTRIM(d.DivisionName))) + '%'
               ) THEN 1 ELSE 0 END AS IsIC
        FROM exact.PayablesList p
        WHERE p.DueDate IS NOT NULL {div_clause}
    """), params))

    buckets = _compute_aging_buckets(rows, intercompany)
    return {"data": buckets, "meta": _sync_meta(db)}


@router.get("/aging-buckets/receivables")
def aging_buckets_receivables(
    division_ids: Optional[str] = Query(None),
    intercompany: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Aging buckets computed from ReceivablesList invoices with weekly granularity."""
    div_clause, params = _div_clause(division_ids, "r")

    rows = _rows(db.execute(text(f"""
        SELECT r.DivisionCode, r.AccountCode, r.AccountName,
               r.Amount, r.CurrencyCode, r.DueDate,
               DATEDIFF(DAY, CAST(GETUTCDATE() AS DATE), CAST(r.DueDate AS DATE)) AS DaysToDue,
               CASE WHEN EXISTS (
                   SELECT 1 FROM exact.Divisions d
                   WHERE LEN(LTRIM(RTRIM(d.DivisionName))) >= 5
                     AND LOWER(r.AccountName) LIKE '%' + LOWER(LTRIM(RTRIM(d.DivisionName))) + '%'
               ) THEN 1 ELSE 0 END AS IsIC
        FROM exact.ReceivablesList r
        WHERE r.DueDate IS NOT NULL {div_clause}
    """), params))

    buckets = _compute_aging_buckets(rows, intercompany)
    return {"data": buckets, "meta": _sync_meta(db)}


def _compute_aging_buckets(
    rows: List[Dict[str, Any]], intercompany: Optional[str],
) -> Dict[str, Any]:
    """Build arrears + future aging buckets from invoice rows with DaysToDue.

    Arrears (overdue):  >90, 61-90, 31-60, 8-30, 1-7
    Future (not due):   0-6, 7-13, 14-20, 21-27, ..., 84-90, >90
    """
    arrears_labels = [">90", "61-90", "31-60", "8-30", "1-7"]
    future_labels = ["0-6", "7-13", "14-20", "21-27", "28-34", "35-41",
                     "42-48", "49-55", "56-62", "63-69", "70-76", "77-83", "84-90", ">90"]

    def _empty_buckets() -> Dict[str, float]:
        return {k: 0.0 for k in arrears_labels + future_labels}

    trade = _empty_buckets()
    ic = _empty_buckets()
    total_trade = 0.0
    total_ic = 0.0

    for row in rows:
        days_to_due = row.get("DaysToDue")
        amount = float(row.get("Amount") or 0)
        is_ic = bool(row.get("IsIC"))

        if intercompany == "only" and not is_ic:
            continue
        if intercompany == "exclude" and is_ic:
            continue

        if days_to_due is None:
            continue

        bucket_key = _get_bucket_key(days_to_due, arrears_labels, future_labels)

        if is_ic:
            ic[bucket_key] += amount
            total_ic += amount
        else:
            trade[bucket_key] += amount
            total_trade += amount

    result: Dict[str, Any] = {
        "arrears_labels": arrears_labels,
        "future_labels": future_labels,
        "trade": {**trade, "total": total_trade},
        "ic": {**ic, "total": total_ic},
        "total": {k: trade[k] + ic[k] for k in trade},
    }
    result["total"]["total"] = total_trade + total_ic
    return result


def _get_bucket_key(days_to_due: int, arrears_labels: list, future_labels: list) -> str:
    if days_to_due < 0:
        overdue = abs(days_to_due)
        if overdue > 90:
            return ">90"
        if overdue > 60:
            return "61-90"
        if overdue > 30:
            return "31-60"
        if overdue > 7:
            return "8-30"
        return "1-7"
    else:
        if days_to_due > 90:
            return ">90"
        week_idx = days_to_due // 7
        if week_idx >= len(future_labels) - 1:
            return ">90"
        return future_labels[week_idx]


@router.get("/payment-plan")
def payment_plan(
    division_ids: Optional[str] = Query(None),
    intercompany: Optional[str] = Query(None, description="'only' or 'exclude'"),
    weeks: int = Query(12, ge=1, le=52, description="Number of future weeks to show"),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Open payables grouped by due-date week for payment planning.

    Returns invoices grouped into weekly buckets: overdue + N future weeks.
    Each bucket contains the individual invoices and a subtotal.
    """
    div_clause, params = _div_clause(division_ids, "p")
    ic_clause = _ic_filter(intercompany, alias="p", name_col="AccountName")

    rows = _rows(db.execute(text(f"""
        SELECT p.DivisionCode, p.AccountCode, p.AccountName,
               p.Amount, p.CurrencyCode, p.Description,
               p.DueDate, p.InvoiceDate, p.InvoiceNumber,
               p.EntryNumber, p.YourRef,
               DATEDIFF(DAY, CAST(GETUTCDATE() AS DATE), CAST(p.DueDate AS DATE)) AS DaysToDue
        FROM exact.PayablesList p
        WHERE p.DueDate IS NOT NULL {div_clause} {ic_clause}
        ORDER BY p.DueDate ASC
    """), params))

    from datetime import date, timedelta
    today = date.today()
    monday = today - timedelta(days=today.weekday())

    week_buckets: Dict[str, Dict[str, Any]] = {}
    overdue_bucket: Dict[str, Any] = {"label": "Overdue", "week_start": None, "invoices": [], "total": 0.0}

    for i in range(weeks):
        ws = monday + timedelta(weeks=i)
        we = ws + timedelta(days=6)
        key = ws.isoformat()
        week_buckets[key] = {
            "label": f"W{ws.isocalendar()[1]} ({ws.strftime('%d %b')} - {we.strftime('%d %b')})",
            "week_start": ws.isoformat(),
            "week_end": we.isoformat(),
            "invoices": [],
            "total": 0.0,
        }

    for row in rows:
        amount = float(row.get("Amount") or 0)
        days_to_due = row.get("DaysToDue")
        due_date_str = row.get("DueDate")

        invoice = {
            "DivisionCode": row.get("DivisionCode"),
            "AccountCode": row.get("AccountCode"),
            "AccountName": row.get("AccountName"),
            "Amount": amount,
            "CurrencyCode": row.get("CurrencyCode"),
            "Description": row.get("Description"),
            "DueDate": due_date_str,
            "InvoiceDate": row.get("InvoiceDate"),
            "InvoiceNumber": row.get("InvoiceNumber"),
            "EntryNumber": row.get("EntryNumber"),
            "YourRef": row.get("YourRef"),
            "DaysToDue": days_to_due,
        }

        if days_to_due is not None and days_to_due < 0:
            overdue_bucket["invoices"].append(invoice)
            overdue_bucket["total"] += amount
            continue

        placed = False
        if due_date_str:
            try:
                due_dt = datetime.fromisoformat(str(due_date_str).replace("Z", "+00:00")).date() if isinstance(due_date_str, str) else due_date_str
                for key, bucket in week_buckets.items():
                    ws = date.fromisoformat(bucket["week_start"])
                    we = date.fromisoformat(bucket["week_end"])
                    if ws <= due_dt <= we:
                        bucket["invoices"].append(invoice)
                        bucket["total"] += amount
                        placed = True
                        break
            except (ValueError, TypeError):
                pass

        if not placed:
            overdue_bucket["invoices"].append(invoice)
            overdue_bucket["total"] += amount

    result = [overdue_bucket] + [b for b in week_buckets.values()]
    grand_total = sum(b["total"] for b in result)

    return {
        "data": result,
        "grand_total": grand_total,
        "weeks_shown": weeks,
        "meta": _sync_meta(db),
    }
