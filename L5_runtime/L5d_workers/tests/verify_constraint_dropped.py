"""Verify that the UQ_Functions_OfficeId_Name constraint was dropped."""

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

print("=" * 80)
print("CHECKING FUNCTIONS TABLE CONSTRAINTS")
print("=" * 80)

# Check if the constraint exists
constraint_check = db.execute(text("""
    SELECT name, type_desc
    FROM sys.indexes
    WHERE object_id = OBJECT_ID('workforce.Functions')
      AND name = 'UQ_Functions_OfficeId_Name'
""")).fetchall()

if constraint_check:
    print("[X] Constraint UQ_Functions_OfficeId_Name still exists!")
    for row in constraint_check:
        print(f"    {row[0]} ({row[1]})")
else:
    print("[OK] Constraint UQ_Functions_OfficeId_Name has been dropped!")

# List all constraints on Functions table
print("\nAll constraints on workforce.Functions:")
print("-" * 80)
all_constraints = db.execute(text("""
    SELECT 
        i.name AS constraint_name,
        i.type_desc AS constraint_type,
        i.is_unique,
        i.is_primary_key
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('workforce.Functions')
      AND i.name IS NOT NULL
    ORDER BY i.name
""")).fetchall()

for row in all_constraints:
    constraint_name, constraint_type, is_unique, is_pk = row
    flags = []
    if is_pk:
        flags.append("PRIMARY KEY")
    if is_unique:
        flags.append("UNIQUE")
    flag_str = f" ({', '.join(flags)})" if flags else ""
    print(f"  {constraint_name}: {constraint_type}{flag_str}")

# Check current function count
func_count = db.execute(text("""
    SELECT COUNT(*) FROM workforce.Functions
""")).scalar()

print(f"\nCurrent functions in database: {func_count}")

# Check for duplicate (OfficeId, Name) combinations
duplicates = db.execute(text("""
    SELECT OfficeId, Name, COUNT(*) as count
    FROM workforce.Functions
    GROUP BY OfficeId, Name
    HAVING COUNT(*) > 1
    ORDER BY count DESC, OfficeId, Name
""")).fetchall()

if duplicates:
    print(f"\nDuplicate (OfficeId, Name) combinations found: {len(duplicates)}")
    print("(This is now allowed after dropping the constraint)")
    for row in duplicates[:5]:
        office_id, name, count = row
        print(f"  OfficeId={office_id}, Name='{name}': {count} function(s)")
    if len(duplicates) > 5:
        print(f"  ... and {len(duplicates) - 5} more")
else:
    print("\n[OK] No duplicate (OfficeId, Name) combinations found yet.")

db.close()

