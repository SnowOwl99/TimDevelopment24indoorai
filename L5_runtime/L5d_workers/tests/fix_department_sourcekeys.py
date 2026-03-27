"""
Fix the 3 departments with incorrect SourceKey values.
These departments have SourceKey matching their office AccountantId
instead of their department_id from Nostradamus.
"""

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
print("FIXING DEPARTMENT SOURCEKEY VALUES")
print("=" * 80)

# The 3 departments that need fixing
fixes = [
    ("MT Den Haag", "2", "3"),      # AccountantId=2, wrong SourceKey=2, correct SourceKey=3
    ("MT Amersfoort", "3", "5"),    # AccountantId=3, wrong SourceKey=3, correct SourceKey=5
    ("MT Arnhem", "6", "11"),       # AccountantId=6, wrong SourceKey=6, correct SourceKey=11
]

print("\nDepartments to fix:")
for office_name, accountant_id, correct_sourcekey in fixes:
    print(f"  - {office_name} (AccountantId={accountant_id}): SourceKey should be '{correct_sourcekey}'")

response = input("\nDo you want to fix these SourceKey values? (yes/no): ")
if response.lower() != 'yes':
    print("Aborted.")
    db.close()
    exit(0)

print("\nFixing SourceKey values...")
print("-" * 80)

for office_name, accountant_id, correct_sourcekey in fixes:
    # Get current department
    dept = db.execute(text("""
        SELECT d.DepartmentId, d.SourceKey, d.Name
        FROM workforce.Departments d
        JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
        WHERE o.AccountantId = :accountant_id
    """), {"accountant_id": accountant_id}).first()
    
    if not dept:
        print(f"  [ERROR] Department not found for {office_name} (AccountantId={accountant_id})")
        continue
    
    dept_id, current_sourcekey, dept_name = dept
    
    if current_sourcekey == correct_sourcekey:
        print(f"  [OK] {office_name}: SourceKey already correct ({current_sourcekey})")
        continue
    
    print(f"  Fixing {office_name}:")
    print(f"    Current SourceKey: {current_sourcekey}")
    print(f"    New SourceKey: {correct_sourcekey}")
    
    # Check if a department with the correct SourceKey already exists
    existing = db.execute(text("""
        SELECT DepartmentId, Name
        FROM workforce.Departments
        WHERE SourceSystem = 'nostradamus' AND SourceKey = :source_key
    """), {"source_key": correct_sourcekey}).first()
    
    if existing:
        print(f"    [WARNING] Department with SourceKey '{correct_sourcekey}' already exists: {existing[1]}")
        print(f"    This might cause a conflict. Skipping fix for {office_name}.")
        continue
    
    # Update the SourceKey
    try:
        result = db.execute(text("""
            UPDATE workforce.Departments
            SET SourceKey = :new_sourcekey,
                LastSyncedAt = SYSUTCDATETIME(),
                UpdatedAt = SYSUTCDATETIME()
            WHERE DepartmentId = :department_id
        """), {
            "new_sourcekey": correct_sourcekey,
            "department_id": dept_id
        })
        
        db.commit()
        print(f"    [OK] Updated successfully")
    except Exception as e:
        db.rollback()
        print(f"    [ERROR] Failed to update: {e}")

# Verify the fixes
print("\n" + "=" * 80)
print("VERIFICATION:")
print("=" * 80)

for office_name, accountant_id, correct_sourcekey in fixes:
    dept = db.execute(text("""
        SELECT d.SourceKey, d.Name
        FROM workforce.Departments d
        JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
        WHERE o.AccountantId = :accountant_id
    """), {"accountant_id": accountant_id}).first()
    
    if dept:
        sourcekey, name = dept
        if sourcekey == correct_sourcekey:
            print(f"  [OK] {office_name}: SourceKey={sourcekey} (correct)")
        else:
            print(f"  [X] {office_name}: SourceKey={sourcekey} (should be {correct_sourcekey})")
    else:
        print(f"  [ERROR] {office_name}: Department not found")

print("\n" + "=" * 80)
print("Fix complete! You can now run the teams sync again.")
print("The teams should now match correctly.")
print("=" * 80)

db.close()

