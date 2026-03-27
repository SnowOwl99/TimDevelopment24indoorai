"""
Find which employees were skipped and why.
"""

import sys
import httpx
from pathlib import Path

# Add worker directory to path
_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.store.database import init_database, get_db_session
from sqlalchemy import text

def main():
    """Find skipped employees."""
    try:
        config = load_config()
        init_database(config.database_url)
        
        db = get_db_session()
        try:
            # Get all synced source keys
            synced_result = db.execute(text("""
                SELECT SourceKey 
                FROM workforce.Employees
                WHERE SourceSystem = 'nostradamus'
            """))
            synced_keys = {row.SourceKey for row in synced_result}
            print(f"Synced employees: {len(synced_keys)}")
            print()
            
            # Fetch from API using job's fetch method
            print("Fetching from API...")
            from worker.jobs.workforce.employees import EmployeesSyncJob
            job = EmployeesSyncJob(config.l4b_data_access_url)
            api_data = job.fetch_workforce_data({})
            
            if isinstance(api_data, dict) and "data" in api_data:
                api_records = api_data["data"]
            elif isinstance(api_data, list):
                api_records = api_data
            else:
                api_records = []
            
            print(f"API records: {len(api_records)}")
            print()
            
            # Find missing
            missing = []
            for record in api_records:
                source_key = str(record.get("card_id") or record.get("id") or "")
                if source_key and source_key not in synced_keys:
                    missing.append({
                        "source_key": source_key,
                        "office_id": record.get("card_office") or record.get("office_id"),
                        "department_id": record.get("card_department"),
                        "team_id": record.get("card_team"),
                        "function_id": record.get("card_function"),
                        "name": record.get("card_name") or record.get("staff_name"),
                    })
            
            print(f"Missing employees: {len(missing)}")
            print()
            
            if missing:
                print("="*80)
                print("MISSING EMPLOYEES ANALYSIS")
                print("="*80)
                print()
                
                # Check office existence
                office_issues = []
                dept_issues = []
                team_issues = []
                func_issues = []
                
                for emp in missing[:20]:  # Check first 20
                    office_id = emp["office_id"]
                    dept_id = emp["department_id"]
                    team_id = emp["team_id"]
                    func_id = emp["function_id"]
                    
                    # Check office
                    if office_id:
                        office_check = db.execute(text("""
                            SELECT OfficeId FROM workforce.Offices
                            WHERE AccountantId = :office_id
                        """), {"office_id": office_id}).first()
                        if not office_check:
                            office_issues.append(emp)
                    
                    # Check department
                    if dept_id:
                        dept_check = db.execute(text("""
                            SELECT DepartmentId FROM workforce.Departments
                            WHERE SourceKey = :dept_id AND SourceSystem = 'nostradamus'
                        """), {"dept_id": str(dept_id)}).first()
                        if not dept_check:
                            dept_issues.append(emp)
                    
                    # Check team
                    if team_id:
                        team_check = db.execute(text("""
                            SELECT TeamId FROM workforce.Teams
                            WHERE SourceKey = :team_id AND SourceSystem = 'nostradamus'
                        """), {"team_id": str(team_id)}).first()
                        if not team_check:
                            team_issues.append(emp)
                    
                    # Check function
                    if func_id:
                        func_check = db.execute(text("""
                            SELECT FunctionId FROM workforce.Functions
                            WHERE SourceKey = :func_id AND SourceSystem = 'nostradamus'
                        """), {"func_id": str(func_id)}).first()
                        if not func_check:
                            func_issues.append(emp)
                
                print(f"Employees with missing office: {len(office_issues)}")
                if office_issues:
                    print("  Examples:")
                    for emp in office_issues[:5]:
                        print(f"    SourceKey: {emp['source_key']}, Office: {emp['office_id']}, Name: {emp['name']}")
                print()
                
                print(f"Employees with missing department: {len(dept_issues)}")
                if dept_issues:
                    print("  Examples:")
                    for emp in dept_issues[:5]:
                        print(f"    SourceKey: {emp['source_key']}, Dept: {emp['department_id']}, Name: {emp['name']}")
                print()
                
                print(f"Employees with missing team: {len(team_issues)}")
                if team_issues:
                    print("  Examples:")
                    for emp in team_issues[:5]:
                        print(f"    SourceKey: {emp['source_key']}, Team: {emp['team_id']}, Name: {emp['name']}")
                print()
                
                print(f"Employees with missing function: {len(func_issues)}")
                if func_issues:
                    print("  Examples:")
                    for emp in func_issues[:5]:
                        print(f"    SourceKey: {emp['source_key']}, Function: {emp['function_id']}, Name: {emp['name']}")
                print()
                
                print("="*80)
                print("SUMMARY")
                print("="*80)
                print()
                print(f"Total missing: {len(missing)}")
                print(f"Likely causes:")
                print(f"  - Missing office: {len(office_issues)}")
                print(f"  - Missing department: {len(dept_issues)}")
                print(f"  - Missing team: {len(team_issues)}")
                print(f"  - Missing function: {len(func_issues)}")
                print()
                print("Solution: Re-run the dependency syncs (offices, departments, teams, functions)")
                print("  before running the employee sync again.")
            
        finally:
            db.close()
            
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

