"""
Check which employee records were skipped during sync and why.
Compare API records (1004) with synced records (837).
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
import httpx

def main():
    """Check skipped employees."""
    try:
        # Load config
        config = load_config()
        print(f"Connecting to database...")
        
        # Initialize database
        init_database(config.database_url)
        print("Database connection established")
        print()
        
        db = get_db_session()
        try:
            # Get all synced employee source keys
            synced_result = db.execute(text("""
                SELECT SourceKey 
                FROM workforce.Employees
                WHERE SourceSystem = 'nostradamus'
            """))
            synced_source_keys = {row.SourceKey for row in synced_result}
            print(f"Synced employees: {len(synced_source_keys)}")
            
            # Fetch all employees from API
            print("Fetching employees from L4b API...")
            l4b_url = config.l4b_data_access_url
            response = httpx.get(
                f"{l4b_url}/nostradamus/staff",
                headers={"X-Internal-Service-Id": "l5d-workers"},
                timeout=30.0
            )
            response.raise_for_status()
            api_records = response.json()
            print(f"API returned: {len(api_records)} records")
            print()
            
            # Find missing records
            missing_records = []
            for record in api_records:
                source_key = str(record.get("id") or record.get("card_id") or "")
                if not source_key:
                    missing_records.append({
                        "reason": "missing_source_key",
                        "record": record
                    })
                elif source_key not in synced_source_keys:
                    missing_records.append({
                        "reason": "not_synced",
                        "source_key": source_key,
                        "record": record
                    })
            
            print(f"{'='*80}")
            print(f"Missing/Skipped Records: {len(missing_records)}")
            print(f"{'='*80}\n")
            
            # Group by reason
            by_reason = {}
            for item in missing_records:
                reason = item["reason"]
                if reason not in by_reason:
                    by_reason[reason] = []
                by_reason[reason].append(item)
            
            for reason, items in by_reason.items():
                print(f"{reason}: {len(items)} records")
                if reason == "missing_source_key":
                    print("  These records have no 'id' or 'card_id' field")
                elif reason == "not_synced":
                    print("  These records have source_key but weren't synced")
                    # Show first 10 examples
                    print("  First 10 examples:")
                    for i, item in enumerate(items[:10]):
                        record = item["record"]
                        office_id = record.get("office_id") or record.get("filiaal_id") or record.get("card_office")
                        card_id = record.get("card_id") or record.get("id")
                        print(f"    {i+1}. SourceKey: {item.get('source_key', 'N/A')}, OfficeId: {office_id}, CardId: {card_id}")
            
            print()
            
            # Check for records with missing office_id
            missing_office = [r for r in missing_records if not (r["record"].get("office_id") or r["record"].get("filiaal_id") or r["record"].get("card_office"))]
            if missing_office:
                print(f"Records missing office_id: {len(missing_office)}")
            
            # Check for records with missing required fields
            missing_start_date = [r for r in missing_records if not (r["record"].get("card_start") or r["record"].get("start_date"))]
            if missing_start_date:
                print(f"Records missing start_date: {len(missing_start_date)}")
            
        finally:
            db.close()
            
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

