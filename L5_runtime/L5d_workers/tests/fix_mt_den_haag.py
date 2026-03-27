"""Fix MT Den Haag department SourceKey now that MT Amersfoort is fixed."""

import sys
from pathlib import Path

_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.store.database import init_database, get_db_session
from sqlalchemy import text

config = load_config()
init_database(config.database_url)
db = get_db_session()

print("Fixing MT Den Haag department SourceKey...")

# Check current state
dept = db.execute(text("""
    SELECT d.DepartmentId, d.SourceKey, d.Name
    FROM workforce.Departments d
    JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
    WHERE o.AccountantId = '2'
""")).first()

if dept:
    dept_id, current_sourcekey, dept_name = dept
    print(f"Current: {dept_name} has SourceKey={current_sourcekey}")
    
    if current_sourcekey == '3':
        print("Already correct!")
    else:
        # Check if SourceKey '3' is available
        existing = db.execute(text("""
            SELECT DepartmentId, Name
            FROM workforce.Departments
            WHERE SourceSystem = 'nostradamus' AND SourceKey = '3'
        """)).first()
        
        if existing:
            print(f"Warning: Department with SourceKey '3' exists: {existing[1]}")
        else:
            # Update
            db.execute(text("""
                UPDATE workforce.Departments
                SET SourceKey = '3',
                    LastSyncedAt = SYSUTCDATETIME(),
                    UpdatedAt = SYSUTCDATETIME()
                WHERE DepartmentId = :department_id
            """), {"department_id": dept_id})
            db.commit()
            print("Updated: SourceKey 2 -> 3")
            
            # Verify
            dept = db.execute(text("""
                SELECT d.SourceKey, d.Name
                FROM workforce.Departments d
                JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
                WHERE o.AccountantId = '2'
            """)).first()
            print(f"Verification: {dept[1]} now has SourceKey={dept[0]}")

db.close()

