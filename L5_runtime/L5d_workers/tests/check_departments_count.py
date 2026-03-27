"""
Quick script to check the count of records in workforce.Departments table.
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
    """Check departments count."""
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
            result = db.execute(text("SELECT COUNT(*) as count FROM workforce.Departments"))
            count = result.scalar()
            
            print(f"\n{'='*60}")
            print(f"workforce.Departments table has {count} record(s)")
            print(f"{'='*60}\n")
            
            # Show some sample records with office info
            print(f"Sample records (first 10):")
            print("-" * 80)
            result = db.execute(text("""
                SELECT TOP 10 
                    d.DepartmentId,
                    d.Name,
                    d.Reference,
                    d.SourceKey,
                    d.SourceSystem,
                    o.Name AS OfficeName,
                    d.LastSyncedAt
                FROM workforce.Departments d
                LEFT JOIN workforce.Offices o ON o.OfficeId = d.OfficeId
                ORDER BY o.Name, d.Name
            """))
            
            current_office = None
            for row in result:
                if current_office != row.OfficeName:
                    if current_office is not None:
                        print()  # Blank line between offices
                    print(f"Office: {row.OfficeName or 'N/A'}")
                    current_office = row.OfficeName
                print(f"  - {row.Name} (Reference: {row.Reference or 'N/A'}, SourceKey: {row.SourceKey})")
            
            # Show count by office
            print(f"\n{'='*60}")
            print("Count by Office:")
            print("-" * 60)
            result = db.execute(text("""
                SELECT 
                    o.Name AS OfficeName,
                    COUNT(d.DepartmentId) AS DepartmentCount
                FROM workforce.Offices o
                LEFT JOIN workforce.Departments d ON d.OfficeId = o.OfficeId
                GROUP BY o.Name
                ORDER BY DepartmentCount DESC, o.Name
            """))
            
            total_with_depts = 0
            total_without_depts = 0
            for row in result:
                if row.DepartmentCount > 0:
                    print(f"  {row.OfficeName}: {row.DepartmentCount} department(s)")
                    total_with_depts += 1
                else:
                    total_without_depts += 1
            
            if total_without_depts > 0:
                print(f"\n  Offices without departments: {total_without_depts}")
            
            print(f"\n  Total offices with departments: {total_with_depts}")
            print(f"  Total departments: {count}")
            
        finally:
            db.close()
            
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

