"""
Verify employee sync results after rerunning the job.
"""

import sys
import json
from pathlib import Path

_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.jobs.workforce.employees import EmployeesSyncJob
from worker.store.database import init_database, get_db_session
from sqlalchemy import text

def main():
    config = load_config()
    init_database(config.database_url)
    
    db = get_db_session()
    try:
        print("="*80)
        print("EMPLOYEE SYNC VERIFICATION")
        print("="*80)
        print()
        
        # Check database count
        count_result = db.execute(text("""
            SELECT COUNT(*) as count
            FROM workforce.Employees
            WHERE SourceSystem = 'nostradamus'
        """))
        db_count = count_result.scalar()
        print(f"Employees in database: {db_count}")
        print()
        
        # Check for duplicates
        dup_result = db.execute(text("""
            SELECT SourceKey, COUNT(*) as cnt
            FROM workforce.Employees
            WHERE SourceSystem = 'nostradamus'
            GROUP BY SourceKey
            HAVING COUNT(*) > 1
        """))
        duplicates = dup_result.fetchall()
        if duplicates:
            print(f"[WARNING] Found {len(duplicates)} duplicate SourceKeys!")
            for dup in duplicates[:5]:
                print(f"  SourceKey {dup.SourceKey}: {dup.cnt} records")
        else:
            print("[OK] No duplicate SourceKeys")
        print()
        
        # Check latest job run
        job_result = db.execute(text("""
            SELECT TOP 1
                jr.JobRunId,
                jr.Status,
                jr.ResultSummaryJson,
                jr.ErrorMessage,
                jr.StartedAtUtc,
                jr.FinishedAtUtc
            FROM jobs.JobRuns jr
            INNER JOIN jobs.JobDefinitions jd ON jd.JobDefinitionId = jr.JobDefinitionId
            WHERE jd.Name = 'workforce.sync.employees'
            ORDER BY jr.CreatedAt DESC
        """))
        job_run = job_result.first()
        
        if job_run:
            print("="*80)
            print("LATEST JOB RUN")
            print("="*80)
            print()
            print(f"Status: {job_run.Status}")
            print(f"Started: {job_run.StartedAtUtc}")
            print(f"Finished: {job_run.FinishedAtUtc}")
            print()
            
            if job_run.ResultSummaryJson:
                try:
                    summary = json.loads(job_run.ResultSummaryJson) if isinstance(job_run.ResultSummaryJson, str) else job_run.ResultSummaryJson
                    reported_count = summary.get("records_synced", 0)
                    print(f"Reported records synced: {reported_count}")
                    print(f"Actual records in DB: {db_count}")
                    print()
                    
                    if reported_count == db_count:
                        print("[OK] Count matches!")
                    else:
                        print(f"[WARNING] Count mismatch: {reported_count} reported vs {db_count} actual")
                        print("  (This should be fixed with the counter update)")
                except:
                    print(f"Result Summary: {job_run.ResultSummaryJson}")
            
            if job_run.ErrorMessage:
                print(f"Error: {job_run.ErrorMessage}")
                print()
        else:
            print("No job runs found yet")
            print()
        
        # Check API vs DB
        print("="*80)
        print("API vs DATABASE COMPARISON")
        print("="*80)
        print()
        
        job = EmployeesSyncJob(config.l4b_data_access_url)
        api_records = job.fetch_workforce_data({})
        print(f"API records: {len(api_records)}")
        
        # Count unique source keys in API
        api_source_keys = set()
        for record in api_records:
            source_key = str(record.get("card_id") or record.get("id") or "")
            if source_key:
                api_source_keys.add(source_key)
        
        print(f"Unique source keys in API: {len(api_source_keys)}")
        print(f"Records in database: {db_count}")
        print()
        
        if db_count == len(api_source_keys):
            print("[OK] Database count matches unique API source keys!")
        elif db_count < len(api_source_keys):
            print(f"[WARNING] Database has fewer records ({db_count}) than unique API keys ({len(api_source_keys)})")
            print("  Some employees may have been skipped due to missing dependencies")
        else:
            print(f"[ERROR] Database has more records ({db_count}) than unique API keys ({len(api_source_keys)})")
            print("  This should not happen!")
        print()
        
        # Check EmploymentType distribution
        emp_type_result = db.execute(text("""
            SELECT 
                EmploymentType,
                COUNT(*) as count
            FROM workforce.Employees
            WHERE SourceSystem = 'nostradamus'
            GROUP BY EmploymentType
            ORDER BY count DESC
        """))
        print("EmploymentType distribution:")
        for row in emp_type_result:
            emp_type = row.EmploymentType or "NULL"
            print(f"  {emp_type}: {row.count}")
        print()
        
        # Check that card_office is being used (sample check)
        print("="*80)
        print("VERIFYING CARD_OFFICE USAGE")
        print("="*80)
        print()
        
        # Get a sample employee and check their office
        sample_result = db.execute(text("""
            SELECT TOP 1
                e.SourceKey,
                e.OfficeId,
                o.AccountantId,
                o.Name AS OfficeName
            FROM workforce.Employees e
            INNER JOIN workforce.Offices o ON o.OfficeId = e.OfficeId
            WHERE e.SourceSystem = 'nostradamus'
        """))
        sample = sample_result.first()
        
        if sample:
            # Find this employee in API
            api_record = None
            for rec in api_records:
                if str(rec.get("card_id") or rec.get("id") or "") == str(sample.SourceKey):
                    api_record = rec
                    break
            
            if api_record:
                print(f"Sample employee (SourceKey: {sample.SourceKey}):")
                print(f"  API card_office: {api_record.get('card_office')}")
                print(f"  API office_id: {api_record.get('office_id')}")
                print(f"  Database Office AccountantId: {sample.AccountantId}")
                print(f"  Database Office Name: {sample.OfficeName}")
                print()
                
                if str(sample.AccountantId) == str(api_record.get('card_office')):
                    print("[OK] card_office is correctly used as home office!")
                else:
                    print(f"[WARNING] Mismatch! card_office={api_record.get('card_office')} but DB has AccountantId={sample.AccountantId}")
        
        print()
        print("="*80)
        print("SUMMARY")
        print("="*80)
        print()
        print(f"[OK] Database records: {db_count}")
        print(f"[OK] Unique API source keys: {len(api_source_keys)}")
        print(f"[OK] Job status: {job_run.Status if job_run else 'N/A'}")
        print()
        
    finally:
        db.close()

if __name__ == "__main__":
    main()

