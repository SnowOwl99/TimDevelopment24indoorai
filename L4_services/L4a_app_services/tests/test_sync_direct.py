"""Test script to call the identity sync endpoint directly with proper S2S auth."""
import requests
import json
import hmac
import hashlib
import time

# Configuration
L4A_URL = "http://localhost:8000"
S2S_SECRET = "dev-internal-secret-change-in-production-min-32-chars"
SERVICE_ID = "l3-gateway"

def generate_internal_token():
    """Generate internal S2S token."""
    timestamp = int(time.time())
    message = f"{SERVICE_ID}:{timestamp}"
    signature = hmac.new(
        S2S_SECRET.encode(),
        message.encode(),
        hashlib.sha256
    ).hexdigest()
    return f"{SERVICE_ID}:{timestamp}:{signature}"

# Test data
test_request = {
    "entra": {
        "tenant_id": "00000000-0000-0000-0000-000000000000",
        "object_id": "405f0f0d-7398-476f-bcd7-42a416454c0f",
        "email": "test@example.com",
        "display_name": "Test User",
        "department": "Operations NL",
        "groups": [],
        "token_issued_at": "2026-01-22T12:00:00Z"
    },
    "request_context": {
        "correlation_id": "test-direct-123",
        "ip": "127.0.0.1",
        "user_agent": "test-script"
    }
}

# Generate token
token = generate_internal_token()

# Make request
url = f"{L4A_URL}/internal/identity/sync"
headers = {
    "Content-Type": "application/json",
    "X-Internal-Token": token
}

print("=" * 80)
print("TESTING L4A IDENTITY SYNC ENDPOINT")
print("=" * 80)
print(f"URL: {url}")
print(f"Token: {token[:50]}...")
print(f"Request: {json.dumps(test_request, indent=2)}")
print()

try:
    response = requests.post(url, json=test_request, headers=headers, timeout=10)
    print(f"Status Code: {response.status_code}")
    print(f"Response Headers: {dict(response.headers)}")
    print()
    
    if response.ok:
        print("SUCCESS!")
        print("Response:")
        print(json.dumps(response.json(), indent=2))
    else:
        print("ERROR!")
        print(f"Response Text: {response.text}")
        try:
            error_json = response.json()
            print(f"Error JSON: {json.dumps(error_json, indent=2)}")
        except:
            pass
except Exception as e:
    print(f"EXCEPTION: {e}")
    import traceback
    traceback.print_exc()

