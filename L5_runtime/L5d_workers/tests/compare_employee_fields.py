"""
Compare database schema fields with API fields to see what we're missing.
"""

import sys
from pathlib import Path

# Add worker directory to path
_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.jobs.workforce.employees import EmployeesSyncJob
from worker.store.database import init_database, get_db_session
from sqlalchemy import text

def main():
    """Compare fields."""
    try:
        # Load config
        config = load_config()
        
        # Initialize database
        init_database(config.database_url)
        
        # Create sync job instance
        sync_job = EmployeesSyncJob(config.l4b_data_access_url)
        
        # Fetch one employee record from API
        print("Fetching employee data from L4b API...")
        payload = {}
        data = sync_job.fetch_workforce_data(payload)
        
        if not data:
            print("No data returned from API!")
            return
        
        first_record = data[0]
        
        print()
        print("="*80)
        print("DATABASE SCHEMA FIELDS vs API FIELDS")
        print("="*80)
        print()
        
        # Database schema fields (from create-workforce-schema.sql)
        db_fields = {
            "OfficeId": "Foreign key to Offices",
            "DepartmentId": "Foreign key to Departments",
            "TeamId": "Foreign key to Teams",
            "FunctionId": "Foreign key to Functions",
            "AccountantNumber": "card_accountant_number or card_clock_number",
            "DateOfBirth": "card_date_of_birth",
            "Gender": "card_gender",
            "StartDate": "card_start (REQUIRED)",
            "EndDate": "card_end",
            "ContractHours": "card_contract_hours",
            "HourlySalary": "card_hourly_salary",
            "SalaryRate": "card_salary_rate",
            "ContractType": "card_contract_profile (derived)",
            "ContractProfile": "card_contract_profile (INT)",
            "EmploymentType": "Derived from ContractHours?",
            "Status": "Calculated from EndDate",
            "AddressCity": "card_address_city",
            "AddressCountry": "card_address_country",
            "Vog": "card_fields[27]",
            "Bhv": "card_fields (need field ID)",
            "SocialeHygiene": "card_fields[32]",
            "Sleutelhouder": "card_fields[30]",
        }
        
        # Check what we're extracting
        transformed = sync_job.transform_record(first_record)
        
        print("API Record Keys (first employee):")
        print("-" * 80)
        for key in sorted(first_record.keys()):
            value = first_record[key]
            if isinstance(value, (dict, list)):
                print(f"  {key}: {type(value).__name__} (length: {len(value) if hasattr(value, '__len__') else 'N/A'})")
            else:
                value_str = str(value)
                if len(value_str) > 50:
                    value_str = value_str[:50] + "..."
                print(f"  {key}: {value_str}")
        
        print()
        print("="*80)
        print("FIELD MAPPING CHECK")
        print("="*80)
        print()
        
        # Check each database field
        missing_in_api = []
        missing_in_transform = []
        present = []
        
        field_mapping = {
            "OfficeId": ("office_id", "card_office", "filiaal_id"),
            "DepartmentId": ("department_id", "card_department", "afdeling_id"),
            "TeamId": ("team_id", "card_team"),
            "FunctionId": ("function_id", "card_function", "functie_id"),
            "AccountantNumber": ("accountant_number", "card_accountant_number", "card_clock_number"),
            "DateOfBirth": ("date_of_birth", "card_date_of_birth", "DateOfBirth"),
            "Gender": ("gender", "card_gender", "Gender"),
            "StartDate": ("start_date", "card_start"),
            "EndDate": ("end_date", "card_end", "EndDate"),
            "ContractHours": ("contract_hours", "card_contract_hours", "ContractHours"),
            "HourlySalary": ("hourly_salary", "card_hourly_salary", "HourlySalary"),
            "SalaryRate": ("salary_rate", "card_salary_rate"),
            "ContractType": ("contract_type", "card_contract_profile"),
            "ContractProfile": ("contract_profile", "card_contract_profile"),
            "EmploymentType": ("employment_type",),  # Not in API, needs derivation
            "Status": ("status",),  # Calculated, not from API
            "AddressCity": ("address_city", "card_address_city", "AddressCity"),
            "AddressCountry": ("address_country", "card_address_country", "AddressCountry"),
            "Vog": ("vog",),  # From card_fields
            "Bhv": ("bhv",),  # From card_fields
            "SocialeHygiene": ("sociale_hygiene",),  # From card_fields
            "Sleutelhouder": ("sleutelhouder",),  # From card_fields
        }
        
        for db_field, api_keys in field_mapping.items():
            found_in_api = False
            found_in_transform = False
            
            # Check if any API key exists
            for api_key in api_keys:
                if api_key in first_record:
                    found_in_api = True
                    break
            
            # Check if we're extracting it
            if db_field == "Status":
                found_in_transform = "status" in transformed
            elif db_field == "EmploymentType":
                found_in_transform = "employment_type" in transformed
            else:
                # Map to transform key
                transform_key = None
                if db_field == "OfficeId":
                    transform_key = "office_id"
                elif db_field == "DepartmentId":
                    transform_key = "department_id"
                elif db_field == "TeamId":
                    transform_key = "team_id"
                elif db_field == "FunctionId":
                    transform_key = "function_id"
                elif db_field == "AccountantNumber":
                    transform_key = "accountant_number"
                elif db_field == "DateOfBirth":
                    transform_key = "date_of_birth"
                elif db_field == "Gender":
                    transform_key = "gender"
                elif db_field == "StartDate":
                    transform_key = "start_date"
                elif db_field == "EndDate":
                    transform_key = "end_date"
                elif db_field == "ContractHours":
                    transform_key = "contract_hours"
                elif db_field == "HourlySalary":
                    transform_key = "hourly_salary"
                elif db_field == "SalaryRate":
                    transform_key = "salary_rate"
                elif db_field == "ContractType":
                    transform_key = "contract_type"
                elif db_field == "ContractProfile":
                    transform_key = "contract_profile"
                elif db_field == "AddressCity":
                    transform_key = "address_city"
                elif db_field == "AddressCountry":
                    transform_key = "address_country"
                elif db_field == "Vog":
                    transform_key = "vog"
                elif db_field == "Bhv":
                    transform_key = "bhv"
                elif db_field == "SocialeHygiene":
                    transform_key = "sociale_hygiene"
                elif db_field == "Sleutelhouder":
                    transform_key = "sleutelhouder"
                
                if transform_key:
                    found_in_transform = transform_key in transformed
            
            status_icon = "[OK]" if found_in_transform else "[MISSING]"
            api_status = "YES" if found_in_api else "NO"
            transform_status = "YES" if found_in_transform else "NO"
            
            if not found_in_transform:
                missing_in_transform.append(db_field)
            elif not found_in_api and db_field not in ["Status", "EmploymentType"]:
                missing_in_api.append(db_field)
            else:
                present.append(db_field)
            
            print(f"{status_icon} {db_field:<20} API: {api_status:<5} Transform: {transform_status:<5}")
        
        print()
        print("="*80)
        print("SUMMARY")
        print("="*80)
        print()
        print(f"[OK] Present and extracted: {len(present)} fields")
        print(f"[MISSING] Missing in transform: {len(missing_in_transform)} fields")
        if missing_in_transform:
            print(f"   Fields: {', '.join(missing_in_transform)}")
        print(f"[INFO] Missing in API (but might be derived): {len(missing_in_api)} fields")
        if missing_in_api:
            print(f"   Fields: {', '.join(missing_in_api)}")
        
        print()
        print("="*80)
        print("EMPLOYMENT TYPE CHECK")
        print("="*80)
        print()
        print("EmploymentType should be derived from ContractHours:")
        print("  - If ContractHours >= 32: 'full-time'")
        print("  - If ContractHours >= 16: 'part-time'")
        print("  - If ContractHours < 16: 'casual'")
        print("  - If ContractHours is NULL: NULL")
        print()
        print("Current code: record.get('employment_type') - might not exist in API")
        
        # Check if we need to derive EmploymentType
        db = get_db_session()
        try:
            result = db.execute(text("""
                SELECT 
                    COUNT(*) as total,
                    COUNT(EmploymentType) as has_employment_type,
                    COUNT(CASE WHEN ContractHours >= 32 THEN 1 END) as full_time_candidates,
                    COUNT(CASE WHEN ContractHours >= 16 AND ContractHours < 32 THEN 1 END) as part_time_candidates,
                    COUNT(CASE WHEN ContractHours < 16 AND ContractHours > 0 THEN 1 END) as casual_candidates
                FROM workforce.Employees
            """))
            stats = result.first()
            if stats and stats.total > 0:
                print()
                print("Current database state:")
                print(f"  Total employees: {stats.total}")
                print(f"  Has EmploymentType: {stats.has_employment_type}")
                print(f"  Full-time candidates (>=32h): {stats.full_time_candidates}")
                print(f"  Part-time candidates (16-32h): {stats.part_time_candidates}")
                print(f"  Casual candidates (<16h): {stats.casual_candidates}")
        finally:
            db.close()
            
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

