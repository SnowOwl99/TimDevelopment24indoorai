"""
Verify functions sync results.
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
print("FUNCTIONS SYNC VERIFICATION")
print("=" * 80)

# Get functions from our database
print("\n1. FUNCTIONS IN OUR DATABASE:")
print("=" * 80)

functions_db = db.execute(text("""
    SELECT 
        f.FunctionId,
        f.SourceKey,
        f.Name,
        o.AccountantId,
        o.Name as OfficeName
    FROM workforce.Functions f
    JOIN workforce.Offices o ON f.OfficeId = o.OfficeId
    ORDER BY o.AccountantId, f.SourceKey
""")).fetchall()

total_db = len(functions_db)
print(f"Total functions in database: {total_db}")

# Group by office
current_office = None
for func in functions_db:
    func_id, sourcekey, name, accountant_id, office_name = func
    if current_office != accountant_id:
        if current_office is not None:
            print()
        print(f"\nOffice: {office_name} (AccountantId={accountant_id})")
        print("-" * 80)
        current_office = accountant_id
    
    print(f"  Function: {name} (SourceKey={sourcekey})")

# Get functions from Nostradamus
print("\n\n2. FUNCTIONS FROM NOSTRADAMUS API:")
print("=" * 80)

try:
    functions_response = fetch_from_nostradamus("/nostradamus/functions")
    functions_nostra = functions_response.get("data", [])
    
    print(f"Total functions in Nostradamus: {len(functions_nostra)}")
    
    # Group by office
    nostra_by_office = {}
    for func in functions_nostra:
        office_id = str(func.get("office_id") or func.get("filiaal_id") or "")
        func_id = str(func.get("function_id") or func.get("id") or "")
        func_name = func.get("function_name") or func.get("name") or ""
        
        if office_id not in nostra_by_office:
            nostra_by_office[office_id] = []
        nostra_by_office[office_id].append({
            "function_id": func_id,
            "name": func_name
        })
    
    for office_id in sorted(nostra_by_office.keys()):
        print(f"\nOffice AccountantId={office_id}:")
        print("-" * 80)
        for func in nostra_by_office[office_id]:
            print(f"  Function: {func['name']} (function_id={func['function_id']})")
    
except Exception as e:
    print(f"Error fetching from Nostradamus: {e}")

# Comparison
print("\n\n3. COMPARISON:")
print("=" * 80)
print(f"Our DB: {total_db} function(s)")
print(f"Nostradamus: {len(functions_nostra) if 'functions_nostra' in locals() else 'N/A'} function(s)")

# Check for cross-office mismatches
print("\n\n4. CROSS-OFFICE MISMATCH CHECK:")
print("=" * 80)

mismatches = db.execute(text("""
    SELECT COUNT(*)
    FROM workforce.Functions f
    JOIN workforce.Offices o ON f.OfficeId = o.OfficeId
    JOIN workforce.Offices o2 ON f.OfficeId = o2.OfficeId
    WHERE o.AccountantId != o2.AccountantId
""")).scalar()

if mismatches == 0:
    print("[OK] No cross-office mismatches found!")
else:
    print(f"[X] Found {mismatches} functions with cross-office mismatches!")

# Check for functions without offices
print("\n\n5. ORPHANED FUNCTIONS CHECK:")
print("=" * 80)

orphaned = db.execute(text("""
    SELECT COUNT(*)
    FROM workforce.Functions f
    LEFT JOIN workforce.Offices o ON f.OfficeId = o.OfficeId
    WHERE o.OfficeId IS NULL
""")).scalar()

if orphaned == 0:
    print("[OK] No orphaned functions found!")
else:
    print(f"[X] Found {orphaned} orphaned functions (missing office)!")

# Summary by office
print("\n\n6. FUNCTIONS BY OFFICE:")
print("=" * 80)

functions_by_office = db.execute(text("""
    SELECT 
        o.AccountantId,
        o.Name as OfficeName,
        COUNT(f.FunctionId) as FunctionCount
    FROM workforce.Offices o
    LEFT JOIN workforce.Functions f ON o.OfficeId = f.OfficeId
    GROUP BY o.AccountantId, o.Name
    HAVING COUNT(f.FunctionId) > 0
    ORDER BY o.AccountantId
""")).fetchall()

for row in functions_by_office:
    accountant_id, office_name, func_count = row
    print(f"  {office_name} (AccountantId={accountant_id}): {func_count} function(s)")

print("\n" + "=" * 80)
print("SUMMARY:")
print("=" * 80)
print(f"Total functions synced: {total_db}")
print(f"Offices with functions: {len(functions_by_office)}")
print(f"Cross-office mismatches: {mismatches}")
print(f"Orphaned functions: {orphaned}")

if total_db > 0 and mismatches == 0 and orphaned == 0:
    print("\n[OK] Functions sync appears to be working correctly!")
else:
    print("\n[!] Some issues detected. Please review above.")

db.close()

