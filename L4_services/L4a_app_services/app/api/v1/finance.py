"""Finance reporting API endpoints.

All endpoints query pre-aggregated tables in lucanet.* schema (L5a).
Every response includes a staleness envelope with data_as_of, sync_healthy.

Permission: finance.lucanet.read (enforced at L3 gateway)
Venue scoping: org_ids intersected at L3 with user's accessible LucaNet orgs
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

router = APIRouter(prefix="/finance", tags=["finance"])


def _serialize_value(v: Any) -> Any:
    if isinstance(v, Decimal):
        return str(v)
    if isinstance(v, datetime):
        return v.isoformat()
    return v


def _rows_to_dicts(result) -> List[Dict[str, Any]]:
    columns = list(result.keys())
    return [{k: _serialize_value(v) for k, v in zip(columns, row)} for row in result.fetchall()]


def _get_staleness(db) -> Dict[str, Any]:
    """Staleness envelope: latest sync info from SyncLog."""
    row = db.execute(text(
        "SELECT TOP 1 CompletedAt, DurationSeconds, ReconciliationOk, Status "
        "FROM lucanet.SyncLog "
        "WHERE JobType = 'lucanet.reconcile' AND Status = 'succeeded' "
        "ORDER BY CompletedAt DESC"
    )).first()
    if row:
        return {
            "data_as_of": row[0].isoformat() if row[0] else None,
            "last_sync_duration_s": row[1],
            "sync_healthy": bool(row[2]) if row[2] is not None else None,
        }
    return {"data_as_of": None, "last_sync_duration_s": None, "sync_healthy": None}


def _build_org_clause(org_ids: Optional[str]) -> tuple[str, Dict[str, Any]]:
    if not org_ids or not org_ids.strip():
        return "", {}
    return (
        "AND OrganisationElementID IN (SELECT CAST(LTRIM(RTRIM(value)) AS BIGINT) FROM STRING_SPLIT(:org_ids, ','))",
        {"org_ids": org_ids},
    )


def _common_params(
    period_from: str,
    period_to: str,
    org_ids: Optional[str] = None,
    data_level_id: int = 1201,
    adjustment_level_id: int = 2410875,
) -> Dict[str, Any]:
    return {
        "period_from": period_from,
        "period_to": period_to,
        "data_level_id": data_level_id,
        "adjustment_level_id": adjustment_level_id,
    }


# ===================================================================
# Overview / Dashboard Cards
# ===================================================================

@router.get("/overview")
def finance_overview(
    period_from: str = Query(...),
    period_to: str = Query(...),
    org_ids: Optional[str] = Query(None),
    data_level_id: int = Query(1201),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """KPI cards for the given period range."""
    org_clause, org_params = _build_org_clause(org_ids)
    params = {**_common_params(period_from, period_to, org_ids, data_level_id, adjustment_level_id), **org_params}

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT KpiCode, KpiName, KpiCategory, SUM(CAST(Value AS DECIMAL(28,6))) AS Value, DisplayCurrency
        FROM lucanet.AggKpiMonthly
        WHERE PeriodID BETWEEN :period_from AND :period_to
          AND DataLevelID = :data_level_id
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
        GROUP BY KpiCode, KpiName, KpiCategory, DisplayCurrency
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


@router.get("/overview/trend")
def finance_overview_trend(
    period_from: str = Query(...),
    period_to: str = Query(...),
    org_ids: Optional[str] = Query(None),
    data_level_id: int = Query(1201),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Monthly KPI trend for dashboard line charts."""
    org_clause, org_params = _build_org_clause(org_ids)
    params = {**_common_params(period_from, period_to, org_ids, data_level_id, adjustment_level_id), **org_params}

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT PeriodID, FiscalYear, FiscalMonth, KpiCode, KpiName,
               SUM(CAST(Value AS DECIMAL(28,6))) AS Value, DisplayCurrency
        FROM lucanet.AggKpiMonthly
        WHERE PeriodID BETWEEN :period_from AND :period_to
          AND DataLevelID = :data_level_id
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
        GROUP BY PeriodID, FiscalYear, FiscalMonth, KpiCode, KpiName, DisplayCurrency
        ORDER BY PeriodID, KpiCode
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


# ===================================================================
# P&L (Income Statement)
# ===================================================================

@router.get("/pnl")
def finance_pnl(
    period_from: str = Query(...),
    period_to: str = Query(...),
    org_ids: Optional[str] = Query(None),
    data_level_id: int = Query(1201),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """P&L line items for period range and org scope."""
    org_clause, org_params = _build_org_clause(org_ids)
    params = {**_common_params(period_from, period_to, org_ids, data_level_id, adjustment_level_id), **org_params}

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT PeriodID, FiscalYear, FiscalMonth,
               OrganisationElementID, OrganisationElementName,
               ReportElementID, ReportElementName,
               AccountLevel1, AccountLevel2, AccountLevel3, HierarchyPath,
               DataLevelName, AdjustmentLevelName, DisplayCurrency,
               SUM(TotalValue) AS TotalValue
        FROM lucanet.AggPnlMonthly
        WHERE PeriodID BETWEEN :period_from AND :period_to
          AND DataLevelID = :data_level_id
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
        GROUP BY PeriodID, FiscalYear, FiscalMonth,
                 OrganisationElementID, OrganisationElementName,
                 ReportElementID, ReportElementName,
                 AccountLevel1, AccountLevel2, AccountLevel3, HierarchyPath,
                 DataLevelName, AdjustmentLevelName, DisplayCurrency
        ORDER BY PeriodID, AccountLevel1, AccountLevel2, AccountLevel3
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


@router.get("/pnl/comparison")
def finance_pnl_comparison(
    period_from: str = Query(...),
    period_to: str = Query(...),
    org_ids: Optional[str] = Query(None),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """P&L actual vs budget side-by-side."""
    org_clause, org_params = _build_org_clause(org_ids)
    params = {"period_from": period_from, "period_to": period_to, "adjustment_level_id": adjustment_level_id, **org_params}

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT PeriodID, FiscalYear, FiscalMonth,
               OrganisationElementID, OrganisationElementName,
               ReportElementID, ReportElementName,
               AccountLevel1, AccountLevel2, WorkspaceID,
               DisplayCurrency, ActualValue, BudgetValue, VarianceAmount, VariancePct
        FROM lucanet.AggBudgetVarianceMonthly
        WHERE PeriodID BETWEEN :period_from AND :period_to
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
        ORDER BY PeriodID, AccountLevel1, AccountLevel2
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


@router.get("/pnl/trend")
def finance_pnl_trend(
    period_from: str = Query(...),
    period_to: str = Query(...),
    org_ids: Optional[str] = Query(None),
    account_level2: Optional[str] = Query(None),
    data_level_id: int = Query(1201),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Monthly P&L trend for one or more account groups."""
    org_clause, org_params = _build_org_clause(org_ids)
    acct_clause = "AND AccountLevel2 = :account_level2" if account_level2 else ""
    params = {**_common_params(period_from, period_to, org_ids, data_level_id, adjustment_level_id), **org_params}
    if account_level2:
        params["account_level2"] = account_level2

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT PeriodID, FiscalYear, FiscalMonth, AccountLevel2,
               SUM(TotalValue) AS TotalValue, DisplayCurrency
        FROM lucanet.AggPnlMonthly
        WHERE PeriodID BETWEEN :period_from AND :period_to
          AND DataLevelID = :data_level_id
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
          {acct_clause}
        GROUP BY PeriodID, FiscalYear, FiscalMonth, AccountLevel2, DisplayCurrency
        ORDER BY PeriodID, AccountLevel2
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


# ===================================================================
# Balance Sheet
# ===================================================================

@router.get("/balance-sheet")
def finance_balance_sheet(
    period_from: str = Query(...),
    period_to: str = Query(...),
    org_ids: Optional[str] = Query(None),
    data_level_id: int = Query(1201),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    org_clause, org_params = _build_org_clause(org_ids)
    params = {**_common_params(period_from, period_to, org_ids, data_level_id, adjustment_level_id), **org_params}

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT PeriodID, FiscalYear, FiscalMonth,
               OrganisationElementID, OrganisationElementName,
               ReportElementID, ReportElementName,
               AccountLevel1, AccountLevel2, AccountLevel3, HierarchyPath,
               DisplayCurrency, SUM(TotalValue) AS TotalValue
        FROM lucanet.AggBalanceSheetMonthly
        WHERE PeriodID BETWEEN :period_from AND :period_to
          AND DataLevelID = :data_level_id
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
        GROUP BY PeriodID, FiscalYear, FiscalMonth,
                 OrganisationElementID, OrganisationElementName,
                 ReportElementID, ReportElementName,
                 AccountLevel1, AccountLevel2, AccountLevel3, HierarchyPath,
                 DisplayCurrency
        ORDER BY PeriodID, AccountLevel1, AccountLevel2
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


@router.get("/balance-sheet/comparison")
def finance_balance_sheet_comparison(
    period_current: str = Query(..., description="Current period YYYY-MM"),
    period_previous: str = Query(..., description="Previous period YYYY-MM for YoY"),
    org_ids: Optional[str] = Query(None),
    data_level_id: int = Query(1201),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    org_clause, org_params = _build_org_clause(org_ids)
    params = {"period_current": period_current, "period_previous": period_previous,
              "data_level_id": data_level_id, "adjustment_level_id": adjustment_level_id, **org_params}

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT
            c.ReportElementID, c.ReportElementName,
            c.AccountLevel1, c.AccountLevel2,
            c.DisplayCurrency,
            c.TotalValue AS CurrentValue,
            p.TotalValue AS PreviousValue,
            c.TotalValue - ISNULL(p.TotalValue, 0) AS ChangeAmount,
            CASE WHEN ISNULL(p.TotalValue, 0) <> 0
                 THEN CAST((c.TotalValue - p.TotalValue) / ABS(p.TotalValue) * 100 AS DECIMAL(10,4))
                 ELSE NULL END AS ChangePct
        FROM (
            SELECT ReportElementID, ReportElementName, AccountLevel1, AccountLevel2,
                   DisplayCurrency, SUM(TotalValue) AS TotalValue
            FROM lucanet.AggBalanceSheetMonthly
            WHERE PeriodID = :period_current AND DataLevelID = :data_level_id
              AND AdjustmentLevelID = :adjustment_level_id {org_clause}
            GROUP BY ReportElementID, ReportElementName, AccountLevel1, AccountLevel2, DisplayCurrency
        ) c
        LEFT JOIN (
            SELECT ReportElementID, DisplayCurrency, SUM(TotalValue) AS TotalValue
            FROM lucanet.AggBalanceSheetMonthly
            WHERE PeriodID = :period_previous AND DataLevelID = :data_level_id
              AND AdjustmentLevelID = :adjustment_level_id {org_clause}
            GROUP BY ReportElementID, DisplayCurrency
        ) p ON c.ReportElementID = p.ReportElementID AND c.DisplayCurrency = p.DisplayCurrency
        ORDER BY c.AccountLevel1, c.AccountLevel2
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


# ===================================================================
# Budget Variance
# ===================================================================

@router.get("/budget-variance")
def finance_budget_variance(
    period_from: str = Query(...),
    period_to: str = Query(...),
    org_ids: Optional[str] = Query(None),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    org_clause, org_params = _build_org_clause(org_ids)
    params = {"period_from": period_from, "period_to": period_to, "adjustment_level_id": adjustment_level_id, **org_params}

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT PeriodID, FiscalYear, FiscalMonth,
               OrganisationElementID, OrganisationElementName,
               ReportElementID, ReportElementName,
               AccountLevel1, AccountLevel2, WorkspaceID, DisplayCurrency,
               SUM(ActualValue) AS ActualValue,
               SUM(BudgetValue) AS BudgetValue,
               SUM(VarianceAmount) AS VarianceAmount,
               CASE WHEN SUM(ISNULL(BudgetValue, 0)) <> 0
                    THEN CAST((SUM(ActualValue) - SUM(BudgetValue)) / ABS(SUM(BudgetValue)) * 100 AS DECIMAL(10,4))
                    ELSE NULL END AS VariancePct
        FROM lucanet.AggBudgetVarianceMonthly
        WHERE PeriodID BETWEEN :period_from AND :period_to
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
        GROUP BY PeriodID, FiscalYear, FiscalMonth,
                 OrganisationElementID, OrganisationElementName,
                 ReportElementID, ReportElementName,
                 AccountLevel1, AccountLevel2, WorkspaceID, DisplayCurrency
        ORDER BY PeriodID, AccountLevel1, AccountLevel2
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


@router.get("/budget-variance/trend")
def finance_budget_variance_trend(
    period_from: str = Query(...),
    period_to: str = Query(...),
    org_ids: Optional[str] = Query(None),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    org_clause, org_params = _build_org_clause(org_ids)
    params = {"period_from": period_from, "period_to": period_to, "adjustment_level_id": adjustment_level_id, **org_params}

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT PeriodID, FiscalYear, FiscalMonth,
               SUM(ActualValue) AS ActualValue,
               SUM(BudgetValue) AS BudgetValue,
               SUM(VarianceAmount) AS VarianceAmount
        FROM lucanet.AggBudgetVarianceMonthly
        WHERE PeriodID BETWEEN :period_from AND :period_to
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
        GROUP BY PeriodID, FiscalYear, FiscalMonth
        ORDER BY PeriodID
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


# ===================================================================
# Cash Flow
# ===================================================================

@router.get("/cash-flow")
def finance_cash_flow(
    period_from: str = Query(...),
    period_to: str = Query(...),
    org_ids: Optional[str] = Query(None),
    data_level_id: int = Query(1201),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    org_clause, org_params = _build_org_clause(org_ids)
    params = {**_common_params(period_from, period_to, org_ids, data_level_id, adjustment_level_id), **org_params}

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT PeriodID, FiscalYear, FiscalMonth,
               OrganisationElementID, OrganisationElementName,
               ReportElementID, ReportElementName,
               AccountLevel1, AccountLevel2, HierarchyPath,
               DisplayCurrency, SUM(TotalValue) AS TotalValue
        FROM lucanet.AggCashFlowMonthly
        WHERE PeriodID BETWEEN :period_from AND :period_to
          AND DataLevelID = :data_level_id
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
        GROUP BY PeriodID, FiscalYear, FiscalMonth,
                 OrganisationElementID, OrganisationElementName,
                 ReportElementID, ReportElementName,
                 AccountLevel1, AccountLevel2, HierarchyPath, DisplayCurrency
        ORDER BY PeriodID, AccountLevel1, AccountLevel2
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


@router.get("/cash-flow/trend")
def finance_cash_flow_trend(
    period_from: str = Query(...),
    period_to: str = Query(...),
    org_ids: Optional[str] = Query(None),
    data_level_id: int = Query(1201),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    org_clause, org_params = _build_org_clause(org_ids)
    params = {**_common_params(period_from, period_to, org_ids, data_level_id, adjustment_level_id), **org_params}

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT PeriodID, FiscalYear, FiscalMonth, AccountLevel1,
               SUM(TotalValue) AS TotalValue, DisplayCurrency
        FROM lucanet.AggCashFlowMonthly
        WHERE PeriodID BETWEEN :period_from AND :period_to
          AND DataLevelID = :data_level_id
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
        GROUP BY PeriodID, FiscalYear, FiscalMonth, AccountLevel1, DisplayCurrency
        ORDER BY PeriodID, AccountLevel1
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


# ===================================================================
# Cost & Revenue Control
# ===================================================================

@router.get("/cost-control")
def finance_cost_control(
    period_from: str = Query(...),
    period_to: str = Query(...),
    org_ids: Optional[str] = Query(None),
    data_level_id: int = Query(1201),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    org_clause, org_params = _build_org_clause(org_ids)
    params = {**_common_params(period_from, period_to, org_ids, data_level_id, adjustment_level_id), **org_params}

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT PeriodID, FiscalYear, FiscalMonth,
               OrganisationElementID, OrganisationElementName,
               ReportElementID, ReportElementName,
               AccountLevel1, AccountLevel2, HierarchyPath,
               DisplayCurrency, SUM(TotalValue) AS TotalValue
        FROM lucanet.AggCostControlMonthly
        WHERE PeriodID BETWEEN :period_from AND :period_to
          AND DataLevelID = :data_level_id
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
        GROUP BY PeriodID, FiscalYear, FiscalMonth,
                 OrganisationElementID, OrganisationElementName,
                 ReportElementID, ReportElementName,
                 AccountLevel1, AccountLevel2, HierarchyPath, DisplayCurrency
        ORDER BY PeriodID, AccountLevel1, AccountLevel2
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


@router.get("/revenue-control")
def finance_revenue_control(
    period_from: str = Query(...),
    period_to: str = Query(...),
    org_ids: Optional[str] = Query(None),
    data_level_id: int = Query(1201),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    org_clause, org_params = _build_org_clause(org_ids)
    params = {**_common_params(period_from, period_to, org_ids, data_level_id, adjustment_level_id), **org_params}

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT PeriodID, FiscalYear, FiscalMonth,
               OrganisationElementID, OrganisationElementName,
               ReportElementID, ReportElementName,
               AccountLevel1, AccountLevel2, HierarchyPath,
               DisplayCurrency, SUM(TotalValue) AS TotalValue
        FROM lucanet.AggRevenueControlMonthly
        WHERE PeriodID BETWEEN :period_from AND :period_to
          AND DataLevelID = :data_level_id
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
        GROUP BY PeriodID, FiscalYear, FiscalMonth,
                 OrganisationElementID, OrganisationElementName,
                 ReportElementID, ReportElementName,
                 AccountLevel1, AccountLevel2, HierarchyPath, DisplayCurrency
        ORDER BY PeriodID, AccountLevel1, AccountLevel2
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


# ===================================================================
# KPIs
# ===================================================================

@router.get("/kpis")
def finance_kpis(
    period_from: str = Query(...),
    period_to: str = Query(...),
    org_ids: Optional[str] = Query(None),
    data_level_id: int = Query(1201),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    org_clause, org_params = _build_org_clause(org_ids)
    params = {**_common_params(period_from, period_to, org_ids, data_level_id, adjustment_level_id), **org_params}

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT PeriodID, FiscalYear, FiscalMonth,
               OrganisationElementID, OrganisationElementName,
               KpiCode, KpiName, KpiCategory, Value, DisplayCurrency
        FROM lucanet.AggKpiMonthly
        WHERE PeriodID BETWEEN :period_from AND :period_to
          AND DataLevelID = :data_level_id
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
        ORDER BY PeriodID, KpiCode
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


@router.get("/kpis/trend")
def finance_kpis_trend(
    period_from: str = Query(...),
    period_to: str = Query(...),
    kpi_code: Optional[str] = Query(None),
    org_ids: Optional[str] = Query(None),
    data_level_id: int = Query(1201),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    org_clause, org_params = _build_org_clause(org_ids)
    kpi_clause = "AND KpiCode = :kpi_code" if kpi_code else ""
    params = {**_common_params(period_from, period_to, org_ids, data_level_id, adjustment_level_id), **org_params}
    if kpi_code:
        params["kpi_code"] = kpi_code

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT PeriodID, FiscalYear, FiscalMonth, KpiCode, KpiName,
               SUM(CAST(Value AS DECIMAL(28,6))) AS Value, DisplayCurrency
        FROM lucanet.AggKpiMonthly
        WHERE PeriodID BETWEEN :period_from AND :period_to
          AND DataLevelID = :data_level_id
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
          {kpi_clause}
        GROUP BY PeriodID, FiscalYear, FiscalMonth, KpiCode, KpiName, DisplayCurrency
        ORDER BY PeriodID, KpiCode
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


@router.get("/kpis/org-comparison")
def finance_kpis_org_comparison(
    period_from: str = Query(...),
    period_to: str = Query(...),
    org_ids: Optional[str] = Query(None),
    data_level_id: int = Query(1201),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    org_clause, org_params = _build_org_clause(org_ids)
    params = {**_common_params(period_from, period_to, org_ids, data_level_id, adjustment_level_id), **org_params}

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT OrganisationElementID, OrganisationElementName,
               KpiCode, KpiName,
               SUM(CAST(Value AS DECIMAL(28,6))) AS Value, DisplayCurrency
        FROM lucanet.AggKpiMonthly
        WHERE PeriodID BETWEEN :period_from AND :period_to
          AND DataLevelID = :data_level_id
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
        GROUP BY OrganisationElementID, OrganisationElementName,
                 KpiCode, KpiName, DisplayCurrency
        ORDER BY OrganisationElementName, KpiCode
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


# ===================================================================
# Drill-down
# ===================================================================

@router.get("/drill/accounts")
def finance_drill_accounts(
    period_from: str = Query(...),
    period_to: str = Query(...),
    org_ids: Optional[str] = Query(None),
    workspace_id: Optional[str] = Query(None),
    parent_account: Optional[str] = Query(None, description="AccountLevel2 to drill into"),
    data_level_id: int = Query(1201),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    org_clause, org_params = _build_org_clause(org_ids)
    ws_clause = "AND WorkspaceID = :workspace_id" if workspace_id else ""
    parent_clause = "AND AccountLevel2 = :parent_account" if parent_account else ""
    params = {**_common_params(period_from, period_to, org_ids, data_level_id, adjustment_level_id), **org_params}
    if workspace_id:
        params["workspace_id"] = workspace_id
    if parent_account:
        params["parent_account"] = parent_account

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT PeriodID, FiscalYear, FiscalMonth,
               OrganisationElementID, OrganisationElementName,
               ReportElementID, ReportElementName,
               WorkspaceID, AccountLevel1, AccountLevel2, AccountLevel3,
               AccountLevel4, AccountLevel5, HierarchyPath,
               DisplayCurrency, SUM(TotalValue) AS TotalValue
        FROM lucanet.AggAccountDrillMonthly
        WHERE PeriodID BETWEEN :period_from AND :period_to
          AND DataLevelID = :data_level_id
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
          {ws_clause}
          {parent_clause}
        GROUP BY PeriodID, FiscalYear, FiscalMonth,
                 OrganisationElementID, OrganisationElementName,
                 ReportElementID, ReportElementName,
                 WorkspaceID, AccountLevel1, AccountLevel2, AccountLevel3,
                 AccountLevel4, AccountLevel5, HierarchyPath, DisplayCurrency
        ORDER BY PeriodID, AccountLevel1, AccountLevel2, AccountLevel3
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


@router.get("/drill/accounts/{report_element_id}")
def finance_drill_account_detail(
    report_element_id: str,
    period_from: str = Query(...),
    period_to: str = Query(...),
    org_ids: Optional[str] = Query(None),
    data_level_id: int = Query(1201),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Single account time series (hits indexed Facts table in L5a)."""
    org_clause, org_params = _build_org_clause(org_ids)
    params = {"report_element_id": report_element_id,
              **_common_params(period_from, period_to, org_ids, data_level_id, adjustment_level_id), **org_params}

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT PeriodID, OrganisationElementID, OrganisationElementName,
               DataLevelName, AdjustmentLevelName, DisplayCurrency,
               SUM(Value) AS TotalValue, COUNT(*) AS RecordCount
        FROM lucanet.Facts
        WHERE ReportElementID = :report_element_id
          AND PeriodID BETWEEN :period_from AND :period_to
          AND DataLevelID = :data_level_id
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
        GROUP BY PeriodID, OrganisationElementID, OrganisationElementName,
                 DataLevelName, AdjustmentLevelName, DisplayCurrency
        ORDER BY PeriodID
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


# ===================================================================
# Organisation
# ===================================================================

@router.get("/org-summary")
def finance_org_summary(
    period_from: str = Query(...),
    period_to: str = Query(...),
    org_ids: Optional[str] = Query(None),
    data_level_id: int = Query(1201),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    org_clause, org_params = _build_org_clause(org_ids)
    params = {**_common_params(period_from, period_to, org_ids, data_level_id, adjustment_level_id), **org_params}

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT OrganisationElementID, OrganisationElementName, DisplayCurrency,
               SUM(Revenue) AS Revenue, SUM(COGS) AS COGS,
               SUM(GrossProfit) AS GrossProfit, SUM(OPEX) AS OPEX,
               SUM(EBITDA) AS EBITDA, SUM(NetProfit) AS NetProfit,
               SUM(TotalAssets) AS TotalAssets,
               SUM(TotalLiabilities) AS TotalLiabilities,
               SUM(TotalEquity) AS TotalEquity
        FROM lucanet.AggOrgSummaryMonthly
        WHERE PeriodID BETWEEN :period_from AND :period_to
          AND DataLevelID = :data_level_id
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
        GROUP BY OrganisationElementID, OrganisationElementName, DisplayCurrency
        ORDER BY OrganisationElementName
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


@router.get("/org-comparison")
def finance_org_comparison(
    period_from: str = Query(...),
    period_to: str = Query(...),
    org_ids: Optional[str] = Query(None),
    data_level_id: int = Query(1201),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    org_clause, org_params = _build_org_clause(org_ids)
    params = {**_common_params(period_from, period_to, org_ids, data_level_id, adjustment_level_id), **org_params}

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT PeriodID, FiscalYear, FiscalMonth,
               OrganisationElementID, OrganisationElementName, DisplayCurrency,
               Revenue, COGS, GrossProfit, OPEX, EBITDA, NetProfit,
               TotalAssets, TotalLiabilities, TotalEquity
        FROM lucanet.AggOrgSummaryMonthly
        WHERE PeriodID BETWEEN :period_from AND :period_to
          AND DataLevelID = :data_level_id
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
        ORDER BY PeriodID, OrganisationElementName
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


# ===================================================================
# YTD
# ===================================================================

@router.get("/ytd")
def finance_ytd(
    period_from: str = Query(...),
    period_to: str = Query(...),
    org_ids: Optional[str] = Query(None),
    data_level_id: int = Query(1201),
    adjustment_level_id: int = Query(2410875),
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    org_clause, org_params = _build_org_clause(org_ids)
    params = {**_common_params(period_from, period_to, org_ids, data_level_id, adjustment_level_id), **org_params}

    rows = _rows_to_dicts(db.execute(text(f"""
        SELECT PeriodID, FiscalYear, FiscalMonth,
               OrganisationElementID, OrganisationElementName,
               WorkspaceID, ReportElementID, ReportElementName,
               AccountLevel1, AccountLevel2,
               DisplayCurrency, MonthValue, YtdValue
        FROM lucanet.AggYtdMonthly
        WHERE PeriodID BETWEEN :period_from AND :period_to
          AND DataLevelID = :data_level_id
          AND AdjustmentLevelID = :adjustment_level_id
          {org_clause}
        ORDER BY PeriodID, AccountLevel1, AccountLevel2
    """), params))

    return {"data": rows, "meta": _get_staleness(db)}


# ===================================================================
# Sync Status
# ===================================================================

@router.get("/sync-status")
def finance_sync_status(
    service_id: str = Depends(require_internal_auth),
    db=Depends(get_db),
):
    """Latest sync metadata from SyncLog."""
    rows = _rows_to_dicts(db.execute(text("""
        SELECT TOP 10
               SyncLogId, SyncBatchId, JobType, StartedAt, CompletedAt,
               Status, SourceExportStart, SourceExportLines,
               LocalRowCount, LocalValueSum,
               SourceRowCount, SourceValueSum,
               ReconciliationOk, DurationSeconds
        FROM lucanet.SyncLog
        ORDER BY StartedAt DESC
    """)))

    return {"data": rows, "meta": _get_staleness(db)}
