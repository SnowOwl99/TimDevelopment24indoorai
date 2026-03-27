"""
Sync job for workforce.CumulativeBalances table.

Fetches cumulative hour balances (overuren, verlof, compensatie) from Nostradamus
via L4b and upserts into workforce.CumulativeBalances using bulk staging + MERGE.

The Nostradamus cumulative endpoint returns balances for ONE period per request,
determined by the `start` date parameter. To build multi-period history for
change analysis, we iterate month-by-month from date_from to date_to.
"""

import logging
import time as _time
from collections import defaultdict
from datetime import date, timedelta
from typing import Any, Dict, List
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import WorkforceSyncJobBase

logger = logging.getLogger(__name__)

_STAGING_INSERT_BATCH = 200


class CumulativeBalancesSyncJob(WorkforceSyncJobBase):
    """Sync job for cumulative hour balances. Uses bulk staging + MERGE (ADR-0008)."""

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="workforce.CumulativeBalances",
            l4b_endpoint="/nostradamus/cumulative",
            bulk_upsert_chunk_size=3000,
        )

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        office_id = str(record.get("office_id", ""))
        card_id = str(record.get("card_id", ""))
        period = str(record.get("period", ""))
        return {
            "office_id": office_id,
            "card_id": card_id,
            "period": period,
            "cumm_over_hours": record.get("cumm_over_hours"),
            "cumm_holiday_hours": record.get("cumm_holiday_hours"),
            "cumm_compensation_hours": record.get("cumm_compensation_hours"),
            "source_key": f"{office_id}:{card_id}:{period}",
        }

    def generate_source_key(self, record: Dict[str, Any]) -> str:
        return f"{record.get('office_id', '')}:{record.get('card_id', '')}:{record.get('period', '')}"

    def preload_reference_data(self, db: Session, payload_json: Dict[str, Any]) -> None:
        rows = db.execute(text(
            "SELECT AccountantId, OfficeId FROM workforce.Offices"
        )).fetchall()
        self._ref_office_id_by_accountant = {str(r[0]): r[1] for r in rows}
        logger.debug("CumulativeBalances: preloaded %d offices", len(self._ref_office_id_by_accountant))

        rows = db.execute(text(
            "SELECT SourceKey, EmployeeId FROM workforce.Employees WHERE SourceSystem = 'nostradamus'"
        )).fetchall()
        self._ref_employee_id_by_card = {str(r[0]): r[1] for r in rows}
        logger.debug("CumulativeBalances: preloaded %d employees (by SourceKey)", len(self._ref_employee_id_by_card))

    def _staging_rows_from_chunk(self, records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        ref_office = getattr(self, "_ref_office_id_by_accountant", {})
        ref_employee = getattr(self, "_ref_employee_id_by_card", {})
        skip_reasons = getattr(self, "_skip_reasons", None)
        staging_rows = []
        for r in records:
            office_id = ref_office.get(str(r["office_id"]))
            if office_id is None:
                if skip_reasons is not None:
                    skip_reasons["office_not_found"] += 1
                continue
            employee_id = ref_employee.get(str(r["card_id"]))
            if employee_id is None:
                if skip_reasons is not None:
                    skip_reasons["employee_not_found"] += 1
                continue
            staging_rows.append({
                "source_system": self.source_system,
                "source_key": r["source_key"],
                "office_id": office_id,
                "employee_id": employee_id,
                "period": r["period"],
                "cumm_over_hours": r.get("cumm_over_hours"),
                "cumm_holiday_hours": r.get("cumm_holiday_hours"),
                "cumm_compensation_hours": r.get("cumm_compensation_hours"),
            })
        return staging_rows

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        db.execute(text("TRUNCATE TABLE workforce.CumulativeBalancesStaging"))
        self._skip_reasons = defaultdict(int)
        staging_rows = self._staging_rows_from_chunk(records)
        skipped = len(records) - len(staging_rows)
        skip_reasons = dict(self._skip_reasons)
        if not staging_rows:
            return {
                "records_synced": 0, "records_inserted": 0,
                "records_updated": 0, "records_skipped": skipped,
                "skip_reasons": skip_reasons,
            }

        for start in range(0, len(staging_rows), _STAGING_INSERT_BATCH):
            batch = staging_rows[start : start + _STAGING_INSERT_BATCH]
            placeholders = []
            params = {}
            for i, row in enumerate(batch):
                b = start + i
                placeholders.append(
                    f"(:s{b}, :k{b}, :o{b}, :e{b}, :p{b}, :oh{b}, :hh{b}, :ch{b})"
                )
                params[f"s{b}"] = row["source_system"]
                params[f"k{b}"] = row["source_key"]
                params[f"o{b}"] = row["office_id"]
                params[f"e{b}"] = row["employee_id"]
                params[f"p{b}"] = row["period"]
                params[f"oh{b}"] = row["cumm_over_hours"]
                params[f"hh{b}"] = row["cumm_holiday_hours"]
                params[f"ch{b}"] = row["cumm_compensation_hours"]
            db.execute(text(
                "INSERT INTO workforce.CumulativeBalancesStaging "
                "(SourceSystem, SourceKey, OfficeId, EmployeeId, Period, "
                "CummOverHours, CummHolidayHours, CummCompensationHours) "
                "VALUES " + ", ".join(placeholders)
            ), params)

        merge_result = db.execute(text("""
            MERGE workforce.CumulativeBalances AS target
            USING workforce.CumulativeBalancesStaging AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN UPDATE SET
                OfficeId = source.OfficeId,
                EmployeeId = source.EmployeeId,
                Period = source.Period,
                CummOverHours = source.CummOverHours,
                CummHolidayHours = source.CummHolidayHours,
                CummCompensationHours = source.CummCompensationHours,
                LastSyncedAt = SYSUTCDATETIME(),
                UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN INSERT (
                OfficeId, EmployeeId, Period,
                CummOverHours, CummHolidayHours, CummCompensationHours,
                SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt
            ) VALUES (
                source.OfficeId, source.EmployeeId, source.Period,
                source.CummOverHours, source.CummHolidayHours, source.CummCompensationHours,
                source.SourceSystem, source.SourceKey,
                SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME()
            )
            OUTPUT $action AS action;
        """))

        rows = merge_result.fetchall() if hasattr(merge_result, "fetchall") else []
        action_counts = {"INSERT": 0, "UPDATE": 0}
        for row in rows:
            action = row[0] if row else None
            if action in action_counts:
                action_counts[action] += 1

        db.execute(text("TRUNCATE TABLE workforce.CumulativeBalancesStaging"))
        return {
            "records_synced": len(staging_rows),
            "records_inserted": action_counts["INSERT"],
            "records_updated": action_counts["UPDATE"],
            "records_skipped": skipped,
            "skip_reasons": skip_reasons,
        }

    def upsert_record(self, db: Session, record: Dict[str, Any], source_key: str) -> str | bool:
        ref_office = getattr(self, "_ref_office_id_by_accountant", {})
        ref_employee = getattr(self, "_ref_employee_id_by_card", {})

        office_id = ref_office.get(str(record["office_id"]))
        if office_id is None:
            if getattr(self, "_skip_reasons", None) is not None:
                self._skip_reasons["office_not_found"] += 1
            return False

        employee_id = ref_employee.get(str(record["card_id"]))
        if employee_id is None:
            if getattr(self, "_skip_reasons", None) is not None:
                self._skip_reasons["employee_not_found"] += 1
            return False

        result = db.execute(text("""
            MERGE workforce.CumulativeBalances AS target
            USING (SELECT :source_key AS SourceKey, :source_system AS SourceSystem) AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN UPDATE SET
                OfficeId = :office_id,
                EmployeeId = :employee_id,
                Period = :period,
                CummOverHours = :cumm_over_hours,
                CummHolidayHours = :cumm_holiday_hours,
                CummCompensationHours = :cumm_compensation_hours,
                LastSyncedAt = SYSUTCDATETIME(),
                UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN INSERT (
                OfficeId, EmployeeId, Period,
                CummOverHours, CummHolidayHours, CummCompensationHours,
                SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt
            ) VALUES (
                :office_id, :employee_id, :period,
                :cumm_over_hours, :cumm_holiday_hours, :cumm_compensation_hours,
                :source_system, :source_key,
                SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME()
            )
            OUTPUT $action AS MergeAction;
        """), {
            "source_key": source_key,
            "source_system": self.source_system,
            "office_id": office_id,
            "employee_id": employee_id,
            "period": record["period"],
            "cumm_over_hours": record.get("cumm_over_hours"),
            "cumm_holiday_hours": record.get("cumm_holiday_hours"),
            "cumm_compensation_hours": record.get("cumm_compensation_hours"),
        })
        row = result.fetchone()
        action = (row[0] if row else "").strip().upper() if row else ""
        if action == "INSERT":
            return "insert"
        if action == "UPDATE":
            return "update"
        return True

    def fetch_workforce_data(self, payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        """Fetch cumulative balances month-by-month.

        The Nostradamus cumulative endpoint returns one period per call,
        determined by the start date. We iterate from date_from to date_to
        (1st of each month) to collect all periods, deduplicating by
        office_id:card_id:period so the latest fetch wins.
        """
        date_from_str = payload_json.get("date_from", "")
        date_to_str = payload_json.get("date_to", "")

        resolved_from = self._resolve_date_expr(str(date_from_str)) if date_from_str else None
        resolved_to = self._resolve_date_expr(str(date_to_str)) if date_to_str else None

        if not resolved_from or not resolved_to:
            logger.info("CumulativeBalances: no date range, fetching single current period")
            return super().fetch_workforce_data(payload_json)

        try:
            d_from = date.fromisoformat(resolved_from)
            d_to = date.fromisoformat(resolved_to)
        except ValueError:
            logger.warning("CumulativeBalances: invalid date range %s..%s, falling back to single fetch",
                           resolved_from, resolved_to)
            return super().fetch_workforce_data(payload_json)

        # Build list of 1st-of-month dates from d_from to d_to
        months: List[date] = []
        cursor = d_from.replace(day=1)
        while cursor <= d_to:
            months.append(cursor)
            if cursor.month == 12:
                cursor = cursor.replace(year=cursor.year + 1, month=1)
            else:
                cursor = cursor.replace(month=cursor.month + 1)

        logger.info("CumulativeBalances: fetching %d month(s) from %s to %s",
                     len(months), months[0].isoformat() if months else "?",
                     months[-1].isoformat() if months else "?")

        all_records: Dict[str, Dict[str, Any]] = {}
        failed_months: List[str] = []
        for idx, month_start in enumerate(months):
            if month_start.month == 12:
                month_end = month_start.replace(year=month_start.year + 1, month=1, day=1) - timedelta(days=1)
            else:
                month_end = month_start.replace(month=month_start.month + 1, day=1) - timedelta(days=1)
            if month_start > date.today():
                break
            if month_end > date.today():
                month_end = date.today()

            # Throttle: pause between requests to avoid Nostradamus rate limiting
            if idx > 0:
                _time.sleep(1.5)

            label = month_start.strftime("%Y-%m")
            params = {"date_from": month_start.isoformat(), "date_to": month_end.isoformat()}
            success = False
            for attempt in range(3):
                try:
                    response = self.fetch_from_l4b(self.l4b_endpoint, params=params)
                    records = response.get("data", []) if isinstance(response, dict) else response if isinstance(response, list) else []
                    logger.info("CumulativeBalances: month %s → %d records", label, len(records))
                    for r in records:
                        key = f"{r.get('office_id', '')}:{r.get('card_id', '')}:{r.get('period', '')}"
                        all_records[key] = r
                    success = True
                    break
                except Exception as e:
                    wait = 2.0 * (attempt + 1)
                    logger.warning("CumulativeBalances: month %s attempt %d failed (%s), retrying in %.0fs",
                                   label, attempt + 1, e, wait)
                    _time.sleep(wait)
            if not success:
                failed_months.append(label)
                logger.error("CumulativeBalances: month %s failed after 3 attempts, skipping", label)

        if failed_months:
            logger.warning("CumulativeBalances: %d month(s) failed: %s", len(failed_months), ", ".join(failed_months))

        result = list(all_records.values())
        logger.info("CumulativeBalances: total unique records across all months: %d", len(result))
        return result

    def upsert_workforce_data(
        self,
        data: List[Dict[str, Any]],
        payload_json: Dict[str, Any],
        **kwargs,
    ) -> Dict[str, Any]:
        self._skip_reasons = defaultdict(int)
        stats = super().upsert_workforce_data(data, payload_json, **kwargs)
        if self._skip_reasons:
            stats["skip_reasons"] = dict(self._skip_reasons)
            logger.info("CumulativeBalances skip reasons: %s", dict(self._skip_reasons))
        return stats
