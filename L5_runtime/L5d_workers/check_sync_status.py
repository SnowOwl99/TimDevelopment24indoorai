"""Check which workforce sync jobs have been run successfully."""
import sys
from pathlib import Path

_worker_dir = Path(__file__).parent
sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.store.database import init_database, get_db_session
from sqlalchemy import text

# Load config and initialize database
config = load_config()
init_database(config.database_url)
db = get_db_session()

# Get all workforce jobs and their success counts
query = text("""
    SELECT 
        jd.Name,
        jd.JobType,
        (SELECT COUNT(*) 
         FROM jobs.JobRuns jr 
         WHERE jr.JobDefinitionId = jd.JobDefinitionId 
           AND jr.Status = 'succeeded') as SuccessCount,
        (SELECT TOP 1 jr.FinishedAtUtc
         FROM jobs.JobRuns jr 
         WHERE jr.JobDefinitionId = jd.JobDefinitionId 
           AND jr.Status = 'succeeded'
         ORDER BY jr.FinishedAtUtc DESC) as LastSuccess
    FROM jobs.JobDefinitions jd
    WHERE jd.JobType LIKE 'workforce.sync.%'
    ORDER BY jd.Name
""")

result = db.execute(query)
rows = result.fetchall()

print("=" * 80)
print("Workforce Sync Jobs Status")
print("=" * 80)
print(f"{'Job Name':<35} {'Job Type':<40} {'Success Count':<15} {'Last Success'}")
print("-" * 80)

for row in rows:
    name = row[0] or "N/A"
    job_type = row[1] or "N/A"
    success_count = row[2] or 0
    last_success = row[3].strftime("%Y-%m-%d %H:%M:%S") if row[3] else "Never"
    
    status = "[OK]" if success_count > 0 else "[--]"
    print(f"{status} {name:<33} {job_type:<40} {success_count:<15} {last_success}")

print("=" * 80)

# Dashboard requirements
print("\nDashboard Requirements:")
print("-" * 80)
dashboard_needs = {
    "Employees": "workforce.sync.employees",
    "Departments": "workforce.sync.departments",
    "Teams": "workforce.sync.teams",
    "Sickness": "workforce.sync.sickness",
    "Leave": "workforce.sync.leave",  # For pending leave requests
}

for need, job_type in dashboard_needs.items():
    job_row = next((r for r in rows if r[1] == job_type), None)
    if job_row and job_row[2] and job_row[2] > 0:
        print(f"[OK] {need:<20} - Synced ({job_row[2]} successful run(s))")
    else:
        print(f"[--] {need:<20} - NOT SYNCED YET")

print("\nNote: Dashboard also uses Planning, Summaries, and Turnover for analytics,")
print("      but these are optional for the basic dashboard view.")

