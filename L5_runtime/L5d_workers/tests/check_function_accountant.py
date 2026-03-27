"""Check function_accountant field in functions API."""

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

config = load_config()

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

token = generate_s2s_token(SERVICE_ID, INTERNAL_S2S_SECRET)
headers = {"X-Internal-Token": token}

response = httpx.get(f"{L4B_URL}/nostradamus/functions", headers=headers, timeout=30.0)
data = response.json().get("data", [])

print("Sample functions with function_accountant:")
print("-" * 80)
for f in data[:15]:
    func_name = f.get("function_name")
    func_accountant = f.get("function_accountant")
    dept_id = f.get("department_id")
    func_id = f.get("function_id")
    print(f"  {func_name} (function_id={func_id}): function_accountant='{func_accountant}', department_id={dept_id}")

print(f"\nFunctions with non-empty function_accountant: {len([f for f in data if f.get('function_accountant')])}")
print(f"Functions with empty function_accountant: {len([f for f in data if not f.get('function_accountant')])}")

# Check if we can use department_id to find office
print("\n\nChecking if we can use department_id to find office:")
print("-" * 80)
print("Sample: function with department_id=17")
sample = [f for f in data if f.get("department_id") == 17][:3]
for f in sample:
    print(f"  {f.get('function_name')}: department_id={f.get('department_id')}")

