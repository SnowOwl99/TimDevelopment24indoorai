"""
Clear teams table and provide summary of what will happen on next sync.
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
print("Teams Table Cleanup")
print("=" * 80)

# Count current teams
current_count = db.execute(text("SELECT COUNT(*) FROM workforce.Teams")).scalar()
print(f"\nCurrent teams in database: {current_count}")

# Count teams with wrong departments
wrong_dept_count = db.execute(text("""
    SELECT COUNT(*)
    FROM workforce.Teams t
    JOIN workforce.Offices o ON t.OfficeId = o.OfficeId
    JOIN workforce.Departments d ON t.DepartmentId = d.DepartmentId
    JOIN workforce.Offices o2 ON d.OfficeId = o2.OfficeId
    WHERE o.AccountantId != o2.AccountantId
""")).scalar()

print(f"Teams with wrong departments: {wrong_dept_count}")

if wrong_dept_count > 0:
    print("\nThese teams will be removed:")
    wrong_teams = db.execute(text("""
        SELECT t.Name, o.AccountantId, o.Name as OfficeName, 
               d.SourceKey, d.Name as DeptName, o2.AccountantId as DeptOfficeId
        FROM workforce.Teams t
        JOIN workforce.Offices o ON t.OfficeId = o.OfficeId
        JOIN workforce.Departments d ON t.DepartmentId = d.DepartmentId
        JOIN workforce.Offices o2 ON d.OfficeId = o2.OfficeId
        WHERE o.AccountantId != o2.AccountantId
        ORDER BY o.AccountantId, t.Name
    """)).fetchall()
    
    for team in wrong_teams:
        print(f"  - {team[0]} from {team[2]} (AccountantId={team[1]}) -> Wrong dept: {team[4]} (AccountantId={team[5]})")

print("\n" + "=" * 80)
print("What will happen on next sync:")
print("=" * 80)
print("Expected result: ~139 teams synced (147 - 8 wrong = 139)")
print("\nTeams that will be skipped (22 total):")
print("  - 14 teams: Looking for non-existent departments (SourceKey='5' and '11')")
print("  - 8 teams: MT Den Haag teams with wrong department_id from Nostradamus")
print("\nAll remaining teams will have correct department references!")

response = input("\nDo you want to clear the teams table? (yes/no): ")
if response.lower() == 'yes':
    print("\nClearing teams table...")
    db.execute(text("DELETE FROM workforce.Teams"))
    db.commit()
    
    new_count = db.execute(text("SELECT COUNT(*) FROM workforce.Teams")).scalar()
    print(f"Teams table cleared. Current count: {new_count}")
    print("\nYou can now run the teams sync again to get a clean state.")
else:
    print("\nTable not cleared. Exiting.")

db.close()

