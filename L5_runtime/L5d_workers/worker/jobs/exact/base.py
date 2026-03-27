"""
Base class for Exact Online sync jobs.

Extends WorkforceSyncJobBase with Exact-specific defaults.
L4b proxy endpoints: /exact/* (health, divisions).

Pipeline strategy (ADR-0008) — ALL entities use staging + MERGE:
  Jobs define _STAGING_COLUMNS as a list of
    (python_key, SQLColumn, staging_sql_type, target_cast_or_None)
  and set bulk_upsert_chunk_size > 0. The base class _staging_merge helper
  creates a session-scoped temp table, batches INSERT, and runs a single MERGE.
  No permanent staging DDL required for Step 2-3 entities.

  For custom staging logic (TransactionLines, Payments, etc.) override upsert_bulk directly.
"""

import logging
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session
from sqlalchemy import text

from worker.jobs.workforce.base import WorkforceSyncJobBase

logger = logging.getLogger(__name__)


class ExactSyncJobBase(WorkforceSyncJobBase):
    """Base class for all Exact Online sync jobs."""

    _STAGING_COLUMNS: List[Tuple[str, str, str, Optional[str]]] = []
    _STAGING_TABLE: Optional[str] = None

    def __init__(
        self,
        l4b_data_access_url: str,
        table_name: str,
        l4b_endpoint: str,
        upsert_batch_size: int = 5000,
        bulk_upsert_chunk_size: int = 0,
    ):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name=table_name,
            l4b_endpoint=l4b_endpoint,
            upsert_batch_size=upsert_batch_size,
            bulk_upsert_chunk_size=bulk_upsert_chunk_size,
        )
        self.source_system = "exact"

    # ------------------------------------------------------------------
    # Fetch helpers
    # ------------------------------------------------------------------

    def fetch_workforce_data(self, payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        response = self.fetch_from_l4b(self.l4b_endpoint)
        if isinstance(response, dict) and "data" in response:
            return response["data"]
        if isinstance(response, list):
            return response
        logger.warning("Unexpected response format from L4b %s: %s", self.l4b_endpoint, type(response))
        return []

    def fetch_workforce_data_multi_division(
        self,
        endpoint_suffix: str,
        payload_json: Dict[str, Any],
        *,
        extra_params: Optional[Dict[str, str]] = None,
    ) -> List[Dict[str, Any]]:
        """
        Fetch divisions from L4b, then for each division fetch entity data from
        /exact/divisions/{code}/{endpoint_suffix}. Combine and add _DivisionCode.
        """
        response = self.fetch_from_l4b("/exact/divisions")
        if isinstance(response, dict) and "data" in response:
            divisions = response["data"]
        else:
            divisions = []
        if not divisions:
            logger.warning("No divisions returned from L4b /exact/divisions")
            return []
        all_data: List[Dict[str, Any]] = []
        succeeded = 0
        failed = 0
        failed_divisions: List[int] = []
        for div in divisions:
            code = div.get("Code")
            if code is None:
                continue
            try:
                path = f"/exact/divisions/{code}/{endpoint_suffix}"
                r = self.fetch_from_l4b(path, params=extra_params)
                data = (r.get("data") if isinstance(r, dict) else None) or []
                for rec in data:
                    rec = dict(rec)
                    rec["_DivisionCode"] = code
                    all_data.append(rec)
                succeeded += 1
            except Exception as e:
                failed += 1
                if len(failed_divisions) < 10:
                    failed_divisions.append(code)
                logger.warning("Failed to fetch %s for division %s: %s", endpoint_suffix, code, e)
                continue
        if failed > 0:
            logger.warning(
                "%s fetch summary: %d/%d divisions succeeded, %d failed (first failures: %s)",
                endpoint_suffix, succeeded, succeeded + failed, failed, failed_divisions,
            )
        else:
            logger.info("%s fetch summary: %d divisions, %d records", endpoint_suffix, succeeded, len(all_data))
        return all_data

    # ------------------------------------------------------------------
    # Generic staging + MERGE via temp table
    # ------------------------------------------------------------------

    def _staging_merge(
        self,
        db: Session,
        records: List[Dict[str, Any]],
        target_table: str,
        columns: List[Tuple[str, str, str, Optional[str]]],
        staging_table: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Bulk upsert via staging table → MERGE into target.

        columns: [(py_key, SqlColumn, staging_sql_type, cast_to_or_None)]
          cast_to: "UNIQUEIDENTIFIER" | "DATETIME2" | None (no cast).

        staging_table: permanent table name (e.g. "exact.GLAccountsStaging").
          If None, a session-scoped temp table #ExactStaging is created instead.
        """
        if not records:
            return {"records_synced": 0}

        by_key: Dict[str, Dict[str, Any]] = {r["source_key"]: r for r in records}
        if len(by_key) < len(records):
            logger.warning(
                "%s chunk: %d duplicates, deduped to %d",
                target_table, len(records) - len(by_key), len(by_key),
            )
        records = list(by_key.values())

        all_cols = list(columns) + [
            ("_src_sys", "SourceSystem", "NVARCHAR(50)", None),
            ("source_key", "SourceKey", "NVARCHAR(255)", None),
        ]
        n_cols = len(all_cols)
        batch_size = max(1, 2000 // n_cols)

        use_permanent = staging_table is not None
        stg = staging_table if use_permanent else "#ExactStaging"

        if use_permanent:
            db.execute(text(f"TRUNCATE TABLE {stg}"))
        else:
            col_defs = ", ".join(f"[{c[1]}] {c[2]} NULL" for c in all_cols)
            db.execute(text(
                "IF OBJECT_ID('tempdb..#ExactStaging') IS NOT NULL "
                "DROP TABLE #ExactStaging"
            ))
            db.execute(text(f"CREATE TABLE #ExactStaging ({col_defs})"))

        for offset in range(0, len(records), batch_size):
            chunk = records[offset : offset + batch_size]
            parts: List[str] = []
            params: Dict[str, Any] = {}
            for i, r in enumerate(chunk):
                placeholders: List[str] = []
                for j, (py_key, _sql_col, _stype, _cast) in enumerate(all_cols):
                    pname = f"p{i}_{j}"
                    placeholders.append(f":{pname}")
                    if py_key == "_src_sys":
                        params[pname] = self.source_system
                    else:
                        params[pname] = r.get(py_key)
                parts.append(f"({', '.join(placeholders)})")
            col_names = ", ".join(f"[{c[1]}]" for c in all_cols)
            db.execute(
                text(f"INSERT INTO {stg} ({col_names}) VALUES {', '.join(parts)}"),
                params,
            )

        entity_cols = columns

        update_parts = []
        for _, sql_col, _, cast_to in entity_cols:
            if cast_to:
                update_parts.append(
                    f"tgt.[{sql_col}] = TRY_CAST(src.[{sql_col}] AS {cast_to})"
                )
            else:
                update_parts.append(f"tgt.[{sql_col}] = src.[{sql_col}]")
        update_parts.append("tgt.[LastSyncedAt] = SYSUTCDATETIME()")
        update_parts.append("tgt.[UpdatedAt] = SYSUTCDATETIME()")

        insert_cols = (
            [f"[{c[1]}]" for c in entity_cols]
            + ["[SourceSystem]", "[SourceKey]", "[LastSyncedAt]", "[CreatedAt]", "[UpdatedAt]"]
        )
        insert_vals: List[str] = []
        for _, sql_col, _, cast_to in entity_cols:
            if cast_to:
                insert_vals.append(f"TRY_CAST(src.[{sql_col}] AS {cast_to})")
            else:
                insert_vals.append(f"src.[{sql_col}]")
        insert_vals += [
            "src.[SourceSystem]", "src.[SourceKey]",
            "SYSUTCDATETIME()", "SYSUTCDATETIME()", "SYSUTCDATETIME()",
        ]

        merge_sql = f"""
            MERGE {target_table} AS tgt
            USING {stg} AS src
                ON tgt.SourceSystem = src.SourceSystem AND tgt.SourceKey = src.SourceKey
            WHEN MATCHED THEN UPDATE SET
                {', '.join(update_parts)}
            WHEN NOT MATCHED BY TARGET THEN INSERT
                ({', '.join(insert_cols)})
            VALUES
                ({', '.join(insert_vals)})
            OUTPUT $action;
        """
        result = db.execute(text(merge_sql))

        inserted = updated = 0
        for row in result:
            if row[0] == "INSERT":
                inserted += 1
            elif row[0] == "UPDATE":
                updated += 1

        if use_permanent:
            db.execute(text(f"TRUNCATE TABLE {stg}"))

        logger.info("%s MERGE: %d inserted, %d updated", target_table, inserted, updated)
        return {
            "records_synced": inserted + updated,
            "records_inserted": inserted,
            "records_updated": updated,
        }

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Default bulk upsert: delegates to _staging_merge if _STAGING_COLUMNS defined."""
        if self._STAGING_COLUMNS:
            return self._staging_merge(
                db, records, self.table_name,
                self._STAGING_COLUMNS, self._STAGING_TABLE,
            )
        raise NotImplementedError(
            "Define _STAGING_COLUMNS or override upsert_bulk"
        )

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------

    @staticmethod
    def source_id_from_guid(guid_val: Any) -> int:
        """Derive a stable INT SourceId from Exact Guid (ID)."""
        import hashlib
        s = str(guid_val) if guid_val is not None else ""
        if not s:
            return 0
        h = hashlib.sha256(s.encode()).hexdigest()[:8]
        return int(h, 16) % 2147483647
