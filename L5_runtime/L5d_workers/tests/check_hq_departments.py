"""
Check how many departments the HQ office has.
"""

import os
import sys
from pathlib import Path

# Add project root to path
_project_root = Path(__file__).parent.parent.parent
sys.path.insert(0, str(_project_root))

from sqlalchemy import create_engine, text
from dotenv import load_dotenv

# Load environment variables
env_file = _project_root / "env" / "dev" / "workers.env"
if env_file.exists():
    load_dotenv(env_file)
else:
    print(f"Warning: {env_file} not found, using system environment variables")

database_url = os.getenv("DATABASE_URL")
if not database_url:
    print("ERROR: DATABASE_URL not found in environment")
    sys.exit(1)

print("Connecting to database...")
engine = create_engine(database_url, echo=False)
print("Database connection established")
print()

with engine.connect() as conn:
    # Get HQ office ID
    hq_query = text("""
        SELECT OfficeId, Name, AccountantId
        FROM workforce.Offices
        WHERE Name = 'HQ'
    """)
    hq_result = conn.execute(hq_query).first()
    
    if not hq_result:
        print("ERROR: HQ office not found")
        sys.exit(1)
    
    hq_office_id, hq_name, hq_accountant_id = hq_result
    print(f"Found HQ office:")
    print(f"  OfficeId: {hq_office_id}")
    print(f"  Name: {hq_name}")
    print(f"  AccountantId: {hq_accountant_id}")
    print()
    
    # Count departments for HQ
    dept_count_query = text("""
        SELECT COUNT(*) as Count
        FROM workforce.Departments
        WHERE OfficeId = :office_id
    """)
    dept_count = conn.execute(dept_count_query, {"office_id": hq_office_id}).scalar()
    
    print(f"HQ has {dept_count} department(s)")
    print()
    
    # List all departments for HQ
    dept_list_query = text("""
        SELECT 
            d.DepartmentId,
            d.Name,
            d.Reference,
            d.SourceKey,
            d.SourceSystem,
            d.LastSyncedAt
        FROM workforce.Departments d
        WHERE d.OfficeId = :office_id
        ORDER BY d.Name
    """)
    departments = conn.execute(dept_list_query, {"office_id": hq_office_id}).fetchall()
    
    if departments:
        print("Departments:")
        print("-" * 80)
        for dept in departments:
            dept_id, name, reference, source_key, source_system, last_synced = dept
            ref_str = reference if reference else "N/A"
            print(f"  - {name}")
            print(f"    DepartmentId: {dept_id}")
            print(f"    Reference: {ref_str}")
            print(f"    SourceKey: {source_key}")
            print(f"    SourceSystem: {source_system}")
            print(f"    LastSyncedAt: {last_synced}")
            print()
    else:
        print("No departments found for HQ")
    
    print("=" * 80)

