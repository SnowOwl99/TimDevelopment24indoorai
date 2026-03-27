"""Investigate why the 23 missing 'Zaal' functions weren't synced."""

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
print("INVESTIGATING MISSING 'ZAAL' FUNCTIONS")
print("=" * 80)

# Check for duplicate (OfficeId, Name) combinations
print("\n1. Checking for duplicate (OfficeId, Name) combinations:")
print("-" * 80)
duplicates = db.execute(text("""
    SELECT o.Name as OfficeName, f.Name, COUNT(*) as count
    FROM workforce.Functions f
    JOIN workforce.Offices o ON f.OfficeId = o.OfficeId
    GROUP BY o.Name, f.Name
    HAVING COUNT(*) > 1
    ORDER BY count DESC, o.Name, f.Name
""")).fetchall()

if duplicates:
    print(f"Found {len(duplicates)} duplicate (OfficeId, Name) combinations:")
    for row in duplicates:
        office_name, func_name, count = row
        print(f"  {office_name}: '{func_name}' appears {count} times")
else:
    print("No duplicate (OfficeId, Name) combinations found yet.")

# Check which offices already have a "Zaal" function
print("\n\n2. Offices that already have a 'Zaal' function:")
print("-" * 80)
existing_zaal = db.execute(text("""
    SELECT o.Name as OfficeName, o.AccountantId, f.SourceKey, d.SourceKey as DeptSourceKey
    FROM workforce.Functions f
    JOIN workforce.Offices o ON f.OfficeId = o.OfficeId
    LEFT JOIN workforce.Departments d ON d.OfficeId = o.OfficeId
    WHERE f.Name = 'Zaal'
    ORDER BY o.AccountantId, f.SourceKey
""")).fetchall()

print(f"Found {len(existing_zaal)} 'Zaal' functions in database:")
for row in existing_zaal[:10]:
    office_name, accountant_id, func_sourcekey, dept_sourcekey = row
    print(f"  {office_name} (AccountantId={accountant_id}): SourceKey={func_sourcekey}")

# Check one of the missing functions in detail
print("\n\n3. Detailed check for one missing function:")
print("-" * 80)
print("Missing: function_id=51, name='Zaal', department_id=17")

# Check if department 17 exists
dept_17 = db.execute(text("""
    SELECT d.DepartmentId, d.Name, d.SourceKey, o.OfficeId, o.Name as OfficeName, o.AccountantId
    FROM workforce.Departments d
    JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
    WHERE d.SourceSystem = 'nostradamus' AND d.SourceKey = '17'
""")).first()

if dept_17:
    dept_id, dept_name, dept_sourcekey, office_id, office_name, accountant_id = dept_17
    print(f"Department 17 exists:")
    print(f"  DepartmentId: {dept_id}")
    print(f"  Name: {dept_name}")
    print(f"  Office: {office_name} (AccountantId={accountant_id})")
    
    # Check if there's already a "Zaal" function for this office
    existing_zaal_office = db.execute(text("""
        SELECT SourceKey, Name FROM workforce.Functions
        WHERE OfficeId = :office_id AND Name = 'Zaal'
    """), {"office_id": office_id}).fetchall()
    
    print(f"\nExisting 'Zaal' functions for this office:")
    if existing_zaal_office:
        for row in existing_zaal_office:
            sourcekey, name = row
            print(f"  SourceKey={sourcekey}, Name='{name}'")
    else:
        print("  None")
    
    # Check if function_id=51 exists with different SourceKey
    func_51 = db.execute(text("""
        SELECT FunctionId, SourceKey, Name, OfficeId FROM workforce.Functions
        WHERE SourceSystem = 'nostradamus' AND SourceKey = '51'
    """)).first()
    
    if func_51:
        print(f"\nFunction with SourceKey='51' exists:")
        print(f"  FunctionId: {func_51[0]}")
        print(f"  SourceKey: {func_51[1]}")
        print(f"  Name: {func_51[2]}")
        print(f"  OfficeId: {func_51[3]}")
    else:
        print("\nFunction with SourceKey='51' does NOT exist")
else:
    print("Department 17 does NOT exist!")

# Check if there are any functions with the same SourceKey but different names
print("\n\n4. Checking for SourceKey conflicts:")
print("-" * 80)
conflicts = db.execute(text("""
    SELECT SourceKey, COUNT(*) as count
    FROM workforce.Functions
    WHERE SourceSystem = 'nostradamus'
    GROUP BY SourceKey
    HAVING COUNT(*) > 1
""")).fetchall()

if conflicts:
    print(f"Found {len(conflicts)} SourceKey conflicts (should be 0):")
    for row in conflicts:
        sourcekey, count = row
        print(f"  SourceKey={sourcekey}: {count} functions")
else:
    print("[OK] No SourceKey conflicts found")

db.close()

