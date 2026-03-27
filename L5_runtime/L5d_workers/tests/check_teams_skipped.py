"""
Check teams table and identify which teams were skipped,
and verify if their referenced departments and offices exist.
"""

import sys
from pathlib import Path

# Add worker directory to path
_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.store.database import init_database, get_db_session
from sqlalchemy import text

def main():
    """Check teams and their references."""
    try:
        # Load config
        config = load_config()
        print("Connecting to database...")
        
        # Initialize database
        init_database(config.database_url)
        print("Database connection established\n")
        
        db = get_db_session()
        try:
            # Get all teams with their office and department info
            print("=" * 80)
            print("All Teams in Database:")
            print("=" * 80)
            
            teams_result = db.execute(text("""
                SELECT 
                    t.TeamId,
                    t.Name as TeamName,
                    t.SourceKey as TeamSourceKey,
                    o.AccountantId as OfficeAccountantId,
                    o.Name as OfficeName,
                    d.SourceKey as DeptSourceKey,
                    d.Name as DeptName
                FROM workforce.Teams t
                JOIN workforce.Offices o ON t.OfficeId = o.OfficeId
                LEFT JOIN workforce.Departments d ON t.DepartmentId = d.DepartmentId
                ORDER BY o.AccountantId, d.SourceKey, t.Name
            """))
            
            teams = teams_result.fetchall()
            print(f"Total teams in database: {len(teams)}\n")
            
            # Group by office
            current_office = None
            for team in teams:
                team_id, team_name, team_sourcekey, office_accountant_id, office_name, dept_sourcekey, dept_name = team
                
                if current_office != office_accountant_id:
                    if current_office is not None:
                        print()
                    print(f"\nOffice: {office_name} (AccountantId={office_accountant_id})")
                    print("-" * 80)
                    current_office = office_accountant_id
                
                if dept_sourcekey:
                    print(f"  Team: {team_name} (SourceKey={team_sourcekey}) -> Dept: {dept_name} (SourceKey={dept_sourcekey})")
                else:
                    print(f"  Team: {team_name} (SourceKey={team_sourcekey}) -> Dept: NULL (missing!)")
            
            # Now check what the API would return and compare
            print("\n" + "=" * 80)
            print("Analysis: Checking for potential missing teams")
            print("=" * 80)
            print("\nNote: To identify skipped teams, we need to check the API response.")
            print("Based on the logs, teams were skipped because departments with")
            print("SourceKey='5' and SourceKey='11' don't exist.\n")
            
            # Check if departments with SourceKey='5' and '11' exist
            print("Checking for departments that teams might reference:")
            print("-" * 80)
            
            missing_depts_result = db.execute(text("""
                SELECT d.SourceKey, d.Name, o.AccountantId, o.Name as OfficeName
                FROM workforce.Departments d
                JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
                WHERE d.SourceKey IN ('5', '11')
                ORDER BY d.SourceKey
            """))
            
            missing_depts = missing_depts_result.fetchall()
            if missing_depts:
                print("Found departments with SourceKey='5' or '11':")
                for dept in missing_depts:
                    sourcekey, name, accountant_id, office_name = dept
                    print(f"  SourceKey={sourcekey}: {name} (Office: {office_name}, AccountantId={accountant_id})")
            else:
                print("No departments found with SourceKey='5' or '11'")
                print("This confirms that teams referencing these departments were correctly skipped.")
            
            # Check teams by office and department to see patterns
            print("\n" + "=" * 80)
            print("Teams grouped by Office and Department:")
            print("=" * 80)
            
            teams_by_dept_result = db.execute(text("""
                SELECT 
                    o.AccountantId,
                    o.Name as OfficeName,
                    d.SourceKey as DeptSourceKey,
                    d.Name as DeptName,
                    COUNT(t.TeamId) as TeamCount
                FROM workforce.Teams t
                JOIN workforce.Offices o ON t.OfficeId = o.OfficeId
                LEFT JOIN workforce.Departments d ON t.DepartmentId = d.DepartmentId
                GROUP BY o.AccountantId, o.Name, d.SourceKey, d.Name
                ORDER BY o.AccountantId, d.SourceKey
            """))
            
            teams_by_dept = teams_by_dept_result.fetchall()
            current_office_group = None
            for row in teams_by_dept:
                accountant_id, office_name, dept_sourcekey, dept_name, team_count = row
                
                if current_office_group != accountant_id:
                    if current_office_group is not None:
                        print()
                    print(f"\nOffice: {office_name} (AccountantId={accountant_id})")
                    print("-" * 80)
                    current_office_group = accountant_id
                
                if dept_sourcekey:
                    print(f"  Department {dept_name} (SourceKey={dept_sourcekey}): {team_count} team(s)")
                else:
                    print(f"  Department NULL: {team_count} team(s) (orphaned teams!)")
            
            # Check for data inconsistencies: teams referencing departments from different offices
            print("\n" + "=" * 80)
            print("Checking for data inconsistencies:")
            print("=" * 80)
            
            inconsistent_result = db.execute(text("""
                SELECT 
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
            """))
            
            inconsistent = inconsistent_result.fetchall()
            if inconsistent:
                print(f"Found {len(inconsistent)} teams with departments from different offices:")
                for row in inconsistent:
                    team_name, team_sk, team_office_id, team_office, dept_sk, dept_name, dept_office_id, dept_office = row
                    print(f"  Team '{team_name}' (SourceKey={team_sk})")
                    print(f"    Office: {team_office} (AccountantId={team_office_id})")
                    print(f"    Department: {dept_name} (SourceKey={dept_sk}) from Office: {dept_office} (AccountantId={dept_office_id})")
                    print()
            else:
                print("All teams reference departments from their own office ✓")
            
            # Check which departments exist for offices that had skipped teams
            print("\n" + "=" * 80)
            print("Checking departments for offices that had skipped teams:")
            print("(Based on logs: MT Amersfoort AccountantId=3, MT Arnhem AccountantId=6)")
            print("=" * 80)
            
            dept_check_result = db.execute(text("""
                SELECT 
                    o.AccountantId,
                    o.Name as OfficeName,
                    d.SourceKey,
                    d.Name as DeptName
                FROM workforce.Offices o
                LEFT JOIN workforce.Departments d ON o.OfficeId = d.OfficeId
                WHERE o.AccountantId IN ('3', '6')
                ORDER BY o.AccountantId, d.SourceKey
            """))
            
            dept_check = dept_check_result.fetchall()
            current_office_check = None
            for row in dept_check:
                accountant_id, office_name, dept_sourcekey, dept_name = row
                if current_office_check != accountant_id:
                    if current_office_check is not None:
                        print()
                    print(f"\nOffice: {office_name} (AccountantId={accountant_id})")
                    print("-" * 80)
                    current_office_check = accountant_id
                
                if dept_sourcekey:
                    print(f"  Department SourceKey={dept_sourcekey}: {dept_name}")
                else:
                    print(f"  No departments found")
            
            # Summary
            print("\n" + "=" * 80)
            print("Summary:")
            print("=" * 80)
            print(f"Total teams synced: {len(teams)}")
            print(f"Logs showed 161 teams were processed, but only {len(teams)} were synced")
            print(f"This means {161 - len(teams)} teams were skipped")
            
            # Count teams with missing departments
            teams_with_missing_dept = [t for t in teams if t[5] is None]
            if teams_with_missing_dept:
                print(f"Teams with missing departments: {len(teams_with_missing_dept)}")
                print("(These teams have NULL DepartmentId - they may have been synced before")
                print(" their departments were synced, or their departments don't exist)")
            else:
                print("All synced teams have valid department references ✓")
            
            print("\nSkipped teams were likely:")
            print("  - Teams referencing departments with SourceKey='5' (for office AccountantId=3)")
            print("  - Teams referencing departments with SourceKey='11' (for office AccountantId=6)")
            print("  - These departments don't exist in the database (likely inactive/missing)")
            
        finally:
            db.close()
            
    except Exception as e:
        print(f"Error: {e}")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    main()

