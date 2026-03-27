"""
Check source key format differences between API and database.
"""

import sys
from pathlib import Path

_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.jobs.workforce.employees import EmployeesSyncJob
from worker.store.database import init_database, get_db_session
from sqlalchemy import text

def main():
    config = load_config()
    init_database(config.database_url)
    
    # Get synced employees with their source keys
    db = get_db_session()
    try:
        synced_result = db.execute(text("""
            SELECT SourceKey, AccountantNumber
            FROM workforce.Employees
            WHERE SourceSystem = 'nostradamus'
            ORDER BY SourceKey
        """))
        synced_data = {row.SourceKey: row.AccountantNumber for row in synced_result}
        print(f"Synced employees in database: {len(synced_data)}")
        print(f"Sample source keys from DB: {list(synced_data.keys())[:10]}")
        print()
    finally:
        db.close()
    
    # Fetch from API and check source keys
    print("Fetching employees from API...")
    job = EmployeesSyncJob(config.l4b_data_access_url)
    api_records = job.fetch_workforce_data({})
    print(f"API returned: {len(api_records)} records")
    print()
    
    # Transform a few records to see what source_key is generated
    print("Checking source key generation...")
    api_source_keys = set()
    missing_in_db = []
    
    for i, record in enumerate(api_records[:20]):  # Check first 20
        transformed = job.transform_record(record)
        if transformed:
            source_key = transformed.get("source_key")
            if source_key:
                api_source_keys.add(str(source_key))
                if str(source_key) not in synced_data:
                    missing_in_db.append({
                        "source_key": source_key,
                        "card_id": record.get("card_id"),
                        "id": record.get("id"),
                        "name": record.get("card_name") or record.get("staff_name"),
                    })
    
    print(f"Sample source keys from API (first 20): {list(api_source_keys)[:10]}")
    print()
    
    if missing_in_db:
        print(f"Found {len(missing_in_db)} missing in first 20 records:")
        for emp in missing_in_db:
            print(f"  SourceKey: {emp['source_key']}, card_id: {emp['card_id']}, id: {emp['id']}, Name: {emp['name']}")
        print()
    
    # Now check all records
    print("Checking all records...")
    all_api_keys = set()
    all_missing = []
    
    for record in api_records:
        source_key = str(record.get("card_id") or record.get("id") or "")
        if source_key:
            all_api_keys.add(source_key)
            if source_key not in synced_data:
                all_missing.append({
                    "source_key": source_key,
                    "office_id": record.get("card_office") or record.get("office_id"),
                    "department_id": record.get("card_department"),
                    "name": record.get("card_name") or record.get("staff_name"),
                })
    
    print(f"Total unique source keys from API: {len(all_api_keys)}")
    print(f"Total unique source keys in DB: {len(synced_data)}")
    print(f"Missing source keys: {len(all_missing)}")
    print()
    
    if all_missing:
        print("="*80)
        print("MISSING EMPLOYEES")
        print("="*80)
        print()
        print(f"Total missing: {len(all_missing)}")
        print()
        print("First 20 missing employees:")
        for emp in all_missing[:20]:
            print(f"  SourceKey: {emp['source_key']}, Office: {emp['office_id']}, Dept: {emp['department_id']}, Name: {emp['name']}")
        print()
        
        # Now analyze why they're missing
        db = get_db_session()
        try:
            missing_office = []
            missing_dept = []
            other = []
            
            for emp in all_missing:
                office_id = emp["office_id"]
                dept_id = emp["department_id"]
                issues = []
                
                if office_id:
                    office_check = db.execute(text("""
                        SELECT OfficeId FROM workforce.Offices
                        WHERE AccountantId = :office_id
                    """), {"office_id": str(office_id)}).first()
                    if not office_check:
                        issues.append("office")
                else:
                    issues.append("no_office_id")
                
                if dept_id:
                    dept_check = db.execute(text("""
                        SELECT DepartmentId FROM workforce.Departments
                        WHERE SourceKey = :dept_id AND SourceSystem = 'nostradamus'
                    """), {"dept_id": str(dept_id)}).first()
                    if not dept_check:
                        issues.append("department")
                
                emp["issues"] = issues
                if "office" in issues or "no_office_id" in issues:
                    missing_office.append(emp)
                elif "department" in issues:
                    missing_dept.append(emp)
                else:
                    other.append(emp)
            
            print("="*80)
            print("ANALYSIS")
            print("="*80)
            print()
            print(f"Missing due to office: {len(missing_office)}")
            print(f"Missing due to department: {len(missing_dept)}")
            print(f"Missing due to other reasons: {len(other)}")
            print()
            
            if missing_office:
                print("Examples of missing office:")
                for emp in missing_office[:10]:
                    print(f"  SourceKey: {emp['source_key']}, Office: {emp['office_id']}, Issues: {', '.join(emp['issues'])}")
                print()
            
            if missing_dept:
                print("Examples of missing department:")
                for emp in missing_dept[:10]:
                    print(f"  SourceKey: {emp['source_key']}, Dept: {emp['department_id']}, Issues: {', '.join(emp['issues'])}")
                print()
            
        finally:
            db.close()

if __name__ == "__main__":
    main()

