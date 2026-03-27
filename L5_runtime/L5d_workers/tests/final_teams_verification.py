"""
Final verification of teams sync after fixing department SourceKeys.
"""

import sys
from pathlib import Path

_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.store.database import init_database, get_db_session
from sqlalchemy import text

config = load_config()
init_database(config.database_url)
db = get_db_session()

print("=" * 80)
print("FINAL TEAMS SYNC VERIFICATION")
print("=" * 80)

# Total teams
total = db.execute(text("SELECT COUNT(*) FROM workforce.Teams")).scalar()
print(f"\nTotal teams in database: {total}")

# Check the 3 previously problematic offices
print("\n" + "=" * 80)
print("PREVIOUSLY PROBLEMATIC OFFICES:")
print("=" * 80)

for office_name, accountant_id in [
    ("MT Den Haag", "2"),
    ("MT Amersfoort", "3"),
    ("MT Arnhem", "6")
]:
    teams = db.execute(text("""
        SELECT 
            COUNT(*) as TeamCount,
            d.SourceKey as DeptSourceKey,
            d.Name as DeptName
        FROM workforce.Teams t
        JOIN workforce.Offices o ON t.OfficeId = o.OfficeId
        JOIN workforce.Departments d ON t.DepartmentId = d.DepartmentId
        WHERE o.AccountantId = :accountant_id
        GROUP BY d.SourceKey, d.Name
    """), {"accountant_id": accountant_id}).fetchall()
    
    print(f"\n{office_name} (AccountantId={accountant_id}):")
    if teams:
        for team in teams:
            print(f"  {team[2]} (SourceKey={team[1]}): {team[0]} team(s)")
    else:
        print("  No teams found!")

# Check for mismatches
print("\n" + "=" * 80)
print("CROSS-OFFICE MISMATCH CHECK:")
print("=" * 80)

mismatches = db.execute(text("""
    SELECT COUNT(*)
    FROM workforce.Teams t
    JOIN workforce.Offices o ON t.OfficeId = o.OfficeId
    JOIN workforce.Departments d ON t.DepartmentId = d.DepartmentId
    JOIN workforce.Offices o2 ON d.OfficeId = o2.OfficeId
    WHERE o.AccountantId != o2.AccountantId
""")).scalar()

if mismatches == 0:
    print("[OK] No cross-office mismatches found!")
    print("     All teams reference departments from their own office.")
else:
    print(f"[X] Found {mismatches} teams with cross-office mismatches!")

# Summary by office
print("\n" + "=" * 80)
print("TEAMS BY OFFICE:")
print("=" * 80)

teams_by_office = db.execute(text("""
    SELECT 
        o.AccountantId,
        o.Name as OfficeName,
        COUNT(t.TeamId) as TeamCount
    FROM workforce.Offices o
    LEFT JOIN workforce.Teams t ON o.OfficeId = t.OfficeId
    GROUP BY o.AccountantId, o.Name
    ORDER BY o.AccountantId
""")).fetchall()

for row in teams_by_office:
    accountant_id, office_name, team_count = row
    print(f"  {office_name} (AccountantId={accountant_id}): {team_count} team(s)")

# Final summary
print("\n" + "=" * 80)
print("FINAL SUMMARY:")
print("=" * 80)
print(f"Total teams: {total}")
print(f"Total offices: {len(teams_by_office)}")
print(f"Offices with teams: {len([r for r in teams_by_office if r[2] > 0])}")
print(f"Offices without teams: {len([r for r in teams_by_office if r[2] == 0])}")
print(f"Cross-office mismatches: {mismatches}")

if total == 161 and mismatches == 0:
    print("\n[OK] PERFECT! All 161 teams are correctly synced and matched!")
else:
    print(f"\n[!] Expected 161 teams, found {total}. Mismatches: {mismatches}")

db.close()

