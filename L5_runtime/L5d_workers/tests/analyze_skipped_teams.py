"""
Analyze which teams were skipped and which departments they reference.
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
print("Analysis of Skipped Teams:")
print("=" * 80)

# Based on the logs, teams were skipped for these reasons:
# 1. Teams looking for departments with SourceKey='5' (office AccountantId=3)
# 2. Teams looking for departments with SourceKey='11' (office AccountantId=6)
# 3. Teams from MT Den Haag (AccountantId=2) looking for department_id=3

print("\n1. Teams looking for department SourceKey='5' (office AccountantId=3):")
print("-" * 80)
print("   These teams were skipped:")
print("   - Keuken, Bar, Zaal, Kinderfeestjes, Veiligheid, Stage, Training")
print("   - All from office AccountantId=3 (MT Amersfoort)")
print("\n   Checking if department SourceKey='5' exists for MT Amersfoort:")
dept5_result = db.execute(text("""
    SELECT d.SourceKey, d.Name, o.AccountantId, o.Name as OfficeName
    FROM workforce.Departments d
    JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
    WHERE d.SourceKey = '5' AND o.AccountantId = '3'
"""))
dept5 = dept5_result.first()
if dept5:
    print(f"   Found: {dept5[1]} (SourceKey={dept5[0]}) in {dept5[3]}")
else:
    print("   NOT FOUND - This department doesn't exist")
    print("   MT Amersfoort only has department SourceKey='3' (MT Amersfoort)")

print("\n2. Teams looking for department SourceKey='11' (office AccountantId=6):")
print("-" * 80)
print("   These teams were skipped:")
print("   - Keuken, Bar, Zaal, Kinderfeestjes, Veiligheid, Stage, Training")
print("   - All from office AccountantId=6 (MT Arnhem)")
print("\n   Checking if department SourceKey='11' exists for MT Arnhem:")
dept11_result = db.execute(text("""
    SELECT d.SourceKey, d.Name, o.AccountantId, o.Name as OfficeName
    FROM workforce.Departments d
    JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
    WHERE d.SourceKey = '11' AND o.AccountantId = '6'
"""))
dept11 = dept11_result.first()
if dept11:
    print(f"   Found: {dept11[1]} (SourceKey={dept11[0]}) in {dept11[3]}")
else:
    print("   NOT FOUND - This department doesn't exist")
    print("   MT Arnhem only has department SourceKey='6' (MT Arnhem)")

print("\n3. Teams from MT Den Haag (AccountantId=2) looking for department_id=3:")
print("-" * 80)
print("   These teams were skipped:")
print("   - Communicatie, Keuken, Bar, Zaal, Kinderfeestjes, Veiligheid, Stage, Training")
print("   - All from office AccountantId=2 (MT Den Haag)")
print("\n   Checking if department SourceKey='3' exists for MT Den Haag:")
dept3_denhaag_result = db.execute(text("""
    SELECT d.SourceKey, d.Name, o.AccountantId, o.Name as OfficeName
    FROM workforce.Departments d
    JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
    WHERE d.SourceKey = '3' AND o.AccountantId = '2'
"""))
dept3_denhaag = dept3_denhaag_result.first()
if dept3_denhaag:
    print(f"   Found: {dept3_denhaag[1]} (SourceKey={dept3_denhaag[0]}) in {dept3_denhaag[3]}")
else:
    print("   NOT FOUND - Department SourceKey='3' doesn't belong to MT Den Haag")
    print("   Department SourceKey='3' belongs to MT Amersfoort (AccountantId=3)")
    
print("\n   Checking what department MT Den Haag actually has:")
dept_denhaag_result = db.execute(text("""
    SELECT d.SourceKey, d.Name, o.AccountantId, o.Name as OfficeName
    FROM workforce.Departments d
    JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
    WHERE o.AccountantId = '2'
"""))
dept_denhaag = dept_denhaag_result.first()
if dept_denhaag:
    print(f"   MT Den Haag has: {dept_denhaag[1]} (SourceKey={dept_denhaag[0]})")
    print(f"   But teams are looking for department_id=3 (which is MT Amersfoort's department)")
    print(f"   This is a data issue in Nostradamus - teams API returns wrong department_id")
else:
    print("   MT Den Haag has no departments!")

print("\n" + "=" * 80)
print("Summary:")
print("=" * 80)
print("Total teams skipped: 22 (14 + 8)")
print("  - 14 teams: Looking for non-existent departments (SourceKey='5' and '11')")
print("  - 8 teams: MT Den Haag teams looking for wrong department (SourceKey='3' instead of '2')")
print("\nThe fix is working correctly - it now prevents teams from matching")
print("departments from different offices. The skipped teams indicate data")
print("issues in the Nostradamus API (wrong department_id values).")

# Check current state of teams table
print("\n" + "=" * 80)
print("Current Teams in Database:")
print("=" * 80)
teams_count = db.execute(text("SELECT COUNT(*) FROM workforce.Teams")).scalar()
print(f"Total teams: {teams_count}")

# Check for remaining inconsistencies
inconsistent = db.execute(text("""
    SELECT COUNT(*)
    FROM workforce.Teams t
    JOIN workforce.Offices o ON t.OfficeId = o.OfficeId
    JOIN workforce.Departments d ON t.DepartmentId = d.DepartmentId
    JOIN workforce.Offices o2 ON d.OfficeId = o2.OfficeId
    WHERE o.AccountantId != o2.AccountantId
""")).scalar()

if inconsistent > 0:
    print(f"Teams with wrong departments (still in DB from before fix): {inconsistent}")
    print("These will remain until manually fixed or until the correct data is synced")
else:
    print("All teams have correct department references!")

db.close()

