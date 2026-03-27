"""
Check detailed status of the latest employee sync job, including all fields.
"""

import sys
from pathlib import Path

_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.store.database import init_database, get_db_session
from sqlalchemy import text
import json

def main():
    config = load_config()
    init_database(config.database_url)
    
    db = get_db_session()
    try:
        # Get the absolute latest job run with all details
        result = db.execute(text("""
            SELECT TOP 1
                jr.JobRunId,
                jr.Status,
                jr.ResultSummaryJson,
                jr.ErrorMessage,
                jr.ErrorCode,
                jr.StartedAtUtc,
                jr.FinishedAtUtc,
                jr.CreatedAt,
                jr.UpdatedAt,
                jr.Attempt,
                jr.WorkerInstanceId,
                jd.Name AS JobName
            FROM jobs.JobRuns jr
            INNER JOIN jobs.JobDefinitions jd ON jd.JobDefinitionId = jr.JobDefinitionId
            WHERE jd.Name LIKE '%employee%' OR jd.Name LIKE '%Employee%'
            ORDER BY jr.CreatedAt DESC
        """))
        
        run = result.first()
        if not run:
            print("No employee sync job runs found")
            return
        
        print("="*80)
        print("LATEST EMPLOYEE SYNC JOB - DETAILED STATUS")
        print("="*80)
        print()
        print(f"JobRunId: {run.JobRunId}")
        print(f"JobName: {run.JobName}")
        print(f"Status: {run.Status}")
        print(f"Attempt: {run.Attempt}")
        print(f"WorkerInstanceId: {run.WorkerInstanceId}")
        print()
        print(f"CreatedAt: {run.CreatedAt}")
        print(f"StartedAtUtc: {run.StartedAtUtc}")
        print(f"FinishedAtUtc: {run.FinishedAtUtc}")
        print(f"UpdatedAt: {run.UpdatedAt}")
        print()
        
        if run.ResultSummaryJson:
            print("Result Summary:")
            print("-" * 80)
            try:
                summary = json.loads(run.ResultSummaryJson) if isinstance(run.ResultSummaryJson, str) else run.ResultSummaryJson
                print(json.dumps(summary, indent=2, default=str))
            except:
                print(run.ResultSummaryJson)
            print()
        
        if run.ErrorMessage:
            print("Error Message:")
            print("-" * 80)
            print(run.ErrorMessage)
            print()
        
        if run.ErrorCode:
            print(f"Error Code: {run.ErrorCode}")
            print()
        
        # Check if status is inconsistent
        print("="*80)
        print("STATUS ANALYSIS")
        print("="*80)
        print()
        
        if run.Status == 'running' and run.FinishedAtUtc:
            print("[WARNING] INCONSISTENCY: Status is 'running' but FinishedAtUtc is set!")
            print("   This means the job completed but status update failed.")
        elif run.Status == 'running' and not run.FinishedAtUtc:
            print("[INFO] Status is 'running' - job may still be in progress.")
        elif run.Status == 'failed':
            print("[ERROR] Status is 'failed' - check error message above.")
        elif run.Status == 'succeeded':
            print("[OK] Status is 'succeeded' - job completed successfully.")
        else:
            print(f"[INFO] Status is '{run.Status}'")
        
        print()
        
        # Check database count
        count_result = db.execute(text("""
            SELECT COUNT(*) as count
            FROM workforce.Employees
            WHERE SourceSystem = 'nostradamus'
        """))
        db_count = count_result.scalar()
        print(f"Actual records in database: {db_count}")
        
        if run.ResultSummaryJson:
            try:
                summary = json.loads(run.ResultSummaryJson) if isinstance(run.ResultSummaryJson, str) else run.ResultSummaryJson
                reported_count = summary.get("records_synced", 0)
                print(f"Reported synced: {reported_count}")
                print()
                
                if reported_count != db_count:
                    print(f"⚠️  DISCREPANCY: {reported_count} reported vs {db_count} actual")
                    print("   This could be due to:")
                    print("   - Duplicate source keys in API (correctly merged by MERGE)")
                    print("   - Records skipped due to missing foreign keys")
                    print("   - Counter bug (fixed in latest code, requires worker restart)")
            except:
                pass
        
    finally:
        db.close()

if __name__ == "__main__":
    main()

