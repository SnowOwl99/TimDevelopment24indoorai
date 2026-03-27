#!/usr/bin/env python3
"""
Report planned vs worked hours for a single venue.
Queries the same App DB tables as the planning-deployment API and shows
totals plus per-day breakdown so you can verify numbers (e.g. "283 hours
for 3 days" = sum of planned hours and how many days have data).

Usage (from repo root or L4b_data_access):
  cd L4_services/L4b_data_access
  # By ID (preferred – exact, no ambiguity):
  python scripts/planning_worked_hours_report.py --office-id 123 [--start YYYY-MM-DD] [--end YYYY-MM-DD]
  # By name (partial match; use when you don't know the ID):
  python scripts/planning_worked_hours_report.py --office "MT Osdorp" [--start ...] [--end ...]

Requires APP_DATABASE_URL in env or .env (same as L4b app).
"""

import argparse
import sys
from datetime import datetime, timedelta
from pathlib import Path

# Allow importing app when run as script
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import text

from app.core.config import settings
from app.db.session import get_app_db_session


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Report planned vs worked hours for a venue from App DB"
    )
    parser.add_argument(
        "--office-id",
        type=int,
        default=None,
        metavar="ID",
        help="Office ID (workforce.Offices.OfficeId). Preferred: exact, no name ambiguity.",
    )
    parser.add_argument(
        "--office",
        default=None,
        metavar="NAME",
        help="Office/venue name (partial match). Use when you don't know the ID.",
    )
    parser.add_argument(
        "--start",
        default=None,
        help="Start date YYYY-MM-DD (default: 7 days ago)",
    )
    parser.add_argument(
        "--end",
        default=None,
        help="End date YYYY-MM-DD (default: today)",
    )
    args = parser.parse_args()

    if not getattr(settings, "app_database_url", None) or not settings.app_database_url.strip():
        print("APP_DATABASE_URL is not set. Use .env or env/dev/data-access.env.", file=sys.stderr)
        sys.exit(1)

    if args.office_id is None and not (args.office or "").strip():
        print("Specify --office-id <id> (preferred) or --office <name>.", file=sys.stderr)
        sys.exit(1)

    today = datetime.now().date()
    start_date = args.start or (today - timedelta(days=7)).isoformat()
    end_date = args.end or today.isoformat()

    try:
        with get_app_db_session() as db:
            if args.office_id is not None:
                # Lookup by ID (exact)
                find_sql = text(
                    "SELECT OfficeId, Name, AccountantId FROM workforce.Offices WHERE OfficeId = :oid"
                )
                row = db.execute(find_sql, {"oid": args.office_id}).fetchone()
                if not row:
                    print(f"No office found with OfficeId={args.office_id}. Check workforce.Offices.", file=sys.stderr)
                    sys.exit(1)
                office_id = row[0]
                resolved_name = row[1] or f"OfficeId {office_id}"
                accountant_id = row[2]
            else:
                # Resolve office name to OfficeId (partial match)
                office_name = (args.office or "").strip()
                find_sql = text(
                    "SELECT OfficeId, Name, AccountantId FROM workforce.Offices WHERE Name LIKE :pattern"
                )
                rows = db.execute(find_sql, {"pattern": f"%{office_name}%"}).fetchall()
                if not rows:
                    print(f"No office found matching '{office_name}'. Check workforce.Offices.", file=sys.stderr)
                    sys.exit(1)
                if len(rows) > 1:
                    print(f"Multiple offices match '{office_name}':", file=sys.stderr)
                    for r in rows:
                        print(f"  OfficeId={r[0]}, Name={r[1]}, AccountantId={r[2]}", file=sys.stderr)
                    print(f"Using first. Prefer --office-id for exact match.", file=sys.stderr)
                office_id = rows[0][0]
                resolved_name = rows[0][1] or office_name
                accountant_id = rows[0][2]

            print("=" * 60)
            print(f"Venue: {resolved_name}")
            print(f"OfficeId: {office_id}  |  AccountantId: {accountant_id}")
            print(f"Date range: {start_date}  →  {end_date}")
            print("=" * 60)

            # --- Totals (same logic as planning-deployment API) ---
            planned_sql = text(
                "SELECT ISNULL(SUM(CAST(p.Hours AS FLOAT)), 0) FROM workforce.Planning p "
                "WHERE p.OfficeId = :office_id AND p.Date >= :period_start AND p.Date <= :period_end"
            )
            planned_total = db.execute(
                planned_sql,
                {"office_id": office_id, "period_start": start_date, "period_end": end_date},
            ).scalar()
            planned_total = float(planned_total) if planned_total is not None else 0.0

            worked_sql = text(
                "SELECT ISNULL(SUM(CAST(h.Hours AS FLOAT)), 0) FROM workforce.Hours h "
                "WHERE h.OfficeId = :office_id AND h.Date >= :period_start AND h.Date <= :period_end"
            )
            worked_total = db.execute(
                worked_sql,
                {"office_id": office_id, "period_start": start_date, "period_end": end_date},
            ).scalar()
            worked_total = float(worked_total) if worked_total is not None else 0.0

            variance = worked_total - planned_total
            efficiency_pct = (worked_total / planned_total * 100.0) if planned_total > 0 else None
            variance_pct = (variance / planned_total * 100.0) if planned_total > 0 else None

            print("\n--- TOTALS (same as Planning & Deployment dashboard) ---")
            print(f"  Total PLANNED hours:  {planned_total:.2f} h")
            print(f"  Total WORKED hours:  {worked_total:.2f} h")
            print(f"  Variance (worked − planned): {variance:+.2f} h")
            if variance_pct is not None:
                print(f"  Variance % (of planned):    {variance_pct:+.1f}%")
            if efficiency_pct is not None:
                print(f"  Efficiency (worked/planned): {efficiency_pct:.1f}%")
            print()

            # --- Record counts (sanity check) ---
            count_planned_sql = text(
                "SELECT COUNT(*), COUNT(DISTINCT p.Date) FROM workforce.Planning p "
                "WHERE p.OfficeId = :office_id AND p.Date >= :period_start AND p.Date <= :period_end"
            )
            cp, days_planned = db.execute(
                count_planned_sql,
                {"office_id": office_id, "period_start": start_date, "period_end": end_date},
            ).fetchone()

            count_worked_sql = text(
                "SELECT COUNT(*), COUNT(DISTINCT h.Date) FROM workforce.Hours h "
                "WHERE h.OfficeId = :office_id AND h.Date >= :period_start AND h.Date <= :period_end"
            )
            cw, days_worked = db.execute(
                count_worked_sql,
                {"office_id": office_id, "period_start": start_date, "period_end": end_date},
            ).fetchone()

            print("--- RECORD COUNTS ---")
            print(f"  Planning: {cp} rows across {days_planned} distinct dates")
            print(f"  Hours:    {cw} rows across {days_worked} distinct dates")
            print()

            # --- Per-day breakdown ---
            daily_planned_sql = text(
                "SELECT p.Date, SUM(CAST(p.Hours AS FLOAT)) AS hours "
                "FROM workforce.Planning p "
                "WHERE p.OfficeId = :office_id AND p.Date >= :period_start AND p.Date <= :period_end "
                "GROUP BY p.Date ORDER BY p.Date"
            )
            daily_planned = db.execute(
                daily_planned_sql,
                {"office_id": office_id, "period_start": start_date, "period_end": end_date},
            ).fetchall()

            daily_worked_sql = text(
                "SELECT h.Date, SUM(CAST(h.Hours AS FLOAT)) AS hours "
                "FROM workforce.Hours h "
                "WHERE h.OfficeId = :office_id AND h.Date >= :period_start AND h.Date <= :period_end "
                "GROUP BY h.Date ORDER BY h.Date"
            )
            daily_worked = db.execute(
                daily_worked_sql,
                {"office_id": office_id, "period_start": start_date, "period_end": end_date},
            ).fetchall()

            print("--- PER-DAY BREAKDOWN (planned) ---")
            if not daily_planned:
                print("  (no planning records in range)")
            else:
                for row in daily_planned:
                    d, h = row[0], float(row[1])
                    print(f"  {d}: {h:.2f} h planned")
                print(f"  → Total planned in range: {sum(float(r[1]) for r in daily_planned):.2f} h over {len(daily_planned)} days")
            print()

            print("--- PER-DAY BREAKDOWN (worked) ---")
            if not daily_worked:
                print("  (no hours records in range)")
            else:
                for row in daily_worked:
                    d, h = row[0], float(row[1])
                    print(f"  {d}: {h:.2f} h worked")
                print(f"  → Total worked in range: {sum(float(r[1]) for r in daily_worked):.2f} h over {len(daily_worked)} days")
            print("=" * 60)

    except Exception as e:
        print(f"Error: {e}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
