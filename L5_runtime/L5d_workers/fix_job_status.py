"""
Fix the job status if it's stuck in 'running' state.
"""

import sys
from pathlib import Path

_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.store.database import init_database, get_db_session
from worker.store.job_run import update_job_run_status
from sqlalchemy import text
import json

def main():
    config = load_config()
    init_database(config.database_url)
    
    db = get_db_session()
    try:
        # Get the latest running job with FinishedAtUtc
        result = db.execute(text("""
            SELECT TOP 1
                jr.JobRunId,
                jr.Status,
                jr.ResultSummaryJson,
                jr.FinishedAtUtc
            FROM jobs.JobRuns jr
            INNER JOIN jobs.JobDefinitions jd ON jd.JobDefinitionId = jr.JobDefinitionId
            WHERE jd.Name LIKE '%employee%'
              AND jr.Status = 'running'
              AND jr.FinishedAtUtc IS NOT NULL
            ORDER BY jr.CreatedAt DESC
        """))
        
        run = result.first()
        if not run:
            print("No stuck 'running' job found")
            return
        
        print(f"Found stuck job: {run.JobRunId}")
        print(f"Status: {run.Status}")
        print(f"FinishedAtUtc: {run.FinishedAtUtc}")
        print()
        
        if run.ResultSummaryJson:
            try:
                summary = json.loads(run.ResultSummaryJson) if isinstance(run.ResultSummaryJson, str) else run.ResultSummaryJson
                print(f"Result: {summary}")
                print()
                
                # Update status to succeeded since it has a result
                print("Updating status to 'succeeded'...")
                update_job_run_status(
                    job_run_id=run.JobRunId,
                    status="succeeded",
                    result_summary_json=summary,
                )
                print("[OK] Status updated to 'succeeded'")
            except Exception as e:
                print(f"Error: {e}")
        else:
            print("No result summary - cannot determine if succeeded or failed")
        
    finally:
        db.close()

if __name__ == "__main__":
    main()

