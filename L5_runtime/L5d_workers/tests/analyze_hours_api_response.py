"""
Analyze the raw API response to understand duplicate (employee, office, date) combinations.
Check if they represent separate shifts that should be kept as separate records.
"""

import sys
import json
from pathlib import Path
from collections import defaultdict
from datetime import datetime

# Add worker directory to path
_worker_dir = Path(__file__).parent.parent
sys.path.insert(0, str(_worker_dir))

import httpx
from worker.core.s2s_auth import get_s2s_auth
from worker.config import load_config

# Configuration
config = load_config()
L4B_URL = config.l4b_data_access_url
ENDPOINT = "/nostradamus/hours"

def fetch_and_analyze():
    """Fetch hours data from API and analyze duplicates."""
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
    
    # Handle NostradamusResponse format
    if isinstance(result, dict) and "data" in result:
        data = result["data"]
    elif isinstance(result, list):
        data = result
    else:
        raise ValueError(f"Unexpected response format: {type(result)}")
    
    print(f"[INFO] Fetched {len(data)} records from API\n")
    
    # Save raw JSON for inspection
    output_file = _worker_dir / "tests" / "hours_api_response_raw.json"
    with open(output_file, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    print(f"[INFO] Saved raw JSON response to: {output_file}\n")
    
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
    
    print("=" * 80)
    print("ANALYZING DUPLICATE (EMPLOYEE, OFFICE, DATE) COMBINATIONS")
    print("=" * 80)
    print(f"[INFO] Total unique (employee, office, date) combinations: {len(groups)}")
    print(f"[INFO] Combinations with multiple hour_id records: {len(duplicates)}\n")
    
    if duplicates:
        print("=" * 80)
        print("DETAILED ANALYSIS OF DUPLICATES (showing first 15)")
        print("=" * 80)
        
        for idx, ((employee_id, office_id, date), records) in enumerate(list(duplicates.items())[:15], 1):
            print(f"\n[{idx}] Employee: {employee_id}, Office: {office_id}, Date: {date}")
            print(f"    Number of hour_id records: {len(records)}")
            
            # Analyze if these are separate shifts
            shifts = []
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
                
                # Parse times to check if they're different shifts
                enter_dt = None
                exit_dt = None
                if hour_enter and isinstance(hour_enter, str) and not hour_enter.startswith("0000-00-00"):
                    try:
                        enter_dt = datetime.fromisoformat(hour_enter.replace(' ', 'T'))
                    except:
                        pass
                if hour_exit and isinstance(hour_exit, str) and not hour_exit.startswith("0000-00-00"):
                    try:
                        exit_dt = datetime.fromisoformat(hour_exit.replace(' ', 'T'))
                    except:
                        pass
                
                shifts.append({
                    "hour_id": hour_id,
                    "enter": hour_enter,
                    "exit": hour_exit,
                    "enter_dt": enter_dt,
                    "exit_dt": exit_dt,
                    "hours": hour_hours,
                    "type": hour_type,
                    "type_name": hour_type_name,
                    "dept": dept_id,
                    "team": team_id,
                })
                
                print(f"    [{rec_idx}] hour_id: {hour_id}")
                print(f"         Enter: {hour_enter}, Exit: {hour_exit}, Hours: {hour_hours}")
                print(f"         Type: {hour_type} ({hour_type_name})")
                print(f"         Dept: {dept_id}, Team: {team_id}")
            
            # Check if these are separate shifts (different enter/exit times)
            if len(shifts) > 1:
                print(f"\n    [ANALYSIS] Checking if these are separate shifts:")
                separate_shifts = True
                for i, shift1 in enumerate(shifts):
                    for j, shift2 in enumerate(shifts[i+1:], i+1):
                        if shift1["enter_dt"] and shift2["enter_dt"]:
                            if shift1["enter_dt"] == shift2["enter_dt"] and shift1["exit_dt"] == shift2["exit_dt"]:
                                separate_shifts = False
                                print(f"         - Shift {i+1} and {j+1} have identical times (likely duplicate)")
                            elif shift1["enter_dt"] != shift2["enter_dt"] or shift1["exit_dt"] != shift2["exit_dt"]:
                                print(f"         - Shift {i+1} ({shift1['enter']} - {shift1['exit']}) vs Shift {j+1} ({shift2['enter']} - {shift2['exit']}) = DIFFERENT SHIFTS")
                
                if separate_shifts:
                    print(f"         [CONCLUSION] These appear to be SEPARATE SHIFTS that should be kept as separate records")
                else:
                    print(f"         [CONCLUSION] Some records are duplicates with identical times")
        
        if len(duplicates) > 15:
            print(f"\n... and {len(duplicates) - 15} more duplicate combinations")
        
        # Summary statistics
        print("\n" + "=" * 80)
        print("SUMMARY STATISTICS")
        print("=" * 80)
        
        separate_shift_count = 0
        duplicate_count = 0
        
        for (employee_id, office_id, date), records in duplicates.items():
            # Check if times are different
            times = []
            for rec in records:
                record = rec["record"]
                hour_enter = record.get("hour_enter")
                hour_exit = record.get("hour_exit")
                if hour_enter and isinstance(hour_enter, str) and not hour_enter.startswith("0000-00-00"):
                    times.append((hour_enter, hour_exit))
            
            if len(set(times)) > 1:
                separate_shift_count += 1
            else:
                duplicate_count += 1
        
        print(f"Combinations with separate shifts (different enter/exit times): {separate_shift_count}")
        print(f"Combinations with duplicate records (same enter/exit times): {duplicate_count}")
        
        print("\n" + "=" * 80)
        print("RECOMMENDATION")
        print("=" * 80)
        if separate_shift_count > 0:
            print(f"[RECOMMENDATION] Found {separate_shift_count} cases where employees have multiple")
            print(f"                shifts on the same day with different enter/exit times.")
            print(f"                These should be kept as SEPARATE RECORDS for data cleanliness.")
            print(f"\n                ACTION: Remove or modify the UQ_Hours_EmployeeId_OfficeId_Date constraint")
            print(f"                to allow multiple records per day. Use SourceKey (hour_id) as the")
            print(f"                unique identifier instead.")
        else:
            print(f"[RECOMMENDATION] All duplicates appear to be true duplicates with identical times.")
            print(f"                Aggregation is appropriate in this case.")
    
    return duplicates

if __name__ == "__main__":
    try:
        duplicates = fetch_and_analyze()
    except Exception as e:
        print(f"\n[ERROR] Analysis failed: {e}")
        import traceback
        traceback.print_exc()

