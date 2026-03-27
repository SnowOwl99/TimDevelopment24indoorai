"""
Comprehensive analysis of teams sync:
- Which teams were skipped and why
- Which departments exist and which don't
- Which teams are successfully synced under existing departments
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
print("COMPREHENSIVE TEAMS SYNC ANALYSIS")
print("=" * 80)

# 1. Get all synced teams with their departments
print("\n1. SUCCESSFULLY SYNCED TEAMS:")
print("=" * 80)

teams_result = db.execute(text("""
    SELECT 
        o.AccountantId,
        o.Name as OfficeName,
        d.SourceKey as DeptSourceKey,
        d.Name as DeptName,
        COUNT(t.TeamId) as TeamCount,
        STRING_AGG(t.Name, ', ') as TeamNames
    FROM workforce.Teams t
    JOIN workforce.Offices o ON t.OfficeId = o.OfficeId
    JOIN workforce.Departments d ON t.DepartmentId = d.DepartmentId
    GROUP BY o.AccountantId, o.Name, d.SourceKey, d.Name
    ORDER BY o.AccountantId, d.SourceKey
"""))

teams = teams_result.fetchall()
total_synced = sum(t[4] for t in teams)
print(f"Total teams synced: {total_synced}\n")

current_office = None
for row in teams:
    accountant_id, office_name, dept_sourcekey, dept_name, team_count, team_names = row
    if current_office != accountant_id:
        if current_office is not None:
            print()
        print(f"Office: {office_name} (AccountantId={accountant_id})")
        print("-" * 80)
        current_office = accountant_id
    
    print(f"  Department: {dept_name} (SourceKey={dept_sourcekey})")
    print(f"    Teams ({team_count}): {team_names}")

# 2. Analyze skipped teams based on logs
print("\n\n2. SKIPPED TEAMS ANALYSIS:")
print("=" * 80)

# Teams looking for department SourceKey='5' (office AccountantId=3)
print("\n2a. Teams looking for NON-EXISTENT department SourceKey='5' (MT Amersfoort, AccountantId=3):")
print("-" * 80)
dept5_check = db.execute(text("""
    SELECT d.SourceKey, d.Name, o.AccountantId, o.Name as OfficeName
    FROM workforce.Departments d
    JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
    WHERE d.SourceKey = '5' AND o.AccountantId = '3'
""")).first()

if dept5_check:
    print(f"  Department EXISTS: {dept5_check[1]} (SourceKey={dept5_check[0]})")
else:
    print("  Department DOES NOT EXIST")
    # Check what departments MT Amersfoort actually has
    mt_amersfoort_depts = db.execute(text("""
        SELECT d.SourceKey, d.Name
        FROM workforce.Departments d
        JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
        WHERE o.AccountantId = '3'
        ORDER BY d.SourceKey
    """)).fetchall()
    print(f"  MT Amersfoort (AccountantId=3) actually has:")
    for dept in mt_amersfoort_depts:
        print(f"    - {dept[1]} (SourceKey={dept[0]})")

print("\n  Skipped teams (7 total):")
print("    - Keuken, Bar, Zaal, Kinderfeestjes, Veiligheid, Stage, Training")
print("    - All from office AccountantId=3 (MT Amersfoort)")
print("    - Looking for: department_id=5 (SourceKey='5')")

# Teams looking for department SourceKey='11' (office AccountantId=6)
print("\n2b. Teams looking for NON-EXISTENT department SourceKey='11' (MT Arnhem, AccountantId=6):")
print("-" * 80)
dept11_check = db.execute(text("""
    SELECT d.SourceKey, d.Name, o.AccountantId, o.Name as OfficeName
    FROM workforce.Departments d
    JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
    WHERE d.SourceKey = '11' AND o.AccountantId = '6'
""")).first()

if dept11_check:
    print(f"  Department EXISTS: {dept11_check[1]} (SourceKey={dept11_check[0]})")
else:
    print("  Department DOES NOT EXIST")
    # Check what departments MT Arnhem actually has
    mt_arnhem_depts = db.execute(text("""
        SELECT d.SourceKey, d.Name
        FROM workforce.Departments d
        JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
        WHERE o.AccountantId = '6'
        ORDER BY d.SourceKey
    """)).fetchall()
    print(f"  MT Arnhem (AccountantId=6) actually has:")
    for dept in mt_arnhem_depts:
        print(f"    - {dept[1]} (SourceKey={dept[0]})")

print("\n  Skipped teams (7 total):")
print("    - Keuken, Bar, Zaal, Kinderfeestjes, Veiligheid, Stage, Training")
print("    - All from office AccountantId=6 (MT Arnhem)")
print("    - Looking for: department_id=11 (SourceKey='11')")

# Teams from MT Den Haag looking for wrong department
print("\n2c. Teams from MT Den Haag (AccountantId=2) looking for WRONG department:")
print("-" * 80)
print("  These teams are looking for: department_id=3 (SourceKey='3')")
print("  But department SourceKey='3' belongs to MT Amersfoort (AccountantId=3), not MT Den Haag")

# Check what MT Den Haag actually has
mt_denhaag_depts = db.execute(text("""
    SELECT d.SourceKey, d.Name
    FROM workforce.Departments d
    JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
    WHERE o.AccountantId = '2'
    ORDER BY d.SourceKey
""")).fetchall()

print(f"\n  MT Den Haag (AccountantId=2) actually has:")
for dept in mt_denhaag_depts:
    print(f"    - {dept[1]} (SourceKey={dept[0]})")

# Check where department SourceKey='3' actually belongs
dept3_location = db.execute(text("""
    SELECT d.SourceKey, d.Name, o.AccountantId, o.Name as OfficeName
    FROM workforce.Departments d
    JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
    WHERE d.SourceKey = '3'
""")).first()

if dept3_location:
    print(f"\n  Department SourceKey='3' ({dept3_location[1]}) belongs to:")
    print(f"    - {dept3_location[3]} (AccountantId={dept3_location[2]})")

print("\n  Skipped teams (8 total):")
print("    - Communicatie, Keuken, Bar, Zaal, Kinderfeestjes, Veiligheid, Stage, Training")
print("    - All from office AccountantId=2 (MT Den Haag)")
print("    - Looking for: department_id=3 (SourceKey='3') - WRONG OFFICE!")

# 3. Summary of all departments
print("\n\n3. ALL DEPARTMENTS IN DATABASE:")
print("=" * 80)

all_depts = db.execute(text("""
    SELECT 
        o.AccountantId,
        o.Name as OfficeName,
        d.SourceKey,
        d.Name as DeptName,
        COUNT(t.TeamId) as TeamCount
    FROM workforce.Departments d
    JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
    LEFT JOIN workforce.Teams t ON d.DepartmentId = t.DepartmentId
    GROUP BY o.AccountantId, o.Name, d.SourceKey, d.Name
    ORDER BY o.AccountantId, d.SourceKey
""")).fetchall()

current_office_dept = None
for row in all_depts:
    accountant_id, office_name, dept_sourcekey, dept_name, team_count = row
    if current_office_dept != accountant_id:
        if current_office_dept is not None:
            print()
        print(f"Office: {office_name} (AccountantId={accountant_id})")
        print("-" * 80)
        current_office_dept = accountant_id
    
    print(f"  Department: {dept_name} (SourceKey={dept_sourcekey}) - {team_count} team(s)")

# 4. Summary
print("\n\n4. SUMMARY:")
print("=" * 80)
print(f"Total teams synced: {total_synced}")
print(f"Total teams skipped: 22")
print("  - 14 teams: Looking for non-existent departments (SourceKey='5' and '11')")
print("  - 8 teams: MT Den Haag teams with wrong department_id from Nostradamus")
print(f"\nTotal departments in database: {len(all_depts)}")
print(f"Departments with teams: {len([d for d in all_depts if d[4] > 0])}")
print(f"Departments without teams: {len([d for d in all_depts if d[4] == 0])}")

db.close()

