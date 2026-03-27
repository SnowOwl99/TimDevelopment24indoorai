"""
Investigate what source keys are and why there are duplicates in the API.
"""

import sys
from collections import defaultdict
from pathlib import Path

_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.jobs.workforce.employees import EmployeesSyncJob

def main():
    config = load_config()
    
    # Fetch from API
    print("Fetching employees from API...")
    job = EmployeesSyncJob(config.l4b_data_access_url)
    api_records = job.fetch_workforce_data({})
    print(f"API returned: {len(api_records)} records")
    print()
    
    # Group by source key to see duplicates
    by_source_key = defaultdict(list)
    for i, record in enumerate(api_records):
        source_key = str(record.get("card_id") or record.get("id") or "")
        if source_key:
            by_source_key[source_key].append({
                "index": i,
                "card_id": record.get("card_id"),
                "id": record.get("id"),
                "card_name": record.get("card_name"),
                "staff_name": record.get("staff_name"),
                "card_office": record.get("card_office"),
                "office_id": record.get("office_id"),
                "card_department": record.get("card_department"),
                "card_function": record.get("card_function"),
                "card_start": record.get("card_start"),
                "card_end": record.get("card_end"),
            })
    
    # Find duplicates
    duplicates = {k: v for k, v in by_source_key.items() if len(v) > 1}
    
    print("="*80)
    print("SOURCE KEY EXPLANATION")
    print("="*80)
    print()
    print("Source Key is extracted from:")
    print("  - card_id (primary)")
    print("  - id (fallback)")
    print()
    print("Source Key represents: The employee's unique identifier in Nostradamus")
    print("  - Used to match/merge records in the database")
    print("  - Should be unique per employee")
    print()
    
    print("="*80)
    print("DUPLICATE ANALYSIS")
    print("="*80)
    print()
    print(f"Total unique source keys: {len(by_source_key)}")
    print(f"Source keys with duplicates: {len(duplicates)}")
    print(f"Total duplicate records: {sum(len(v) - 1 for v in duplicates.values())}")
    print()
    
    if duplicates:
        print("Examples of duplicate source keys:")
        print()
        
        for source_key, records in list(duplicates.items())[:5]:
            print(f"SourceKey: {source_key} (appears {len(records)} times)")
            for j, rec in enumerate(records, 1):
                print(f"  Record {j}:")
                print(f"    Index in API: {rec['index']}")
                print(f"    card_id: {rec['card_id']}")
                print(f"    id: {rec['id']}")
                print(f"    Name: {rec['card_name']} / {rec['staff_name']}")
                print(f"    Office: {rec['card_office']} / {rec['office_id']}")
                print(f"    Department: {rec['card_department']}")
                print(f"    Function: {rec['card_function']}")
                print(f"    Start: {rec['card_start']}")
                print(f"    End: {rec['card_end']}")
                
                # Check if records are identical
                if j > 1:
                    prev = records[0]
                    differences = []
                    for key in ['card_name', 'card_office', 'office_id', 'card_department', 'card_function', 'card_start', 'card_end']:
                        if rec[key] != prev[key]:
                            differences.append(f"{key}: '{prev[key]}' vs '{rec[key]}'")
                    if differences:
                        print(f"    Differences from first record: {', '.join(differences)}")
                    else:
                        print(f"    [IDENTICAL to first record]")
                print()
        
        print("="*80)
        print("POSSIBLE REASONS FOR DUPLICATES")
        print("="*80)
        print()
        print("1. Employee has multiple active contracts/assignments")
        print("   - Same employee, different departments/functions")
        print("   - Same employee, different offices")
        print()
        print("2. Historical records included")
        print("   - Same employee with different start/end dates")
        print("   - Past and current assignments")
        print()
        print("3. API returns all records, not just unique employees")
        print("   - Nostradamus may return one record per assignment/contract")
        print("   - Not one record per employee")
        print()
        print("4. Data quality issue in Nostradamus")
        print("   - Duplicate entries in source system")
        print()
        
        # Check if duplicates have different data
        print("="*80)
        print("CHECKING IF DUPLICATES HAVE DIFFERENT DATA")
        print("="*80)
        print()
        
        identical_count = 0
        different_count = 0
        
        for source_key, records in list(duplicates.items())[:20]:
            first = records[0]
            all_same = True
            for rec in records[1:]:
                for key in ['card_name', 'card_office', 'office_id', 'card_department', 'card_function', 'card_start', 'card_end']:
                    if rec[key] != first[key]:
                        all_same = False
                        break
                if not all_same:
                    break
            
            if all_same:
                identical_count += 1
            else:
                different_count += 1
        
        print(f"Duplicates with identical data: {identical_count}")
        print(f"Duplicates with different data: {different_count}")
        print()
        print("If duplicates have different data, they might represent:")
        print("  - Different assignments/contracts for the same employee")
        print("  - Different time periods")
        print("  - Different departments/functions")
        print()
        print("RECOMMENDATION:")
        print("  The MERGE statement correctly handles this by updating the record")
        print("  with the latest data. This is the expected behavior.")
        print("  The last processed record will be the one stored in the database.")

if __name__ == "__main__":
    main()

