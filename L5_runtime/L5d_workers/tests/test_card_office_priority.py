"""Test that card_office is used as the home office."""

import sys
from pathlib import Path

_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.jobs.workforce.employees import EmployeesSyncJob

def main():
    config = load_config()
    job = EmployeesSyncJob(config.l4b_data_access_url)
    
    # Get a record with different card_office and office_id
    data = job.fetch_workforce_data({})
    
    # Find a record where card_office != office_id
    test_record = None
    for rec in data:
        card_office = rec.get("card_office")
        office_id = rec.get("office_id")
        if card_office and office_id and str(card_office) != str(office_id):
            test_record = rec
            break
    
    if not test_record:
        print("No record found with different card_office and office_id")
        print("Checking first record...")
        test_record = data[0]
    
    print("="*80)
    print("TESTING CARD_OFFICE PRIORITY")
    print("="*80)
    print()
    print("Raw API record:")
    print(f"  card_office: {test_record.get('card_office')}")
    print(f"  office_id: {test_record.get('office_id')}")
    print(f"  filiaal_id: {test_record.get('filiaal_id')}")
    print()
    
    transformed = job.transform_record(test_record)
    if transformed:
        print("Transformed record:")
        print(f"  office_id (used for lookup): {transformed.get('office_id')}")
        print()
        
        if str(transformed.get('office_id')) == str(test_record.get('card_office')):
            print("[OK] card_office is being used as the home office!")
        else:
            print("[WARNING] card_office is NOT being used - check the code!")
    else:
        print("[ERROR] Transform returned empty dict")

if __name__ == "__main__":
    main()

