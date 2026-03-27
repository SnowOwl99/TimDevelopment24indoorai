"""
Quick script to check the count of records in workforce.Employees table.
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
    """Check employees count."""
    try:
        # Load config
        config = load_config()
        print(f"Connecting to database...")
        
        # Initialize database
        init_database(config.database_url)
        print("Database connection established")
        
        # Query count
        db = get_db_session()
        try:
            result = db.execute(text("SELECT COUNT(*) as count FROM workforce.Employees"))
            count = result.scalar()
            
            print(f"\n{'='*60}")
            print(f"workforce.Employees table has {count} record(s)")
            print(f"{'='*60}\n")
            
            # Check EmployeeHash count
            hash_result = db.execute(text("SELECT COUNT(*) as count FROM workforce.EmployeeHash"))
            hash_count = hash_result.scalar()
            print(f"workforce.EmployeeHash table has {hash_count} record(s)")
            print()
            
            # Get sync status info
            status_result = db.execute(text("""
                SELECT 
                    COUNT(*) as total,
                    COUNT(CASE WHEN Status = 'active' THEN 1 END) as active,
                    COUNT(CASE WHEN Status != 'active' THEN 1 END) as inactive,
                    MIN(LastSyncedAt) as oldest_sync,
                    MAX(LastSyncedAt) as newest_sync
                FROM workforce.Employees
            """))
            status = status_result.first()
            
            if status:
                print(f"Status breakdown:")
                print(f"  - Total employees: {status.total}")
                print(f"  - Active: {status.active}")
                print(f"  - Inactive: {status.inactive}")
                if status.oldest_sync:
                    print(f"  - Oldest sync: {status.oldest_sync}")
                if status.newest_sync:
                    print(f"  - Newest sync: {status.newest_sync}")
            print()
            
            # Show some sample records
            print(f"Sample records (first 10):")
            print("-" * 100)
            result = db.execute(text("""
                SELECT TOP 10 
                    e.EmployeeId,
                    e.AccountantNumber,
                    e.Status,
                    e.StartDate,
                    e.EndDate,
                    e.ContractHours,
                    o.Name AS OfficeName,
                    d.Name AS DepartmentName,
                    e.LastSyncedAt
                FROM workforce.Employees e
                LEFT JOIN workforce.Offices o ON o.OfficeId = e.OfficeId
                LEFT JOIN workforce.Departments d ON d.DepartmentId = e.DepartmentId
                ORDER BY e.LastSyncedAt DESC
            """))
            
            print(f"{'Accountant#':<15} {'Status':<10} {'Office':<25} {'Department':<25} {'StartDate':<12} {'ContractHours':<12}")
            print("-" * 100)
            for row in result:
                office_name = row.OfficeName or 'N/A'
                dept_name = row.DepartmentName or 'N/A'
                contract_hours = str(row.ContractHours) if row.ContractHours else 'NULL'
                start_date = str(row.StartDate) if row.StartDate else 'N/A'
                print(f"{row.AccountantNumber or 'N/A':<15} {row.Status or 'N/A':<10} {office_name:<25} {dept_name:<25} {start_date:<12} {contract_hours:<12}")
            
        finally:
            db.close()
            
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

