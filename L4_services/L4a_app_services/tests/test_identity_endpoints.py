"""Quick test script for identity endpoints.

Usage:
    pip install requests
    python test_identity_endpoints.py

Make sure L4a is running:
    cd L4_services/L4a_app_services
    uvicorn app.main:app --reload --port 8000
"""
import json
from datetime import datetime, timezone
from uuid import uuid4

try:
    import requests
except ImportError:
    print("[ERROR] Please install requests: pip install requests")
    exit(1)

# Configuration
BASE_URL = "http://localhost:8000"
SYNC_ENDPOINT = f"{BASE_URL}/internal/identity/sync"
EFFECTIVE_ENDPOINT = f"{BASE_URL}/internal/identity/effective"

# Test data
test_entra_oid = uuid4()
test_email = "test.user@example.com"
test_group_id = uuid4()

# Test 1: POST /internal/identity/sync
print("=" * 60)
print("Test 1: POST /internal/identity/sync")
print("=" * 60)

sync_request = {
    "entra": {
        "tenant_id": str(uuid4()),
        "object_id": str(test_entra_oid),
        "email": test_email,
        "display_name": "Test User",
        "department": "Operations NL",
        "groups": [str(test_group_id)],
        "token_issued_at": datetime.now(timezone.utc).isoformat(),
    },
    "request_context": {
        "correlation_id": f"test-{uuid4()}",
        "ip": "127.0.0.1",
        "user_agent": "test-script/1.0",
    },
}

try:
    response = requests.post(SYNC_ENDPOINT, json=sync_request, timeout=10)
    print(f"Status Code: {response.status_code}")
    print(f"Response: {json.dumps(response.json(), indent=2, default=str)}")
    
    if response.status_code == 200:
        data = response.json()
        user_id = data["access_profile"]["user"]["user_id"]
        print(f"\n[SUCCESS] Sync successful! User ID: {user_id}")
        print(f"   Roles: {len(data['access_profile']['roles'])}")
        print(f"   Permissions: {len(data['access_profile']['permissions'])}")
    else:
        print(f"\n[FAILED] Sync failed: {response.text}")
except requests.exceptions.ConnectionError:
    print("[ERROR] Connection error - Is L4a running on http://localhost:8000?")
except Exception as e:
    print(f"[ERROR] Error: {e}")

print("\n")

# Test 2: GET /internal/identity/effective (if sync succeeded)
if response.status_code == 200:
    data = response.json()
    user_id = data["access_profile"]["user"]["user_id"]
    
    print("=" * 60)
    print("Test 2: GET /internal/identity/effective")
    print("=" * 60)
    
    try:
        effective_response = requests.get(
            EFFECTIVE_ENDPOINT,
            params={
                "user_id": user_id,
                "correlation_id": f"test-effective-{uuid4()}",
            },
            timeout=10,
        )
        print(f"Status Code: {effective_response.status_code}")
        print(f"Response: {json.dumps(effective_response.json(), indent=2, default=str)}")
        
        if effective_response.status_code == 200:
            print(f"\n[SUCCESS] Effective identity retrieved successfully!")
        else:
            print(f"\n[FAILED] Failed: {effective_response.text}")
    except Exception as e:
        print(f"❌ Error: {e}")

print("\n")
print("=" * 60)
print("Testing complete!")
print("=" * 60)

