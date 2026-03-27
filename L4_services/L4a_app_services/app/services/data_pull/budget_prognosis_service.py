"""Service for parsing budget prognosis Excel files and upserting into the database.

Expected Excel format (one sheet per venue, 365 daily rows):
  - Sheet name = venue/office name (e.g. "MT Amersfoort")
  - Column B: date
  - Column I: budgeted hours  ("Aantal uren")
  - Column J: personnel costs ("Personeelkosten")
"""
import io
import logging
from datetime import date, datetime
from typing import Optional
from uuid import UUID, uuid4

from openpyxl import load_workbook
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.database.budget_prognosis import BudgetPrognosis, BudgetPrognosisSheet
from app.models.database.workforce import Office

logger = logging.getLogger(__name__)

COL_DATE = 2       # B
COL_HOURS = 9      # I
COL_COSTS = 10     # J
BATCH_SIZE = 1000


class UploadResult:
    def __init__(self) -> None:
        self.batch_id: UUID = uuid4()
        self.matched_venues: list[str] = []
        self.unmatched_venues: list[str] = []
        self.skipped_venues: list[str] = []
        self.rows_upserted: int = 0
        self.errors: list[str] = []

    def to_dict(self) -> dict:
        return {
            "batch_id": str(self.batch_id),
            "matched_venues": self.matched_venues,
            "unmatched_venues": self.unmatched_venues,
            "skipped_venues": self.skipped_venues,
            "rows_upserted": self.rows_upserted,
            "errors": self.errors,
        }


def _build_office_lookup(db: Session) -> dict[str, UUID]:
    """Build case-insensitive sheet-name -> OfficeId lookup.

    Priority:
    1. budget_prognosis venue mappings (explicit admin-configured sheet name -> venue -> office)
    2. Direct office name match from workforce.Offices (legacy fallback)
    """
    from app.models.database.venue import VenueMapping

    lookup: dict[str, UUID] = {}

    # Fallback: direct office name matching
    offices = db.query(Office.name, Office.office_id).all()
    office_by_name: dict[str, UUID] = {}
    for name, oid in offices:
        if name:
            office_by_name[name.strip().lower()] = oid
            lookup[name.strip().lower()] = oid

    # Priority: budget_prognosis venue mappings override name matching
    bp_mappings = (
        db.query(VenueMapping)
        .filter(VenueMapping.source_system == "budget_prognosis")
        .all()
    )
    for m in bp_mappings:
        sheet_key = (m.source_venue_id or "").strip().lower()
        if not sheet_key:
            continue
        # Find the nostradamus mapping for the same venue to get OfficeId
        nostradamus_mapping = (
            db.query(VenueMapping)
            .filter(
                VenueMapping.venue_id == m.venue_id,
                VenueMapping.source_system == "nostradamus",
            )
            .first()
        )
        if nostradamus_mapping:
            source_key = (nostradamus_mapping.source_venue_id or "").strip()
            # Find the office by source_key
            office = (
                db.query(Office)
                .filter(Office.source_key == source_key, Office.source_system == "nostradamus")
                .first()
            )
            if office:
                lookup[sheet_key] = office.office_id

    return lookup


def parse_and_upsert_budget_prognosis(
    db: Session,
    file_bytes: bytes,
    filename: str,
    uploaded_by: Optional[UUID] = None,
    allowed_office_ids: Optional[set[UUID]] = None,
) -> UploadResult:
    result = UploadResult()
    office_lookup = _build_office_lookup(db)

    try:
        wb = load_workbook(io.BytesIO(file_bytes), read_only=True, data_only=True)
    except Exception as exc:
        logger.error("Failed to open workbook: %s", exc)
        result.errors.append(f"Failed to open Excel file: {exc}")
        return result

    all_sheet_names = list(wb.sheetnames)

    try:
        for sheet_name in all_sheet_names:
            key = sheet_name.strip().lower()
            office_id = office_lookup.get(key)

            if office_id is None:
                result.unmatched_venues.append(sheet_name)
                continue

            if allowed_office_ids is not None and office_id not in allowed_office_ids:
                result.skipped_venues.append(sheet_name)
                continue

            result.matched_venues.append(sheet_name)
            ws = wb[sheet_name]
            pending: list[dict] = []

            for row in ws.iter_rows(min_row=2, values_only=False):
                cells = {c.column: c.value for c in row if c.value is not None}
                raw_date = cells.get(COL_DATE)
                if raw_date is None:
                    continue

                if isinstance(raw_date, datetime):
                    budget_date = raw_date.date()
                elif isinstance(raw_date, date):
                    budget_date = raw_date
                else:
                    continue

                hours_val = cells.get(COL_HOURS)
                costs_val = cells.get(COL_COSTS)
                if hours_val is None and costs_val is None:
                    continue

                pending.append({
                    "office_id": office_id,
                    "budget_date": budget_date,
                    "budget_hours": round(float(hours_val), 2) if hours_val is not None else None,
                    "personnel_costs": round(float(costs_val), 2) if costs_val is not None else None,
                })

                if len(pending) >= BATCH_SIZE:
                    result.rows_upserted += _upsert_batch(
                        db, pending, result.batch_id, filename, uploaded_by
                    )
                    pending.clear()

            if pending:
                result.rows_upserted += _upsert_batch(
                    db, pending, result.batch_id, filename, uploaded_by
                )
    finally:
        wb.close()

    try:
        nested = db.begin_nested()
        _persist_sheet_names(db, all_sheet_names, office_lookup, filename)
        nested.commit()
    except Exception:
        logger.warning("Could not persist sheet names (table may not exist yet)", exc_info=True)

    db.commit()
    logger.info(
        "Budget prognosis upload complete: batch=%s matched=%d unmatched=%d skipped=%d rows=%d",
        result.batch_id,
        len(result.matched_venues),
        len(result.unmatched_venues),
        len(result.skipped_venues),
        result.rows_upserted,
    )
    return result


def _upsert_batch(
    db: Session,
    rows: list[dict],
    batch_id: UUID,
    filename: str,
    uploaded_by: Optional[UUID],
) -> int:
    """Upsert a batch of rows into workforce.BudgetPrognosis.

    Uses a merge-style approach: update if (OfficeId, BudgetDate) exists, else insert.
    """
    count = 0
    for row in rows:
        existing = (
            db.query(BudgetPrognosis)
            .filter(
                BudgetPrognosis.office_id == row["office_id"],
                BudgetPrognosis.budget_date == row["budget_date"],
            )
            .first()
        )
        if existing:
            existing.budget_hours = row["budget_hours"]
            existing.personnel_costs = row["personnel_costs"]
            existing.upload_batch_id = batch_id
            existing.source_file_name = filename
            existing.uploaded_by = uploaded_by
            existing.updated_at = func.sysutcdatetime()
        else:
            db.add(BudgetPrognosis(
                office_id=row["office_id"],
                budget_date=row["budget_date"],
                budget_hours=row["budget_hours"],
                personnel_costs=row["personnel_costs"],
                upload_batch_id=batch_id,
                source_file_name=filename,
                uploaded_by=uploaded_by,
            ))
        count += 1

    db.flush()
    return count


def _persist_sheet_names(
    db: Session,
    sheet_names: list[str],
    office_lookup: dict[str, UUID],
    filename: str,
) -> None:
    """Upsert all sheet names from the upload into workforce.BudgetPrognosisSheets."""
    for name in sheet_names:
        key = name.strip().lower()
        matched_oid = office_lookup.get(key)
        existing = db.query(BudgetPrognosisSheet).filter(BudgetPrognosisSheet.sheet_name == name).first()
        if existing:
            existing.is_matched = matched_oid is not None
            existing.matched_office_id = matched_oid
            existing.source_file_name = filename
            existing.last_seen_at = func.sysutcdatetime()
        else:
            db.add(BudgetPrognosisSheet(
                sheet_name=name,
                is_matched=matched_oid is not None,
                matched_office_id=matched_oid,
                source_file_name=filename,
            ))
    db.flush()


def get_budget_prognosis_sheet_names(db: Session) -> list[dict]:
    """Return all known sheet names from budget prognosis uploads."""
    rows = (
        db.query(BudgetPrognosisSheet)
        .order_by(BudgetPrognosisSheet.sheet_name)
        .all()
    )
    return [
        {
            "sheet_name": r.sheet_name,
            "is_matched": r.is_matched,
            "matched_office_id": str(r.matched_office_id) if r.matched_office_id else None,
            "source_file_name": r.source_file_name,
            "last_seen_at": r.last_seen_at.isoformat() if r.last_seen_at else None,
        }
        for r in rows
    ]


def get_budget_prognosis_status(db: Session) -> dict:
    """Return a summary of the most recent upload and per-venue coverage."""
    latest = (
        db.query(
            BudgetPrognosis.upload_batch_id,
            BudgetPrognosis.source_file_name,
            BudgetPrognosis.uploaded_by,
            func.max(BudgetPrognosis.updated_at).label("last_updated"),
        )
        .group_by(
            BudgetPrognosis.upload_batch_id,
            BudgetPrognosis.source_file_name,
            BudgetPrognosis.uploaded_by,
        )
        .order_by(func.max(BudgetPrognosis.updated_at).desc())
        .first()
    )

    venue_coverage = (
        db.query(
            Office.name,
            func.count(BudgetPrognosis.budget_prognosis_id).label("row_count"),
            func.min(BudgetPrognosis.budget_date).label("min_date"),
            func.max(BudgetPrognosis.budget_date).label("max_date"),
        )
        .join(Office, Office.office_id == BudgetPrognosis.office_id)
        .group_by(Office.name)
        .order_by(Office.name)
        .all()
    )

    return {
        "last_upload": {
            "batch_id": str(latest.upload_batch_id) if latest else None,
            "source_file_name": latest.source_file_name if latest else None,
            "uploaded_by": str(latest.uploaded_by) if latest and latest.uploaded_by else None,
            "last_updated": latest.last_updated.isoformat() if latest and latest.last_updated else None,
        },
        "venue_coverage": [
            {
                "venue_name": vc.name,
                "row_count": vc.row_count,
                "min_date": vc.min_date.isoformat() if vc.min_date else None,
                "max_date": vc.max_date.isoformat() if vc.max_date else None,
            }
            for vc in venue_coverage
        ],
        "total_rows": sum(vc.row_count for vc in venue_coverage),
    }
