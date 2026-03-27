"""
Check how offices are stored and what SourceKey values they have.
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
    """Check office SourceKey values."""
    try:
        # Load config
        config = load_config()
        print(f"Connecting to database...")
        
        # Initialize database
        init_database(config.database_url)
        print("Database connection established\n")
        
        db = get_db_session()
        try:
            # Check offices with their SourceKey and AccountantId
            result = db.execute(text("""
                SELECT 
                    Name,
                    AccountantId,
                    SourceKey,
                    SourceSystem
                FROM workforce.Offices
                ORDER BY AccountantId
            """))
            
            print("=" * 80)
            print("Offices with SourceKey and AccountantId:")
            print("=" * 80)
            
            for row in result:
                print(f"  {row.Name}: AccountantId={row.AccountantId}, SourceKey={row.SourceKey}")
            
            # Check if SourceKey looks like a hash or numeric ID
            print("\n" + "=" * 80)
            print("Analysis:")
            print("=" * 80)
            
            result = db.execute(text("""
                SELECT 
                    COUNT(*) as total,
                    SUM(CASE WHEN ISNUMERIC(SourceKey) = 1 THEN 1 ELSE 0 END) as numeric_keys,
                    SUM(CASE WHEN LEN(SourceKey) > 20 THEN 1 ELSE 0 END) as long_keys
                FROM workforce.Offices
            """))
            
            row = result.first()
            print(f"  Total offices: {row.total}")
            print(f"  SourceKeys that are numeric: {row.numeric_keys}")
            print(f"  SourceKeys that are long (>20 chars): {row.long_keys}")
            
            if row.numeric_keys == 0 and row.long_keys > 0:
                print("\n  [ISSUE] SourceKeys appear to be hashed/encoded, not numeric IDs!")
                print("  Departments sync is trying to match using numeric office_id,")
                print("  but offices have hashed SourceKeys. Need to match by AccountantId instead.")
            
        finally:
            db.close()
            
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

