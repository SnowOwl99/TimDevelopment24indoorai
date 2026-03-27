"""
Check recent departments sync job runs to see what happened.
"""

import sys
from pathlib import Path

# Add worker directory to path
_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.store.database import init_database, get_db_session
from sqlalchemy import text

def main():
    """Check departments sync job runs."""
    try:
        # Load config
        config = load_config()
        print(f"Connecting to database...")
        
        # Initialize database
        init_database(config.database_url)
        print("Database connection established\n")
        
        db = get_db_session()
        try:
            # Check recent departments sync job runs
            result = db.execute(text("""
                SELECT TOP 10
                    jr.JobRunId,
                    jd.Name AS JobName,
                    jr.Status,
                    jr.Attempt,
                    jr.ErrorCode,
                    jr.ErrorMessage,
                    jr.StartedAtUtc,
                    jr.FinishedAtUtc,
                    jr.ResultSummaryJson
                FROM jobs.JobRuns jr
                INNER JOIN jobs.JobDefinitions jd ON jd.JobDefinitionId = jr.JobDefinitionId
                WHERE jd.JobType = 'workforce.sync.departments'
                ORDER BY jr.CreatedAt DESC
            """))
            
            runs = list(result)
            
            if not runs:
                print("[WARNING] No job runs found for workforce.sync.departments")
                print("  The job may not have been executed yet.")
            else:
                print(f"Found {len(runs)} recent job run(s) for workforce.sync.departments:\n")
                print("=" * 80)
                
                for i, run in enumerate(runs, 1):
                    print(f"\nRun {i}:")
                    print(f"  JobRunId: {run.JobRunId}")
                    print(f"  Status: {run.Status}")
                    print(f"  Attempt: {run.Attempt}")
                    if run.ErrorCode:
                        print(f"  ErrorCode: {run.ErrorCode}")
                    if run.ErrorMessage:
                        print(f"  ErrorMessage: {run.ErrorMessage[:200]}...")
                    if run.StartedAtUtc:
                        print(f"  Started: {run.StartedAtUtc}")
                    if run.FinishedAtUtc:
                        print(f"  Finished: {run.FinishedAtUtc}")
                    if run.ResultSummaryJson:
                        print(f"  Result: {run.ResultSummaryJson[:200]}...")
                    print("-" * 80)
            
            # Also check if there are any warnings in the logs about office not found
            print("\n" + "=" * 80)
            print("Checking for 'Office not found' warnings in recent runs...")
            print("=" * 80)
            
            failed_runs = [r for r in runs if r.Status in ('failed', 'cancelled')]
            if failed_runs:
                print(f"\nFound {len(failed_runs)} failed/cancelled run(s).")
                print("This might indicate that offices were not synced before departments.")
                print("Make sure to run workforce.sync.offices first!")
            else:
                print("\nNo failed runs found. If departments are missing, check:")
                print("  1. Was the job actually executed?")
                print("  2. Did it complete successfully?")
                print("  3. Are there departments in the Nostradamus API?")
                print("  4. Check the job run result_summary_json for details")
            
        finally:
            db.close()
            
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

