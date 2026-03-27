"""
Clear the Hours table to prepare for re-sync with DATETIME2 columns.
"""

import sys
from pathlib import Path

_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.store.database import init_database, get_db_session
from sqlalchemy import text

def main():
    config = load_config()
    init_database(config.database_url)
    
    db = get_db_session()
    try:
        # Count records first
        count_result = db.execute(text("SELECT COUNT(*) as count FROM workforce.Hours"))
        count = count_result.scalar()
        
        print("="*80)
        print("CLEARING HOURS TABLE")
        print("="*80)
        print()
        print(f"Current record count: {count}")
        print()
        
        if count == 0:
            print("[OK] Table is already empty.")
            return
        
        # Clear the table
        print("Clearing all records...")
        db.execute(text("DELETE FROM workforce.Hours"))
        db.commit()
        
        print(f"[OK] Cleared {count} records")
        print()
        print("Table is now ready for re-sync with DATETIME2 columns.")
        
    except Exception as e:
        db.rollback()
        print(f"[ERROR] Failed to clear table: {e}")
        import traceback
        traceback.print_exc()
    finally:
        db.close()

if __name__ == "__main__":
    main()

