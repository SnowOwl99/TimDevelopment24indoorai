"""
Check a specific job run by ID.
"""

import sys
from pathlib import Path
from uuid import UUID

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
        # Get the job that shows as "running" but has FinishedAtUtc
        result = db.execute(text("""
            SELECT 
                jr.JobRunId,
                jr.Status,
                jr.ResultSummaryJson,
                jr.ErrorMessage,
                jr.ErrorCode,
                jr.StartedAtUtc,
                jr.FinishedAtUtc,
                jr.CreatedAt,
                jr.UpdatedAt,
                jr.Attempt
            FROM jobs.JobRuns jr
            WHERE jr.JobRunId = '740CE440-DD34-4811-8B8B-695D17B052A7'
        """))
        
        run = result.first()
        if not run:
            print("Job run not found")
            return
        
        print("="*80)
        print("JOB RUN: 740CE440-DD34-4811-8B8B-695D17B052A7")
        print("="*80)
        print()
        print(f"Status: {run.Status}")
        print(f"Attempt: {run.Attempt}")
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
        if run.Status == 'running' and run.FinishedAtUtc:
            print("[WARNING] Status is 'running' but FinishedAtUtc is set!")
            print("This means the job completed but status update failed.")
            print()
            print("Attempting to fix status...")
            from worker.store.job_run import update_job_run_status
            try:
                summary = json.loads(run.ResultSummaryJson) if isinstance(run.ResultSummaryJson, str) else run.ResultSummaryJson
                update_job_run_status(
                    job_run_id=UUID('740CE440-DD34-4811-8B8B-695D17B052A7'),
                    status="succeeded",
                    result_summary_json=summary,
                )
                print("[OK] Status updated to 'succeeded'")
            except Exception as e:
                print(f"[ERROR] Failed to update status: {e}")
        
    finally:
        db.close()

if __name__ == "__main__":
    main()

