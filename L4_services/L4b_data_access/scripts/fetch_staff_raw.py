#!/usr/bin/env python3
"""
Fetch Nostradamus staff/employees API and save the exact query + raw response to a JSON file.
Use for logging and sharing with Nostradamus tech support when debugging API issues.

Usage (from repo root or L4b_data_access):
  cd L4_services/L4b_data_access
  python scripts/fetch_staff_raw.py [--output path/to/output.json]

Requires NOSTRADAMUS_SUBDOMAIN and NOSTRADAMUS_API_TOKEN in env or .env.
Output file defaults to: nostradamus_staff_raw_<YYYYMMDD_HHMMSS>.json
"""

import argparse
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

# Allow importing app when run as script
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import httpx


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Fetch Nostradamus staff API and save query + raw response to JSON"
    )
    parser.add_argument(
        "--output",
        "-o",
        default=None,
        help="Output JSON file path (default: nostradamus_staff_raw_<timestamp>.json in current dir)",
    )
    args = parser.parse_args()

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

    # Same query as L4b client: staff element, skipCustomParams=0 for custom fields (VOG, BHV, etc.)
    base_url = f"https://{subdomain}.nostradamus.nu/index2.php"
    params = {
        "option": "com_webservices",
        "controller": "json",
        "method": "hours.board.fetch",
        "element": "staff",
        "skipCustomParams": "0",
    }
    url = f"{base_url}?{urlencode(params)}"

    headers_sent = {
        "api-key": token,
        "Content-Type": "application/json",
        "Accept": "application/json",
    }

    # For the log file: redact token so it's safe to send to Nostradamus
    query_for_log = {
        "method": "GET",
        "url": url,
        "query_parameters": params,
        "headers_sent": {
            "api-key": "[REDACTED]",
            "Content-Type": headers_sent["Content-Type"],
            "Accept": headers_sent["Accept"],
        },
        "note": "Same request as L4b GET /nostradamus/staff (staff element, skipCustomParams=0).",
    }

    print("Requesting staff endpoint...", flush=True)
    try:
        with httpx.Client(timeout=30.0, follow_redirects=True) as client:
            response = client.get(url, headers=headers_sent)
    except Exception as e:
        error_payload = {
            "query": query_for_log,
            "response": None,
            "error": str(e),
            "error_type": type(e).__name__,
        }
        out_path = args.output or f"nostradamus_staff_raw_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(error_payload, f, indent=2, default=str)
        print(f"Request failed. Query + error written to: {out_path}", file=sys.stderr)
        sys.exit(1)

    # Build raw response for log
    try:
        body = response.json()
    except Exception:
        body = response.text

    response_for_log = {
        "status_code": response.status_code,
        "reason_phrase": response.reason_phrase,
        "response_headers": dict(response.headers),
        "body": body,
    }

    payload = {
        "query": query_for_log,
        "response": response_for_log,
        "captured_at_utc": datetime.now(timezone.utc).isoformat(),
    }

    out_path = args.output or f"nostradamus_staff_raw_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2, default=str)

    print(f"Query and raw response written to: {out_path}")
    print(f"  Status: {response.status_code} {response.reason_phrase}")
    if isinstance(body, list):
        print(f"  Body: list of {len(body)} records")
    elif isinstance(body, dict) and "data" in body:
        print(f"  Body: object with 'data' list of {len(body.get('data', []))} records")
    else:
        print(f"  Body: {type(body).__name__}")


if __name__ == "__main__":
    main()
