"""
Base class for Loket HR sync jobs.

Uses L4b Loket endpoints (/loket/employers, /loket/employers/{id}/employees).
Pipeline: staging + MERGE (ADR-0008), same as Exact sync jobs.
Merge key: LoketEmployerId or LoketEmployeeId (no SourceSystem/SourceKey).
"""

import logging
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session
from sqlalchemy import text

from worker.jobs.workforce.base import WorkforceSyncJobBase

logger = logging.getLogger(__name__)


class LoketSyncJobBase(WorkforceSyncJobBase):
    """Base class for Loket HR sync jobs (employers, employees)."""

    _STAGING_TABLE: Optional[str] = None
    _TARGET_TABLE: Optional[str] = None
    _STAGING_COLUMNS: List[Tuple[str, str, str, Optional[str]]] = []
    _MERGE_KEY_COLUMN: str = "LoketEmployerId"  # Override in subclass
    _COL_SYNCED_AT: str = "SyncedAt"
    _COL_CREATED_AT: str = "CreatedAt"
    _COL_UPDATED_AT: Optional[str] = None  # Set to column name if table has UpdatedAt

    def __init__(
        self,
        l4b_data_access_url: str,
        table_name: str,
        l4b_endpoint: str,
        bulk_upsert_chunk_size: int = 5000,
    ):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name=table_name,
            l4b_endpoint=l4b_endpoint,
            upsert_batch_size=0,
            bulk_upsert_chunk_size=bulk_upsert_chunk_size,
        )
        self.source_system = "loket"

    def fetch_from_loket(self, endpoint: str) -> List[Dict[str, Any]]:
        """Fetch data from L4b Loket endpoint. Returns list from response.data."""
        response = self.fetch_from_l4b(endpoint)
        if isinstance(response, dict) and "data" in response:
            return response["data"]
        if isinstance(response, list):
            return response
        logger.warning("Unexpected response from L4b %s: %s", endpoint, type(response))
        return []

    def _staging_merge_loket(
        self,
        db: Session,
        records: List[Dict[str, Any]],
        target_table: str,
        staging_table: str,
        columns: List[Tuple[str, str, str, Optional[str]]],
        merge_key_col: str,
        key_py_name: str,
    ) -> Dict[str, Any]:
        """Bulk upsert via staging table → MERGE into target on merge_key_col."""
        if not records:
            return {"records_synced": 0}

        by_key: Dict[str, Dict[str, Any]] = {}
        for r in records:
            k = r.get(key_py_name)
            if k is not None and str(k).strip():
                by_key[str(k)] = r
        if len(by_key) < len(records):
            logger.warning(
                "%s chunk: %d duplicates, deduped to %d",
                target_table, len(records) - len(by_key), len(by_key),
            )
        records = list(by_key.values())

        batch_size = max(1, 2000 // (len(columns) + 1))
        db.execute(text(f"TRUNCATE TABLE {staging_table}"))

        for offset in range(0, len(records), batch_size):
            chunk = records[offset : offset + batch_size]
            parts: List[str] = []
            params: Dict[str, Any] = {}
            for i, r in enumerate(chunk):
                placeholders: List[str] = []
                for j, (py_key, _sql_col, _stype, _cast) in enumerate(columns):
                    pname = f"p{i}_{j}"
                    placeholders.append(f":{pname}")
                    params[pname] = r.get(py_key)
                parts.append(f"({', '.join(placeholders)})")
            col_names = ", ".join(f"[{c[1]}]" for c in columns)
            db.execute(
                text(f"INSERT INTO {staging_table} ({col_names}) VALUES {', '.join(parts)}"),
                params,
            )

        update_parts = []
        for _, sql_col, _, cast_to in columns:
            if sql_col == merge_key_col:
                continue
            if cast_to:
                update_parts.append(
                    f"tgt.[{sql_col}] = TRY_CAST(src.[{sql_col}] AS {cast_to})"
                )
            else:
                update_parts.append(f"tgt.[{sql_col}] = src.[{sql_col}]")
        update_parts.append(f"tgt.[{self._COL_SYNCED_AT}] = SYSUTCDATETIME()")
        if self._COL_UPDATED_AT:
            update_parts.append(f"tgt.[{self._COL_UPDATED_AT}] = SYSUTCDATETIME()")

        ts_insert_cols = [self._COL_SYNCED_AT, self._COL_CREATED_AT]
        if self._COL_UPDATED_AT:
            ts_insert_cols.append(self._COL_UPDATED_AT)
        insert_cols = [f"[{c[1]}]" for c in columns] + [f"[{c}]" for c in ts_insert_cols]

        insert_vals: List[str] = []
        for _, sql_col, _, cast_to in columns:
            if cast_to:
                insert_vals.append(f"TRY_CAST(src.[{sql_col}] AS {cast_to})")
            else:
                insert_vals.append(f"src.[{sql_col}]")
        insert_vals += ["SYSUTCDATETIME()"] * len(ts_insert_cols)

        merge_sql = f"""
            MERGE {target_table} AS tgt
            USING {staging_table} AS src
                ON tgt.[{merge_key_col}] = src.[{merge_key_col}]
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

        db.execute(text(f"TRUNCATE TABLE {staging_table}"))
        logger.info("%s MERGE: %d inserted, %d updated", target_table, inserted, updated)
        return {
            "records_synced": inserted + updated,
            "records_inserted": inserted,
            "records_updated": updated,
        }

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Default bulk upsert: delegates to _staging_merge_loket."""
        if self._STAGING_COLUMNS and self._STAGING_TABLE and self._TARGET_TABLE:
            return self._staging_merge_loket(
                db,
                records,
                self._TARGET_TABLE,
                self._STAGING_TABLE,
                self._STAGING_COLUMNS,
                self._MERGE_KEY_COLUMN,
                self._merge_key_py_name(),
            )
        raise NotImplementedError(
            "Define _STAGING_COLUMNS, _STAGING_TABLE, _TARGET_TABLE, _MERGE_KEY_COLUMN"
        )

    def _merge_key_py_name(self) -> str:
        """Python key name for merge key (e.g. loket_employer_id)."""
        import re
        parts = re.findall(r"[A-Z][a-z]*|[A-Z]+(?=[A-Z][a-z]|\d|\W|$)|\d+", self._MERGE_KEY_COLUMN)
        return "_".join(p.lower() for p in parts if p)
