"""
Check all departments in the database and print them all.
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
    """Check all departments."""
    try:
        # Load config
        config = load_config()
        print(f"Connecting to database...")
        
        # Initialize database
        init_database(config.database_url)
        print("Database connection established")
        print()
        
        db = get_db_session()
        try:
            # Get total count
            count_result = db.execute(text("SELECT COUNT(*) as count FROM workforce.Departments"))
            total_count = count_result.scalar()
            
            print("=" * 80)
            print(f"Total departments in database: {total_count}")
            print("=" * 80)
            print()
            
            # Get all departments with office info
            dept_result = db.execute(text("""
                SELECT 
                    d.DepartmentId,
                    d.Name,
                    d.Reference,
                    d.SourceKey,
                    d.SourceSystem,
                    o.Name AS OfficeName,
                    o.AccountantId,
                    d.LastSyncedAt
                FROM workforce.Departments d
                INNER JOIN workforce.Offices o ON o.OfficeId = d.OfficeId
                ORDER BY o.Name, d.Name
            """)).fetchall()
            
            print(f"All departments ({len(dept_result)} records):")
            print("=" * 80)
            
            current_office = None
            for dept in dept_result:
                dept_id, name, reference, source_key, source_system, office_name, accountant_id, last_synced = dept
                
                # Print office header when it changes
                if current_office != office_name:
                    if current_office is not None:
                        print()  # Blank line between offices
                    print(f"\nOffice: {office_name} (AccountantId: {accountant_id})")
                    print("-" * 80)
                    current_office = office_name
                
                ref_str = reference if reference else "N/A"
                print(f"  - {name}")
                print(f"    DepartmentId: {dept_id}")
                print(f"    SourceKey: {source_key}")
                print(f"    Reference: {ref_str}")
                print(f"    LastSyncedAt: {last_synced}")
                print()
            
            # Count by office
            print("=" * 80)
            print("Count by Office:")
            print("-" * 80)
            count_by_office = db.execute(text("""
                SELECT 
                    o.Name AS OfficeName,
                    COUNT(*) AS DeptCount
                FROM workforce.Departments d
                INNER JOIN workforce.Offices o ON o.OfficeId = d.OfficeId
                GROUP BY o.Name
                ORDER BY o.Name
            """)).fetchall()
            
            for office_name, dept_count in count_by_office:
                print(f"  {office_name}: {dept_count} department(s)")
            
            print()
            print(f"Total offices with departments: {len(count_by_office)}")
            print(f"Total departments: {total_count}")
            
            # Check HQ specifically
            print()
            print("=" * 80)
            print("HQ Departments (office_id=22, AccountantId=22):")
            print("-" * 80)
            hq_depts = db.execute(text("""
                SELECT 
                    d.Name,
                    d.SourceKey,
                    d.Reference
                FROM workforce.Departments d
                INNER JOIN workforce.Offices o ON o.OfficeId = d.OfficeId
                WHERE o.AccountantId = 22
                ORDER BY d.Name
            """)).fetchall()
            
            if hq_depts:
                for name, source_key, reference in hq_depts:
                    ref_str = reference if reference else "N/A"
                    print(f"  - {name} (SourceKey: {source_key}, Reference: {ref_str})")
                print(f"\nHQ has {len(hq_depts)} department(s)")
            else:
                print("  No departments found for HQ")
            
        finally:
            db.close()
            
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

