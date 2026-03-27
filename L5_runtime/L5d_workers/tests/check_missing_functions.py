"""Check which functions from Nostradamus are missing in our database."""

import sys
from pathlib import Path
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

config = load_config()
init_database(config.database_url)
db = get_db_session()

# S2S authentication
SERVICE_ID = "l5d-workers"
L4B_URL = config.l4b_data_access_url
INTERNAL_S2S_SECRET = config.internal_s2s_secret

def generate_s2s_token(service_id: str, secret: str) -> str:
    timestamp = str(int(time.time()))
    message = f"{service_id}:{timestamp}"
    signature = hmac.new(
        secret.encode('utf-8'),
        message.encode('utf-8'),
        hashlib.sha256
    ).hexdigest()
    return f"{service_id}:{timestamp}:{signature}"

def fetch_from_nostradamus(endpoint: str, params: dict = None):
    url = f"{L4B_URL}{endpoint}"
    token = generate_s2s_token(SERVICE_ID, INTERNAL_S2S_SECRET)
    headers = {"X-Internal-Token": token}
    
    with httpx.Client() as client:
        response = client.get(url, headers=headers, params=params, timeout=30.0)
        response.raise_for_status()
        return response.json()

print("=" * 80)
print("CHECKING MISSING FUNCTIONS")
print("=" * 80)

# Get all function SourceKeys from our database
functions_db = db.execute(text("""
    SELECT SourceKey FROM workforce.Functions
    WHERE SourceSystem = 'nostradamus'
""")).fetchall()
db_sourcekeys = {str(row[0]) for row in functions_db}

print(f"Functions in our database: {len(db_sourcekeys)}")

# Get all functions from Nostradamus
functions_response = fetch_from_nostradamus("/nostradamus/functions")
functions_nostra = functions_response.get("data", [])

print(f"Functions in Nostradamus: {len(functions_nostra)}")

# Find missing functions
missing = []
for func in functions_nostra:
    func_id = str(func.get("function_id") or "")
    if func_id and func_id not in db_sourcekeys:
        missing.append({
            "function_id": func_id,
            "function_name": func.get("function_name", ""),
            "department_id": func.get("department_id"),
            "function_accountant": func.get("function_accountant", ""),
        })

print(f"\nMissing functions: {len(missing)}")
print("=" * 80)

if missing:
    print("\nMissing functions (function_id, name, department_id):")
    print("-" * 80)
    for func in missing[:30]:  # Show first 30
        print(f"  function_id={func['function_id']:>3}, name='{func['function_name']:30}', department_id={func['department_id']}")
    
    if len(missing) > 30:
        print(f"\n  ... and {len(missing) - 30} more")
    
    # Check if departments exist for missing functions
    print("\n\nChecking if departments exist for missing functions:")
    print("-" * 80)
    
    missing_dept_ids = {str(f["department_id"]) for f in missing if f["department_id"]}
    if missing_dept_ids:
        # Build IN clause manually to avoid SQLAlchemy tuple issue
        placeholders = ",".join([f"'{dept_id}'" for dept_id in missing_dept_ids])
        dept_check = db.execute(text(f"""
            SELECT SourceKey, Name FROM workforce.Departments
            WHERE SourceSystem = 'nostradamus' AND SourceKey IN ({placeholders})
        """)).fetchall()
    else:
        dept_check = []
    
    existing_dept_ids = {str(row[0]) for row in dept_check}
    missing_dept_ids_set = missing_dept_ids
    
    print(f"Missing functions reference {len(missing_dept_ids_set)} unique department_id(s)")
    print(f"Of those, {len(existing_dept_ids)} departments exist in our database")
    print(f"Missing departments: {len(missing_dept_ids_set - existing_dept_ids)}")
    
    if missing_dept_ids_set - existing_dept_ids:
        print("\nMissing department IDs:")
        for dept_id in sorted(missing_dept_ids_set - existing_dept_ids):
            funcs_with_dept = [f for f in missing if str(f.get("department_id")) == dept_id]
            print(f"  department_id={dept_id}: {len(funcs_with_dept)} function(s) - {', '.join([f['function_name'] for f in funcs_with_dept[:3]])}")
else:
    print("\n[OK] All functions are synced!")

db.close()

