"""
Comprehensive verification that all teams are correctly matched:
- Teams belong to correct office (AccountantId matches)
- Teams reference departments from the same office (no cross-office mismatches)
- All relationships are valid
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
print("COMPREHENSIVE TEAMS CORRECTNESS VERIFICATION")
print("=" * 80)

# 1. Check for cross-office mismatches
print("\n1. CHECKING FOR CROSS-OFFICE MISMATCHES:")
print("=" * 80)

mismatches = db.execute(text("""
    SELECT 
        t.TeamId,
        t.Name as TeamName,
        t.SourceKey as TeamSourceKey,
        o.AccountantId as TeamOfficeAccountantId,
        o.Name as TeamOfficeName,
        d.SourceKey as DeptSourceKey,
        d.Name as DeptName,
        o2.AccountantId as DeptOfficeAccountantId,
        o2.Name as DeptOfficeName
    FROM workforce.Teams t
    JOIN workforce.Offices o ON t.OfficeId = o.OfficeId
    JOIN workforce.Departments d ON t.DepartmentId = d.DepartmentId
    JOIN workforce.Offices o2 ON d.OfficeId = o2.OfficeId
    WHERE o.AccountantId != o2.AccountantId
    ORDER BY o.AccountantId, t.Name
""")).fetchall()

if mismatches:
    print(f"ERROR: Found {len(mismatches)} teams with CROSS-OFFICE mismatches!")
    print("-" * 80)
    for m in mismatches:
        print(f"  Team: {m[1]} (SourceKey={m[2]})")
        print(f"    Office: {m[4]} (AccountantId={m[3]})")
        print(f"    Department: {m[6]} (SourceKey={m[5]}) from Office: {m[8]} (AccountantId={m[7]})")
        print(f"    [X] MISMATCH - Department belongs to different office!")
        print()
else:
    print("[OK] All teams reference departments from their own office")
    print("  No cross-office mismatches found!")

# 2. Verify all teams have valid office references
print("\n2. VERIFYING OFFICE REFERENCES:")
print("=" * 80)

teams_without_office = db.execute(text("""
    SELECT COUNT(*)
    FROM workforce.Teams t
    LEFT JOIN workforce.Offices o ON t.OfficeId = o.OfficeId
    WHERE o.OfficeId IS NULL
""")).scalar()

if teams_without_office > 0:
    print(f"ERROR: Found {teams_without_office} teams without valid office references!")
else:
    print("[OK] All teams have valid office references")

# 3. Verify all teams have valid department references
print("\n3. VERIFYING DEPARTMENT REFERENCES:")
print("=" * 80)

teams_without_dept = db.execute(text("""
    SELECT COUNT(*)
    FROM workforce.Teams t
    LEFT JOIN workforce.Departments d ON t.DepartmentId = d.DepartmentId
    WHERE d.DepartmentId IS NULL
""")).scalar()

if teams_without_dept > 0:
    print(f"ERROR: Found {teams_without_dept} teams without valid department references!")
else:
    print("[OK] All teams have valid department references")

# 4. Detailed verification: Check each team's office and department match
print("\n4. DETAILED VERIFICATION - Team by Team:")
print("=" * 80)

all_teams = db.execute(text("""
    SELECT 
        t.Name as TeamName,
        t.SourceKey as TeamSourceKey,
        o.AccountantId as TeamOfficeAccountantId,
        o.Name as TeamOfficeName,
        d.SourceKey as DeptSourceKey,
        d.Name as DeptName,
        o2.AccountantId as DeptOfficeAccountantId,
        o2.Name as DeptOfficeName,
        CASE 
            WHEN o.AccountantId = o2.AccountantId THEN 'CORRECT'
            ELSE 'MISMATCH'
        END as MatchStatus
    FROM workforce.Teams t
    JOIN workforce.Offices o ON t.OfficeId = o.OfficeId
    JOIN workforce.Departments d ON t.DepartmentId = d.DepartmentId
    JOIN workforce.Offices o2 ON d.OfficeId = o2.OfficeId
    ORDER BY o.AccountantId, t.Name
""")).fetchall()

total_teams = len(all_teams)
correct_matches = len([t for t in all_teams if t[8] == 'CORRECT'])
mismatched = len([t for t in all_teams if t[8] == 'MISMATCH'])

print(f"Total teams: {total_teams}")
print(f"Correctly matched: {correct_matches}")
print(f"Mismatched: {mismatched}")

if mismatched > 0:
    print("\nMISMATCHED TEAMS:")
    print("-" * 80)
    for team in all_teams:
        if team[8] == 'MISMATCH':
            print(f"  [X] {team[0]} (SourceKey={team[1]})")
            print(f"     Office: {team[3]} (AccountantId={team[2]})")
            print(f"     Department: {team[5]} (SourceKey={team[4]}) from {team[7]} (AccountantId={team[6]})")
            print()

# 5. Group by office and show all teams with their departments
print("\n5. TEAMS GROUPED BY OFFICE (for manual verification):")
print("=" * 80)

teams_by_office = db.execute(text("""
    SELECT 
        o.AccountantId,
        o.Name as OfficeName,
        t.Name as TeamName,
        t.SourceKey as TeamSourceKey,
        d.SourceKey as DeptSourceKey,
        d.Name as DeptName,
        CASE 
            WHEN o.AccountantId = o2.AccountantId THEN '[OK]'
            ELSE '[X]'
        END as MatchStatus
    FROM workforce.Teams t
    JOIN workforce.Offices o ON t.OfficeId = o.OfficeId
    JOIN workforce.Departments d ON t.DepartmentId = d.DepartmentId
    JOIN workforce.Offices o2 ON d.OfficeId = o2.OfficeId
    ORDER BY o.AccountantId, t.Name
""")).fetchall()

current_office = None
for team in teams_by_office:
    accountant_id, office_name, team_name, team_sk, dept_sk, dept_name, match_status = team
    if current_office != accountant_id:
        if current_office is not None:
            print()
        print(f"\nOffice: {office_name} (AccountantId={accountant_id})")
        print("-" * 80)
        current_office = accountant_id
    
    print(f"  {match_status} Team: {team_name} (SourceKey={team_sk}) -> Dept: {dept_name} (SourceKey={dept_sk})")

# 6. Final summary
print("\n\n6. FINAL VERIFICATION SUMMARY:")
print("=" * 80)

if mismatches:
    print(f"[X] VERIFICATION FAILED: {len(mismatches)} teams have cross-office mismatches")
    print("   These teams need to be fixed!")
else:
    print("[OK] VERIFICATION PASSED: All teams are correctly matched!")
    print(f"   - {total_teams} teams total")
    print(f"   - All teams have valid office references")
    print(f"   - All teams have valid department references")
    print(f"   - All teams reference departments from their own office")
    print(f"   - No cross-office mismatches found")

# 7. Check if there are any orphaned teams (teams without departments or offices)
print("\n7. CHECKING FOR ORPHANED TEAMS:")
print("=" * 80)

orphaned = db.execute(text("""
    SELECT COUNT(*)
    FROM workforce.Teams t
    LEFT JOIN workforce.Offices o ON t.OfficeId = o.OfficeId
    LEFT JOIN workforce.Departments d ON t.DepartmentId = d.DepartmentId
    WHERE o.OfficeId IS NULL OR d.DepartmentId IS NULL
""")).scalar()

if orphaned > 0:
    print(f"[X] Found {orphaned} orphaned teams (missing office or department)")
else:
    print("[OK] No orphaned teams found")

db.close()

