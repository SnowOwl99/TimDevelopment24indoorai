#!/usr/bin/env python3
"""
Test matching reminder invoice numbers to Exact TransactionLines by YourRef (Uw ref.) only.
Queries exact.TransactionLines WHERE YourRef IN (refs) and prints what we get.

Usage (from L4b_data_access, with APP_DATABASE_URL set):
  cd L4_services/L4b_data_access
  python scripts/test_match_by_your_ref.py --refs "510978,511649,513702,521388,588074"
  python scripts/test_match_by_your_ref.py --refs "510978,511649" --division 69147
  python scripts/test_match_by_your_ref.py --venue "MT Preston" --refs "59473,60016,60622"
  python scripts/test_match_by_your_ref.py --sample 20
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import text

from app.core.config import settings
from app.db.session import get_app_db_session


def _resolve_venue_to_division_code(db, venue_name_or_code: str):
    """Resolve venue name/code (e.g. MT Preston, Rascals) to Exact DivisionCode via um.Venues -> um.VenueMappings (exact) -> exact.Divisions."""
    venue = (venue_name_or_code or "").strip()
    if not venue:
        return None
    # Find venue by Name or Code (partial match)
    find = text("""
        SELECT v.VenueId
        FROM um.Venues v
        WHERE v.IsActive = 1
          AND (LTRIM(RTRIM(ISNULL(v.Name,''))) LIKE :pat OR LTRIM(RTRIM(ISNULL(v.Code,''))) LIKE :pat)
    """)
    pat = f"%{venue}%"
    row = db.execute(find, {"pat": pat}).fetchone()
    if not row:
        return None
    venue_id = row[0]
    # Get Exact mapping -> SourceVenueId = DivisionId (GUID)
    map_row = db.execute(
        text("""
            SELECT SourceVenueId FROM um.VenueMappings
            WHERE VenueId = :vid AND SourceSystem = 'exact'
        """),
        {"vid": venue_id},
    ).fetchone()
    if not map_row or not map_row[0]:
        return None
    division_id = str(map_row[0]).strip()
    # exact.Divisions: DivisionId (GUID) -> DivisionCode (int)
    div_row = db.execute(
        text("""
            SELECT DivisionCode FROM exact.Divisions
            WHERE DivisionId = CAST(:did AS UNIQUEIDENTIFIER)
        """),
        {"did": division_id},
    ).fetchone()
    if not div_row:
        return None
    return int(div_row[0])


def main() -> None:
    parser = argparse.ArgumentParser(description="Test match by YourRef only (Uw ref. = invoice number)")
    parser.add_argument("--refs", default=None, help="Comma-separated invoice numbers (e.g. 510978,511649,513702)")
    parser.add_argument("--division", type=int, default=None, help="Filter by DivisionCode (optional)")
    parser.add_argument("--venue", default=None, help="Resolve division from venue name/code (e.g. MT Preston, Rascals Party and Play)")
    parser.add_argument("--gl-account", default="1600", help="Filter by GL account code (default 1600 = creditors subadministration)")
    parser.add_argument("--sample", type=int, default=0, metavar="N", help="Show N sample YourRef values from DB (no match)")
    args = parser.parse_args()

    if not getattr(settings, "app_database_url", None) or not settings.app_database_url.strip():
        print("APP_DATABASE_URL is not set.", file=sys.stderr)
        sys.exit(1)

    division = args.division
    if args.venue and division is None:
        with get_app_db_session() as db:
            division = _resolve_venue_to_division_code(db, args.venue)
        if division is None:
            print(f"Venue '{args.venue}' not found or has no Exact mapping.", file=sys.stderr)
            sys.exit(1)
        print(f"Resolved venue '{args.venue}' -> DivisionCode {division}")

    with get_app_db_session() as db:
        if args.sample > 0:
            gl = (args.gl_account or "").strip() or "1600"
            sample_sql = text("""
                SELECT TOP (:n) DivisionCode, LTRIM(RTRIM(YourRef)) AS YourRef, COUNT(*) AS cnt
                FROM exact.TransactionLines
                WHERE YourRef IS NOT NULL AND LTRIM(RTRIM(YourRef)) <> ''
                  AND LTRIM(RTRIM(ISNULL(GLAccountCode,''))) = :gl_account
                GROUP BY DivisionCode, LTRIM(RTRIM(YourRef))
                ORDER BY DivisionCode, YourRef
            """)
            rows = db.execute(sample_sql, {"n": args.sample, "gl_account": gl}).fetchall()
            print(f"Sample YourRef values in exact.TransactionLines (GLAccountCode={gl}, DivisionCode, YourRef, row count):")
            for r in rows:
                print(f"  {r[0]} | {r[1]!r} | {r[2]}")
            return

        if not args.refs or not args.refs.strip():
            print("Provide --refs or --sample N.", file=sys.stderr)
            sys.exit(1)

        ref_list = [r.strip() for r in args.refs.split(",") if r.strip()]
        if not ref_list:
            print("No refs provided.", file=sys.stderr)
            sys.exit(1)

        placeholders = ", ".join(f":ref_{i}" for i in range(len(ref_list)))
        gl = (args.gl_account or "").strip() or "1600"
        sql = f"""
            SELECT
                DivisionCode,
                EntryNumber,
                PaymentReference,
                YourRef,
                AccountName,
                AmountDC,
                Status,
                Date,
                GLAccountCode
            FROM exact.TransactionLines
            WHERE LTRIM(RTRIM(ISNULL(YourRef,''))) IN ({placeholders})
              AND LTRIM(RTRIM(ISNULL(GLAccountCode,''))) = :gl_account
        """
        params = {f"ref_{i}": r for i, r in enumerate(ref_list)}
        params["gl_account"] = gl
        if division is not None:
            sql += " AND DivisionCode = :division_code"
            params["division_code"] = division
        sql += " ORDER BY DivisionCode, YourRef, AmountDC DESC"

        rows = db.execute(text(sql), params).fetchall()

    print("Match by YourRef only (Uw ref. = invoice number)")
    print("Refs queried:", ref_list)
    if division is not None:
        print("Division:", division)
    print("Rows found:", len(rows))
    print()
    if not rows:
        print("No TransactionLines found with YourRef in the given list.")
        print("Run with --sample 30 to see which YourRef values exist in the DB.")
        return

    print("DivisionCode | YourRef   | AmountDC   | Status | GLAccount | AccountName (first 30) | EntryNumber | Date")
    print("-" * 105)
    for r in rows:
        div = r[0]
        entry_num = r[1]
        your_ref = r[3] or ""
        account = (r[4] or "")[:30] if r[4] else ""
        amount = r[5]
        status = r[6]
        date = r[7]
        gl = r[8] if len(r) > 8 else ""
        print(f"{div!s:11} | {your_ref!s:9} | {amount!s:10} | {status!s:5} | {gl!s:9} | {account!s:22} | {entry_num!s:11} | {date}")


if __name__ == "__main__":
    main()
