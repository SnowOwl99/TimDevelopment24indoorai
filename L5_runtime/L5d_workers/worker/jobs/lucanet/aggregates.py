"""LucaNet aggregate builder job.

Rebuilds all aggregate tables using the shadow table + sp_rename swap
pattern for zero-downtime atomic updates. Each aggregate is:
1. TRUNCATE lucanet.AggXxx_NEW
2. INSERT INTO lucanet.AggXxx_NEW SELECT ... (aggregate SQL)
3. sp_rename AggXxx -> AggXxx_OLD, AggXxx_NEW -> AggXxx, AggXxx_OLD -> AggXxx_NEW

On success, triggers lucanet.reconcile.
"""

import logging
from typing import Any, Dict
from uuid import UUID

from .base import LucaNetSyncJobBase

logger = logging.getLogger(__name__)

AGGREGATE_TABLES = [
    "AggPnlMonthly",
    "AggBalanceSheetMonthly",
    "AggBudgetVarianceMonthly",
    "AggKpiMonthly",
    "AggOrgSummaryMonthly",
    "AggCashFlowMonthly",
    "AggCostControlMonthly",
    "AggRevenueControlMonthly",
    "AggAccountDrillMonthly",
    "AggYtdMonthly",
]


def _pnl_sql() -> str:
    return """
    INSERT INTO lucanet.AggPnlMonthly_NEW
    SELECT
        f.PeriodID,
        p.FiscalYear,
        p.FiscalMonth,
        p.FiscalQuarter,
        f.OrganisationElementID,
        f.OrganisationElementName,
        f.DataLevelID,
        f.DataLevelName,
        f.AdjustmentLevelID,
        f.AdjustmentLevelName,
        f.ReportElementID,
        f.ReportElementName,
        h.Level1Name AS AccountLevel1,
        h.Level2Name AS AccountLevel2,
        h.Level3Name AS AccountLevel3,
        h.HierarchyPath,
        f.DisplayCurrency,
        SUM(f.Value) AS TotalValue,
        COUNT(*) AS RowCount
    FROM lucanet.Facts f
    INNER JOIN lucanet.AccountHierarchy h ON f.ReportElementID = h.ReportElementID
    INNER JOIN lucanet.DimPeriod p ON f.PeriodID = p.PeriodID
    WHERE h.WorkspaceID = 'WV'
    GROUP BY
        f.PeriodID, p.FiscalYear, p.FiscalMonth, p.FiscalQuarter,
        f.OrganisationElementID, f.OrganisationElementName,
        f.DataLevelID, f.DataLevelName,
        f.AdjustmentLevelID, f.AdjustmentLevelName,
        f.ReportElementID, f.ReportElementName,
        h.Level1Name, h.Level2Name, h.Level3Name, h.HierarchyPath,
        f.DisplayCurrency
    """


def _balance_sheet_sql() -> str:
    return """
    INSERT INTO lucanet.AggBalanceSheetMonthly_NEW
    SELECT
        f.PeriodID,
        p.FiscalYear,
        p.FiscalMonth,
        p.FiscalQuarter,
        f.OrganisationElementID,
        f.OrganisationElementName,
        f.DataLevelID,
        f.DataLevelName,
        f.AdjustmentLevelID,
        f.AdjustmentLevelName,
        f.ReportElementID,
        f.ReportElementName,
        h.Level1Name AS AccountLevel1,
        h.Level2Name AS AccountLevel2,
        h.Level3Name AS AccountLevel3,
        h.HierarchyPath,
        f.DisplayCurrency,
        SUM(f.Value) AS TotalValue,
        COUNT(*) AS RowCount
    FROM lucanet.Facts f
    INNER JOIN lucanet.AccountHierarchy h ON f.ReportElementID = h.ReportElementID
    INNER JOIN lucanet.DimPeriod p ON f.PeriodID = p.PeriodID
    WHERE h.WorkspaceID = 'Balans'
    GROUP BY
        f.PeriodID, p.FiscalYear, p.FiscalMonth, p.FiscalQuarter,
        f.OrganisationElementID, f.OrganisationElementName,
        f.DataLevelID, f.DataLevelName,
        f.AdjustmentLevelID, f.AdjustmentLevelName,
        f.ReportElementID, f.ReportElementName,
        h.Level1Name, h.Level2Name, h.Level3Name, h.HierarchyPath,
        f.DisplayCurrency
    """


def _budget_variance_sql() -> str:
    return """
    INSERT INTO lucanet.AggBudgetVarianceMonthly_NEW
    SELECT
        a.PeriodID,
        p.FiscalYear,
        p.FiscalMonth,
        a.OrganisationElementID,
        a.OrganisationElementName,
        a.AdjustmentLevelID,
        a.ReportElementID,
        a.ReportElementName,
        h.Level1Name AS AccountLevel1,
        h.Level2Name AS AccountLevel2,
        h.WorkspaceID,
        a.DisplayCurrency,
        a.ActualValue,
        b.BudgetValue,
        a.ActualValue - ISNULL(b.BudgetValue, 0) AS VarianceAmount,
        CASE WHEN ISNULL(b.BudgetValue, 0) <> 0
             THEN CAST((a.ActualValue - b.BudgetValue) / ABS(b.BudgetValue) * 100 AS DECIMAL(10,4))
             ELSE NULL
        END AS VariancePct
    FROM (
        SELECT PeriodID, OrganisationElementID, OrganisationElementName,
               AdjustmentLevelID, ReportElementID, ReportElementName,
               DisplayCurrency, SUM(Value) AS ActualValue
        FROM lucanet.Facts
        WHERE DataLevelID = 1201
        GROUP BY PeriodID, OrganisationElementID, OrganisationElementName,
                 AdjustmentLevelID, ReportElementID, ReportElementName, DisplayCurrency
    ) a
    LEFT JOIN (
        SELECT PeriodID, OrganisationElementID, AdjustmentLevelID,
               ReportElementID, DisplayCurrency, SUM(Value) AS BudgetValue
        FROM lucanet.Facts
        WHERE DataLevelID = 2600008
        GROUP BY PeriodID, OrganisationElementID, AdjustmentLevelID,
                 ReportElementID, DisplayCurrency
    ) b ON a.PeriodID = b.PeriodID
        AND a.OrganisationElementID = b.OrganisationElementID
        AND a.AdjustmentLevelID = b.AdjustmentLevelID
        AND a.ReportElementID = b.ReportElementID
        AND a.DisplayCurrency = b.DisplayCurrency
    INNER JOIN lucanet.AccountHierarchy h ON a.ReportElementID = h.ReportElementID
    INNER JOIN lucanet.DimPeriod p ON a.PeriodID = p.PeriodID
    """


def _kpi_sql() -> str:
    return """
    INSERT INTO lucanet.AggKpiMonthly_NEW
    SELECT
        f.PeriodID,
        p.FiscalYear,
        p.FiscalMonth,
        f.OrganisationElementID,
        f.OrganisationElementName,
        f.DataLevelID,
        f.AdjustmentLevelID,
        k.KpiCode,
        k.KpiName,
        k.KpiCategory,
        SUM(f.Value) * k.SignConvention AS Value,
        f.DisplayCurrency
    FROM lucanet.Facts f
    INNER JOIN lucanet.AccountHierarchy h ON f.ReportElementID = h.ReportElementID
    INNER JOIN lucanet.KpiDefinition k ON (
        (k.WorkspaceFilter IS NULL OR h.WorkspaceID = k.WorkspaceFilter)
        AND k.ComputationType = 'SUM'
        AND (k.AccountFilter IS NULL
             OR h.Level2Name IN (SELECT LTRIM(RTRIM(value)) FROM STRING_SPLIT(k.AccountFilter, ',')))
    )
    INNER JOIN lucanet.DimPeriod p ON f.PeriodID = p.PeriodID
    GROUP BY
        f.PeriodID, p.FiscalYear, p.FiscalMonth,
        f.OrganisationElementID, f.OrganisationElementName,
        f.DataLevelID, f.AdjustmentLevelID,
        k.KpiCode, k.KpiName, k.KpiCategory, k.SignConvention,
        f.DisplayCurrency
    """


def _org_summary_sql() -> str:
    return """
    INSERT INTO lucanet.AggOrgSummaryMonthly_NEW
    SELECT
        k.PeriodID,
        p.FiscalYear,
        p.FiscalMonth,
        k.OrganisationElementID,
        k.OrganisationElementName,
        k.DataLevelID,
        k.AdjustmentLevelID,
        k.DisplayCurrency,
        MAX(CASE WHEN k.KpiCode = 'REVENUE' THEN k.Value END) AS Revenue,
        MAX(CASE WHEN k.KpiCode = 'COGS' THEN k.Value END) AS COGS,
        MAX(CASE WHEN k.KpiCode = 'GROSS_PROFIT' THEN k.Value END) AS GrossProfit,
        MAX(CASE WHEN k.KpiCode = 'OPEX' THEN k.Value END) AS OPEX,
        MAX(CASE WHEN k.KpiCode = 'EBITDA' THEN k.Value END) AS EBITDA,
        MAX(CASE WHEN k.KpiCode = 'NET_PROFIT' THEN k.Value END) AS NetProfit,
        MAX(CASE WHEN k.KpiCode = 'TOTAL_ASSETS' THEN k.Value END) AS TotalAssets,
        MAX(CASE WHEN k.KpiCode = 'TOTAL_LIABILITIES' THEN k.Value END) AS TotalLiabilities,
        MAX(CASE WHEN k.KpiCode = 'TOTAL_EQUITY' THEN k.Value END) AS TotalEquity
    FROM lucanet.AggKpiMonthly k
    INNER JOIN lucanet.DimPeriod p ON k.PeriodID = p.PeriodID
    GROUP BY
        k.PeriodID, p.FiscalYear, p.FiscalMonth,
        k.OrganisationElementID, k.OrganisationElementName,
        k.DataLevelID, k.AdjustmentLevelID, k.DisplayCurrency
    """


def _cashflow_sql() -> str:
    return """
    INSERT INTO lucanet.AggCashFlowMonthly_NEW
    SELECT
        f.PeriodID,
        p.FiscalYear,
        p.FiscalMonth,
        p.FiscalQuarter,
        f.OrganisationElementID,
        f.OrganisationElementName,
        f.DataLevelID,
        f.AdjustmentLevelID,
        f.ReportElementID,
        f.ReportElementName,
        h.Level1Name AS AccountLevel1,
        h.Level2Name AS AccountLevel2,
        h.HierarchyPath,
        f.DisplayCurrency,
        SUM(f.Value) AS TotalValue,
        COUNT(*) AS RowCount
    FROM lucanet.Facts f
    INNER JOIN lucanet.AccountHierarchy h ON f.ReportElementID = h.ReportElementID
    INNER JOIN lucanet.DimPeriod p ON f.PeriodID = p.PeriodID
    WHERE h.WorkspaceID = 'CF'
    GROUP BY
        f.PeriodID, p.FiscalYear, p.FiscalMonth, p.FiscalQuarter,
        f.OrganisationElementID, f.OrganisationElementName,
        f.DataLevelID, f.AdjustmentLevelID,
        f.ReportElementID, f.ReportElementName,
        h.Level1Name, h.Level2Name, h.HierarchyPath,
        f.DisplayCurrency
    """


def _cost_control_sql() -> str:
    return """
    INSERT INTO lucanet.AggCostControlMonthly_NEW
    SELECT
        f.PeriodID,
        p.FiscalYear,
        p.FiscalMonth,
        f.OrganisationElementID,
        f.OrganisationElementName,
        f.DataLevelID,
        f.AdjustmentLevelID,
        f.ReportElementID,
        f.ReportElementName,
        h.Level1Name AS AccountLevel1,
        h.Level2Name AS AccountLevel2,
        h.HierarchyPath,
        f.DisplayCurrency,
        SUM(f.Value) AS TotalValue,
        COUNT(*) AS RowCount
    FROM lucanet.Facts f
    INNER JOIN lucanet.AccountHierarchy h ON f.ReportElementID = h.ReportElementID
    INNER JOIN lucanet.DimPeriod p ON f.PeriodID = p.PeriodID
    WHERE h.WorkspaceID = '2.1 Cost Control'
    GROUP BY
        f.PeriodID, p.FiscalYear, p.FiscalMonth,
        f.OrganisationElementID, f.OrganisationElementName,
        f.DataLevelID, f.AdjustmentLevelID,
        f.ReportElementID, f.ReportElementName,
        h.Level1Name, h.Level2Name, h.HierarchyPath,
        f.DisplayCurrency
    """


def _revenue_control_sql() -> str:
    return """
    INSERT INTO lucanet.AggRevenueControlMonthly_NEW
    SELECT
        f.PeriodID,
        p.FiscalYear,
        p.FiscalMonth,
        f.OrganisationElementID,
        f.OrganisationElementName,
        f.DataLevelID,
        f.AdjustmentLevelID,
        f.ReportElementID,
        f.ReportElementName,
        h.Level1Name AS AccountLevel1,
        h.Level2Name AS AccountLevel2,
        h.HierarchyPath,
        f.DisplayCurrency,
        SUM(f.Value) AS TotalValue,
        COUNT(*) AS RowCount
    FROM lucanet.Facts f
    INNER JOIN lucanet.AccountHierarchy h ON f.ReportElementID = h.ReportElementID
    INNER JOIN lucanet.DimPeriod p ON f.PeriodID = p.PeriodID
    WHERE h.WorkspaceID = '2.2 Revenue Control'
    GROUP BY
        f.PeriodID, p.FiscalYear, p.FiscalMonth,
        f.OrganisationElementID, f.OrganisationElementName,
        f.DataLevelID, f.AdjustmentLevelID,
        f.ReportElementID, f.ReportElementName,
        h.Level1Name, h.Level2Name, h.HierarchyPath,
        f.DisplayCurrency
    """


def _account_drill_sql() -> str:
    return """
    INSERT INTO lucanet.AggAccountDrillMonthly_NEW
    SELECT
        f.PeriodID,
        p.FiscalYear,
        p.FiscalMonth,
        f.OrganisationElementID,
        f.OrganisationElementName,
        f.DataLevelID,
        f.AdjustmentLevelID,
        f.ReportElementID,
        f.ReportElementName,
        h.WorkspaceID,
        h.Level1Name AS AccountLevel1,
        h.Level2Name AS AccountLevel2,
        h.Level3Name AS AccountLevel3,
        h.Level4Name AS AccountLevel4,
        h.Level5Name AS AccountLevel5,
        h.HierarchyPath,
        f.DisplayCurrency,
        SUM(f.Value) AS TotalValue
    FROM lucanet.Facts f
    INNER JOIN lucanet.AccountHierarchy h ON f.ReportElementID = h.ReportElementID
    INNER JOIN lucanet.DimPeriod p ON f.PeriodID = p.PeriodID
    WHERE h.IsLeaf = 1 AND h.IsFormula = 0 AND h.IsTotalLine = 0
    GROUP BY
        f.PeriodID, p.FiscalYear, p.FiscalMonth,
        f.OrganisationElementID, f.OrganisationElementName,
        f.DataLevelID, f.AdjustmentLevelID,
        f.ReportElementID, f.ReportElementName,
        h.WorkspaceID,
        h.Level1Name, h.Level2Name, h.Level3Name,
        h.Level4Name, h.Level5Name, h.HierarchyPath,
        f.DisplayCurrency
    """


def _ytd_sql() -> str:
    return """
    INSERT INTO lucanet.AggYtdMonthly_NEW
    SELECT
        curr.PeriodID,
        curr.FiscalYear,
        curr.FiscalMonth,
        curr.OrganisationElementID,
        curr.OrganisationElementName,
        curr.DataLevelID,
        curr.AdjustmentLevelID,
        curr.WorkspaceID,
        curr.ReportElementID,
        curr.ReportElementName,
        curr.AccountLevel1,
        curr.AccountLevel2,
        curr.DisplayCurrency,
        curr.TotalValue AS MonthValue,
        (
            SELECT SUM(prev.TotalValue)
            FROM lucanet.AggPnlMonthly prev
            WHERE prev.OrganisationElementID = curr.OrganisationElementID
              AND prev.DataLevelID = curr.DataLevelID
              AND prev.AdjustmentLevelID = curr.AdjustmentLevelID
              AND prev.ReportElementID = curr.ReportElementID
              AND prev.DisplayCurrency = curr.DisplayCurrency
              AND prev.FiscalYear = curr.FiscalYear
              AND prev.FiscalMonth <= curr.FiscalMonth
        ) AS YtdValue
    FROM (
        SELECT
            f.PeriodID, p.FiscalYear, p.FiscalMonth,
            f.OrganisationElementID, f.OrganisationElementName,
            f.DataLevelID, f.AdjustmentLevelID,
            h.WorkspaceID,
            f.ReportElementID, f.ReportElementName,
            h.Level1Name AS AccountLevel1,
            h.Level2Name AS AccountLevel2,
            f.DisplayCurrency,
            SUM(f.Value) AS TotalValue
        FROM lucanet.Facts f
        INNER JOIN lucanet.AccountHierarchy h ON f.ReportElementID = h.ReportElementID
        INNER JOIN lucanet.DimPeriod p ON f.PeriodID = p.PeriodID
        WHERE h.WorkspaceID IN ('WV', 'Balans')
        GROUP BY
            f.PeriodID, p.FiscalYear, p.FiscalMonth,
            f.OrganisationElementID, f.OrganisationElementName,
            f.DataLevelID, f.AdjustmentLevelID,
            h.WorkspaceID, f.ReportElementID, f.ReportElementName,
            h.Level1Name, h.Level2Name, f.DisplayCurrency
    ) curr
    INNER JOIN lucanet.DimPeriod dp ON curr.PeriodID = dp.PeriodID
    """


AGGREGATE_SQL = {
    "AggPnlMonthly": _pnl_sql,
    "AggBalanceSheetMonthly": _balance_sheet_sql,
    "AggBudgetVarianceMonthly": _budget_variance_sql,
    "AggKpiMonthly": _kpi_sql,
    "AggOrgSummaryMonthly": _org_summary_sql,
    "AggCashFlowMonthly": _cashflow_sql,
    "AggCostControlMonthly": _cost_control_sql,
    "AggRevenueControlMonthly": _revenue_control_sql,
    "AggAccountDrillMonthly": _account_drill_sql,
    "AggYtdMonthly": _ytd_sql,
}


class AggregatesBuilderJob(LucaNetSyncJobBase):
    """lucanet.build.aggregates — shadow table build + sp_rename atomic swap."""

    NEXT_JOB_TYPE = "lucanet.reconcile"

    def _execute_impl(
        self,
        job_run_id: UUID,
        job_definition_id: UUID,
        payload_json: Dict[str, Any],
        priority: int,
    ) -> Dict[str, Any]:
        if payload_json.get("sync_batch_id"):
            import uuid as _uuid
            self.sync_batch_id = _uuid.UUID(payload_json["sync_batch_id"])

        sync_log_id = self._create_sync_log("lucanet.build.aggregates")
        built = 0

        try:
            for table_name in AGGREGATE_TABLES:
                self._build_aggregate(job_run_id, table_name)
                built += 1

            self._complete_sync_log(sync_log_id, "succeeded", local_row_count=built)
            self._emit_phase(job_run_id, f"All {built} aggregate tables rebuilt and swapped")

            chain_payload = {"sync_batch_id": str(self.sync_batch_id)}
            self._trigger_next_job(job_run_id, chain_payload)

            return {"success": True, "aggregates_built": built}

        except Exception as e:
            self._complete_sync_log(sync_log_id, "failed", error_message=str(e))
            raise

    def _build_aggregate(self, job_run_id: UUID, table_name: str) -> None:
        """Build one aggregate: truncate shadow, populate, atomic swap."""
        self._emit_phase(job_run_id, f"Building {table_name}")

        sql_fn = AGGREGATE_SQL.get(table_name)
        if not sql_fn:
            logger.warning("No SQL defined for %s", table_name)
            return

        self._execute_raw_sql(f"TRUNCATE TABLE lucanet.{table_name}_NEW")

        insert_sql = sql_fn()
        self._execute_raw_sql(insert_sql)

        row_count = self._fetch_rows(
            f"SELECT COUNT(*) AS cnt FROM lucanet.{table_name}_NEW"
        )[0]["cnt"]

        self._atomic_swap(table_name)

        logger.info("Aggregate %s rebuilt: %d rows", table_name, row_count)
        self._emit_phase(job_run_id, f"{table_name}: {row_count:,} rows")

    def _atomic_swap(self, table_name: str) -> None:
        """Atomic swap: AggXxx <-> AggXxx_NEW using sp_rename."""
        old_name = f"lucanet.{table_name}"
        new_name = f"lucanet.{table_name}_NEW"
        tmp_name = f"{table_name}_OLD"

        self._execute_raw_sql(f"EXEC sp_rename '{old_name}', '{tmp_name}'")
        self._execute_raw_sql(f"EXEC sp_rename '{new_name}', '{table_name}'")
        self._execute_raw_sql(f"EXEC sp_rename 'lucanet.{tmp_name}', '{table_name}_NEW'")
