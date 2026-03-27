"""
Show raw JSON response from Nostradamus API for one employee.
"""

import sys
import json
from pathlib import Path

# Add worker directory to path
_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.jobs.base import BaseJob

def main():
    """Show raw employee JSON."""
    try:
        # Load config
        config = load_config()
        
        # Create a temporary job instance to use fetch_from_l4b
        class TempJob(BaseJob):
            def __init__(self):
                super().__init__(config.l4b_data_access_url)
        
        temp_job = TempJob()
        
        # Fetch staff data
        print("Fetching employee data from L4b API...")
        print(f"L4b URL: {config.l4b_data_access_url}")
        print()
        
        response = temp_job.fetch_from_l4b("/nostradamus/staff")
        
        # L4b returns NostradamusResponse format: {"data": [...], "element": "...", "count": N}
        if isinstance(response, dict) and "data" in response:
            records = response["data"]
            print(f"API returned {len(records)} records")
        elif isinstance(response, list):
            records = response
            print(f"API returned {len(records)} records (direct list)")
        else:
            print(f"Unexpected response format: {type(response)}")
            print(f"Response: {response}")
            return
        
        if not records:
            print("No records returned!")
            return
        
        # Get first record
        first_record = records[0]
        
        print("="*80)
        print("RAW JSON FOR FIRST EMPLOYEE")
        print("="*80)
        print()
        
        # Convert to JSON string with proper formatting
        json_str = json.dumps(first_record, indent=2, ensure_ascii=False, default=str)
        print(json_str)
        
        print()
        print("="*80)
        print("FIELD SUMMARY")
        print("="*80)
        print()
        print(f"Total fields: {len(first_record)}")
        print()
        print("Field names:")
        for key in sorted(first_record.keys()):
            value = first_record[key]
            if isinstance(value, dict):
                print(f"  {key}: dict (keys: {list(value.keys())})")
            elif isinstance(value, list):
                print(f"  {key}: list (length: {len(value)})")
            else:
                value_str = str(value)
                if len(value_str) > 60:
                    value_str = value_str[:60] + "..."
                print(f"  {key}: {value_str}")
        
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

