"""Test script to call sync endpoint and show headers."""
import requests
import json
from datetime import datetime, timezone
from uuid import uuid4

url = "http://127.0.0.1:8010/internal/identity/sync"

payload = {
    "entra": {
        "tenant_id": str(uuid4()),
        "object_id": "00000000-0000-0000-0000-000000000001",
        "email": "test@example.com",
        "display_name": "Test User",
        "department": "Operations NL",
        "groups": [],
        "token_issued_at": datetime.now(timezone.utc).isoformat(),
    },
    "request_context": {
        "correlation_id": "test-123",
        "ip": "127.0.0.1",
        "user_agent": "test-script",
    },
}

try:
    response = requests.post(url, json=payload)
    print("=" * 80)
    print("SYNC ENDPOINT RESPONSE")
    print("=" * 80)
    print(f"Status Code: {response.status_code}")
    print(f"Server PID: {response.headers.get('X-Server-PID', 'N/A')}")
    print()
    print("Response JSON:")
    print(json.dumps(response.json(), indent=2))
except Exception as e:
    print(f"Error: {e}")
    import traceback
    traceback.print_exc()

