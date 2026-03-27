"""
Verify that teams for the 3 previously problematic venues match Nostradamus exactly.
"""

import sys
from pathlib import Path
import os
from dotenv import load_dotenv
import httpx
import hmac
import hashlib
import time

_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.store.database import init_database, get_db_session
from sqlalchemy import text

config = load_config()
init_database(config.database_url)
db = get_db_session()

# S2S authentication
SERVICE_ID = "l5d-workers"
L4B_URL = config.l4b_data_access_url
INTERNAL_S2S_SECRET = config.internal_s2s_secret

def generate_s2s_token(service_id: str, secret: str) -> str:
    """Generate S2S authentication token."""
    timestamp = str(int(time.time()))
    message = f"{service_id}:{timestamp}"
    signature = hmac.new(
        secret.encode('utf-8'),
        message.encode('utf-8'),
        hashlib.sha256
    ).hexdigest()
    return f"{service_id}:{timestamp}:{signature}"

def fetch_from_nostradamus(endpoint: str, params: dict = None):
    """Fetch data from Nostradamus via L4b."""
    url = f"{L4B_URL}{endpoint}"
    token = generate_s2s_token(SERVICE_ID, INTERNAL_S2S_SECRET)
    headers = {"X-Internal-Token": token}
    
    with httpx.Client() as client:
        response = client.get(url, headers=headers, params=params, timeout=30.0)
        response.raise_for_status()
        return response.json()

print("=" * 80)
print("VERIFYING TEAMS FOR PROBLEMATIC VENUES")
print("=" * 80)

# Fetch teams from Nostradamus
print("\nFetching teams from Nostradamus API...")
teams_response = fetch_from_nostradamus("/nostradamus/teams")
teams_nostra = teams_response.get("data", [])

print(f"Total teams in Nostradamus: {len(teams_nostra)}")

# Check each problematic office
problem_offices = [
    ("MT Den Haag", "2"),
    ("MT Amersfoort", "3"),
    ("MT Arnhem", "6")
]

for office_name, accountant_id in problem_offices:
    print("\n" + "=" * 80)
    print(f"OFFICE: {office_name} (AccountantId={accountant_id})")
    print("=" * 80)
    
    # Get teams from our database
    teams_db = db.execute(text("""
        SELECT 
            t.Name as TeamName,
            t.SourceKey as TeamSourceKey,
            d.SourceKey as DeptSourceKey,
            d.Name as DeptName
        FROM workforce.Teams t
        JOIN workforce.Offices o ON t.OfficeId = o.OfficeId
        JOIN workforce.Departments d ON t.DepartmentId = d.DepartmentId
        WHERE o.AccountantId = :accountant_id
        ORDER BY t.Name
    """), {"accountant_id": accountant_id}).fetchall()
    
    # Get teams from Nostradamus
    teams_nostra_office = [
        t for t in teams_nostra 
        if str(t.get("office_id")) == accountant_id or str(t.get("filiaal_id")) == accountant_id
    ]
    
    print(f"\nOur Database ({len(teams_db)} team(s)):")
    print("-" * 80)
    db_teams_dict = {}
    for team in teams_db:
        team_name, team_sk, dept_sk, dept_name = team
        print(f"  Team: {team_name} (SourceKey={team_sk}) -> Dept: {dept_name} (SourceKey={dept_sk})")
        db_teams_dict[team_name.lower()] = {
            "team_sourcekey": team_sk,
            "dept_sourcekey": dept_sk,
            "team_name": team_name
        }
    
    print(f"\nNostradamus API ({len(teams_nostra_office)} team(s)):")
    print("-" * 80)
    nostra_teams_dict = {}
    for team in teams_nostra_office:
        team_id = str(team.get("team_id") or team.get("id") or "")
        team_name = team.get("team_name") or team.get("name") or ""
        dept_id = str(team.get("department_id") or team.get("afdeling_id") or "")
        office_id = str(team.get("office_id") or team.get("filiaal_id") or "")
        print(f"  Team: {team_name} (team_id={team_id}) -> department_id={dept_id}, office_id={office_id}")
        nostra_teams_dict[team_name.lower()] = {
            "team_id": team_id,
            "department_id": dept_id,
            "team_name": team_name
        }
    
    # Compare
    print(f"\nComparison:")
    print("-" * 80)
    
    db_team_names = set(db_teams_dict.keys())
    nostra_team_names = set(nostra_teams_dict.keys())
    
    if db_team_names == nostra_team_names:
        print(f"[OK] Team names match! ({len(db_team_names)} teams)")
    else:
        missing_in_db = nostra_team_names - db_team_names
        extra_in_db = db_team_names - nostra_team_names
        if missing_in_db:
            print(f"[X] Teams in Nostradamus but not in our DB: {sorted(missing_in_db)}")
        if extra_in_db:
            print(f"[X] Teams in our DB but not in Nostradamus: {sorted(extra_in_db)}")
    
    # Check SourceKey matches
    print(f"\nSourceKey verification:")
    print("-" * 80)
    all_match = True
    for team_name_lower in db_team_names & nostra_team_names:
        db_team = db_teams_dict[team_name_lower]
        nostra_team = nostra_teams_dict[team_name_lower]
        
        # Check if team SourceKey matches team_id
        if db_team["team_sourcekey"] == nostra_team["team_id"]:
            print(f"  [OK] {db_team['team_name']}: Team SourceKey={db_team['team_sourcekey']} matches Nostradamus team_id")
        else:
            print(f"  [X] {db_team['team_name']}: Team SourceKey={db_team['team_sourcekey']} != Nostradamus team_id={nostra_team['team_id']}")
            all_match = False
        
        # Check if department SourceKey matches department_id
        if db_team["dept_sourcekey"] == nostra_team["department_id"]:
            print(f"         Dept SourceKey={db_team['dept_sourcekey']} matches Nostradamus department_id")
        else:
            print(f"  [X] {db_team['team_name']}: Dept SourceKey={db_team['dept_sourcekey']} != Nostradamus department_id={nostra_team['department_id']}")
            all_match = False
    
    if all_match and db_team_names == nostra_team_names:
        print(f"\n[OK] All teams for {office_name} are correctly synced and matched!")
    else:
        print(f"\n[X] Some issues found for {office_name}")

print("\n" + "=" * 80)
print("SUMMARY")
print("=" * 80)

db.close()

