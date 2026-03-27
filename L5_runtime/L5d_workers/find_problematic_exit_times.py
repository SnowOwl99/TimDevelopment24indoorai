"""
Find examples of hours records with problematic exit times (00:00:00 or exit <= enter).
"""

import sys
import json
from pathlib import Path
from datetime import datetime, timedelta
from typing import Dict, Any

_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.core.s2s_auth import get_s2s_auth
import httpx

def fetch_raw_hours_data(l4b_url: str, start_date: str = None, end_date: str = None) -> list:
    """Fetch raw hours data from L4b API."""
    from worker.core.s2s_auth import get_s2s_auth
    
    endpoint = f"{l4b_url}/nostradamus/hours"
    params = {}
    if start_date:
        params["start"] = start_date
    if end_date:
        params["end"] = end_date
    
    s2s_auth = get_s2s_auth()
    if not s2s_auth:
        raise ValueError("INTERNAL_S2S_SECRET not configured - cannot authenticate to L4b")
    
    headers = {
        "X-Internal-Service-Id": "l5d-workers",
        **s2s_auth.get_auth_headers()
    }
    
    response = httpx.get(endpoint, params=params, headers=headers, timeout=300.0)
    response.raise_for_status()
    return response.json()

def extract_time_from_datetime(dt_string: str) -> str:
    """Extract time part from datetime string."""
    if isinstance(dt_string, str) and " " in dt_string:
        return dt_string.split(" ")[1]
    return str(dt_string) if dt_string else None

def compare_times(time1: str, time2: str) -> bool:
    """Compare two time strings. Returns True if time1 > time2."""
    if not time1 or not time2:
        return False
    return time1 > time2

def main():
    config = load_config()
    
    # Fetch recent hours data (last 7 days)
    end_date = datetime.now().date()
    start_date = end_date - timedelta(days=7)
    
    print("="*80)
    print("FINDING PROBLEMATIC EXIT TIMES")
    print("="*80)
    print()
    print(f"Date range: {start_date} to {end_date}")
    print()
    
    print("Fetching hours data from API...")
    try:
        raw_data = fetch_raw_hours_data(
            config.l4b_data_access_url,
            start_date=str(start_date),
            end_date=str(end_date)
        )
        
        # Handle different response formats
        if isinstance(raw_data, dict):
            if "data" in raw_data:
                raw_data = raw_data["data"]
            elif "results" in raw_data:
                raw_data = raw_data["results"]
        
        if not isinstance(raw_data, list) or len(raw_data) == 0:
            print("[WARNING] No hours data found. Trying without date filter...")
            raw_data = fetch_raw_hours_data(config.l4b_data_access_url)
            if isinstance(raw_data, dict):
                if "data" in raw_data:
                    raw_data = raw_data["data"]
                elif "results" in raw_data:
                    raw_data = raw_data["results"]
        
        if not isinstance(raw_data, list) or len(raw_data) == 0:
            print("[ERROR] No hours data available.")
            return
        
        print(f"[OK] Fetched {len(raw_data)} records")
        print()
        
        # Find problematic records
        problematic_records = []
        
        for record in raw_data:
            hour_enter = record.get("hour_enter")
            hour_exit = record.get("hour_exit")
            
            if not hour_exit:
                continue
            
            enter_time = extract_time_from_datetime(hour_enter) if hour_enter else None
            exit_time = extract_time_from_datetime(hour_exit) if hour_exit else None
            
            # Check if exit time is "00:00:00"
            if exit_time == "00:00:00":
                problematic_records.append({
                    "reason": "exit_time_is_midnight",
                    "record": record,
                    "enter_time": enter_time,
                    "exit_time": exit_time
                })
            # Check if exit_time <= enter_time
            elif enter_time and exit_time and exit_time <= enter_time:
                problematic_records.append({
                    "reason": "exit_time_not_after_enter_time",
                    "record": record,
                    "enter_time": enter_time,
                    "exit_time": exit_time
                })
        
        print(f"Found {len(problematic_records)} problematic records")
        print()
        
        if len(problematic_records) > 0:
            print("="*80)
            print("EXAMPLES OF PROBLEMATIC RECORDS")
            print("="*80)
            print()
            
            # Show first 5 examples
            for i, problem in enumerate(problematic_records[:5], 1):
                print(f"Example {i}: {problem['reason']}")
                print("-" * 80)
                print(f"Enter Time: {problem['enter_time']}")
                print(f"Exit Time: {problem['exit_time']}")
                print()
                print("Full raw record:")
                print(json.dumps(problem['record'], indent=2, default=str))
                print()
        else:
            print("[OK] No problematic records found in the sample")
            print()
            print("Showing first 3 normal records for reference:")
            print("-" * 80)
            for i, record in enumerate(raw_data[:3], 1):
                enter_time = extract_time_from_datetime(record.get("hour_enter", ""))
                exit_time = extract_time_from_datetime(record.get("hour_exit", ""))
                print(f"\nRecord {i}:")
                print(f"  Enter: {enter_time}, Exit: {exit_time}")
                print(f"  Full record: {json.dumps(record, indent=2, default=str)[:500]}...")
        
    except Exception as e:
        print(f"[ERROR] Failed to fetch or analyze data: {e}")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    main()

