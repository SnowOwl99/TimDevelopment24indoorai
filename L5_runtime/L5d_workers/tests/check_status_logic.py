"""
Check how status is being determined for employees.
"""

import sys
from pathlib import Path
from datetime import date

# Add worker directory to path
_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.jobs.workforce.employees import EmployeesSyncJob

def main():
    """Check status logic."""
    try:
        # Load config
        config = load_config()
        
        # Create sync job instance
        sync_job = EmployeesSyncJob(config.l4b_data_access_url)
        
        # Fetch a few employee records from API
        print("Fetching employee data from L4b API...")
        payload = {}
        data = sync_job.fetch_workforce_data(payload)
        
        if not data:
            print("No data returned from API!")
            return
        
        print(f"API returned {len(data)} records")
        print(f"Checking first 10 records for status logic...")
        print()
        
        # Check first 10 records
        test_records = data[:10]
        
        print(f"{'Record':<8} {'card_end':<15} {'API status':<15} {'Calculated':<15} {'Should be':<15}")
        print("-" * 80)
        
        today = date.today()
        for i, record in enumerate(test_records, 1):
            card_end = record.get("card_end") or record.get("end_date")
            api_status = record.get("status", "N/A")
            
            # Calculate status based on card_end
            calculated_status = "active"
            if card_end:
                try:
                    if isinstance(card_end, str):
                        end_date = date.fromisoformat(card_end[:10])
                    else:
                        end_date = card_end
                    
                    if end_date <= today:
                        calculated_status = "inactive"
                except Exception as e:
                    calculated_status = f"ERROR: {e}"
            
            # What should it be?
            should_be = calculated_status if calculated_status not in ["active", "inactive"] else calculated_status
            
            card_end_str = str(card_end) if card_end else "None"
            if len(card_end_str) > 13:
                card_end_str = card_end_str[:13]
            
            print(f"{i:<8} {card_end_str:<15} {api_status:<15} {calculated_status:<15} {should_be:<15}")
        
        print()
        print("Current code uses: record.get('status', 'active')")
        print("Should use: Calculate from card_end (inactive if card_end <= today, else active)")
        
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

