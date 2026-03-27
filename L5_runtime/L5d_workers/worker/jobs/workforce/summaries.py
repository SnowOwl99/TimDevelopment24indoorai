"""
Sync job for workforce.Summaries table.
"""

import logging
from collections import defaultdict
from typing import Any, Dict, List
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import WorkforceSyncJobBase

logger = logging.getLogger(__name__)


def _non_negative_float(value: Any) -> float | None:
    """Return value as float if >= 0, else None (for DB CHECK non-negative)."""
    if value is None:
        return None
    try:
        v = float(value)
        return v if v >= 0 else None
    except (TypeError, ValueError):
        return None


def _non_negative_int(value: Any) -> int | None:
    """Return value as int if >= 0, else None (for DB CHECK non-negative)."""
    if value is None:
        return None
    try:
        v = int(float(value))
        return v if v >= 0 else None
    except (TypeError, ValueError):
        return None


_STAGING_INSERT_BATCH = 200


class SummariesSyncJob(WorkforceSyncJobBase):
    """Sync job for daily revenue/omzet summaries. Uses bulk staging + MERGE (ADR-0008)."""

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="workforce.Summaries",
            l4b_endpoint="/nostradamus/summaries",
            bulk_upsert_chunk_size=3000,
        )

    def _staging_rows_from_chunk(self, records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        ref_office = getattr(self, "_ref_office_id_by_accountant", {})
        skip_reasons = getattr(self, "_skip_reasons", None)
        staging_rows = []
        for r in records:
            office_id = ref_office.get(str(r["office_id"]))
            if office_id is None:
                if skip_reasons is not None:
                    skip_reasons["office_not_found"] += 1
                continue
            staging_rows.append({
                "source_system": self.source_system,
                "source_key": r["source_key"],
                "office_id": office_id,
                "date": r["date"],
                "guests_turnover": r.get("guests_turnover"),
                "guests_arriving": r.get("guests_arriving"),
                "day_of_week": r.get("day_of_week"),
                "week_of_year": r.get("week_of_year"),
            })
        return staging_rows

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        db.execute(text("TRUNCATE TABLE workforce.SummariesStaging"))
        self._skip_reasons = defaultdict(int)
        staging_rows = self._staging_rows_from_chunk(records)
        skipped = len(records) - len(staging_rows)
        skip_reasons = dict(self._skip_reasons)
        if not staging_rows:
            return {"records_synced": 0, "records_inserted": 0, "records_updated": 0, "records_skipped": skipped, "skip_reasons": skip_reasons}
        for start in range(0, len(staging_rows), _STAGING_INSERT_BATCH):
            batch = staging_rows[start : start + _STAGING_INSERT_BATCH]
            placeholders = []
            params = {}
            for i, row in enumerate(batch):
                b = start + i
                placeholders.append(f"(:s{b}, :k{b}, :o{b}, :d{b}, :gt{b}, :ga{b}, :dw{b}, :wy{b})")
                params[f"s{b}"] = row["source_system"]
                params[f"k{b}"] = row["source_key"]
                params[f"o{b}"] = row["office_id"]
                params[f"d{b}"] = row["date"]
                params[f"gt{b}"] = row["guests_turnover"]
                params[f"ga{b}"] = row["guests_arriving"]
                params[f"dw{b}"] = row["day_of_week"]
                params[f"wy{b}"] = row["week_of_year"]
            db.execute(text(
                "INSERT INTO workforce.SummariesStaging (SourceSystem, SourceKey, OfficeId, Date, GuestsTurnover, GuestsArriving, DayOfTheWeek, WeekOfTheYear) "
                "VALUES " + ", ".join(placeholders)
            ), params)
        merge_result = db.execute(text("""
            MERGE workforce.Summaries AS target
            USING workforce.SummariesStaging AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN UPDATE SET
                OfficeId = source.OfficeId, Date = source.Date, GuestsTurnover = source.GuestsTurnover,
                GuestsArriving = source.GuestsArriving, DayOfTheWeek = source.DayOfTheWeek, WeekOfTheYear = source.WeekOfTheYear,
                LastSyncedAt = SYSUTCDATETIME(), UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN INSERT (OfficeId, Date, GuestsTurnover, GuestsArriving, DayOfTheWeek, WeekOfTheYear, SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt)
            VALUES (source.OfficeId, source.Date, source.GuestsTurnover, source.GuestsArriving, source.DayOfTheWeek, source.WeekOfTheYear, source.SourceSystem, source.SourceKey, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME())
            OUTPUT $action AS action;
        """))
        rows = merge_result.fetchall() if hasattr(merge_result, "fetchall") else []
        action_counts = {"INSERT": 0, "UPDATE": 0}
        for row in rows:
            action = row[0] if row else None
            if action in action_counts:
                action_counts[action] += 1
        db.execute(text("TRUNCATE TABLE workforce.SummariesStaging"))
        return {"records_synced": len(staging_rows), "records_inserted": action_counts["INSERT"], "records_updated": action_counts["UPDATE"], "records_skipped": skipped, "skip_reasons": skip_reasons}

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """Transform summary record from L4b format. Normalize turnover/guests to non-negative (DB CHECK)."""
        raw_turnover = record.get("guests_turnover") or record.get("omzet")
        raw_arriving = record.get("guests_arriving") or record.get("bezoekers")
        turnover = _non_negative_float(raw_turnover)
        if raw_turnover is not None and turnover is None:
            logger.debug("Summary %s:%s has negative turnover %s, storing NULL", record.get("office_id"), record.get("date"), raw_turnover)
        return {
            "office_id": record.get("office_id") or record.get("filiaal_id"),
            "date": record.get("date") or record.get("summary_date"),
            "guests_turnover": turnover,
            "guests_arriving": _non_negative_int(raw_arriving),
            "day_of_week": record.get("day_of_week"),
            "week_of_year": record.get("week_of_year"),
            "source_key": record.get("id") or f"{record.get('office_id')}:{record.get('date')}",
        }
    
    def generate_source_key(self, record: Dict[str, Any]) -> str:
        """Generate composite source key: office_id + date."""
        office_id = str(record.get("office_id", ""))
        date_str = str(record.get("date", ""))
        return f"{office_id}:{date_str}"

    def preload_reference_data(self, db: Session, payload_json: Dict[str, Any]) -> None:
        """Load office_id by AccountantId once (ADR-0008) to avoid N round-trips."""
        rows = db.execute(text("""
            SELECT AccountantId, OfficeId FROM workforce.Offices
        """)).fetchall()
        self._ref_office_id_by_accountant = {str(r[0]): r[1] for r in rows}
        logger.debug("Summaries: preloaded %d offices", len(self._ref_office_id_by_accountant))
    
    def upsert_record(self, db: Session, record: Dict[str, Any], source_key: str) -> str | bool:
        """Upsert summary record using MERGE statement. Returns 'insert'/'update' or False if office not found."""
        office_accountant_id = str(record["office_id"])  # office_id from summaries API is the AccountantId
        office_id = getattr(self, "_ref_office_id_by_accountant", {}).get(office_accountant_id)
        
        if office_id is None:
            if getattr(self, "_skip_reasons", None) is not None:
                self._skip_reasons["office_not_found"] += 1
            logger.warning(f"Office not found for summary {source_key} (office_id/AccountantId={office_accountant_id}), skipping")
            return False
        
        # Upsert summary (OUTPUT $action so we report insert/update correctly instead of as "skipped")
        sql = text("""
            MERGE workforce.Summaries AS target
            USING (SELECT :source_key AS SourceKey, :source_system AS SourceSystem) AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN
                UPDATE SET
                    OfficeId = :office_id,
                    Date = :date,
                    GuestsTurnover = :guests_turnover,
                    GuestsArriving = :guests_arriving,
                    DayOfTheWeek = :day_of_week,
                    WeekOfTheYear = :week_of_year,
                    LastSyncedAt = SYSUTCDATETIME(),
                    UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
                INSERT (
                    OfficeId, Date, GuestsTurnover, GuestsArriving,
                    DayOfTheWeek, WeekOfTheYear,
                    SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt
                )
                VALUES (
                    :office_id, :date, :guests_turnover, :guests_arriving,
                    :day_of_week, :week_of_year,
                    :source_system, :source_key, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME()
                )
            OUTPUT $action AS MergeAction;
        """)
        
        result = db.execute(sql, {
            "source_key": source_key,
            "source_system": self.source_system,
            "office_id": office_id,
            "date": record["date"],
            "guests_turnover": record.get("guests_turnover"),
            "guests_arriving": record.get("guests_arriving"),
            "day_of_week": record.get("day_of_week"),
            "week_of_year": record.get("week_of_year"),
        })
        row = result.fetchone()
        action = (row[0] if row else "").strip().upper() if row else ""
        if action == "INSERT":
            return "insert"
        if action == "UPDATE":
            return "update"
        return True

    def upsert_workforce_data(
        self,
        data: List[Dict[str, Any]],
        payload_json: Dict[str, Any],
        **kwargs,
    ) -> Dict[str, Any]:
        """Run base upsert and attach skip_reasons for Job Run Details (e.g. office_not_found)."""
        self._skip_reasons = defaultdict(int)
        stats = super().upsert_workforce_data(data, payload_json, **kwargs)
        if self._skip_reasons:
            stats["skip_reasons"] = dict(self._skip_reasons)
            logger.info("Summaries skip reasons: %s", dict(self._skip_reasons))
        return stats

