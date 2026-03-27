"""
Clear the workforce.Employees and workforce.EmployeeHash tables.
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
    """Clear employees tables."""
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
            # Check current count
            count_result = db.execute(text("SELECT COUNT(*) as count FROM workforce.Employees"))
            current_count = count_result.scalar()
            print(f"Current employee count: {current_count}")
            
            if current_count == 0:
                print("Table is already empty.")
                return
            
            # Delete from EmployeeHash first (foreign key constraint)
            print("Deleting from workforce.EmployeeHash...")
            db.execute(text("DELETE FROM workforce.EmployeeHash"))
            db.commit()
            print("  [OK] EmployeeHash cleared")
            
            # Delete from Employees
            print("Deleting from workforce.Employees...")
            db.execute(text("DELETE FROM workforce.Employees"))
            db.commit()
            print("  [OK] Employees cleared")
            
            # Verify
            count_result = db.execute(text("SELECT COUNT(*) as count FROM workforce.Employees"))
            final_count = count_result.scalar()
            print()
            print(f"Final employee count: {final_count}")
            print("Tables cleared successfully!")
            
        finally:
            db.close()
            
    except KeyboardInterrupt:
        print("\nCancelled.")
        sys.exit(0)
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

