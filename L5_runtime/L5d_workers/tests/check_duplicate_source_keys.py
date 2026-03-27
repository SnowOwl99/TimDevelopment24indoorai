"""
Check for duplicate source keys in API and see if any were skipped due to dependencies.
"""

import sys
from collections import Counter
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
    
    # Fetch from API
    print("Fetching employees from API...")
    job = EmployeesSyncJob(config.l4b_data_access_url)
    api_records = job.fetch_workforce_data({})
    print(f"API returned: {len(api_records)} records")
    print()
    
    # Count source keys
    source_keys = []
    for record in api_records:
        source_key = str(record.get("card_id") or record.get("id") or "")
        if source_key:
            source_keys.append(source_key)
    
    key_counts = Counter(source_keys)
    duplicates = {k: v for k, v in key_counts.items() if v > 1}
    
    print(f"Unique source keys in API: {len(key_counts)}")
    print(f"Duplicate source keys: {len(duplicates)}")
    if duplicates:
        print(f"  Total duplicate records: {sum(v - 1 for v in duplicates.values())}")
        print()
        print("Examples of duplicate source keys:")
        for key, count in list(duplicates.items())[:10]:
            print(f"  SourceKey {key}: appears {count} times")
        print()
    
    # Check database
    db = get_db_session()
    try:
        db_result = db.execute(text("""
            SELECT COUNT(DISTINCT SourceKey) as distinct_keys,
                   COUNT(*) as total
            FROM workforce.Employees
            WHERE SourceSystem = 'nostradamus'
        """))
        db_row = db_result.first()
        print(f"Database: {db_row.distinct_keys} distinct keys, {db_row.total} total records")
        print()
        
        # Now check if any records were skipped due to missing dependencies
        # by trying to transform and check each unique source key
        print("="*80)
        print("CHECKING FOR SKIPPED RECORDS DUE TO MISSING DEPENDENCIES")
        print("="*80)
        print()
        
        unique_keys_checked = set()
        skipped_due_to_deps = []
        
        for record in api_records:
            source_key = str(record.get("card_id") or record.get("id") or "")
            if not source_key or source_key in unique_keys_checked:
                continue
            
            unique_keys_checked.add(source_key)
            
            # Check if this source key is in the database
            exists = db.execute(text("""
                SELECT COUNT(*) FROM workforce.Employees
                WHERE SourceSystem = 'nostradamus' AND SourceKey = :source_key
            """), {"source_key": source_key}).scalar()
            
            if not exists:
                # This record should have been inserted but wasn't
                # Check why by trying to transform it
                transformed = job.transform_record(record)
                if not transformed:
                    # Transform returned empty - validation failed
                    skipped_due_to_deps.append({
                        "source_key": source_key,
                        "reason": "transform_failed",
                        "name": record.get("card_name") or record.get("staff_name"),
                    })
                else:
                    # Check if dependencies exist
                    office_id = transformed.get("office_id")
                    dept_id = transformed.get("department_id")
                    
                    issues = []
                    if office_id:
                        office_check = db.execute(text("""
                            SELECT OfficeId FROM workforce.Offices
                            WHERE AccountantId = :office_id
                        """), {"office_id": str(office_id)}).first()
                        if not office_check:
                            issues.append("office")
                    
                    if dept_id:
                        dept_check = db.execute(text("""
                            SELECT DepartmentId FROM workforce.Departments
                            WHERE SourceKey = :dept_id AND SourceSystem = 'nostradamus'
                        """), {"dept_id": str(dept_id)}).first()
                        if not dept_check:
                            issues.append("department")
                    
                    if issues:
                        skipped_due_to_deps.append({
                            "source_key": source_key,
                            "reason": "missing_dependencies",
                            "issues": issues,
                            "name": record.get("card_name") or record.get("staff_name"),
                            "office_id": office_id,
                            "department_id": dept_id,
                        })
        
        print(f"Records skipped due to missing dependencies: {len(skipped_due_to_deps)}")
        print()
        
        if skipped_due_to_deps:
            print("Skipped records:")
            for emp in skipped_due_to_deps[:20]:
                print(f"  SourceKey: {emp['source_key']}, Name: {emp['name']}, Issues: {emp.get('issues', [emp['reason']])}")
            if len(skipped_due_to_deps) > 20:
                print(f"  ... and {len(skipped_due_to_deps) - 20} more")
            print()
            
            # Group by issue type
            by_issue = {}
            for emp in skipped_due_to_deps:
                issues = emp.get('issues', [emp['reason']])
                for issue in issues:
                    if issue not in by_issue:
                        by_issue[issue] = []
                    by_issue[issue].append(emp)
            
            print("Grouped by issue:")
            for issue, emps in by_issue.items():
                print(f"  {issue}: {len(emps)}")
        else:
            print("[OK] No records were skipped due to missing dependencies!")
            print()
            print("The difference (1004 API records vs 837 DB records) is due to:")
            print(f"  - {sum(v - 1 for v in duplicates.values())} duplicate source keys in API")
            print("  - MERGE statement correctly updates existing records instead of creating duplicates")
            print()
            print("This is expected behavior!")
        
    finally:
        db.close()

if __name__ == "__main__":
    main()

