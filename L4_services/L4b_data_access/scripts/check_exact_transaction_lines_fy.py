#!/usr/bin/env python3
"""
Check which FinancialYears exist in exact.TransactionLines (and optionally per division).
Run from L4b_data_access with APP_DATABASE_URL set.

  python scripts/check_exact_transaction_lines_fy.py
  python scripts/check_exact_transaction_lines_fy.py --division 153797
  python scripts/check_exact_transaction_lines_fy.py --division 153797 --list-refs 50
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import text

from app.core.config import settings
from app.db.session import get_app_db_session


def main() -> None:
    if not getattr(settings, "app_database_url", None) or not settings.app_database_url.strip():
        print("APP_DATABASE_URL is not set.", file=sys.stderr)
        sys.exit(1)

    p = argparse.ArgumentParser()
    p.add_argument("--division", type=int, default=None, help="Filter by DivisionCode")
    p.add_argument("--list-refs", type=int, default=0, metavar="N", help="List up to N YourRef values for division (with GL 1600)")
    p.add_argument("--refs", default=None, help="Comma-separated YourRef values to search (with --division, no GL filter)")
    args = p.parse_args()

    with get_app_db_session() as db:
        # 1) Distinct FinancialYear with row counts (optionally per division)
        if args.division is not None:
            sql = text("""
                SELECT FinancialYear, COUNT(*) AS cnt
                FROM exact.TransactionLines
                WHERE DivisionCode = :div
                GROUP BY FinancialYear
                ORDER BY FinancialYear DESC
            """)
            rows = db.execute(sql, {"div": args.division}).fetchall()
            print(f"exact.TransactionLines — DivisionCode = {args.division}")
        else:
            sql = text("""
                SELECT FinancialYear, COUNT(*) AS cnt
                FROM exact.TransactionLines
                GROUP BY FinancialYear
                ORDER BY FinancialYear DESC
            """)
            rows = db.execute(sql).fetchall()
            print("exact.TransactionLines — all divisions")
        print("FinancialYear | row count")
        print("-" * 25)
        for r in rows:
            print(f"  {r[0]!s:12} | {r[1]}")
        if not rows:
            print("  (no rows)")
            return

        # 2) For 2026: sample divisions and row count
        sql2026 = text("""
            SELECT DivisionCode, COUNT(*) AS cnt
            FROM exact.TransactionLines
            WHERE FinancialYear = 2026
            GROUP BY DivisionCode
            ORDER BY cnt DESC
        """)
        rows2026 = db.execute(sql2026).fetchall()
        print("\nFY 2026 — row count per division (top 20):")
        print("DivisionCode | row count")
        print("-" * 25)
        for r in rows2026[:20]:
            print(f"  {r[0]!s:11} | {r[1]}")
        total_2026 = sum(r[1] for r in rows2026)
        print(f"  (total FY 2026: {total_2026} rows in {len(rows2026)} divisions)")

        # 3) Optional: list YourRef for division + GL 1600 (and optionally FY 2026)
        if args.list_refs > 0 and args.division is not None:
            list_sql = text("""
                SELECT TOP (:n) YourRef, GLAccountCode, FinancialYear, COUNT(*) AS cnt
                FROM exact.TransactionLines
                WHERE DivisionCode = :div
                  AND LTRIM(RTRIM(ISNULL(GLAccountCode,''))) = '1600'
                GROUP BY YourRef, GLAccountCode, FinancialYear
                ORDER BY FinancialYear DESC, YourRef
            """)
            ref_rows = db.execute(list_sql, {"n": args.list_refs, "div": args.division}).fetchall()
            print(f"\nDivision {args.division}, GL 1600 — sample YourRef (up to {args.list_refs}):")
            print("YourRef      | GLAccountCode | FY    | cnt")
            print("-" * 45)
            for r in ref_rows:
                print(f"  {str(r[0] or ''):11} | {str(r[1] or ''):13} | {r[2]!s:5} | {r[3]}")

        # 4) Search for specific refs without GL filter (if --refs given)
        if getattr(args, "refs", None) and args.division is not None:
            ref_list = [r.strip() for r in args.refs.split(",") if r.strip()]
            if ref_list:
                ph = ", ".join(f":r{i}" for i in range(len(ref_list)))
                search_sql = text(f"""
                    SELECT YourRef, GLAccountCode, FinancialYear, AccountName, AmountDC, EntryNumber
                    FROM exact.TransactionLines
                    WHERE DivisionCode = :div
                      AND LTRIM(RTRIM(ISNULL(YourRef,''))) IN ({ph})
                    ORDER BY YourRef, FinancialYear
                """)
                search_params = {"div": args.division, **{f"r{i}": r for i, r in enumerate(ref_list)}}
                search_rows = db.execute(search_sql, search_params).fetchall()
                print(f"\nDivision {args.division} — rows with YourRef IN ({ref_list}):")
                if not search_rows:
                    print("  (none found)")
                else:
                    for r in search_rows:
                        print(f"  YourRef={r[0]!r} GL={r[1]} FY={r[2]} Account={str(r[3] or '')[:25]} AmountDC={r[4]} Entry#={r[5]}")


if __name__ == "__main__":
    main()
