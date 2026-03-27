"""
Test the employee sync job execution to find where it fails.
"""

import sys
import traceback
from pathlib import Path
from uuid import uuid4

# Add worker directory to path
_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.jobs.workforce.employees import EmployeesSyncJob
from worker.store.database import init_database

def main():
    """Test employee sync execution."""
    try:
        print("="*80)
        print("TESTING EMPLOYEE SYNC JOB EXECUTION")
        print("="*80)
        print()
        
        # Load config
        config = load_config()
        print(f"Config loaded: L4b URL = {config.l4b_data_access_url}")
        print()
        
        # Initialize database
        print("Initializing database...")
        init_database(config.database_url)
        print("[OK] Database initialized")
        print()
        
        # Create job instance
        print("Creating EmployeesSyncJob instance...")
        job = EmployeesSyncJob(config.l4b_data_access_url)
        print("[OK] Job instance created")
        print()
        
        # Create test job run IDs
        job_run_id = uuid4()
        job_definition_id = uuid4()
        
        print(f"Job Run ID: {job_run_id}")
        print(f"Job Definition ID: {job_definition_id}")
        print()
        
        # Execute the job
        print("="*80)
        print("EXECUTING JOB")
        print("="*80)
        print()
        
        try:
            result = job.execute(
                job_run_id=job_run_id,
                job_definition_id=job_definition_id,
                payload_json={},
                priority=0,
            )
            
            print("="*80)
            print("JOB EXECUTION RESULT")
            print("="*80)
            print()
            print(f"Success: {result.get('success', False)}")
            print()
            
            if result.get('success'):
                print("[OK] Job executed successfully!")
                result_summary = result.get('result_summary', {})
                print(f"Records synced: {result_summary.get('records_synced', 0)}")
                print(f"Table: {result_summary.get('table', 'N/A')}")
                if 'records_inserted' in result_summary or 'records_updated' in result_summary or result_summary.get('records_skipped', 0) > 0:
                    print(f"  inserted: {result_summary.get('records_inserted', 0)}, updated: {result_summary.get('records_updated', 0)}, skipped: {result_summary.get('records_skipped', 0)}")
            else:
                print("[FAILED] Job execution failed!")
                print(f"Error Code: {result.get('error_code', 'N/A')}")
                print(f"Error Message: {result.get('error_message', 'N/A')}")
                print()
                print("Full result:")
                import json
                print(json.dumps(result, indent=2, default=str))
            
        except Exception as e:
            print("="*80)
            print("EXCEPTION DURING JOB EXECUTION")
            print("="*80)
            print()
            print(f"Exception type: {type(e).__name__}")
            print(f"Exception message: {str(e)}")
            print()
            print("Full traceback:")
            print("-" * 80)
            traceback.print_exc()
            print()
            
            # Check if it's a specific error we can handle
            if "EmploymentType" in str(e) or "nul uren" in str(e):
                print("ERROR: This looks like a database constraint issue!")
                print("Make sure you ran: docs/setup/update-employment-type-constraint.sql")
            elif "Office not found" in str(e) or "Department not found" in str(e):
                print("ERROR: Missing dependencies!")
                print("Make sure offices, departments, teams, and functions are synced first.")
            
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

