"""Check which departments exist for offices that teams are trying to reference."""

import os
from dotenv import load_dotenv
from sqlalchemy import create_engine, text

# Load environment variables
load_dotenv('../../env/dev/workers.env')

# Get database connection string
db_url = os.getenv('DATABASE_URL')

print("Connecting to database...")
engine = create_engine(db_url)
conn = engine.connect()

print("\n" + "=" * 80)
print("Departments for MT Amersfoort (AccountantId=3) and MT Arnhem (AccountantId=6):")
print("=" * 80)

result = conn.execute(text("""
    SELECT o.AccountantId, o.Name as OfficeName, d.SourceKey, d.Name as DeptName
    FROM workforce.Offices o
    LEFT JOIN workforce.Departments d ON o.OfficeId = d.OfficeId
    WHERE o.AccountantId IN ('3', '6')
    ORDER BY o.AccountantId, d.SourceKey
"""))

rows = result.fetchall()

current_office = None
for row in rows:
    office_id, office_name, dept_sourcekey, dept_name = row
    if current_office != office_id:
        if current_office is not None:
            print()
        print(f"\nOffice: {office_name} (AccountantId={office_id})")
        print("-" * 80)
        current_office = office_id
    
    if dept_sourcekey:
        print(f"  - Department SourceKey={dept_sourcekey}, Name={dept_name}")
    else:
        print(f"  - No departments found")

print("\n" + "=" * 80)
print("Teams are looking for departments with SourceKey='5' and SourceKey='11'")
print("Checking if these exist anywhere:")
print("=" * 80)

result2 = conn.execute(text("""
    SELECT d.SourceKey, d.Name, o.AccountantId, o.Name as OfficeName
    FROM workforce.Departments d
    JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
    WHERE d.SourceKey IN ('5', '11')
    ORDER BY d.SourceKey
"""))

rows = result2.fetchall()
if rows:
    for row in rows:
        sourcekey, name, accountant_id, office_name = row
        print(f"SourceKey={sourcekey}: {name} (Office: {office_name}, AccountantId={accountant_id})")
else:
    print("No departments found with SourceKey='5' or SourceKey='11'")
    print("\nThis means these departments don't exist in the database.")
    print("They might not be returned by the Nostradamus departments API,")
    print("or they might need to be synced separately.")

conn.close()
engine.dispose()

