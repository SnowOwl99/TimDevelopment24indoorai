"""
Check why job status isn't updating correctly after execution.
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
from worker.store.job_run import update_job_run_status
from sqlalchemy import text
from uuid import uuid4

def main():
    """Check status update issue."""
    try:
        # Load config
        config = load_config()
        
        # Initialize database
        init_database(config.database_url)
        
        db = get_db_session()
        try:
            # Get the latest failed/running job run
            result = db.execute(text("""
                SELECT TOP 1
                    jr.JobRunId,
                    jr.Status,
                    jr.ResultSummaryJson,
                    jr.ErrorMessage,
                    jr.ErrorCode,
                    jr.FinishedAtUtc,
                    jr.StartedAtUtc
                FROM jobs.JobRuns jr
                INNER JOIN jobs.JobDefinitions jd ON jd.JobDefinitionId = jr.JobDefinitionId
                WHERE jd.Name = 'workforce.sync.employees'
                ORDER BY jr.CreatedAt DESC
            """))
            
            run = result.first()
            if not run:
                print("No employee sync job runs found")
                return
            
            print("="*80)
            print("CURRENT JOB RUN STATUS")
            print("="*80)
            print()
            print(f"JobRunId: {run.JobRunId}")
            print(f"Status: {run.Status}")
            print(f"StartedAtUtc: {run.StartedAtUtc}")
            print(f"FinishedAtUtc: {run.FinishedAtUtc}")
            print()
            
            if run.ResultSummaryJson:
                try:
                    summary = json.loads(run.ResultSummaryJson) if isinstance(run.ResultSummaryJson, str) else run.ResultSummaryJson
                    print("Result Summary:")
                    print(json.dumps(summary, indent=2, default=str))
                    print()
                except:
                    print(f"Result Summary (raw): {run.ResultSummaryJson}")
                    print()
            
            if run.ErrorMessage:
                print(f"Error Message: {run.ErrorMessage}")
                print()
            
            if run.ErrorCode:
                print(f"Error Code: {run.ErrorCode}")
                print()
            
            # Try to manually update the status to see if it works
            print("="*80)
            print("TESTING STATUS UPDATE")
            print("="*80)
            print()
            
            if run.Status in ['running', 'failed'] and run.FinishedAtUtc:
                print(f"Job has FinishedAtUtc but status is '{run.Status}'")
                print("Attempting to update status to 'succeeded'...")
                print()
                
                try:
                    if run.ResultSummaryJson:
                        summary = json.loads(run.ResultSummaryJson) if isinstance(run.ResultSummaryJson, str) else run.ResultSummaryJson
                    else:
                        summary = {"records_synced": 0, "table": "workforce.Employees"}
                    
                    update_job_run_status(
                        job_run_id=run.JobRunId,
                        status="succeeded",
                        result_summary_json=summary,
                    )
                    print("[OK] Status updated successfully!")
                    print()
                    
                    # Check the updated status
                    updated_result = db.execute(text("""
                        SELECT Status, FinishedAtUtc
                        FROM jobs.JobRuns
                        WHERE JobRunId = :job_run_id
                    """), {"job_run_id": run.JobRunId})
                    updated = updated_result.first()
                    if updated:
                        print(f"Updated Status: {updated.Status}")
                        print(f"FinishedAtUtc: {updated.FinishedAtUtc}")
                    
                except Exception as e:
                    print(f"[FAILED] Could not update status: {e}")
                    import traceback
                    traceback.print_exc()
            else:
                print(f"Status is '{run.Status}' - no update needed")
            
        finally:
            db.close()
            
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

