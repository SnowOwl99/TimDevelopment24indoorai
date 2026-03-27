"""
Diagnostic script to investigate why multiple hour_id records exist
for the same (EmployeeId, OfficeId, Date) combination.
"""

import sys
import os
from pathlib import Path
from collections import defaultdict
from datetime import datetime
from dotenv import load_dotenv

# Add worker directory to path
_worker_dir = Path(__file__).parent.parent
sys.path.insert(0, str(_worker_dir))

# Load environment variables from .env file if it exists
env_file = _worker_dir / ".env"
if env_file.exists():
    load_dotenv(env_file)
else:
    # Try loading from parent directory
    parent_env = _worker_dir.parent / ".env"
    if parent_env.exists():
        load_dotenv(parent_env)

import httpx
from worker.core.s2s_auth import get_s2s_auth

# Configuration
L4B_URL = "http://localhost:8002"
ENDPOINT = "/nostradamus/hours"

def fetch_hours_data():
    """Fetch hours data from L4b API."""
    print("=" * 80)
    print("FETCHING HOURS DATA FROM API")
    print("=" * 80)
    
    # Get S2S authentication headers
    s2s_auth = get_s2s_auth()
    if not s2s_auth:
        raise ValueError("INTERNAL_S2S_SECRET not configured - cannot authenticate to L4b")
    
    headers = {
        "X-Internal-Service-Id": "l5d-workers",
        **s2s_auth.get_auth_headers()
    }
    
    response = httpx.get(f"{L4B_URL}{ENDPOINT}", headers=headers, timeout=30.0)
    response.raise_for_status()
    
    result = response.json()
    
    # Handle NostradamusResponse format: {"data": [...], "element": "...", "count": N}
    if isinstance(result, dict) and "data" in result:
        data = result["data"]
    elif isinstance(result, list):
        data = result
    else:
        raise ValueError(f"Unexpected response format: {type(result)}")
    
    print(f"[INFO] Fetched {len(data)} records from API\n")
    return data

def analyze_duplicates(data):
    """Analyze duplicate (employee_id, office_id, date) combinations."""
    print("=" * 80)
    print("ANALYZING DUPLICATES")
    print("=" * 80)
    
    # Group by (employee_id, office_id, date)
    groups = defaultdict(list)
    
    for record in data:
        employee_id = str(record.get("card_id") or record.get("employee_id") or "")
        office_id = str(record.get("hour_office_id") or record.get("office_id") or "")
        date = str(record.get("hour_date") or record.get("date") or "")
        hour_id = str(record.get("hour_id") or record.get("id") or "")
        
        key = (employee_id, office_id, date)
        groups[key].append({
            "hour_id": hour_id,
            "record": record
        })
    
    # Find duplicates
    duplicates = {k: v for k, v in groups.items() if len(v) > 1}
    
    print(f"[INFO] Total unique (employee_id, office_id, date) combinations: {len(groups)}")
    print(f"[INFO] Combinations with multiple hour_id records: {len(duplicates)}\n")
    
    if duplicates:
        print("=" * 80)
        print("DUPLICATE COMBINATIONS (showing first 20)")
        print("=" * 80)
        
        for idx, ((employee_id, office_id, date), records) in enumerate(list(duplicates.items())[:20], 1):
            print(f"\n[{idx}] Employee: {employee_id}, Office: {office_id}, Date: {date}")
            print(f"    Number of hour_id records: {len(records)}")
            
            for rec_idx, rec in enumerate(records, 1):
                hour_id = rec["hour_id"]
                record = rec["record"]
                hour_enter = record.get("hour_enter", "N/A")
                hour_exit = record.get("hour_exit", "N/A")
                hour_hours = record.get("hour_hours", "N/A")
                hour_type = record.get("hour_type", "N/A")
                hour_type_name = record.get("hour_type_name", "N/A")
                dept_id = record.get("hour_department_id", "N/A")
                team_id = record.get("hour_team_id", "N/A")
                
                print(f"    [{rec_idx}] hour_id: {hour_id}")
                print(f"         Enter: {hour_enter}, Exit: {hour_exit}, Hours: {hour_hours}")
                print(f"         Type: {hour_type} ({hour_type_name})")
                print(f"         Dept: {dept_id}, Team: {team_id}")
        
        if len(duplicates) > 20:
            print(f"\n... and {len(duplicates) - 20} more duplicate combinations")
    
    return duplicates

def analyze_time_issues(data):
    """Analyze records with invalid time data (ExitTime <= EnterTime)."""
    print("\n" + "=" * 80)
    print("ANALYZING TIME VALIDATION ISSUES")
    print("=" * 80)
    
    invalid_records = []
    
    for record in data:
        hour_enter = record.get("hour_enter")
        hour_exit = record.get("hour_exit")
        hour_id = record.get("hour_id") or record.get("id", "N/A")
        
        if not hour_enter or not hour_exit:
            continue
        
        # Skip invalid zero dates
        if isinstance(hour_exit, str) and hour_exit.startswith("0000-00-00"):
            continue
        
        try:
            # Parse datetime strings
            enter_dt = datetime.fromisoformat(str(hour_enter).replace(' ', 'T'))
            exit_dt = datetime.fromisoformat(str(hour_exit).replace(' ', 'T'))
            
            if exit_dt <= enter_dt:
                invalid_records.append({
                    "hour_id": hour_id,
                    "enter": hour_enter,
                    "exit": hour_exit,
                    "employee_id": record.get("card_id", "N/A"),
                    "office_id": record.get("hour_office_id", "N/A"),
                    "date": record.get("hour_date", "N/A"),
                })
        except (ValueError, AttributeError, TypeError):
            # Skip records that can't be parsed
            continue
    
    print(f"[INFO] Records with ExitTime <= EnterTime: {len(invalid_records)}\n")
    
    if invalid_records:
        print("First 10 invalid time records:")
        for idx, rec in enumerate(invalid_records[:10], 1):
            print(f"  [{idx}] hour_id: {rec['hour_id']}")
            print(f"       Employee: {rec['employee_id']}, Office: {rec['office_id']}, Date: {rec['date']}")
            print(f"       Enter: {rec['enter']}, Exit: {rec['exit']}")
            print(f"       Issue: Exit time is not after enter time")
        
        if len(invalid_records) > 10:
            print(f"\n... and {len(invalid_records) - 10} more invalid time records")
    
    return invalid_records

def main():
    """Main diagnostic function."""
    try:
        # Fetch data
        data = fetch_hours_data()
        
        if not data:
            print("[WARNING] No data returned from API")
            return
        
        # Analyze duplicates
        duplicates = analyze_duplicates(data)
        
        # Analyze time issues
        invalid_times = analyze_time_issues(data)
        
        # Summary
        print("\n" + "=" * 80)
        print("SUMMARY")
        print("=" * 80)
        print(f"Total records from API: {len(data)}")
        print(f"Duplicate (employee, office, date) combinations: {len(duplicates)}")
        print(f"Records with invalid time data: {len(invalid_times)}")
        
        if duplicates:
            total_duplicate_records = sum(len(recs) for recs in duplicates.values())
            print(f"\n[ANALYSIS] The API returns multiple hour_id records for the same")
            print(f"          (employee, office, date) combination. This could be because:")
            print(f"          1. Multiple shifts on the same day (morning + afternoon)")
            print(f"          2. Corrections/adjustments creating duplicate entries")
            print(f"          3. Split shifts recorded separately")
            print(f"\n          Total duplicate records: {total_duplicate_records}")
            print(f"          These need to be aggregated (sum hours, earliest enter, latest exit)")
        
        if invalid_times:
            print(f"\n[ANALYSIS] Some records have ExitTime <= EnterTime, which violates")
            print(f"          the CK_Hours_ExitTimeAfterEnterTime constraint.")
            print(f"          These should have ExitTime set to NULL (invalid data).")
        
    except Exception as e:
        print(f"\n[ERROR] Diagnostic failed: {e}")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    main()

