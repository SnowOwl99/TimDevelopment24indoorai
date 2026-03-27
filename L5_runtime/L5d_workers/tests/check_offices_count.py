"""
Quick script to check the count of records in workforce.Offices table.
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
    """Check offices count."""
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
            result = db.execute(text("SELECT COUNT(*) as count FROM workforce.Offices"))
            count = result.scalar()
            
            print(f"\n{'='*60}")
            print(f"workforce.Offices table has {count} record(s)")
            print(f"{'='*60}\n")
            
            if count == 24:
                print("[OK] Expected count: 24 records found!")
            else:
                print(f"[WARNING] Expected 24 records, but found {count}")
                if count < 24:
                    print("   Missing records - may need to run workforce.sync.offices job")
                else:
                    print("   More records than expected - may have duplicates")
            
            # Also show some sample records
            print(f"\nSample records (first 5):")
            print("-" * 60)
            result = db.execute(text("""
                SELECT TOP 5 
                    OfficeId,
                    Name,
                    AccountantId,
                    SourceKey,
                    SourceSystem,
                    LastSyncedAt
                FROM workforce.Offices
                ORDER BY Name
            """))
            
            for row in result:
                print(f"  - {row.Name} (SourceKey: {row.SourceKey}, AccountantId: {row.AccountantId or 'N/A'})")
            
        finally:
            db.close()
            
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

