#!/usr/bin/env python3
"""
One-off script: call Nostradamus planning API and print one raw response.
Use to verify exact format of planning_start, planning_end (DATETIME per SDK).

Usage (from repo root or L4b_data_access):
  cd L4_services/L4b_data_access
  python scripts/fetch_planning_raw.py [--start YYYY-MM-DD] [--end YYYY-MM-DD]

Requires NOSTRADAMUS_SUBDOMAIN and NOSTRADAMUS_API_TOKEN in env or .env.
"""

import argparse
import json
import os
import sys
from datetime import datetime, timedelta
from pathlib import Path

# Allow importing app when run as script
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import httpx


def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch one raw planning response from Nostradamus")
    parser.add_argument("--start", default=None, help="Start date YYYY-MM-DD (default: 7 days ago)")
    parser.add_argument("--end", default=None, help="End date YYYY-MM-DD (default: 28 days ahead)")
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

    today = datetime.now().date()
    start = args.start or (today - timedelta(days=7)).isoformat()
    end = args.end or (today + timedelta(days=28)).isoformat()

    base_url = f"https://{subdomain}.nostradamus.nu/index2.php"
    params = {
        "option": "com_webservices",
        "controller": "json",
        "method": "hours.board.fetch",
        "element": "planning",
        "start": start,
        "end": end,
    }
    url = f"{base_url}?{'&'.join(f'{k}={v}' for k, v in params.items())}"
    print(f"URL: {url}\n", flush=True)

    with httpx.Client(timeout=30.0, follow_redirects=True) as client:
        r = client.get(
            url,
            headers={
                "api-key": token,
                "Accept": "application/json",
            },
        )
    r.raise_for_status()

    if "application/json" not in (r.headers.get("content-type") or ""):
        print("Response is not JSON:", r.text[:500])
        sys.exit(1)

    data = r.json()
    # API can return list or {"data": [...]}
    if isinstance(data, dict) and "data" in data:
        records = data["data"]
    elif isinstance(data, list):
        records = data
    else:
        print("Unexpected shape:", type(data), json.dumps(data, indent=2)[:2000])
        sys.exit(1)

    print(f"Total records: {len(records)}\n")
    if not records:
        print("No planning records in range.")
        return

    # Classify formats: time-only (HH:MM:SS), full datetime (YYYY-MM-DD ...), or overnight (HH >= 24)
    import re
    time_only_re = re.compile(r"^\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?$")  # 09:00:00 or 32:00:00
    datetime_re = re.compile(r"^\d{4}-\d{2}-\d{2}[T\s]\d{1,2}:\d{2}")  # 2026-01-29 09:00:00 or 2026-01-29T09:00

    def classify(v):
        if v is None or (isinstance(v, str) and not v.strip()):
            return "empty"
        s = str(v).strip()
        if datetime_re.match(s):
            return "datetime"
        if time_only_re.match(s):
            h = int(s.split(":")[0])
            return "overnight" if h >= 24 else "time_only"
        return "other"

    counts = {"start_time_only": 0, "start_datetime": 0, "end_time_only": 0, "end_datetime": 0, "end_overnight": 0}
    overnight_example = None
    datetime_example = None

    for rec in records:
        s_start = rec.get("planning_start")
        s_end = rec.get("planning_end")
        c_start = classify(s_start)
        c_end = classify(s_end)
        if c_start == "time_only":
            counts["start_time_only"] += 1
        elif c_start == "datetime":
            counts["start_datetime"] += 1
        if c_end == "time_only":
            counts["end_time_only"] += 1
        elif c_end == "datetime":
            counts["end_datetime"] += 1
        elif c_end == "overnight":
            counts["end_overnight"] += 1
            if overnight_example is None:
                overnight_example = rec
        if c_start == "datetime" or c_end == "datetime":
            if datetime_example is None:
                datetime_example = rec

    print("--- Format summary (what Nostradamus actually returns) ---")
    print(f"  planning_start: time_only={counts['start_time_only']}, datetime={counts['start_datetime']}")
    print(f"  planning_end:   time_only={counts['end_time_only']}, datetime={counts['end_datetime']}, overnight (e.g. 32:00)={counts['end_overnight']}")
    if counts["start_datetime"] or counts["end_datetime"]:
        print("  -> At least some values are full DATETIME.")
    elif counts["start_time_only"] or counts["end_time_only"] or counts["end_overnight"]:
        print("  -> All values in this response are TIME-only (or overnight HH>=24). SDK says DATETIME; JSON may serialize as time.")
    print()

    first = records[0]
    print("--- First record (raw) ---")
    print(json.dumps(first, indent=2, default=str))
    print("\n--- planning_start / planning_end (value + type) ---")
    for key in ("planning_start", "planning_end", "planning_date"):
        val = first.get(key)
        print(f"  {key}: {repr(val)}  (type: {type(val).__name__})")
    print("\n--- All keys in first record ---")
    print("  ", list(first.keys()))

    if overnight_example is not None:
        print("\n--- One record with overnight planning_end (e.g. 32:00:00) ---")
        print(json.dumps(overnight_example, indent=2, default=str))
        for key in ("planning_start", "planning_end", "planning_date"):
            val = overnight_example.get(key)
            print(f"  {key}: {repr(val)}  (type: {type(val).__name__})")

    if datetime_example is not None and datetime_example is not first:
        print("\n--- One record with full DATETIME format (if different from first) ---")
        print(json.dumps(datetime_example, indent=2, default=str))


if __name__ == "__main__":
    main()
