#!/usr/bin/env python3
"""
Fetch Nostradamus staff (element=staff) and print ONE employee's raw JSON to stdout.
Use to verify which fields the Nostradamus employees/staff endpoint actually returns.

Usage (from L4b_data_access dir):
  python scripts/fetch_one_staff_raw.py

Requires NOSTRADAMUS_SUBDOMAIN and NOSTRADAMUS_API_TOKEN in env or .env.
"""

import json
import os
import sys
from pathlib import Path
from urllib.parse import urlencode

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import httpx


def main() -> None:
    subdomain = os.environ.get("NOSTRADAMUS_SUBDOMAIN", "").strip()
    token = os.environ.get("NOSTRADAMUS_API_TOKEN", "").strip()
    if not subdomain or not token:
        try:
            from app.core.config import settings
            subdomain = (subdomain or getattr(settings, "nostradamus_subdomain", "")) or ""
            token = (token or getattr(settings, "nostradamus_api_token", "")) or ""
        except Exception as e:
            print(f"Could not load config: {e}", file=sys.stderr)
        if not subdomain or not token:
            print("Set NOSTRADAMUS_SUBDOMAIN and NOSTRADAMUS_API_TOKEN (or use .env)", file=sys.stderr)
            sys.exit(1)

    base_url = f"https://{subdomain}.nostradamus.nu/index2.php"
    params = {
        "option": "com_webservices",
        "controller": "json",
        "method": "hours.board.fetch",
        "element": "staff",
        "skipCustomParams": "0",
    }
    url = f"{base_url}?{urlencode(params)}"
    headers = {"api-key": token, "Content-Type": "application/json", "Accept": "application/json"}

    print("Requesting Nostradamus staff endpoint (element=staff)...", file=sys.stderr)
    try:
        with httpx.Client(timeout=30.0, follow_redirects=True) as client:
            response = client.get(url, headers=headers)
    except Exception as e:
        print(f"Request failed: {e}", file=sys.stderr)
        sys.exit(1)

    if response.status_code != 200:
        print(f"HTTP {response.status_code}: {response.text[:500]}", file=sys.stderr)
        sys.exit(1)

    try:
        body = response.json()
    except Exception:
        print("Response is not JSON", file=sys.stderr)
        sys.exit(1)

    # Handle list or { data: list }
    records = body if isinstance(body, list) else body.get("data", [])
    if not records:
        print("No records in response.", file=sys.stderr)
        sys.exit(1)

    one = records[0]
    print("--- One employee (first record) from Nostradamus element=staff ---", file=sys.stderr)
    print(json.dumps(one, indent=2, default=str))


if __name__ == "__main__":
    main()
