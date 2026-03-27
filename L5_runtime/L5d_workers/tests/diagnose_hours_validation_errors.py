"""
Diagnostic script to identify all hours records that would fail validation.
Shows raw API data and reason for each error.
"""

import sys
import json
from pathlib import Path
from datetime import datetime
from collections import defaultdict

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

def validate_record(record):
    """Apply the same validation logic as transform_record."""
    errors = []
    warnings = []
    
    hour_id = record.get("hour_id") or record.get("id", "unknown")
    employee_id = record.get("card_id") or record.get("employee_id", "unknown")
    date = record.get("hour_date") or record.get("date", "unknown")
    
    # Extract enter/exit times
    enter_time = None
    exit_time = None
    hour_enter = record.get("hour_enter")
    hour_exit = record.get("hour_exit")
    
    if hour_enter:
        if isinstance(hour_enter, str):
            if hour_enter and not hour_enter.startswith("0000-00-00"):
                enter_time = hour_enter
            else:
                errors.append("EnterTime is invalid (0000-00-00)")
        else:
            enter_time = str(hour_enter) if hour_enter else None
    
    if hour_exit:
        if isinstance(hour_exit, str) and hour_exit.startswith("0000-00-00"):
            exit_time = None  # Shift hasn't ended
        elif isinstance(hour_exit, str):
            exit_time = hour_exit
        else:
            exit_time = str(hour_exit) if hour_exit else None
    
    # Validate datetime values
    if enter_time and exit_time:
        try:
            enter_dt = datetime.fromisoformat(enter_time.replace(' ', 'T'))
            exit_dt = datetime.fromisoformat(exit_time.replace(' ', 'T'))
            
            enter_date = enter_dt.date()
            exit_date = exit_dt.date()
            
            if exit_date < enter_date:
                errors.append(f"ExitDate ({exit_date}) is before EnterDate ({enter_date})")
            elif exit_dt <= enter_dt:
                if exit_date == enter_date:
                    errors.append(f"ExitTime ({exit_time}) is not after EnterTime ({enter_time}) on same date")
                else:
                    errors.append(f"ExitTime ({exit_time}) is not after EnterTime ({enter_time})")
        except (ValueError, AttributeError) as e:
            errors.append(f"Failed to parse datetime: {e}")
    
    # Check for missing enter time
    if not enter_time:
        errors.append("Missing EnterTime")
    
    # Check for missing exit time (shift hasn't ended)
    if not exit_time:
        warnings.append("ExitTime is NULL (shift hasn't ended yet)")
    
    # Calculate hours if both times are present
    hours = None
    if enter_time and exit_time:
        try:
            enter_dt = datetime.fromisoformat(enter_time.replace(' ', 'T'))
            exit_dt = datetime.fromisoformat(exit_time.replace(' ', 'T'))
            
            if exit_dt > enter_dt:
                time_diff = exit_dt - enter_dt
                hours = time_diff.total_seconds() / 3600.0
            else:
                errors.append("Cannot calculate hours: ExitTime <= EnterTime")
        except (ValueError, AttributeError):
            errors.append("Cannot calculate hours: datetime parsing failed")
    
    # Check API hours value
    api_hours = record.get("hours") or record.get("hour_hours")
    if api_hours is not None:
        try:
            api_hours_float = float(api_hours)
            if api_hours_float <= 0:
                warnings.append(f"API hours value is invalid: {api_hours} (will be recalculated from times)")
        except (ValueError, TypeError):
            warnings.append(f"API hours value format is invalid: {api_hours}")
    
    # Final validation
    if hours is not None and hours <= 0:
        errors.append(f"Calculated hours is invalid: {hours} (must be > 0)")
    
    return {
        "hour_id": hour_id,
        "employee_id": employee_id,
        "date": date,
        "enter_time": enter_time,
        "exit_time": exit_time,
        "api_hours": api_hours,
        "calculated_hours": hours,
        "errors": errors,
        "warnings": warnings,
        "raw_record": record
    }

def main():
    """Main diagnostic function."""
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
    
    # Validate all records
    print("=" * 80)
    print("VALIDATING ALL RECORDS")
    print("=" * 80)
    
    validation_results = []
    for record in data:
        result = validate_record(record)
        validation_results.append(result)
    
    # Categorize results
    error_records = [r for r in validation_results if r["errors"]]
    warning_records = [r for r in validation_results if r["warnings"] and not r["errors"]]
    valid_records = [r for r in validation_results if not r["errors"] and not r["warnings"]]
    
    print(f"[INFO] Valid records: {len(valid_records)}")
    print(f"[INFO] Records with errors (will be skipped): {len(error_records)}")
    print(f"[INFO] Records with warnings only: {len(warning_records)}\n")
    
    # Group errors by type
    error_types = defaultdict(list)
    for record in error_records:
        for error in record["errors"]:
            error_types[error].append(record)
    
    print("=" * 80)
    print("ERROR SUMMARY BY TYPE")
    print("=" * 80)
    for error_type, records in sorted(error_types.items(), key=lambda x: len(x[1]), reverse=True):
        print(f"\n{error_type}: {len(records)} records")
    
    # Show detailed error records
    print("\n" + "=" * 80)
    print("DETAILED ERROR RECORDS (showing first 20)")
    print("=" * 80)
    
    for idx, record in enumerate(error_records[:20], 1):
        print(f"\n[{idx}] hour_id: {record['hour_id']}")
        print(f"    Employee: {record['employee_id']}, Date: {record['date']}")
        print(f"    EnterTime: {record['enter_time']}")
        print(f"    ExitTime: {record['exit_time']}")
        print(f"    API Hours: {record['api_hours']}")
        print(f"    Calculated Hours: {record['calculated_hours']}")
        print(f"    Errors:")
        for error in record["errors"]:
            print(f"      - {error}")
        if record["warnings"]:
            print(f"    Warnings:")
            for warning in record["warnings"]:
                print(f"      - {warning}")
        print(f"    Raw API Data:")
        raw = record["raw_record"]
        print(f"      hour_enter: {raw.get('hour_enter')}")
        print(f"      hour_exit: {raw.get('hour_exit')}")
        print(f"      hour_hours: {raw.get('hour_hours')}")
        print(f"      hour_date: {raw.get('hour_date')}")
        print(f"      hour_type: {raw.get('hour_type')} ({raw.get('hour_type_name')})")
    
    if len(error_records) > 20:
        print(f"\n... and {len(error_records) - 20} more error records")
    
    # Show warning records (incomplete shifts)
    if warning_records:
        print("\n" + "=" * 80)
        print("WARNING RECORDS (incomplete shifts - no exit time yet)")
        print("=" * 80)
        print(f"Total: {len(warning_records)} records\n")
        
        for idx, record in enumerate(warning_records[:10], 1):
            print(f"[{idx}] hour_id: {record['hour_id']}, Employee: {record['employee_id']}, "
                  f"Date: {record['date']}, EnterTime: {record['enter_time']}")
        
        if len(warning_records) > 10:
            print(f"... and {len(warning_records) - 10} more warning records")
    
    # Save detailed results to JSON
    output_file = _worker_dir / "tests" / "hours_validation_errors.json"
    with open(output_file, "w", encoding="utf-8") as f:
        json.dump({
            "summary": {
                "total_records": len(data),
                "valid_records": len(valid_records),
                "error_records": len(error_records),
                "warning_records": len(warning_records),
            },
            "error_records": error_records,
            "warning_records": warning_records,
        }, f, indent=2, ensure_ascii=False, default=str)
    
    print(f"\n[INFO] Detailed results saved to: {output_file}")

if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"\n[ERROR] Diagnostic failed: {e}")
        import traceback
        traceback.print_exc()

