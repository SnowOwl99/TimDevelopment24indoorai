"""
Check the latest employee sync job status and error details.
"""

import sys
import json
from pathlib import Path

_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.store.database import init_database, get_db_session
from sqlalchemy import text

def main():
    config = load_config()
    init_database(config.database_url)
    
    db = get_db_session()
    try:
        # First, check all recent job runs
        all_runs = db.execute(text("""
            SELECT TOP 10
                jr.JobRunId,
                jd.Name AS JobName,
                jr.Status,
                jr.StartedAtUtc,
                jr.FinishedAtUtc,
                jr.ResultSummaryJson,
                jr.ErrorMessage
            FROM jobs.JobRuns jr
            INNER JOIN jobs.JobDefinitions jd ON jd.JobDefinitionId = jr.JobDefinitionId
            ORDER BY jr.CreatedAt DESC
        """))
        
        print("="*80)
        print("RECENT JOB RUNS")
        print("="*80)
        print()
        runs = all_runs.fetchall()
        for run in runs:
            print(f"{run.JobName}: {run.Status} (Started: {run.StartedAtUtc})")
        print()
        
        # Now get latest employee sync specifically
        result = db.execute(text("""
            SELECT TOP 1
                jr.JobRunId,
                jr.Status,
                jr.ResultSummaryJson,
                jr.ErrorMessage,
                jr.ErrorCode,
                jr.StartedAtUtc,
                jr.FinishedAtUtc,
                jr.Attempt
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
        print("LATEST EMPLOYEE SYNC JOB RUN")
        print("="*80)
        print()
        print(f"JobRunId: {run.JobRunId}")
        print(f"Status: {run.Status}")
        print(f"Attempt: {run.Attempt}")
        print(f"StartedAtUtc: {run.StartedAtUtc}")
        print(f"FinishedAtUtc: {run.FinishedAtUtc}")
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
        
        # Check database count
        count_result = db.execute(text("""
            SELECT COUNT(*) as count
            FROM workforce.Employees
            WHERE SourceSystem = 'nostradamus'
        """))
        db_count = count_result.scalar()
        print(f"Actual records in database: {db_count}")
        print()
        
        if run.ResultSummaryJson:
            try:
                summary = json.loads(run.ResultSummaryJson) if isinstance(run.ResultSummaryJson, str) else run.ResultSummaryJson
                reported_count = summary.get("records_synced", 0)
                print(f"Reported synced: {reported_count}")
                print(f"Actual in DB: {db_count}")
                print()
                
                if run.Status == 'failed' and reported_count > 0:
                    print("="*80)
                    print("ANALYSIS")
                    print("="*80)
                    print()
                    print("Job shows as 'failed' but records were synced.")
                    print("This suggests the job failed AFTER processing all records.")
                    print()
                    print("Possible causes:")
                    print("  1. Error during hash generation/cleanup")
                    print("  2. Error during final status update")
                    print("  3. Exception after successful sync")
                    print("  4. Database connection issue at the end")
                    print()
                    print("Check worker logs for the exact error that occurred after sync.")
            except:
                pass
        
    finally:
        db.close()

if __name__ == "__main__":
    main()
