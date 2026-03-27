"""
Check all recent employee sync job runs to see their statuses.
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
        # Get all employee sync jobs
        result = db.execute(text("""
            SELECT 
                jr.JobRunId,
                jr.Status,
                jr.ResultSummaryJson,
                jr.ErrorMessage,
                jr.ErrorCode,
                jr.StartedAtUtc,
                jr.FinishedAtUtc,
                jr.Attempt,
                jr.CreatedAt
            FROM jobs.JobRuns jr
            INNER JOIN jobs.JobDefinitions jd ON jd.JobDefinitionId = jr.JobDefinitionId
            WHERE jd.Name LIKE '%employee%' OR jd.Name LIKE '%Employee%'
            ORDER BY jr.CreatedAt DESC
        """))
        
        runs = result.fetchall()
        print("="*80)
        print(f"ALL EMPLOYEE SYNC JOB RUNS ({len(runs)} found)")
        print("="*80)
        print()
        
        for i, run in enumerate(runs, 1):
            print(f"Run {i}:")
            print(f"  JobRunId: {run.JobRunId}")
            print(f"  Status: {run.Status}")
            print(f"  Attempt: {run.Attempt}")
            print(f"  CreatedAt: {run.CreatedAt}")
            print(f"  StartedAtUtc: {run.StartedAtUtc}")
            print(f"  FinishedAtUtc: {run.FinishedAtUtc}")
            
            if run.ResultSummaryJson:
                try:
                    summary = json.loads(run.ResultSummaryJson) if isinstance(run.ResultSummaryJson, str) else run.ResultSummaryJson
                    print(f"  Result: {summary.get('records_synced', 'N/A')} records synced")
                except:
                    print(f"  Result: {run.ResultSummaryJson}")
            
            if run.ErrorMessage:
                print(f"  Error: {run.ErrorMessage[:200]}")
            
            print()
        
    finally:
        db.close()

if __name__ == "__main__":
    main()

