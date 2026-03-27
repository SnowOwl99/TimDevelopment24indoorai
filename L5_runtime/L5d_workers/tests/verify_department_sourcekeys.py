"""
Verify department SourceKey values and check what the departments sync actually did.
Compare with what Nostradamus returns.
"""

import sys
from pathlib import Path
import os
from dotenv import load_dotenv
import httpx
import hmac
import hashlib
import time

_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.store.database import init_database, get_db_session
from sqlalchemy import text

# Load config
load_dotenv('../../env/dev/workers.env')
config = load_config()
init_database(config.database_url)
db = get_db_session()

# S2S authentication
SERVICE_ID = "l5d-workers"
L4B_URL = config.l4b_data_access_url
INTERNAL_S2S_SECRET = config.internal_s2s_secret

def generate_s2s_token(service_id: str, secret: str) -> str:
    """Generate S2S authentication token."""
    timestamp = str(int(time.time()))
    message = f"{service_id}:{timestamp}"
    signature = hmac.new(
        secret.encode('utf-8'),
        message.encode('utf-8'),
        hashlib.sha256
    ).hexdigest()
    return f"{service_id}:{timestamp}:{signature}"

def fetch_from_nostradamus(endpoint: str, params: dict = None):
    """Fetch data from Nostradamus via L4b."""
    url = f"{L4B_URL}{endpoint}"
    token = generate_s2s_token(SERVICE_ID, INTERNAL_S2S_SECRET)
    headers = {"X-Internal-Token": token}
    
    with httpx.Client() as client:
        response = client.get(url, headers=headers, params=params, timeout=30.0)
        response.raise_for_status()
        return response.json()

print("=" * 80)
print("VERIFYING DEPARTMENT SOURCEKEY VALUES")
print("=" * 80)

# Fetch all departments from Nostradamus
print("\nFetching departments from Nostradamus API...")
depts_response = fetch_from_nostradamus("/nostradamus/departments")
depts_nostra = depts_response.get("data", [])

print(f"Total departments in Nostradamus: {len(depts_nostra)}")

# Get all departments from our DB
print("\nFetching departments from our database...")
depts_db = db.execute(text("""
    SELECT 
        d.DepartmentId,
        d.SourceKey,
        d.Name,
        o.AccountantId,
        o.Name as OfficeName
    FROM workforce.Departments d
    JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
    ORDER BY o.AccountantId, d.SourceKey
""")).fetchall()

print(f"Total departments in our DB: {len(depts_db)}")

# Create mapping: office_id -> department_id -> department_name
nostra_map = {}
for dept in depts_nostra:
    office_id = str(dept.get("office_id") or dept.get("filiaal_id") or "")
    dept_id = str(dept.get("department_id") or dept.get("id") or dept.get("afdeling_id") or "")
    dept_name = dept.get("department_name") or dept.get("name") or dept.get("afdeling_name") or ""
    
    if office_id and dept_id:
        if office_id not in nostra_map:
            nostra_map[office_id] = {}
        nostra_map[office_id][dept_id] = dept_name

# Check the 3 problematic offices
print("\n" + "=" * 80)
print("CHECKING THE 3 PROBLEMATIC OFFICES:")
print("=" * 80)

problem_offices = [
    ("MT Den Haag", "2"),
    ("MT Amersfoort", "3"),
    ("MT Arnhem", "6")
]

for office_name, accountant_id in problem_offices:
    print(f"\n{'-' * 80}")
    print(f"Office: {office_name} (AccountantId={accountant_id})")
    print("-" * 80)
    
    # What we have in DB
    db_depts = [d for d in depts_db if str(d[3]) == accountant_id]
    print(f"\nOur Database ({len(db_depts)} department(s)):")
    for dept in db_depts:
        print(f"  SourceKey: {dept[1]}, Name: {dept[2]}")
    
    # What Nostradamus has
    nostra_depts = nostra_map.get(accountant_id, {})
    print(f"\nNostradamus API ({len(nostra_depts)} department(s)):")
    for dept_id, dept_name in nostra_depts.items():
        print(f"  department_id: {dept_id}, Name: {dept_name}")
    
    # Check if SourceKey matches department_id
    print(f"\nComparison:")
    if db_depts and nostra_depts:
        db_sourcekey = str(db_depts[0][1])
        nostra_dept_ids = list(nostra_depts.keys())
        
        if db_sourcekey in nostra_dept_ids:
            print(f"  [OK] SourceKey '{db_sourcekey}' matches Nostradamus department_id")
        else:
            print(f"  [X] SourceKey '{db_sourcekey}' does NOT match any Nostradamus department_id")
            print(f"      Nostradamus has: {nostra_dept_ids}")
            print(f"      Expected SourceKey should be: {nostra_dept_ids[0] if nostra_dept_ids else 'N/A'}")

# Check ALL departments to see the pattern
print("\n" + "=" * 80)
print("CHECKING ALL DEPARTMENTS FOR SOURCEKEY MISMATCHES:")
print("=" * 80)

mismatches = []
for dept_db in depts_db:
    accountant_id = str(dept_db[3])
    sourcekey = str(dept_db[1])
    dept_name = dept_db[2]
    
    nostra_depts = nostra_map.get(accountant_id, {})
    if sourcekey not in nostra_depts:
        # Check if there's a department with this name but different ID
        matching_name = None
        for dept_id, name in nostra_depts.items():
            if name == dept_name:
                matching_name = dept_id
                break
        
        if matching_name:
            mismatches.append({
                "office": dept_db[4],
                "accountant_id": accountant_id,
                "db_sourcekey": sourcekey,
                "db_name": dept_name,
                "nostra_dept_id": matching_name,
                "nostra_name": nostra_depts[matching_name]
            })

if mismatches:
    print(f"\nFound {len(mismatches)} department(s) with SourceKey mismatches:")
    for m in mismatches:
        print(f"\n  Office: {m['office']} (AccountantId={m['accountant_id']})")
        print(f"    Our DB: SourceKey={m['db_sourcekey']}, Name={m['db_name']}")
        print(f"    Nostradamus: department_id={m['nostra_dept_id']}, Name={m['nostra_name']}")
        print(f"    [X] SourceKey should be '{m['nostra_dept_id']}', not '{m['db_sourcekey']}'")
else:
    print("\n[OK] All departments have correct SourceKey values!")

db.close()

