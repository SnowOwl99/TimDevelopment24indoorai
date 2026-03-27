"""
Check if we're extracting and storing all salary-related fields correctly.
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
    """Check salary fields."""
    try:
        # Load config
        config = load_config()
        
        # Initialize database
        init_database(config.database_url)
        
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
        
        # Check first 10 records for salary fields
        print("="*80)
        print("SALARY FIELDS IN API (first 10 records)")
        print("="*80)
        print()
        
        salary_fields_in_api = set()
        for i, record in enumerate(data[:10], 1):
            print(f"Record {i} (SourceKey: {record.get('card_id') or record.get('id')}):")
            for key in sorted(record.keys()):
                if 'salary' in key.lower() or 'hourly' in key.lower() or 'rate' in key.lower():
                    value = record[key]
                    print(f"  {key}: {value}")
                    salary_fields_in_api.add(key)
        
        print()
        print("="*80)
        print("SALARY FIELDS EXTRACTED IN TRANSFORM")
        print("="*80)
        print()
        
        # Check what we extract
        transformed = sync_job.transform_record(data[0])
        salary_fields_extracted = {}
        for key in transformed.keys():
            if 'salary' in key.lower() or 'hourly' in key.lower() or 'rate' in key.lower():
                salary_fields_extracted[key] = transformed[key]
                print(f"  {key}: {transformed[key]}")
        
        print()
        print("="*80)
        print("SALARY FIELDS IN DATABASE")
        print("="*80)
        print()
        
        # Check database schema
        db = get_db_session()
        try:
            result = db.execute(text("""
                SELECT 
                    COLUMN_NAME,
                    DATA_TYPE,
                    IS_NULLABLE,
                    CHARACTER_MAXIMUM_LENGTH,
                    NUMERIC_PRECISION,
                    NUMERIC_SCALE
                FROM INFORMATION_SCHEMA.COLUMNS
                WHERE TABLE_SCHEMA = 'workforce'
                  AND TABLE_NAME = 'Employees'
                  AND (COLUMN_NAME LIKE '%Salary%' 
                       OR COLUMN_NAME LIKE '%salary%'
                       OR COLUMN_NAME LIKE '%Rate%'
                       OR COLUMN_NAME LIKE '%rate%'
                       OR COLUMN_NAME LIKE '%Hourly%'
                       OR COLUMN_NAME LIKE '%hourly%')
                ORDER BY COLUMN_NAME
            """))
            
            print("Database columns:")
            for row in result:
                print(f"  {row.COLUMN_NAME}: {row.DATA_TYPE}({row.NUMERIC_PRECISION},{row.NUMERIC_SCALE}) NULL={row.IS_NULLABLE}")
            
            # Check actual stored values
            print()
            print("="*80)
            print("ACTUAL STORED VALUES (first 10 employees)")
            print("="*80)
            print()
            
            result = db.execute(text("""
                SELECT TOP 10
                    SourceKey,
                    HourlySalary,
                    SalaryRate,
                    ContractHours
                FROM workforce.Employees
                ORDER BY CreatedAt DESC
            """))
            
            print(f"{'SourceKey':<15} {'HourlySalary':<15} {'SalaryRate':<15} {'ContractHours':<15}")
            print("-" * 60)
            for row in result:
                hourly = str(row.HourlySalary) if row.HourlySalary is not None else 'NULL'
                rate = str(row.SalaryRate) if row.SalaryRate is not None else 'NULL'
                hours = str(row.ContractHours) if row.ContractHours is not None else 'NULL'
                print(f"{str(row.SourceKey):<15} {hourly:<15} {rate:<15} {hours:<15}")
            
            # Summary
            print()
            print("="*80)
            print("SUMMARY")
            print("="*80)
            print()
            print(f"Salary fields in API: {sorted(salary_fields_in_api)}")
            print(f"Salary fields extracted: {sorted(salary_fields_extracted.keys())}")
            print()
            print("Database columns:")
            print("  - HourlySalary: DECIMAL(10,2) NULL")
            print("  - SalaryRate: DECIMAL(10,2) NULL")
            print()
            print("Mapping:")
            print("  - HourlySalary <- card_hourly_salary")
            print("  - SalaryRate <- card_salary_rate")
            
        finally:
            db.close()
            
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

