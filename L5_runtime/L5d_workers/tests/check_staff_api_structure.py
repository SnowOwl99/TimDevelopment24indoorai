"""
Check the actual structure of the staff API response, especially card_fields.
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
    """Check staff API structure."""
    try:
        # Load config
        config = load_config()
        print(f"Fetching staff data from L4b...")
        print(f"L4b URL: {config.l4b_data_access_url}")
        print()
        
        # Create a temporary job instance to use fetch_from_l4b
        class TempJob(BaseJob):
            def __init__(self):
                super().__init__(config.l4b_data_access_url)
        
        temp_job = TempJob()
        
        # Fetch staff data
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
        print()
        print("="*80)
        print("FIRST EMPLOYEE RECORD STRUCTURE")
        print("="*80)
        print()
        
        # Print all top-level keys
        print("Top-level keys:")
        for key in sorted(first_record.keys()):
            value = first_record[key]
            if isinstance(value, (dict, list)):
                print(f"  {key}: {type(value).__name__} (length: {len(value) if hasattr(value, '__len__') else 'N/A'})")
            else:
                value_str = str(value)
                if len(value_str) > 100:
                    value_str = value_str[:100] + "..."
                print(f"  {key}: {value_str}")
        
        print()
        print("="*80)
        print("CARD_FIELDS STRUCTURE (if present)")
        print("="*80)
        print()
        
        card_fields = first_record.get("card_fields")
        if card_fields:
            print(f"card_fields type: {type(card_fields)}")
            if isinstance(card_fields, str):
                print("card_fields is a JSON string, parsing...")
                try:
                    card_fields = json.loads(card_fields)
                except json.JSONDecodeError as e:
                    print(f"Failed to parse JSON: {e}")
                    print(f"Raw value: {card_fields[:200]}")
                    return
            elif isinstance(card_fields, dict):
                print("card_fields is already a dict")
            else:
                print(f"card_fields is unexpected type: {type(card_fields)}")
                return
            
            print()
            print(f"card_fields has {len(card_fields)} keys:")
            print()
            for key, value in sorted(card_fields.items()):
                print(f"  Field ID {key}: {value} (type: {type(value).__name__})")
            
            # Check for known field IDs
            print()
            print("Known field IDs:")
            known_fields = {
                "27": "VOG",
                "30": "Sleutelhouder",
                "32": "Sociale Hygiene",
            }
            for field_id, field_name in known_fields.items():
                if field_id in card_fields:
                    print(f"  ✓ {field_name} (ID {field_id}): {card_fields[field_id]}")
                else:
                    print(f"  ✗ {field_name} (ID {field_id}): NOT FOUND")
            
            # Check for BHV (might have different ID)
            print()
            print("Searching for BHV-related fields:")
            for key, value in card_fields.items():
                if isinstance(value, str) and "bhv" in value.lower():
                    print(f"  Found in field ID {key}: {value}")
                if isinstance(key, str) and "bhv" in key.lower():
                    print(f"  Field ID {key} (name suggests BHV): {value}")
        else:
            print("card_fields is missing or empty")
        
        print()
        print("="*80)
        print("FULL FIRST RECORD (JSON)")
        print("="*80)
        print()
        print(json.dumps(first_record, indent=2, default=str, ensure_ascii=False))
        
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

