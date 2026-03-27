"""
Check what departments the Nostradamus API returns, especially for HQ (office_id=22).
"""

import os
import sys
import requests
from pathlib import Path
from dotenv import load_dotenv

# Add project root to path
_project_root = Path(__file__).parent.parent.parent
sys.path.insert(0, str(_project_root))

# Load environment variables
env_file = _project_root / "env" / "dev" / "data-access.env"
if env_file.exists():
    load_dotenv(env_file)
else:
    print(f"Warning: {env_file} not found, using system environment variables")

l4b_url = os.getenv("L4B_DATA_ACCESS_URL", "http://localhost:8002")
internal_secret = os.getenv("INTERNAL_S2S_SECRET", "dev-internal-secret-change-in-production-min-32-chars")

print(f"Connecting to L4b at: {l4b_url}")
print()

# Generate S2S token (format: service_id:timestamp:signature)
import hmac
import hashlib
import time

service_id = "l5d-workers"  # Service ID for workers (must match ALLOWED_INTERNAL_SERVICES)
timestamp = str(int(time.time()))
message = f"{service_id}:{timestamp}"
signature = hmac.new(
    internal_secret.encode('utf-8'),
    message.encode('utf-8'),
    hashlib.sha256
).hexdigest()

token = f"{service_id}:{timestamp}:{signature}"

headers = {
    "X-Internal-Token": token,
}

try:
    print("Fetching departments from Nostradamus API via L4b...")
    response = requests.get(
        f"{l4b_url}/nostradamus/departments",
        headers=headers,
        timeout=30
    )
    
    if response.status_code != 200:
        print(f"ERROR: API returned status {response.status_code}")
        print(f"Response: {response.text}")
        sys.exit(1)
    
    data = response.json()
    
    print(f"API Response structure: {type(data)}")
    if isinstance(data, dict):
        print(f"Keys: {list(data.keys())}")
        if "data" in data:
            departments = data["data"]
            print(f"Found {len(departments)} departments in API response")
        else:
            departments = [data]
            print("Response is a single object, treating as list")
    elif isinstance(data, list):
        departments = data
        print(f"Found {len(departments)} departments in API response (direct list)")
    else:
        print(f"Unexpected response type: {type(data)}")
        print(f"Response: {data}")
        sys.exit(1)
    
    print()
    print("=" * 80)
    print("All departments from API:")
    print("=" * 80)
    
    # Group by office_id
    by_office = {}
    hq_departments = []
    
    for dept in departments:
        office_id = dept.get("office_id") or dept.get("filiaal_id")
        dept_name = dept.get("department_name") or dept.get("name") or dept.get("afdeling_name")
        dept_id = dept.get("department_id") or dept.get("id") or dept.get("afdeling_id")
        dept_ref = dept.get("department_reference") or dept.get("reference") or dept.get("afdeling_reference")
        
        if office_id not in by_office:
            by_office[office_id] = []
        
        by_office[office_id].append({
            "name": dept_name,
            "id": dept_id,
            "reference": dept_ref,
            "raw": dept
        })
        
        # Check for HQ (office_id = 22)
        if str(office_id) == "22":
            hq_departments.append({
                "name": dept_name,
                "id": dept_id,
                "reference": dept_ref,
                "raw": dept
            })
    
    print(f"\nTotal departments: {len(departments)}")
    print(f"Offices with departments: {len(by_office)}")
    print()
    
    # Show HQ departments specifically
    print("=" * 80)
    print(f"HQ (office_id=22) departments: {len(hq_departments)}")
    print("=" * 80)
    if hq_departments:
        for dept in hq_departments:
            print(f"  - {dept['name']} (id: {dept['id']}, ref: {dept['reference'] or 'N/A'})")
            print(f"    Raw keys: {list(dept['raw'].keys())}")
    else:
        print("  No departments found for office_id=22")
        print()
        print("Checking all office_ids in response:")
        for office_id, depts in sorted(by_office.items()):
            print(f"  office_id={office_id}: {len(depts)} department(s)")
            for d in depts:
                print(f"    - {d['name']}")
    
    print()
    print("=" * 80)
    print("Departments by office_id:")
    print("=" * 80)
    for office_id in sorted(by_office.keys(), key=lambda x: str(x) if x else ""):
        depts = by_office[office_id]
        print(f"\noffice_id={office_id}: {len(depts)} department(s)")
        for d in depts:
            print(f"  - {d['name']} (id: {d['id']}, ref: {d['reference'] or 'N/A'})")
    
except Exception as e:
    print(f"ERROR: {e}", file=sys.stderr)
    import traceback
    traceback.print_exc()
    sys.exit(1)

