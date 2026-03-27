"""
Check for issues with the employee sync - why 1004 reported but only 837 in DB.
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
    """Check employee sync issues."""
    try:
        # Load config
        config = load_config()
        
        # Initialize database
        init_database(config.database_url)
        
        db = get_db_session()
        try:
            print("="*80)
            print("EMPLOYEE SYNC ANALYSIS")
            print("="*80)
            print()
            
            # Check total count
            total_result = db.execute(text("""
                SELECT COUNT(*) as count
                FROM workforce.Employees
                WHERE SourceSystem = 'nostradamus'
            """))
            total_count = total_result.scalar()
            print(f"Total employees in database: {total_count}")
            print()
            
            # Check for duplicates (same SourceKey)
            dup_result = db.execute(text("""
                SELECT SourceKey, COUNT(*) as count
                FROM workforce.Employees
                WHERE SourceSystem = 'nostradamus'
                GROUP BY SourceKey
                HAVING COUNT(*) > 1
            """))
            duplicates = dup_result.fetchall()
            if duplicates:
                print(f"WARNING: Found {len(duplicates)} duplicate SourceKeys:")
                for dup in duplicates[:10]:
                    print(f"  SourceKey {dup.SourceKey}: {dup.count} records")
                if len(duplicates) > 10:
                    print(f"  ... and {len(duplicates) - 10} more")
                print()
            else:
                print("[OK] No duplicate SourceKeys found")
                print()
            
            # Check for NULL StartDate (should not happen)
            null_start = db.execute(text("""
                SELECT COUNT(*) as count
                FROM workforce.Employees
                WHERE SourceSystem = 'nostradamus' AND StartDate IS NULL
            """))
            null_count = null_start.scalar()
            if null_count > 0:
                print(f"WARNING: {null_count} employees have NULL StartDate (should not happen)")
                print()
            
            # Check EmploymentType distribution
            emp_type_result = db.execute(text("""
                SELECT 
                    EmploymentType,
                    COUNT(*) as count
                FROM workforce.Employees
                WHERE SourceSystem = 'nostradamus'
                GROUP BY EmploymentType
                ORDER BY count DESC
            """))
            print("EmploymentType distribution:")
            for row in emp_type_result:
                emp_type = row.EmploymentType or "NULL"
                print(f"  {emp_type}: {row.count}")
            print()
            
            # Check Status distribution
            status_result = db.execute(text("""
                SELECT 
                    Status,
                    COUNT(*) as count
                FROM workforce.Employees
                WHERE SourceSystem = 'nostradamus'
                GROUP BY Status
                ORDER BY count DESC
            """))
            print("Status distribution:")
            for row in status_result:
                print(f"  {row.Status}: {row.count}")
            print()
            
            # Check for employees with missing office (should not happen if sync worked)
            missing_office = db.execute(text("""
                SELECT COUNT(*) as count
                FROM workforce.Employees e
                WHERE e.SourceSystem = 'nostradamus'
                  AND e.OfficeId NOT IN (SELECT OfficeId FROM workforce.Offices)
            """))
            missing_count = missing_office.scalar()
            if missing_count > 0:
                print(f"WARNING: {missing_count} employees have invalid OfficeId")
                print()
            
            # Check latest sync timestamp
            latest_sync = db.execute(text("""
                SELECT 
                    MAX(LastSyncedAt) as latest,
                    MIN(LastSyncedAt) as earliest,
                    COUNT(*) as total
                FROM workforce.Employees
                WHERE SourceSystem = 'nostradamus'
            """))
            sync_info = latest_sync.first()
            if sync_info:
                print(f"Sync timestamps:")
                print(f"  Latest: {sync_info.latest}")
                print(f"  Earliest: {sync_info.earliest}")
                print(f"  Total synced: {sync_info.total}")
                print()
            
            print("="*80)
            print("ANALYSIS")
            print("="*80)
            print()
            print(f"Expected: 1004 records")
            print(f"Actual in DB: {total_count}")
            print(f"Difference: {1004 - total_count} records")
            print()
            print("Possible reasons for discrepancy:")
            print("  1. Some records were skipped due to validation errors")
            print("  2. Some records failed during upsert (constraint violations, etc.)")
            print("  3. Duplicate SourceKeys were merged (unlikely with MERGE)")
            print("  4. Job status update failed after successful sync")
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

