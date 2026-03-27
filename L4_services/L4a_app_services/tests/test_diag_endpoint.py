"""Test script to call the diagnostic endpoint."""
import requests
import json

url = "http://127.0.0.1:8010/internal/diag/runtime"

try:
    response = requests.get(url)
    print("=" * 80)
    print("DIAGNOSTIC ENDPOINT RESPONSE")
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

