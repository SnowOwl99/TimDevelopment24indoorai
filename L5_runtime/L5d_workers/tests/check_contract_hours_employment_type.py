"""
Check how ContractHours and EmploymentType are extracted and derived.
"""

import sys
from pathlib import Path

# Add worker directory to path
_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.jobs.workforce.employees import EmployeesSyncJob

def main():
    """Check ContractHours and EmploymentType extraction."""
    try:
        # Load config
        config = load_config()
        
        # Create sync job instance
        sync_job = EmployeesSyncJob(config.l4b_data_access_url)
        
        # Fetch employee data from API
        print("Fetching employee data from L4b API...")
        payload = {}
        data = sync_job.fetch_workforce_data(payload)
        
        if not data:
            print("No data returned from API!")
            return
        
        print(f"API returned {len(data)} records")
        print()
        
        print("="*80)
        print("CONTRACT HOURS EXTRACTION")
        print("="*80)
        print()
        print("Extraction logic (line 121-123):")
        print("  contract_hours_normalized = self._normalize_contract_hours(")
        print("      record.get('contract_hours') or ")
        print("      record.get('ContractHours') or ")
        print("      record.get('card_contract_hours')")
        print("  )")
        print()
        print("API field: card_contract_hours")
        print()
        print("Normalization rules (_normalize_contract_hours, lines 253-283):")
        print("  1. None -> None")
        print("  2. Empty string -> None")
        print("  3. '0' string -> None (violates CHECK constraint)")
        print("  4. Numeric 0 -> None")
        print("  5. Negative values -> None (with warning)")
        print("  6. Valid positive numbers -> float")
        print()
        
        print("="*80)
        print("EMPLOYMENT TYPE DERIVATION")
        print("="*80)
        print()
        print("Derivation logic (line 160):")
        print("  employment_type = self._derive_employment_type(contract_hours_normalized)")
        print()
        print("Rules (_derive_employment_type, lines 170-190):")
        print("  - ContractHours >= 40: 'full-time'")
        print("  - ContractHours > 0 and < 40: 'part-time'")
        print("  - ContractHours is NULL or 0: 'nul uren' (0 hour employees)")
        print()
        
        print("="*80)
        print("EXAMPLES (first 15 records)")
        print("="*80)
        print()
        print(f"{'SourceKey':<12} {'API Value':<15} {'Normalized':<15} {'EmploymentType':<15}")
        print("-" * 60)
        
        for i, record in enumerate(data[:15], 1):
            source_key = record.get("card_id") or record.get("id") or "N/A"
            api_value = record.get("card_contract_hours")
            
            # Transform the record
            transformed = sync_job.transform_record(record)
            normalized = transformed.get("contract_hours")
            employment_type = transformed.get("employment_type")
            
            api_str = str(api_value) if api_value is not None else "NULL"
            normalized_str = str(normalized) if normalized is not None else "NULL"
            emp_type_str = str(employment_type) if employment_type is not None else "NULL"
            
            print(f"{str(source_key):<12} {api_str:<15} {normalized_str:<15} {emp_type_str:<15}")
        
        print()
        print("="*80)
        print("SUMMARY")
        print("="*80)
        print()
        
        # Count examples
        examples = {
            "NULL/0": 0,
            "part-time (0-40h)": 0,
            "full-time (>=40h)": 0,
        }
        
        for record in data[:100]:  # Check first 100
            transformed = sync_job.transform_record(record)
            normalized = transformed.get("contract_hours")
            employment_type = transformed.get("employment_type")
            
            if normalized is None or normalized == 0:
                examples["NULL/0"] += 1
            elif normalized < 40:
                examples["part-time (0-40h)"] += 1
            else:
                examples["full-time (>=40h)"] += 1
        
        print("Distribution in first 100 records:")
        for category, count in examples.items():
            print(f"  {category}: {count}")
        
        print()
        print("="*80)
        print("NOTES")
        print("="*80)
        print()
        print("1. ContractHours is extracted from 'card_contract_hours' in the API")
        print("2. ContractHours is normalized to handle edge cases (0, empty, negative)")
        print("3. EmploymentType is DERIVED from ContractHours, not from the API")
        print("4. EmploymentType is calculated AFTER ContractHours normalization")
        print("5. If ContractHours is NULL or 0, EmploymentType will be 'nul uren'")
            
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

