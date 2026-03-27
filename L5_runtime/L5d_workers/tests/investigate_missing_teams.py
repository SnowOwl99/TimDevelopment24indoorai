"""
Investigate the 3 offices without teams:
- MT Den Haag (AccountantId=2)
- MT Amersfoort (AccountantId=3)
- MT Arnhem (AccountantId=6)

Check:
- Departments in our DB vs Nostradamus
- Office IDs in our DB vs Nostradamus
- Teams in Nostradamus for these offices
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

# Load config
load_dotenv('../../env/dev/workers.env')
config = load_config()
init_database(config.database_url)
db = get_db_session()

# S2S authentication (using same method as worker)
SERVICE_ID = "l5d-workers"
L4B_URL = config.l4b_data_access_url
INTERNAL_S2S_SECRET = config.internal_s2s_secret

def generate_s2s_token(service_id: str, secret: str) -> str:
    """Generate S2S authentication token (same format as worker)."""
    timestamp = str(int(time.time()))
    message = f"{service_id}:{timestamp}"
    signature = hmac.new(
        secret.encode('utf-8'),
        message.encode('utf-8'),
        hashlib.sha256
    ).hexdigest()  # Use hexdigest, not base64
    return f"{service_id}:{timestamp}:{signature}"

def fetch_from_nostradamus(endpoint: str, params: dict = None):
    """Fetch data from Nostradamus via L4b."""
    url = f"{L4B_URL}{endpoint}"
    token = generate_s2s_token(SERVICE_ID, INTERNAL_S2S_SECRET)
    headers = {
        "X-Internal-Token": token  # Use X-Internal-Token, not X-S2S-Token
    }
    
    with httpx.Client() as client:
        response = client.get(url, headers=headers, params=params, timeout=30.0)
        response.raise_for_status()
        return response.json()

print("=" * 80)
print("INVESTIGATING MISSING TEAMS FOR 3 OFFICES")
print("=" * 80)

offices_to_check = [
    ("MT Den Haag", "2"),
    ("MT Amersfoort", "3"),
    ("MT Arnhem", "6")
]

for office_name, accountant_id in offices_to_check:
    print(f"\n{'=' * 80}")
    print(f"OFFICE: {office_name} (AccountantId={accountant_id})")
    print("=" * 80)
    
    # 1. Check departments in our DB
    print("\n1. DEPARTMENTS IN OUR DATABASE:")
    print("-" * 80)
    depts_db = db.execute(text("""
        SELECT 
            d.DepartmentId,
            d.SourceKey,
            d.Name,
            o.AccountantId,
            o.Name as OfficeName
        FROM workforce.Departments d
        JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
        WHERE o.AccountantId = :accountant_id
        ORDER BY d.SourceKey
    """), {"accountant_id": accountant_id}).fetchall()
    
    if depts_db:
        for dept in depts_db:
            print(f"  DepartmentId: {dept[0]}")
            print(f"  SourceKey: {dept[1]}")
            print(f"  Name: {dept[2]}")
            print(f"  Office: {dept[4]} (AccountantId={dept[3]})")
            print()
    else:
        print("  No departments found in our database!")
    
    # 2. Check office details in our DB
    print("\n2. OFFICE IN OUR DATABASE:")
    print("-" * 80)
    office_db = db.execute(text("""
        SELECT 
            OfficeId,
            Name,
            AccountantId,
            SourceKey
        FROM workforce.Offices
        WHERE AccountantId = :accountant_id
    """), {"accountant_id": accountant_id}).first()
    
    if office_db:
        print(f"  OfficeId: {office_db[0]}")
        print(f"  Name: {office_db[1]}")
        print(f"  AccountantId: {office_db[2]}")
        print(f"  SourceKey: {office_db[3]}")
    else:
        print("  Office not found in our database!")
        continue
    
    # 3. Fetch departments from Nostradamus
    print("\n3. DEPARTMENTS FROM NOSTRADAMUS API:")
    print("-" * 80)
    try:
        depts_response = fetch_from_nostradamus("/nostradamus/departments")
        depts_nostra = depts_response.get("data", [])
        
        # Filter departments for this office
        office_depts_nostra = [
            d for d in depts_nostra 
            if str(d.get("office_id")) == accountant_id or str(d.get("filiaal_id")) == accountant_id
        ]
        
        if office_depts_nostra:
            print(f"  Found {len(office_depts_nostra)} department(s) in Nostradamus:")
            for dept in office_depts_nostra:
                dept_id = dept.get("department_id") or dept.get("id") or dept.get("afdeling_id")
                dept_name = dept.get("department_name") or dept.get("name") or dept.get("afdeling_name")
                dept_ref = dept.get("department_reference") or dept.get("reference") or dept.get("afdeling_reference")
                office_id = dept.get("office_id") or dept.get("filiaal_id")
                print(f"    department_id: {dept_id}")
                print(f"    department_name: {dept_name}")
                print(f"    department_reference: {dept_ref}")
                print(f"    office_id: {office_id}")
                print()
        else:
            print("  No departments found in Nostradamus for this office!")
            print(f"  (Searched for office_id={accountant_id})")
            print(f"  Total departments in Nostradamus: {len(depts_nostra)}")
            # Show first few departments to see the structure
            if depts_nostra:
                print("\n  Sample departments from Nostradamus (first 3):")
                for dept in depts_nostra[:3]:
                    print(f"    office_id: {dept.get('office_id')}, department_id: {dept.get('department_id')}, name: {dept.get('department_name')}")
    except Exception as e:
        print(f"  Error fetching departments: {e}")
    
    # 4. Fetch teams from Nostradamus
    print("\n4. TEAMS FROM NOSTRADAMUS API:")
    print("-" * 80)
    try:
        teams_response = fetch_from_nostradamus("/nostradamus/teams")
        teams_nostra = teams_response.get("data", [])
        
        # Filter teams for this office
        office_teams_nostra = [
            t for t in teams_nostra 
            if str(t.get("office_id")) == accountant_id or str(t.get("filiaal_id")) == accountant_id
        ]
        
        if office_teams_nostra:
            print(f"  Found {len(office_teams_nostra)} team(s) in Nostradamus:")
            for team in office_teams_nostra:
                team_id = team.get("team_id") or team.get("id")
                team_name = team.get("team_name") or team.get("name")
                dept_id = team.get("department_id") or team.get("afdeling_id")
                office_id = team.get("office_id") or team.get("filiaal_id")
                print(f"    team_id: {team_id}")
                print(f"    team_name: {team_name}")
                print(f"    department_id: {dept_id}")
                print(f"    office_id: {office_id}")
                print()
        else:
            print("  No teams found in Nostradamus for this office!")
            print(f"  (Searched for office_id={accountant_id})")
            print(f"  Total teams in Nostradamus: {len(teams_nostra)}")
            # Show first few teams to see the structure
            if teams_nostra:
                print("\n  Sample teams from Nostradamus (first 3):")
                for team in teams_nostra[:3]:
                    print(f"    office_id: {team.get('office_id')}, department_id: {team.get('department_id')}, name: {team.get('team_name')}")
    except Exception as e:
        print(f"  Error fetching teams: {e}")
    
    # 5. Comparison
    print("\n5. COMPARISON:")
    print("-" * 80)
    print(f"  Our DB: {len(depts_db)} department(s)")
    print(f"  Nostradamus: {len(office_depts_nostra) if 'office_depts_nostra' in locals() else 'N/A'} department(s)")
    print(f"  Nostradamus teams: {len(office_teams_nostra) if 'office_teams_nostra' in locals() else 'N/A'} team(s)")
    
    if depts_db and 'office_depts_nostra' in locals() and office_depts_nostra:
        print("\n  Department SourceKey comparison:")
        db_sourcekeys = {str(d[1]) for d in depts_db}
        nostra_dept_ids = {str(d.get("department_id") or d.get("id") or d.get("afdeling_id")) for d in office_depts_nostra}
        print(f"    Our DB SourceKeys: {sorted(db_sourcekeys)}")
        print(f"    Nostradamus department_ids: {sorted(nostra_dept_ids)}")
        if db_sourcekeys == nostra_dept_ids:
            print("    [OK] SourceKeys match!")
        else:
            print("    [X] SourceKeys don't match!")
            print(f"    Missing in DB: {sorted(nostra_dept_ids - db_sourcekeys)}")
            print(f"    Extra in DB: {sorted(db_sourcekeys - nostra_dept_ids)}")

db.close()

