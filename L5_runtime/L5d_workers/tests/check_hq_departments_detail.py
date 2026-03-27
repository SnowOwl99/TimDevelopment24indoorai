"""
Check HQ departments in detail - see if Service Center exists.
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
    """Check HQ departments in detail."""
    try:
        # Load config
        config = load_config()
        print(f"Connecting to database...")
        
        # Initialize database
        init_database(config.database_url)
        print("Database connection established")
        print()
        
        # Get HQ office
        db = get_db_session()
        try:
            hq_result = db.execute(text("""
                SELECT OfficeId, Name, AccountantId
                FROM workforce.Offices
                WHERE Name = 'HQ'
            """)).first()
            
            if not hq_result:
                print("ERROR: HQ office not found")
                return
            
            hq_office_id, hq_name, hq_accountant_id = hq_result
            print(f"HQ Office:")
            print(f"  OfficeId: {hq_office_id}")
            print(f"  Name: {hq_name}")
            print(f"  AccountantId: {hq_accountant_id}")
            print()
            
            # Get all departments for HQ
            dept_result = db.execute(text("""
                SELECT 
                    DepartmentId,
                    Name,
                    Reference,
                    SourceKey,
                    SourceSystem,
                    LastSyncedAt
                FROM workforce.Departments
                WHERE OfficeId = :office_id
                ORDER BY Name
            """), {"office_id": hq_office_id}).fetchall()
            
            print(f"Departments in database for HQ: {len(dept_result)}")
            print("-" * 80)
            for dept in dept_result:
                dept_id, name, reference, source_key, source_system, last_synced = dept
                print(f"  - {name}")
                print(f"    DepartmentId: {dept_id}")
                print(f"    SourceKey: {source_key}")
                print(f"    Reference: {reference or 'N/A'}")
                print(f"    LastSyncedAt: {last_synced}")
                print()
            
            # Check if Service Center exists with source_key 43
            service_center = db.execute(text("""
                SELECT DepartmentId, Name, SourceKey
                FROM workforce.Departments
                WHERE SourceSystem = 'nostradamus' AND SourceKey = '43'
            """)).first()
            
            print("=" * 80)
            if service_center:
                print(f"Service Center (SourceKey=43) EXISTS in database:")
                print(f"  DepartmentId: {service_center[0]}")
                print(f"  Name: {service_center[1]}")
                print(f"  SourceKey: {service_center[2]}")
                print()
                print("Checking which office it's linked to:")
                sc_office = db.execute(text("""
                    SELECT o.Name, o.AccountantId
                    FROM workforce.Offices o
                    INNER JOIN workforce.Departments d ON d.OfficeId = o.OfficeId
                    WHERE d.SourceKey = '43' AND d.SourceSystem = 'nostradamus'
                """)).first()
                if sc_office:
                    print(f"  Office: {sc_office[0]} (AccountantId: {sc_office[1]})")
                    if sc_office[1] != 22:
                        print(f"  WARNING: Service Center is linked to wrong office! Expected AccountantId=22 (HQ)")
                else:
                    print("  ERROR: Could not find office for Service Center")
            else:
                print("Service Center (SourceKey=43) NOT FOUND in database")
                print("This department should be synced but is missing!")
            
        finally:
            db.close()
            
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

