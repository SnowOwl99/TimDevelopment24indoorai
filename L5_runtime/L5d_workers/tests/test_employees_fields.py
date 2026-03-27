"""
Test employee sync with a few records to verify field extraction works correctly.
"""

import sys
from pathlib import Path

# Add worker directory to path
_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.store.database import init_database, get_db_session
from worker.jobs.workforce.employees import EmployeesSyncJob
from sqlalchemy import text

def main():
    """Test employee sync with sample records."""
    try:
        # Load config
        config = load_config()
        print(f"Connecting to database...")
        
        # Initialize database
        init_database(config.database_url)
        print("Database connection established")
        print()
        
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
        print(f"Testing with first 5 records...")
        print()
        
        # Test with first 5 records
        test_records = data[:5]
        
        db = get_db_session()
        try:
            for i, record in enumerate(test_records, 1):
                print(f"{'='*80}")
                print(f"Processing record {i}/5")
                print(f"{'='*80}")
                
                # Show card_fields if present
                card_fields = record.get("card_fields")
                if card_fields:
                    print(f"card_fields: {card_fields}")
                
                # Transform record
                transformed = sync_job.transform_record(record)
                
                if not transformed:
                    print("  [SKIPPED] Record was filtered out (missing required fields)")
                    print()
                    continue
                
                # Show extracted values
                print(f"Extracted values:")
                print(f"  - Status: {transformed.get('status')} (end_date: {transformed.get('end_date')})")
                print(f"  - ContractHours: {transformed.get('contract_hours')}")
                print(f"  - EmploymentType: {transformed.get('employment_type')} (derived from ContractHours)")
                print(f"  - Vog: {transformed.get('vog')}")
                print(f"  - Bhv: {transformed.get('bhv')}")
                print(f"  - SocialeHygiene: {transformed.get('sociale_hygiene')}")
                print(f"  - Sleutelhouder: {transformed.get('sleutelhouder')}")
                print(f"  - SourceKey: {transformed.get('source_key')}")
                print(f"  - OfficeId: {transformed.get('office_id')}")
                
                # Upsert record
                try:
                    source_key = transformed.get("source_key")
                    if source_key:
                        sync_job.upsert_record(db, transformed, source_key)
                        db.commit()
                        print(f"  [OK] Record upserted successfully")
                    else:
                        print(f"  [ERROR] No source_key in transformed record")
                except Exception as e:
                    print(f"  [ERROR] Failed to upsert: {e}")
                    db.rollback()
                    import traceback
                    traceback.print_exc()
                
                print()
            
            # Check what was stored
            print(f"{'='*80}")
            print("CHECKING STORED VALUES IN DATABASE")
            print(f"{'='*80}")
            print()
            
            result = db.execute(text("""
                SELECT TOP 5
                    e.AccountantNumber,
                    e.SourceKey,
                    e.Status,
                    e.EndDate,
                    e.ContractHours,
                    e.EmploymentType,
                    e.Vog,
                    e.Bhv,
                    e.SocialeHygiene,
                    e.Sleutelhouder,
                    o.Name AS OfficeName
                FROM workforce.Employees e
                LEFT JOIN workforce.Offices o ON o.OfficeId = e.OfficeId
                ORDER BY e.CreatedAt DESC
            """))
            
            print(f"{'Accountant#':<15} {'Status':<10} {'ContractH':<10} {'EmpType':<12} {'Vog':<10} {'Bhv':<10} {'SocialeHygiene':<15} {'Sleutelhouder':<15}")
            print("-" * 110)
            for row in result:
                status = str(row.Status) if row.Status else 'NULL'
                contract_hours = str(row.ContractHours) if row.ContractHours else 'NULL'
                employment_type = str(row.EmploymentType) if row.EmploymentType else 'NULL'
                vog = str(row.Vog) if row.Vog else 'NULL'
                bhv = str(row.Bhv) if row.Bhv else 'NULL'
                sociale_hygiene = str(row.SocialeHygiene) if row.SocialeHygiene else 'NULL'
                sleutelhouder = str(row.Sleutelhouder) if row.Sleutelhouder else 'NULL'
                print(f"{row.AccountantNumber or 'N/A':<15} {status:<10} {contract_hours:<10} {employment_type:<12} {vog:<10} {bhv:<10} {sociale_hygiene:<15} {sleutelhouder:<15}")
            
            # Summary
            print()
            result = db.execute(text("""
                SELECT 
                    COUNT(*) as total,
                    COUNT(CASE WHEN Status = 'active' THEN 1 END) as active,
                    COUNT(CASE WHEN Status = 'inactive' THEN 1 END) as inactive,
                    COUNT(CASE WHEN Vog = 'Ja' THEN 1 END) as vog_yes,
                    COUNT(CASE WHEN Vog = 'No' THEN 1 END) as vog_no,
                    COUNT(CASE WHEN Vog IS NULL THEN 1 END) as vog_null,
                    COUNT(CASE WHEN Bhv = 'Ja' THEN 1 END) as bhv_yes,
                    COUNT(CASE WHEN Bhv = 'No' THEN 1 END) as bhv_no,
                    COUNT(CASE WHEN Bhv IS NULL THEN 1 END) as bhv_null,
                    COUNT(CASE WHEN SocialeHygiene = 'Ja' THEN 1 END) as sh_yes,
                    COUNT(CASE WHEN SocialeHygiene = 'No' THEN 1 END) as sh_no,
                    COUNT(CASE WHEN SocialeHygiene IS NULL THEN 1 END) as sh_null,
                    COUNT(CASE WHEN Sleutelhouder = 'Ja' THEN 1 END) as sl_yes,
                    COUNT(CASE WHEN Sleutelhouder = 'No' THEN 1 END) as sl_no,
                    COUNT(CASE WHEN Sleutelhouder IS NULL THEN 1 END) as sl_null
                FROM workforce.Employees
            """))
            stats = result.first()
            
            result = db.execute(text("""
                SELECT 
                    COUNT(CASE WHEN EmploymentType = 'full-time' THEN 1 END) as full_time,
                    COUNT(CASE WHEN EmploymentType = 'part-time' THEN 1 END) as part_time,
                    COUNT(CASE WHEN EmploymentType = 'casual' THEN 1 END) as casual,
                    COUNT(CASE WHEN EmploymentType IS NULL THEN 1 END) as emp_type_null
                FROM workforce.Employees
            """))
            emp_stats = result.first()
            
            print("Summary:")
            print(f"  Total employees: {stats.total}")
            print(f"  Status: {stats.active} active, {stats.inactive} inactive")
            print(f"  EmploymentType: {emp_stats.full_time} full-time, {emp_stats.part_time} part-time, {emp_stats.casual} casual, {emp_stats.emp_type_null} NULL")
            print(f"  Vog: {stats.vog_yes} 'Ja', {stats.vog_no} 'No', {stats.vog_null} NULL")
            print(f"  Bhv: {stats.bhv_yes} 'Ja', {stats.bhv_no} 'No', {stats.bhv_null} NULL")
            print(f"  SocialeHygiene: {stats.sh_yes} 'Ja', {stats.sh_no} 'No', {stats.sh_null} NULL")
            print(f"  Sleutelhouder: {stats.sl_yes} 'Ja', {stats.sl_no} 'No', {stats.sl_null} NULL")
            
        finally:
            db.close()
            
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

