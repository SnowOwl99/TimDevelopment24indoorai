"""
Sync job for exact.TransactionLines. Step 4.

Staging + MERGE (ADR-0008). 1M+ rows across all divisions.

**Unscoped fetch cap:** The Exact bulk endpoint returns at most 1 page (1000 rows) per
division when called without $filter. Logs show "1 pages, 1000 rows" for many divisions.
To get full data, use payload {"full_sync_by_year_period": true} so the job fetches by
FinancialYear + FinancialPeriod (required together per gotcha #28) and merges.

Optional payload:
- {"full_sync_by_year_period": true} — fetch per (year, period) for last 3 years, merge (recommended for full data).
- {"financial_year": 2026, "financial_period": 3} — single year+period slice.
Sub-batch keeps params under SQL Server limit: 38 cols x 40 = 1520.
"""

import logging
from datetime import datetime
from typing import Any, Dict, List
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import ExactSyncJobBase
from .exact_utils import parse_guid, parse_datetime, safe_decimal, safe_int

logger = logging.getLogger(__name__)

_STAGING_INSERT_BATCH = 40
# Smaller chunks to avoid holding the DB connection too long (reduces 08S01 risk on full_sync)
_CHUNK_SIZE = 2000

# When full_sync_by_year_period is True, sync these years (current and previous 2)
_FULL_SYNC_YEARS_BACK = 2


class TransactionLinesSyncJob(ExactSyncJobBase):
    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="exact.TransactionLines",
            l4b_endpoint="/exact/divisions",
            bulk_upsert_chunk_size=_CHUNK_SIZE,
        )

    def fetch_workforce_data(self, payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        year = payload_json.get("financial_year")
        period = payload_json.get("financial_period")
        full_sync = payload_json.get("full_sync_by_year_period") is True

        divisions_resp = self.fetch_from_l4b("/exact/divisions")
        divisions = (
            divisions_resp.get("data") if isinstance(divisions_resp, dict) else divisions_resp
        ) or []

        if full_sync:
            return self._fetch_by_year_period(divisions, payload_json)
        return self._fetch_unscoped_or_filtered(divisions, year, period)

    def _fetch_unscoped_or_filtered(
        self,
        divisions: List[Dict[str, Any]],
        year: Any,
        period: Any,
    ) -> List[Dict[str, Any]]:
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
                if period is not None:
                    params["period"] = str(period)
                r = self.fetch_from_l4b(f"/exact/divisions/{code}/transaction-lines", params=params or None)
                rows = (r.get("data") if isinstance(r, dict) else r) or []
                pages = r.get("pages") if isinstance(r, dict) else None
                logger.info(
                    "TransactionLines division %s: %s pages, %d rows",
                    code, pages if pages is not None else "?", len(rows),
                )
                for rec in rows:
                    rec = dict(rec)
                    rec["_DivisionCode"] = code
                    all_data.append(rec)
                succeeded += 1
            except Exception as e:
                failed += 1
                if len(failed_divisions) < 10:
                    failed_divisions.append(code)
                logger.warning("TransactionLines: failed for division %s: %s", code, e)
        if failed > 0:
            logger.warning(
                "TransactionLines fetch summary: %d/%d divisions succeeded, %d failed (first failures: %s)",
                succeeded, succeeded + failed, failed, failed_divisions,
            )
        else:
            logger.info("TransactionLines fetch summary: %d divisions, %d records", succeeded, len(all_data))
        return all_data

    def _fetch_by_year_period(
        self,
        divisions: List[Dict[str, Any]],
        payload_json: Dict[str, Any],
    ) -> List[Dict[str, Any]]:
        """Fetch by FinancialYear + FinancialPeriod (required together) to avoid the 1000-row cap."""
        current_year = datetime.utcnow().year
        years = list(range(current_year - _FULL_SYNC_YEARS_BACK, current_year + 1))
        periods = list(range(1, 13))
        all_data: List[Dict[str, Any]] = []
        total_calls = 0
        failed_divisions: List[int] = []
        for div in divisions:
            code = div.get("Code")
            if code is None:
                continue
            div_ok = True
            for fy in years:
                for fp in periods:
                    try:
                        params = {"year": str(fy), "period": str(fp)}
                        r = self.fetch_from_l4b(
                            f"/exact/divisions/{code}/transaction-lines",
                            params=params,
                        )
                        rows = (r.get("data") if isinstance(r, dict) else r) or []
                        pages = r.get("pages") if isinstance(r, dict) else None
                        total_calls += 1
                        if rows:
                            logger.debug(
                                "TransactionLines division %s FY=%s FP=%s: %s pages, %d rows",
                                code, fy, fp, pages, len(rows),
                            )
                        for rec in rows:
                            rec = dict(rec)
                            rec["_DivisionCode"] = code
                            all_data.append(rec)
                    except Exception as e:
                        div_ok = False
                        if code not in failed_divisions:
                            failed_divisions.append(code)
                        logger.warning(
                            "TransactionLines division %s FY=%s FP=%s: %s",
                            code, fy, fp, e,
                        )
        # Summary: top divisions by row count
        div_counts: Dict[Any, int] = {}
        for rec in all_data:
            dc = rec.get("_DivisionCode")
            div_counts[dc] = div_counts.get(dc, 0) + 1
        for dc, cnt in sorted(div_counts.items(), key=lambda x: -x[1])[:15]:
            logger.info("TransactionLines division %s: %d rows (year/period scope)", dc, cnt)
        logger.info(
            "TransactionLines full_sync_by_year_period: %d divisions, %d API calls, %d total records",
            len(divisions), total_calls, len(all_data),
        )
        if failed_divisions:
            logger.warning("TransactionLines full_sync: %d divisions had at least one failed (year,period) call", len(failed_divisions))
        return all_data

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        eid = record.get("ID")
        if not eid:
            return {}
        div = record.get("_DivisionCode") or record.get("Division")
        if div is None:
            return {}
        entry_id = record.get("EntryID")
        if not entry_id:
            return {}
        return {
            "source_key": str(eid),
            "source_id": self.source_id_from_guid(eid),
            "exact_id": parse_guid(eid),
            "division_code": int(div),
            "entry_id": parse_guid(entry_id),
            "entry_number": safe_int(record.get("EntryNumber")),
            "financial_year": safe_int(record.get("FinancialYear")),
            "financial_period": safe_int(record.get("FinancialPeriod")),
            "date": parse_datetime(record.get("Date")),
            "gl_account": parse_guid(record.get("GLAccount")),
            "gl_account_code": record.get("GLAccountCode"),
            "gl_account_description": record.get("GLAccountDescription"),
            "account": parse_guid(record.get("Account")),
            "account_code": record.get("AccountCode"),
            "account_name": record.get("AccountName"),
            "amount_dc": safe_decimal(record.get("AmountDC")),
            "amount_fc": safe_decimal(record.get("AmountFC")),
            "amount_vat_fc": safe_decimal(record.get("AmountVATFC")),
            "currency": record.get("Currency"),
            "exchange_rate": safe_decimal(record.get("ExchangeRate")),
            "journal_code": record.get("JournalCode"),
            "journal_description": record.get("JournalDescription"),
            "line_number": safe_int(record.get("LineNumber")),
            "line_type": safe_int(record.get("LineType")),
            "type": safe_int(record.get("Type")),
            "status": safe_int(record.get("Status")),
            "description": record.get("Description"),
            "invoice_number": safe_int(record.get("InvoiceNumber")),
            "due_date": parse_datetime(record.get("DueDate")),
            "payment_reference": record.get("PaymentReference"),
            "cost_center": record.get("CostCenter"),
            "cost_unit": record.get("CostUnit"),
            "vat_code": record.get("VATCode"),
            "vat_percentage": safe_decimal(record.get("VATPercentage")),
            "your_ref": record.get("YourRef"),
            "exact_created": parse_datetime(record.get("Created")),
            "exact_modified": parse_datetime(record.get("Modified")),
        }

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        if not records:
            return {"records_synced": 0}

        by_key = {r["source_key"]: r for r in records}
        if len(by_key) < len(records):
            logger.warning(
                "TransactionLines chunk: %d duplicates, deduped to %d",
                len(records) - len(by_key), len(by_key),
            )
        records = list(by_key.values())

        db.execute(text("TRUNCATE TABLE exact.TransactionLinesStaging"))

        for offset in range(0, len(records), _STAGING_INSERT_BATCH):
            chunk = records[offset : offset + _STAGING_INSERT_BATCH]
            parts = []
            params: Dict[str, Any] = {}
            for i, r in enumerate(chunk):
                parts.append(
                    "(:si{i},:ei{i},:dc{i},:eid{i},:en{i},:fy{i},:fp{i},:d{i},"
                    ":gla{i},:glac{i},:glad{i},:acc{i},:acoc{i},:aconame{i},"
                    ":adc{i},:afc{i},:avfc{i},:cur{i},:exr{i},:jc{i},:jd{i},"
                    ":ln{i},:lt{i},:t{i},:st{i},:desc{i},:invn{i},:dd{i},:pr{i},"
                    ":cc{i},:cu{i},:vc{i},:vp{i},:yr{i},:ec{i},:em{i},:ss{i},:sk{i})".format(i=i)
                )
                params.update({
                    f"si{i}": r["source_id"],
                    f"ei{i}": r["exact_id"],
                    f"dc{i}": r["division_code"],
                    f"eid{i}": r["entry_id"],
                    f"en{i}": r.get("entry_number"),
                    f"fy{i}": r.get("financial_year"),
                    f"fp{i}": r.get("financial_period"),
                    f"d{i}": r.get("date"),
                    f"gla{i}": r.get("gl_account"),
                    f"glac{i}": r.get("gl_account_code"),
                    f"glad{i}": r.get("gl_account_description"),
                    f"acc{i}": r.get("account"),
                    f"acoc{i}": r.get("account_code"),
                    f"aconame{i}": r.get("account_name"),
                    f"adc{i}": r.get("amount_dc"),
                    f"afc{i}": r.get("amount_fc"),
                    f"avfc{i}": r.get("amount_vat_fc"),
                    f"cur{i}": r.get("currency"),
                    f"exr{i}": r.get("exchange_rate"),
                    f"jc{i}": r.get("journal_code"),
                    f"jd{i}": r.get("journal_description"),
                    f"ln{i}": r.get("line_number"),
                    f"lt{i}": r.get("line_type"),
                    f"t{i}": r.get("type"),
                    f"st{i}": r.get("status"),
                    f"desc{i}": r.get("description"),
                    f"invn{i}": r.get("invoice_number"),
                    f"dd{i}": r.get("due_date"),
                    f"pr{i}": r.get("payment_reference"),
                    f"cc{i}": r.get("cost_center"),
                    f"cu{i}": r.get("cost_unit"),
                    f"vc{i}": r.get("vat_code"),
                    f"vp{i}": r.get("vat_percentage"),
                    f"yr{i}": r.get("your_ref"),
                    f"ec{i}": r.get("exact_created"),
                    f"em{i}": r.get("exact_modified"),
                    f"ss{i}": self.source_system,
                    f"sk{i}": r["source_key"],
                })

            db.execute(text(
                "INSERT INTO exact.TransactionLinesStaging "
                "(SourceId,ExactId,DivisionCode,EntryID,EntryNumber,FinancialYear,FinancialPeriod,Date,"
                "GLAccount,GLAccountCode,GLAccountDescription,Account,AccountCode,AccountName,"
                "AmountDC,AmountFC,AmountVATFC,Currency,ExchangeRate,JournalCode,JournalDescription,"
                "LineNumber,LineType,Type,Status,Description,InvoiceNumber,DueDate,PaymentReference,"
                "CostCenter,CostUnit,VATCode,VATPercentage,YourRef,ExactCreated,ExactModified,SourceSystem,SourceKey) "
                "VALUES " + ", ".join(parts)
            ), params)

        result = db.execute(text("""
            MERGE exact.TransactionLines AS tgt
            USING exact.TransactionLinesStaging AS src
                ON tgt.SourceSystem = src.SourceSystem AND tgt.SourceKey = src.SourceKey
            WHEN MATCHED THEN UPDATE SET
                tgt.SourceId=src.SourceId, tgt.ExactId=TRY_CAST(src.ExactId AS UNIQUEIDENTIFIER),
                tgt.DivisionCode=src.DivisionCode, tgt.EntryID=TRY_CAST(src.EntryID AS UNIQUEIDENTIFIER),
                tgt.EntryNumber=src.EntryNumber, tgt.FinancialYear=src.FinancialYear, tgt.FinancialPeriod=src.FinancialPeriod,
                tgt.Date=TRY_CAST(src.Date AS DATETIME2), tgt.GLAccount=TRY_CAST(src.GLAccount AS UNIQUEIDENTIFIER),
                tgt.GLAccountCode=src.GLAccountCode, tgt.GLAccountDescription=src.GLAccountDescription,
                tgt.Account=TRY_CAST(src.Account AS UNIQUEIDENTIFIER), tgt.AccountCode=src.AccountCode, tgt.AccountName=src.AccountName,
                tgt.AmountDC=src.AmountDC, tgt.AmountFC=src.AmountFC, tgt.AmountVATFC=src.AmountVATFC,
                tgt.Currency=src.Currency, tgt.ExchangeRate=src.ExchangeRate,
                tgt.JournalCode=src.JournalCode, tgt.JournalDescription=src.JournalDescription,
                tgt.LineNumber=src.LineNumber, tgt.LineType=src.LineType, tgt.Type=src.Type, tgt.Status=src.Status,
                tgt.Description=src.Description, tgt.InvoiceNumber=src.InvoiceNumber, tgt.DueDate=TRY_CAST(src.DueDate AS DATETIME2),
                tgt.PaymentReference=src.PaymentReference, tgt.CostCenter=src.CostCenter, tgt.CostUnit=src.CostUnit,
                tgt.VATCode=src.VATCode, tgt.VATPercentage=src.VATPercentage, tgt.YourRef=src.YourRef,
                tgt.ExactCreated=TRY_CAST(src.ExactCreated AS DATETIME2), tgt.ExactModified=TRY_CAST(src.ExactModified AS DATETIME2),
                tgt.LastSyncedAt=SYSUTCDATETIME(), tgt.UpdatedAt=SYSUTCDATETIME()
            WHEN NOT MATCHED BY TARGET THEN INSERT
                (SourceId,ExactId,DivisionCode,EntryID,EntryNumber,FinancialYear,FinancialPeriod,Date,
                 GLAccount,GLAccountCode,GLAccountDescription,Account,AccountCode,AccountName,
                 AmountDC,AmountFC,AmountVATFC,Currency,ExchangeRate,JournalCode,JournalDescription,
                 LineNumber,LineType,Type,Status,Description,InvoiceNumber,DueDate,PaymentReference,
                 CostCenter,CostUnit,VATCode,VATPercentage,YourRef,ExactCreated,ExactModified,
                 SourceSystem,SourceKey,LastSyncedAt,CreatedAt,UpdatedAt)
            VALUES
                (src.SourceId,TRY_CAST(src.ExactId AS UNIQUEIDENTIFIER),src.DivisionCode,TRY_CAST(src.EntryID AS UNIQUEIDENTIFIER),
                 src.EntryNumber,src.FinancialYear,src.FinancialPeriod,TRY_CAST(src.Date AS DATETIME2),
                 TRY_CAST(src.GLAccount AS UNIQUEIDENTIFIER),src.GLAccountCode,src.GLAccountDescription,
                 TRY_CAST(src.Account AS UNIQUEIDENTIFIER),src.AccountCode,src.AccountName,
                 src.AmountDC,src.AmountFC,src.AmountVATFC,src.Currency,src.ExchangeRate,
                 src.JournalCode,src.JournalDescription,src.LineNumber,src.LineType,src.Type,src.Status,
                 src.Description,src.InvoiceNumber,TRY_CAST(src.DueDate AS DATETIME2),src.PaymentReference,
                 src.CostCenter,src.CostUnit,src.VATCode,src.VATPercentage,src.YourRef,
                 TRY_CAST(src.ExactCreated AS DATETIME2),TRY_CAST(src.ExactModified AS DATETIME2),
                 src.SourceSystem,src.SourceKey,SYSUTCDATETIME(),SYSUTCDATETIME(),SYSUTCDATETIME())
            OUTPUT $action;
        """))

        inserted = updated = 0
        for row in result:
            if row[0] == "INSERT":
                inserted += 1
            elif row[0] == "UPDATE":
                updated += 1

        db.execute(text("TRUNCATE TABLE exact.TransactionLinesStaging"))
        logger.info("TransactionLines MERGE: %d inserted, %d updated", inserted, updated)
        return {"records_synced": inserted + updated, "records_inserted": inserted, "records_updated": updated}
