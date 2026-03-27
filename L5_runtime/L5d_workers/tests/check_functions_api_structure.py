"""
Check the structure of functions returned by Nostradamus API.
"""

import sys
from pathlib import Path
import os
from dotenv import load_dotenv
import httpx
import hmac
import hashlib
import time
import json

_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config

config = load_config()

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
print("CHECKING FUNCTIONS API STRUCTURE")
print("=" * 80)

try:
    functions_response = fetch_from_nostradamus("/nostradamus/functions")
    functions_nostra = functions_response.get("data", [])
    
    print(f"\nTotal functions: {len(functions_nostra)}")
    
    # Check first few functions to see structure
    print("\nFirst 5 functions (showing all fields):")
    print("-" * 80)
    for i, func in enumerate(functions_nostra[:5]):
        print(f"\nFunction {i+1}:")
        for key, value in func.items():
            print(f"  {key}: {value}")
    
    # Check how many have office_id
    with_office_id = [f for f in functions_nostra if f.get("office_id") or f.get("filiaal_id")]
    without_office_id = [f for f in functions_nostra if not (f.get("office_id") or f.get("filiaal_id"))]
    
    print(f"\n\nFunctions with office_id: {len(with_office_id)}")
    print(f"Functions without office_id: {len(without_office_id)}")
    
    if without_office_id:
        print("\nSample functions without office_id:")
        for func in without_office_id[:3]:
            print(f"  {func.get('function_name') or func.get('name')}: {list(func.keys())}")
    
    # Check field names
    print("\n\nField name analysis:")
    print("-" * 80)
    all_keys = set()
    for func in functions_nostra:
        all_keys.update(func.keys())
    
    print(f"All field names found: {sorted(all_keys)}")
    
    # Check which fields are used for office_id
    office_id_fields = ["office_id", "filiaal_id", "Office_id", "Filiaal_id"]
    print(f"\nChecking office_id fields:")
    for field in office_id_fields:
        count = len([f for f in functions_nostra if f.get(field)])
        print(f"  {field}: {count} functions have this field")
    
    # Check which fields are used for function_id
    func_id_fields = ["function_id", "id", "functie_id"]
    print(f"\nChecking function_id fields:")
    for field in func_id_fields:
        count = len([f for f in functions_nostra if f.get(field)])
        print(f"  {field}: {count} functions have this field")
    
    # Check which fields are used for function_name
    func_name_fields = ["function_name", "name", "functie_name"]
    print(f"\nChecking function_name fields:")
    for field in func_name_fields:
        count = len([f for f in functions_nostra if f.get(field)])
        print(f"  {field}: {count} functions have this field")

except Exception as e:
    print(f"Error: {e}")
    import traceback
    traceback.print_exc()

