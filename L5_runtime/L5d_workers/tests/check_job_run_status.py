"""
Check the status of the latest workforce.sync.employees job run.
"""

import sys
import json
from pathlib import Path

# Add worker directory to path
_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.store.database import init_database, get_db_session
from sqlalchemy import text

def main():
    """Check job run status."""
    try:
        # Load config
        config = load_config()
        
        # Initialize database
        init_database(config.database_url)
        
        db = get_db_session()
        try:
            # First, check what columns exist
            print("Checking JobRuns table structure...")
            columns_result = db.execute(text("""
                SELECT COLUMN_NAME, DATA_TYPE
                FROM INFORMATION_SCHEMA.COLUMNS
                WHERE TABLE_SCHEMA = 'jobs' AND TABLE_NAME = 'JobRuns'
                ORDER BY ORDINAL_POSITION
            """))
            print("Columns:")
            for col in columns_result:
                print(f"  {col.COLUMN_NAME}: {col.DATA_TYPE}")
            print()
            
            # Get latest employees sync job run - try different column name variations
            result = db.execute(text("""
                SELECT TOP 1
                    jr.JobRunId,
                    jr.JobDefinitionId,
                    jd.Name AS JobName,
                    jr.Status,
                    jr.StartedAtUtc,
                    jr.FinishedAtUtc,
                    jr.ErrorMessage,
                    jr.ErrorCode,
                    jr.ResultSummaryJson,
                    jr.PayloadJson
                FROM jobs.JobRuns jr
                INNER JOIN jobs.JobDefinitions jd ON jd.JobDefinitionId = jr.JobDefinitionId
                WHERE jd.Name = 'workforce.sync.employees'
                   OR jd.Name LIKE '%employee%'
                ORDER BY jr.CreatedAt DESC
            """))
            
            print("="*80)
            print("LATEST EMPLOYEE SYNC JOB RUN")
            print("="*80)
            print()
            
            run = result.first()
            if not run:
                # Try to find any recent job runs
                print("No employee sync job runs found. Checking all recent job runs...")
                all_runs = db.execute(text("""
                    SELECT TOP 5
                        jr.JobRunId,
                        jd.Name AS JobName,
                        jr.Status,
                        jr.CreatedAt
                    FROM jobs.JobRuns jr
                    INNER JOIN jobs.JobDefinitions jd ON jd.JobDefinitionId = jr.JobDefinitionId
                    ORDER BY jr.CreatedAt DESC
                """))
                for r in all_runs:
                    print(f"  {r.JobName}: {r.Status} (created: {r.CreatedAt})")
                return
            
            print(f"JobRunId: {run.JobRunId}")
            print(f"JobName: {run.JobName}")
            print(f"Status: {run.Status}")
            print(f"StartedAtUtc: {run.StartedAtUtc}")
            print(f"FinishedAtUtc: {run.FinishedAtUtc}")
            print()
            
            if run.ResultSummaryJson:
                print("Result Summary:")
                print("-" * 80)
                try:
                    if isinstance(run.ResultSummaryJson, str):
                        summary = json.loads(run.ResultSummaryJson)
                    else:
                        summary = run.ResultSummaryJson
                    print(json.dumps(summary, indent=2, default=str))
                except Exception as e:
                    print(f"Error parsing ResultSummaryJson: {e}")
                    print(f"Raw: {run.ResultSummaryJson}")
                print()
            
            if run.ErrorMessage:
                print("Error Message:")
                print("-" * 80)
                print(run.ErrorMessage)
                print()
            
            if run.ErrorCode:
                print(f"Error Code: {run.ErrorCode}")
                print()
            
            # Check if records were actually synced
            if run.ResultSummaryJson:
                try:
                    if isinstance(run.ResultSummaryJson, str):
                        summary = json.loads(run.ResultSummaryJson)
                    else:
                        summary = run.ResultSummaryJson
                    
                    records_synced = summary.get("records_synced", 0)
                    print(f"Records synced according to result: {records_synced}")
                    
                    # Check actual database count
                    count_result = db.execute(text("""
                        SELECT COUNT(*) as count
                        FROM workforce.Employees
                        WHERE SourceSystem = 'nostradamus'
                    """))
                    actual_count = count_result.scalar()
                    print(f"Actual records in database: {actual_count}")
                    print()
                    
                    if records_synced > 0 and run.Status == 'failed':
                        print("WARNING: Job shows as failed but records were synced!")
                        print("This might indicate:")
                        print("  1. Job failed during final status update")
                        print("  2. Job failed after processing all records")
                        print("  3. Error occurred during hash generation or cleanup")
                        print()
                except Exception as e:
                    print(f"Error checking record count: {e}")
            
        finally:
            db.close()
            
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()
