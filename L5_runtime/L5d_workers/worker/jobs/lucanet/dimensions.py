"""LucaNet dimension sync job.

Fetches all dimension tables from L6 via L4b and replaces them
in L5a lucanet.* tables. Rebuilds AccountHierarchy from the
flattened AccountStructure. Detects schema drift.

On success, triggers lucanet.sync.facts.
"""

import logging
from typing import Any, Dict, List, Optional
from uuid import UUID

from sqlalchemy import text

from worker.store.database import get_db_session
from .base import LucaNetSyncJobBase

logger = logging.getLogger(__name__)

EXPECTED_TABLES = {
    "AccountStructure", "OrganisationStructure", "Period", "DataLevel",
    "AdjustmentLevel", "Workspace", "TransactionTypeStructure",
    "PartnerStructure", "ExchangeRate", "MetaInfo", "Prefix", "Facts",
}

DIMENSION_MAP = [
    {
        "l4b_endpoint": "/lucanet/extract/accounts",
        "response_key": "data",
        "target_table": "lucanet.DimAccount",
        "columns": [
            "ReportElementID", "ReportElementName", "WorkspaceID", "WorkspaceName",
            "BalanceType", "IsFormula", "IsTotalLine", "ParentID", "ParentName",
            "AccountLevel", "SortOrder",
        ],
        "transform": "_transform_account",
    },
    {
        "l4b_endpoint": "/lucanet/extract/organisations",
        "response_key": "data",
        "target_table": "lucanet.DimOrganisation",
        "columns": [
            "OrganisationElementID", "OrganisationElementName", "SourceType",
            "DefaultTransactionCurrency", "ParentID", "ParentName",
            "OrganisationLevel", "SortOrder",
        ],
        "transform": "_transform_organisation",
    },
    {
        "l4b_endpoint": "/lucanet/extract/periods",
        "response_key": "data",
        "target_table": "lucanet.DimPeriod",
        "columns": [
            "PeriodID", "PeriodName", "FiscalYear", "FiscalMonth",
            "FiscalQuarter", "PeriodStart", "PeriodEnd",
            "IsCurrentPeriod", "IsClosedPeriod",
        ],
        "transform": "_transform_period",
    },
    {
        "l4b_endpoint": "/lucanet/extract/data-levels",
        "response_key": "data",
        "target_table": "lucanet.DimScenario",
        "columns": [
            "DataLevelID", "DataLevelName", "DataLevelType",
            "PeriodFrom", "PeriodTo",
        ],
        "transform": "_transform_data_level",
    },
    {
        "l4b_endpoint": "/lucanet/extract/adjustment-levels",
        "response_key": "data",
        "target_table": "lucanet.DimAdjustment",
        "columns": ["AdjustmentLevelID", "AdjustmentLevelName"],
        "transform": "_transform_adjustment",
    },
    {
        "l4b_endpoint": "/lucanet/extract/workspaces",
        "response_key": "data",
        "target_table": "lucanet.DimWorkspace",
        "columns": ["WorkspaceID", "WorkspaceName", "WorkspaceType"],
        "transform": "_transform_workspace",
    },
    {
        "l4b_endpoint": "/lucanet/extract/transaction-types",
        "response_key": "data",
        "target_table": "lucanet.DimTransactionType",
        "columns": ["TransactionTypeID", "TransactionTypeName", "ParentID"],
        "transform": "_transform_transaction_type",
    },
    {
        "l4b_endpoint": "/lucanet/extract/partners",
        "response_key": "data",
        "target_table": "lucanet.DimPartner",
        "columns": ["PartnerID", "PartnerName", "ParentID"],
        "transform": "_transform_partner",
    },
    {
        "l4b_endpoint": "/lucanet/extract/exchange-rates",
        "response_key": "data",
        "target_table": "lucanet.DimExchangeRate",
        "columns": [
            "SourceCurrency", "TargetCurrency", "PeriodID", "Rate",
        ],
        "transform": "_transform_exchange_rate",
    },
]


class DimensionsSyncJob(LucaNetSyncJobBase):
    """lucanet.sync.dimensions — sync all dimension tables + rebuild AccountHierarchy."""

    NEXT_JOB_TYPE = "lucanet.sync.facts"

    def _execute_impl(
        self,
        job_run_id: UUID,
        job_definition_id: UUID,
        payload_json: Dict[str, Any],
        priority: int,
    ) -> Dict[str, Any]:
        force = payload_json.get("force", False)

        export_info = self._pre_flight_check(job_run_id)
        if export_info is None and not force:
            return {"success": True, "skipped": True, "reason": "export_unchanged"}

        sync_log_id = self._create_sync_log("lucanet.sync.dimensions", export_info)
        total_rows = 0

        try:
            self._check_schema_drift(job_run_id)

            for dim in DIMENSION_MAP:
                count = self._sync_dimension(job_run_id, dim)
                total_rows += count

            self._rebuild_account_hierarchy(job_run_id)

            self._complete_sync_log(sync_log_id, "succeeded", local_row_count=total_rows)
            self._emit_phase(job_run_id, f"Dimensions sync complete: {total_rows} rows across {len(DIMENSION_MAP)} tables")

            chain_payload = {"sync_batch_id": str(self.sync_batch_id)}
            if export_info:
                chain_payload["export_start"] = export_info.get("ExportStart")
            self._trigger_next_job(job_run_id, chain_payload)

            return {"success": True, "total_rows": total_rows}

        except Exception as e:
            self._complete_sync_log(sync_log_id, "failed", error_message=str(e))
            raise

    def _check_schema_drift(self, job_run_id: UUID) -> None:
        """Compare source schema against expected tables."""
        self._emit_phase(job_run_id, "Schema drift check")
        try:
            resp = self.fetch_from_l4b("/lucanet/extract/schema-info")
            source_tables = {t["table_name"] for t in resp.get("tables", [])}
            missing = EXPECTED_TABLES - source_tables
            extra = source_tables - EXPECTED_TABLES
            if missing:
                logger.warning("Schema drift: missing tables in source: %s", missing)
                self._emit_phase(job_run_id, f"WARNING: missing source tables: {missing}")
            if extra:
                logger.info("Schema drift: new tables in source: %s", extra)
                self._emit_phase(job_run_id, f"INFO: new source tables detected: {extra}")
        except Exception as e:
            logger.warning("Schema drift check failed: %s", e)

    def _sync_dimension(self, job_run_id: UUID, dim: Dict[str, Any]) -> int:
        """Sync one dimension table: TRUNCATE + INSERT."""
        table = dim["target_table"]
        self._emit_phase(job_run_id, f"Syncing {table}")

        resp = self.fetch_from_l4b(dim["l4b_endpoint"])
        raw_rows = resp.get(dim["response_key"], [])

        transform_fn = getattr(self, dim["transform"])
        transformed = [r for r in (transform_fn(row) for row in raw_rows) if r]

        if not transformed:
            logger.warning("No rows returned for %s", table)
            return 0

        self._execute_raw_sql(f"TRUNCATE TABLE {table}")
        count = self._batch_insert(table, dim["columns"], transformed, batch_size=5000)
        logger.info("Synced %s: %d rows", table, count)
        return count

    def _rebuild_account_hierarchy(self, job_run_id: UUID) -> None:
        """Rebuild lucanet.AccountHierarchy from DimAccount using parent-child traversal."""
        self._emit_phase(job_run_id, "Rebuilding AccountHierarchy")

        accounts = self._fetch_rows(
            "SELECT ReportElementID, ReportElementName, WorkspaceID, "
            "BalanceType, IsFormula, IsTotalLine, ParentID, ParentName "
            "FROM lucanet.DimAccount"
        )

        by_id = {a["ReportElementID"]: a for a in accounts}

        hierarchy_rows: List[Dict[str, Any]] = []
        for acct in accounts:
            levels = self._resolve_levels(acct["ReportElementID"], by_id)
            has_children = any(
                a["ParentID"] == acct["ReportElementID"] for a in accounts
                if a["ParentID"]
            )
            path_parts = [levels.get(f"Level{i}Name") for i in range(1, 8) if levels.get(f"Level{i}Name")]
            hierarchy_rows.append({
                "ReportElementID": acct["ReportElementID"],
                "AccountName": acct["ReportElementName"],
                "WorkspaceID": acct["WorkspaceID"],
                "BalanceType": acct["BalanceType"],
                "IsLeaf": 0 if has_children else 1,
                "IsFormula": acct.get("IsFormula") or 0,
                "IsTotalLine": acct.get("IsTotalLine") or 0,
                "Level1ID": levels.get("Level1ID"),
                "Level1Name": levels.get("Level1Name"),
                "Level2ID": levels.get("Level2ID"),
                "Level2Name": levels.get("Level2Name"),
                "Level3ID": levels.get("Level3ID"),
                "Level3Name": levels.get("Level3Name"),
                "Level4ID": levels.get("Level4ID"),
                "Level4Name": levels.get("Level4Name"),
                "Level5ID": levels.get("Level5ID"),
                "Level5Name": levels.get("Level5Name"),
                "Level6ID": levels.get("Level6ID"),
                "Level6Name": levels.get("Level6Name"),
                "Level7ID": levels.get("Level7ID"),
                "Level7Name": levels.get("Level7Name"),
                "SignMultiplier": 1,
                "HierarchyPath": " > ".join(path_parts) if path_parts else None,
            })

        self._execute_raw_sql("TRUNCATE TABLE lucanet.AccountHierarchy")
        cols = [
            "ReportElementID", "AccountName", "WorkspaceID", "BalanceType",
            "IsLeaf", "IsFormula", "IsTotalLine",
            "Level1ID", "Level1Name", "Level2ID", "Level2Name",
            "Level3ID", "Level3Name", "Level4ID", "Level4Name",
            "Level5ID", "Level5Name", "Level6ID", "Level6Name",
            "Level7ID", "Level7Name", "SignMultiplier", "HierarchyPath",
        ]
        self._batch_insert("lucanet.AccountHierarchy", cols, hierarchy_rows, batch_size=5000)
        logger.info("AccountHierarchy rebuilt: %d rows", len(hierarchy_rows))

    def _resolve_levels(self, element_id: str, by_id: Dict[str, Dict]) -> Dict[str, Any]:
        """Walk up the parent chain to build Level1..Level7."""
        chain: list[tuple[str, str | None]] = []
        current = element_id
        visited = set()
        while current and current in by_id and current not in visited:
            visited.add(current)
            acct = by_id[current]
            chain.append((current, acct.get("ReportElementName")))
            current = acct.get("ParentID")

        chain.reverse()
        levels: Dict[str, Any] = {}
        for i, (eid, name) in enumerate(chain[:7], 1):
            levels[f"Level{i}ID"] = eid
            levels[f"Level{i}Name"] = name
        return levels

    # --- Transform functions ---

    def _transform_account(self, row: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        eid = row.get("ReportElementID")
        if not eid:
            return None
        return {
            "ReportElementID": str(eid),
            "ReportElementName": row.get("AccountName"),
            "WorkspaceID": row.get("WorkspaceID"),
            "WorkspaceName": None,
            "BalanceType": row.get("BalanceType"),
            "IsFormula": 1 if row.get("IsFormula") else 0,
            "IsTotalLine": 1 if row.get("IsTotalLine") else 0,
            "ParentID": str(row["ParentID"]) if row.get("ParentID") else None,
            "ParentName": row.get("ParentName"),
            "AccountLevel": None,
            "SortOrder": None,
        }

    def _transform_organisation(self, row: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        eid = row.get("OrganisationElementID")
        if eid is None:
            return None
        return {
            "OrganisationElementID": int(eid),
            "OrganisationElementName": row.get("OrganisationElementName"),
            "SourceType": row.get("SourceType"),
            "DefaultTransactionCurrency": row.get("DefaultTransactionCurrency"),
            "ParentID": int(row["ParentID"]) if row.get("ParentID") is not None else None,
            "ParentName": row.get("ParentName"),
            "OrganisationLevel": None,
            "SortOrder": None,
        }

    def _transform_period(self, row: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        pid = row.get("PeriodID")
        if not pid:
            return None
        year = row.get("Year")
        month = row.get("Month")
        quarter = row.get("Quarter")
        return {
            "PeriodID": str(pid),
            "PeriodName": row.get("MonthName"),
            "FiscalYear": int(year) if year is not None else None,
            "FiscalMonth": int(month) if month is not None else None,
            "FiscalQuarter": int(quarter) if quarter is not None else None,
            "PeriodStart": None,
            "PeriodEnd": None,
            "IsCurrentPeriod": 0,
            "IsClosedPeriod": 0,
        }

    def _transform_data_level(self, row: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        dlid = row.get("DataLevelID")
        if dlid is None:
            return None
        return {
            "DataLevelID": int(dlid),
            "DataLevelName": row.get("DataLevelName"),
            "DataLevelType": row.get("DataLevelType"),
            "PeriodFrom": row.get("PeriodFrom"),
            "PeriodTo": row.get("PeriodTo"),
        }

    def _transform_adjustment(self, row: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        alid = row.get("AdjustmentLevelID")
        if alid is None:
            return None
        return {
            "AdjustmentLevelID": int(alid),
            "AdjustmentLevelName": row.get("AdjustmentLevelName"),
        }

    def _transform_workspace(self, row: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        wid = row.get("WorkspaceID")
        if not wid:
            return None
        return {
            "WorkspaceID": str(wid),
            "WorkspaceName": row.get("WorkspaceName"),
            "WorkspaceType": row.get("Type"),
        }

    def _transform_transaction_type(self, row: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        ttid = row.get("TransactionTypeID")
        if ttid is None:
            return None
        return {
            "TransactionTypeID": int(ttid),
            "TransactionTypeName": row.get("TransactionTypeName"),
            "ParentID": None,
        }

    def _transform_partner(self, row: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        pid = row.get("PartnerID")
        if pid is None:
            return None
        return {
            "PartnerID": int(pid),
            "PartnerName": row.get("PartnerName"),
            "ParentID": None,
        }

    def _transform_exchange_rate(self, row: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        return {
            "SourceCurrency": row.get("TransactionCurrencyName"),
            "TargetCurrency": row.get("DisplayCurrencyName"),
            "PeriodID": row.get("PeriodID"),
            "Rate": row.get("ClosingExchangeRate"),
        }
