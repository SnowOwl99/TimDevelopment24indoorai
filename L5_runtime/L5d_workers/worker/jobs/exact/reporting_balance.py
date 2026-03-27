"""
Sync job for exact.ReportingBalance. Step 6.

Staging + MERGE (ADR-0008). ~10–100K rows per year across divisions.
ExactId is BIGINT (Exact returns integer record IDs here, not GUIDs).
Supports optional year filter in payload: {"financial_year": 2024}
21 cols × 80 rows = 1680 params per INSERT (< 2100).
"""

import logging
from typing import Any, Dict, List
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import ExactSyncJobBase
from .exact_utils import parse_guid, safe_decimal, safe_int

logger = logging.getLogger(__name__)

_STAGING_INSERT_BATCH = 80
_CHUNK_SIZE = 5000


class ReportingBalanceSyncJob(ExactSyncJobBase):
    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="exact.ReportingBalance",
            l4b_endpoint="/exact/divisions",
            bulk_upsert_chunk_size=_CHUNK_SIZE,
        )

    def fetch_workforce_data(self, payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        from datetime import datetime
        year = payload_json.get("financial_year") or datetime.now().year
        divisions_resp = self.fetch_from_l4b("/exact/divisions")
        divisions = (
            divisions_resp.get("data") if isinstance(divisions_resp, dict) else divisions_resp
        ) or []
        all_data: List[Dict[str, Any]] = []
        succeeded = 0
        failed = 0
        failed_divisions: List[int] = []
        for div in divisions:
            code = div.get("Code")
            if code is None:
                continue
            try:
                params = {}
                if year is not None:
                    params["year"] = str(year)
                r = self.fetch_from_l4b(f"/exact/divisions/{code}/reporting-balance", params=params or None)
                rows = (r.get("data") if isinstance(r, dict) else r) or []
                for rec in rows:
                    rec = dict(rec)
                    rec["_DivisionCode"] = code
                    all_data.append(rec)
                succeeded += 1
            except Exception as e:
                failed += 1
                if len(failed_divisions) < 10:
                    failed_divisions.append(code)
                logger.warning("ReportingBalance: failed for division %s: %s", code, e)
        if failed > 0:
            logger.warning(
                "ReportingBalance fetch summary: %d/%d divisions succeeded, %d failed (first failures: %s)",
                succeeded, succeeded + failed, failed, failed_divisions,
            )
        else:
            logger.info("ReportingBalance fetch summary: %d divisions, %d records", succeeded, len(all_data))
        return all_data

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        exact_id = safe_int(record.get("ID"))
        if exact_id is None:
            return {}
        div = record.get("_DivisionCode") or record.get("Division")
        if div is None:
            return {}
        div_int = int(div)
        year = safe_int(record.get("ReportingYear"))
        period = safe_int(record.get("ReportingPeriod"))
        gl = record.get("GLAccount")
        source_key = f"{div_int}-{exact_id}"
        return {
            "source_key": source_key,
            "source_id": exact_id,
            "exact_id": exact_id,
            "division_code": div_int,
            "reporting_year": year,
            "reporting_period": period,
            "gl_account": parse_guid(gl),
            "gl_account_code": record.get("GLAccountCode"),
            "gl_account_description": record.get("GLAccountDescription"),
            "balance_type": record.get("BalanceType"),
            "amount": safe_decimal(record.get("Amount")),
            "amount_credit": safe_decimal(record.get("AmountCredit")),
            "amount_debit": safe_decimal(record.get("AmountDebit")),
            "count": safe_int(record.get("Count")),
            "cost_center_code": record.get("CostCenterCode"),
            "cost_center_description": record.get("CostCenterDescription"),
            "cost_unit_code": record.get("CostUnitCode"),
            "cost_unit_description": record.get("CostUnitDescription"),
            "status": safe_int(record.get("Status")),
            "type": safe_int(record.get("Type")),
        }

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        if not records:
            return {"records_synced": 0}

        by_key = {r["source_key"]: r for r in records}
        if len(by_key) < len(records):
            logger.warning("ReportingBalance chunk: %d duplicates, deduped to %d", len(records) - len(by_key), len(by_key))
        records = list(by_key.values())

        db.execute(text("TRUNCATE TABLE exact.ReportingBalanceStaging"))

        for offset in range(0, len(records), _STAGING_INSERT_BATCH):
            chunk = records[offset : offset + _STAGING_INSERT_BATCH]
            parts = []
            params: Dict[str, Any] = {}
            for i, r in enumerate(chunk):
                parts.append(
                    "(:si{i},:ei{i},:dc{i},:ry{i},:rp{i},:gla{i},:glac{i},:glad{i},:bt{i},"
                    ":amt{i},:acr{i},:adb{i},:cnt{i},:ccc{i},:ccd{i},:cuc{i},:cud{i},:st{i},:t{i},:ss{i},:sk{i})".format(i=i)
                )
                params.update({
                    f"si{i}": r["source_id"],
                    f"ei{i}": r["exact_id"],
                    f"dc{i}": r["division_code"],
                    f"ry{i}": r.get("reporting_year"),
                    f"rp{i}": r.get("reporting_period"),
                    f"gla{i}": r.get("gl_account"),
                    f"glac{i}": r.get("gl_account_code"),
                    f"glad{i}": r.get("gl_account_description"),
                    f"bt{i}": r.get("balance_type"),
                    f"amt{i}": r.get("amount"),
                    f"acr{i}": r.get("amount_credit"),
                    f"adb{i}": r.get("amount_debit"),
                    f"cnt{i}": r.get("count"),
                    f"ccc{i}": r.get("cost_center_code"),
                    f"ccd{i}": r.get("cost_center_description"),
                    f"cuc{i}": r.get("cost_unit_code"),
                    f"cud{i}": r.get("cost_unit_description"),
                    f"st{i}": r.get("status"),
                    f"t{i}": r.get("type"),
                    f"ss{i}": self.source_system,
                    f"sk{i}": r["source_key"],
                })

            db.execute(text(
                "INSERT INTO exact.ReportingBalanceStaging "
                "(SourceId,ExactId,DivisionCode,ReportingYear,ReportingPeriod,GLAccount,GLAccountCode,GLAccountDescription,"
                "BalanceType,Amount,AmountCredit,AmountDebit,Count,CostCenterCode,CostCenterDescription,"
                "CostUnitCode,CostUnitDescription,Status,Type,SourceSystem,SourceKey) "
                "VALUES " + ", ".join(parts)
            ), params)

        result = db.execute(text("""
            MERGE exact.ReportingBalance AS tgt
            USING exact.ReportingBalanceStaging AS src
                ON tgt.SourceSystem = src.SourceSystem AND tgt.SourceKey = src.SourceKey
            WHEN MATCHED THEN UPDATE SET
                tgt.SourceId=src.SourceId, tgt.ExactId=src.ExactId, tgt.DivisionCode=src.DivisionCode,
                tgt.ReportingYear=src.ReportingYear, tgt.ReportingPeriod=src.ReportingPeriod,
                tgt.GLAccount=TRY_CAST(src.GLAccount AS UNIQUEIDENTIFIER),
                tgt.GLAccountCode=src.GLAccountCode, tgt.GLAccountDescription=src.GLAccountDescription,
                tgt.BalanceType=src.BalanceType, tgt.Amount=src.Amount, tgt.AmountCredit=src.AmountCredit,
                tgt.AmountDebit=src.AmountDebit, tgt.Count=src.Count,
                tgt.CostCenterCode=src.CostCenterCode, tgt.CostCenterDescription=src.CostCenterDescription,
                tgt.CostUnitCode=src.CostUnitCode, tgt.CostUnitDescription=src.CostUnitDescription,
                tgt.Status=src.Status, tgt.Type=src.Type,
                tgt.LastSyncedAt=SYSUTCDATETIME(), tgt.UpdatedAt=SYSUTCDATETIME()
            WHEN NOT MATCHED BY TARGET THEN INSERT
                (SourceId,ExactId,DivisionCode,ReportingYear,ReportingPeriod,GLAccount,GLAccountCode,
                 GLAccountDescription,BalanceType,Amount,AmountCredit,AmountDebit,Count,
                 CostCenterCode,CostCenterDescription,CostUnitCode,CostUnitDescription,Status,Type,
                 SourceSystem,SourceKey,LastSyncedAt,CreatedAt,UpdatedAt)
            VALUES
                (src.SourceId,src.ExactId,src.DivisionCode,src.ReportingYear,src.ReportingPeriod,
                 TRY_CAST(src.GLAccount AS UNIQUEIDENTIFIER),src.GLAccountCode,src.GLAccountDescription,
                 src.BalanceType,src.Amount,src.AmountCredit,src.AmountDebit,src.Count,
                 src.CostCenterCode,src.CostCenterDescription,src.CostUnitCode,src.CostUnitDescription,
                 src.Status,src.Type,
                 src.SourceSystem,src.SourceKey,SYSUTCDATETIME(),SYSUTCDATETIME(),SYSUTCDATETIME())
            OUTPUT $action;
        """))

        inserted = updated = 0
        for row in result:
            if row[0] == "INSERT":
                inserted += 1
            elif row[0] == "UPDATE":
                updated += 1

        db.execute(text("TRUNCATE TABLE exact.ReportingBalanceStaging"))
        logger.info("ReportingBalance MERGE: %d inserted, %d updated", inserted, updated)
        return {"records_synced": inserted + updated, "records_inserted": inserted, "records_updated": updated}
