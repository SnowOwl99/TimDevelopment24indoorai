"""Check MT Den Haag departments and teams."""

import sys
from pathlib import Path

_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.store.database import init_database, get_db_session
from sqlalchemy import text

config = load_config()
init_database(config.database_url)
db = get_db_session()

print("=" * 80)
print("MT Den Haag (AccountantId=2) Analysis:")
print("=" * 80)

# Check departments for MT Den Haag
result = db.execute(text("""
    SELECT o.AccountantId, o.Name, d.SourceKey, d.Name as DeptName
    FROM workforce.Offices o
    LEFT JOIN workforce.Departments d ON o.OfficeId = d.OfficeId
    WHERE o.AccountantId = '2'
    ORDER BY d.SourceKey
"""))

rows = result.fetchall()
print("\nDepartments for MT Den Haag:")
print("-" * 80)
if rows and rows[0][2]:
    for r in rows:
        print(f"  Dept SourceKey={r[2]}: {r[3]}")
else:
    print("  No departments found for MT Den Haag!")

# Check teams for MT Den Haag
result2 = db.execute(text("""
    SELECT t.Name, t.SourceKey, d.SourceKey as DeptSourceKey, d.Name as DeptName, o2.AccountantId as DeptOfficeId
    FROM workforce.Teams t
    JOIN workforce.Offices o ON t.OfficeId = o.OfficeId
    JOIN workforce.Departments d ON t.DepartmentId = d.DepartmentId
    JOIN workforce.Offices o2 ON d.OfficeId = o2.OfficeId
    WHERE o.AccountantId = '2'
    ORDER BY t.Name
"""))

rows2 = result2.fetchall()
print(f"\nTeams for MT Den Haag (showing which departments they reference):")
print("-" * 80)
for r in rows2:
    team_name, team_sk, dept_sk, dept_name, dept_office_id = r
    print(f"  Team '{team_name}' (SourceKey={team_sk}) -> Dept: {dept_name} (SourceKey={dept_sk}, Office AccountantId={dept_office_id})")

db.close()

