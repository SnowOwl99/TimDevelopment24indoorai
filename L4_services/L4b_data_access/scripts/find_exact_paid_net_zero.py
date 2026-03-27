#!/usr/bin/env python3
"""
Find invoice refs where Exact TransactionLines net to zero (debit + credit = 0).
Uses the same logic as reminder reconciliation: refs with SUM(AmountDC) ≈ 0 are "paid".

Usage (from L4b_data_access, with APP_DATABASE_URL set):
  cd L4_services/L4b_data_access
  python scripts/find_exact_paid_net_zero.py [--division 69147] [--show-lines 5]

Optional: --division filter; --show-lines N prints the actual TL rows for the first N net-zero refs.
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import text

from app.core.config import settings
from app.db.session import get_app_db_session

TOLERANCE = 0.01


def main() -> None:
    parser = argparse.ArgumentParser(description="Find Exact TransactionLines refs that net to zero (paid)")
    parser.add_argument("--division", type=int, default=None, help="Filter by DivisionCode (optional)")
    parser.add_argument("--show-lines", type=int, default=0, metavar="N", help="Show TL rows for first N net-zero refs")
    args = parser.parse_args()

    if not getattr(settings, "app_database_url", None) or not settings.app_database_url.strip():
        print("APP_DATABASE_URL is not set. Use .env or set it in the environment.", file=sys.stderr)
        sys.exit(1)

    with get_app_db_session() as db:
        # Single query: refs where SUM(AmountDC) is within tolerance (net to zero)
        net_zero_sql = """
            WITH refs AS (
                SELECT DISTINCT DivisionCode, LTRIM(RTRIM(PaymentReference)) AS ref
                FROM exact.TransactionLines
                WHERE PaymentReference IS NOT NULL AND LTRIM(RTRIM(PaymentReference)) <> ''
                UNION
                SELECT DISTINCT DivisionCode, LTRIM(RTRIM(YourRef))
                FROM exact.TransactionLines
                WHERE YourRef IS NOT NULL AND LTRIM(RTRIM(YourRef)) <> ''
                UNION
                SELECT DISTINCT DivisionCode, LTRIM(RTRIM(CAST(EntryNumber AS NVARCHAR(20))))
                FROM exact.TransactionLines
                WHERE EntryNumber IS NOT NULL
            ),
            totals AS (
                SELECT
                    t.DivisionCode,
                    r.ref,
                    SUM(t.AmountDC) AS TotalAmountDC,
                    COUNT(*) AS LineCount
                FROM exact.TransactionLines t
                INNER JOIN refs r
                    ON r.DivisionCode = t.DivisionCode
                    AND (
                        LTRIM(RTRIM(ISNULL(t.PaymentReference,''))) = r.ref
                        OR LTRIM(RTRIM(ISNULL(t.YourRef,''))) = r.ref
                        OR LTRIM(RTRIM(ISNULL(CAST(t.EntryNumber AS NVARCHAR(20)),''))) = r.ref
                    )
                GROUP BY t.DivisionCode, r.ref
                HAVING ABS(SUM(t.AmountDC)) < :tol
            )
            SELECT DivisionCode, ref, TotalAmountDC, LineCount FROM totals
        """
        params = {"tol": TOLERANCE}
        if args.division is not None:
            net_zero_sql += " WHERE DivisionCode = :division"
            params["division"] = args.division
        net_zero_sql += " ORDER BY DivisionCode, ref"
        rows = db.execute(text(net_zero_sql), params).fetchall()
        net_zero = [(r[0], r[1], r[2], r[3]) for r in rows]

        print("========== Refs where SUM(AmountDC) ~ 0 (debit + credit = paid) ==========")
        if not net_zero:
            print("None found.")
            if args.division:
                print(f"(Filter: DivisionCode = {args.division})")
            return

        for div, ref, total, line_count in net_zero:
            print(f"  DivisionCode={div}  ref={ref!r}  sum(AmountDC)={total}  lines={line_count}")

        if args.show_lines <= 0:
            return

        print("\n========== Sample lines for first", args.show_lines, "net-zero ref(s) ==========")
        for div, ref, _total, _count in net_zero[: args.show_lines]:
            lines_sql = text("""
                SELECT EntryNumber, PaymentReference, YourRef, AmountDC, AccountName, Status, Date
                FROM exact.TransactionLines
                WHERE DivisionCode = :div
                  AND (
                      LTRIM(RTRIM(ISNULL(PaymentReference,''))) = :ref
                      OR LTRIM(RTRIM(ISNULL(YourRef,''))) = :ref
                      OR LTRIM(RTRIM(ISNULL(CAST(EntryNumber AS NVARCHAR(20)),''))) = :ref
                  )
                ORDER BY AmountDC DESC
            """)
            lines = db.execute(lines_sql, {"div": div, "ref": ref}).fetchall()
            print(f"\n  Ref {ref!r} (Division {div}) — {len(lines)} line(s):")
            for l in lines:
                print(f"    AmountDC={l[3]}  AccountName={l[4]}  Status={l[5]}  Entry#={l[0]}  PayRef={l[1]}  YourRef={l[2]}  Date={l[6]}")


if __name__ == "__main__":
    main()
