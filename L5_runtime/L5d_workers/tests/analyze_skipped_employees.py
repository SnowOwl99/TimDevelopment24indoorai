"""
Analyze which employees were skipped and why.
"""

import sys
from pathlib import Path

# Add worker directory to path
_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.jobs.workforce.employees import EmployeesSyncJob
from worker.store.database import init_database, get_db_session
from sqlalchemy import text

def main():
    """Analyze skipped employees."""
    try:
        config = load_config()
        init_database(config.database_url)
        
        # Get synced employees
        db = get_db_session()
        try:
            synced_result = db.execute(text("""
                SELECT SourceKey 
                FROM workforce.Employees
                WHERE SourceSystem = 'nostradamus'
            """))
            synced_keys = {row.SourceKey for row in synced_result}
            print(f"Synced employees in database: {len(synced_keys)}")
            print()
        finally:
            db.close()
        
        # Fetch from API
        print("Fetching employees from API...")
        job = EmployeesSyncJob(config.l4b_data_access_url)
        api_records = job.fetch_workforce_data({})
        print(f"API returned: {len(api_records)} records")
        print()
        
        # Find missing employees
        missing = []
        for record in api_records:
            source_key = str(record.get("card_id") or record.get("id") or "")
            if source_key and source_key not in synced_keys:
                missing.append({
                    "source_key": source_key,
                    "office_id": record.get("card_office") or record.get("office_id"),
                    "department_id": record.get("card_department"),
                    "team_id": record.get("card_team") or record.get("team_id"),
                    "function_id": record.get("card_function"),
                    "name": record.get("card_name") or record.get("staff_name") or "N/A",
                })
        
        print(f"Missing employees: {len(missing)}")
        print()
        
        if not missing:
            print("No missing employees found!")
            return
        
        # Analyze why they were skipped
        print("="*80)
        print("ANALYZING WHY EMPLOYEES WERE SKIPPED")
        print("="*80)
        print()
        
        db = get_db_session()
        try:
            missing_office = []
            missing_dept = []
            missing_team = []
            missing_func = []
            missing_multiple = []
            other_issues = []
            
            for emp in missing:
                issues = []
                office_id = emp["office_id"]
                dept_id = emp["department_id"]
                team_id = emp["team_id"]
                func_id = emp["function_id"]
                
                # Check office
                if office_id:
                    office_check = db.execute(text("""
                        SELECT OfficeId FROM workforce.Offices
                        WHERE AccountantId = :office_id
                    """), {"office_id": str(office_id)}).first()
                    if not office_check:
                        issues.append("office")
                else:
                    issues.append("no_office_id")
                
                # Check department (if provided)
                if dept_id:
                    dept_check = db.execute(text("""
                        SELECT DepartmentId FROM workforce.Departments
                        WHERE SourceKey = :dept_id AND SourceSystem = 'nostradamus'
                    """), {"dept_id": str(dept_id)}).first()
                    if not dept_check:
                        issues.append("department")
                
                # Check team (if provided)
                if team_id:
                    team_check = db.execute(text("""
                        SELECT TeamId FROM workforce.Teams
                        WHERE SourceKey = :team_id AND SourceSystem = 'nostradamus'
                    """), {"team_id": str(team_id)}).first()
                    if not team_check:
                        issues.append("team")
                
                # Check function (if provided)
                if func_id:
                    func_check = db.execute(text("""
                        SELECT FunctionId FROM workforce.Functions
                        WHERE SourceKey = :func_id AND SourceSystem = 'nostradamus'
                    """), {"func_id": str(func_id)}).first()
                    if not func_check:
                        issues.append("function")
                
                # Categorize
                emp["issues"] = issues
                if "office" in issues or "no_office_id" in issues:
                    missing_office.append(emp)
                elif "department" in issues:
                    missing_dept.append(emp)
                elif "team" in issues:
                    missing_team.append(emp)
                elif "function" in issues:
                    missing_func.append(emp)
                elif len(issues) > 1:
                    missing_multiple.append(emp)
                else:
                    other_issues.append(emp)
            
            # Print summary
            print(f"Employees with missing office: {len(missing_office)}")
            if missing_office:
                print("  Examples:")
                for emp in missing_office[:10]:
                    print(f"    SourceKey: {emp['source_key']}, Office: {emp['office_id']}, Name: {emp['name']}, Issues: {', '.join(emp['issues'])}")
                if len(missing_office) > 10:
                    print(f"    ... and {len(missing_office) - 10} more")
            print()
            
            print(f"Employees with missing department: {len(missing_dept)}")
            if missing_dept:
                print("  Examples:")
                for emp in missing_dept[:10]:
                    print(f"    SourceKey: {emp['source_key']}, Dept: {emp['department_id']}, Name: {emp['name']}, Issues: {', '.join(emp['issues'])}")
                if len(missing_dept) > 10:
                    print(f"    ... and {len(missing_dept) - 10} more")
            print()
            
            print(f"Employees with missing team: {len(missing_team)}")
            if missing_team:
                print("  Examples:")
                for emp in missing_team[:10]:
                    print(f"    SourceKey: {emp['source_key']}, Team: {emp['team_id']}, Name: {emp['name']}, Issues: {', '.join(emp['issues'])}")
                if len(missing_team) > 10:
                    print(f"    ... and {len(missing_team) - 10} more")
            print()
            
            print(f"Employees with missing function: {len(missing_func)}")
            if missing_func:
                print("  Examples:")
                for emp in missing_func[:10]:
                    print(f"    SourceKey: {emp['source_key']}, Function: {emp['function_id']}, Name: {emp['name']}, Issues: {', '.join(emp['issues'])}")
                if len(missing_func) > 10:
                    print(f"    ... and {len(missing_func) - 10} more")
            print()
            
            print(f"Employees with multiple missing dependencies: {len(missing_multiple)}")
            if missing_multiple:
                print("  Examples:")
                for emp in missing_multiple[:10]:
                    print(f"    SourceKey: {emp['source_key']}, Name: {emp['name']}, Issues: {', '.join(emp['issues'])}")
                if len(missing_multiple) > 10:
                    print(f"    ... and {len(missing_multiple) - 10} more")
            print()
            
            print(f"Employees with other issues: {len(other_issues)}")
            if other_issues:
                print("  Examples:")
                for emp in other_issues[:10]:
                    print(f"    SourceKey: {emp['source_key']}, Name: {emp['name']}, Issues: {', '.join(emp['issues'])}")
                if len(other_issues) > 10:
                    print(f"    ... and {len(other_issues) - 10} more")
            print()
            
            print("="*80)
            print("SUMMARY")
            print("="*80)
            print()
            print(f"Total missing employees: {len(missing)}")
            print(f"  - Missing office: {len(missing_office)}")
            print(f"  - Missing department: {len(missing_dept)}")
            print(f"  - Missing team: {len(missing_team)}")
            print(f"  - Missing function: {len(missing_func)}")
            print(f"  - Multiple missing: {len(missing_multiple)}")
            print(f"  - Other issues: {len(other_issues)}")
            print()
            print("RECOMMENDATION:")
            print("  1. Re-run workforce.sync.offices to ensure all offices are synced")
            print("  2. Re-run workforce.sync.departments to ensure all departments are synced")
            print("  3. Re-run workforce.sync.teams to ensure all teams are synced")
            print("  4. Re-run workforce.sync.functions to ensure all functions are synced")
            print("  5. Then re-run workforce.sync.employees to sync the missing employees")
            print()
            
        finally:
            db.close()
            
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

