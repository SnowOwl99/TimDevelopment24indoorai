"""
Test script to inspect hours sync: raw API data, transformed data, and database insertion.
"""

import sys
import json
from pathlib import Path
from datetime import datetime, timedelta
from typing import Dict, Any

_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.store.database import init_database, get_db_session
from worker.jobs.workforce.hours import HoursSyncJob
import httpx
from sqlalchemy import text

def fetch_raw_hours_data(l4b_url: str, start_date: str = None, end_date: str = None) -> list:
    """Fetch raw hours data from L4b API."""
    from worker.core.s2s_auth import get_s2s_auth
    
    endpoint = f"{l4b_url}/nostradamus/hours"
    params = {}
    if start_date:
        params["start"] = start_date
    if end_date:
        params["end"] = end_date
    
    s2s_auth = get_s2s_auth()
    if not s2s_auth:
        raise ValueError("INTERNAL_S2S_SECRET not configured - cannot authenticate to L4b")
    
    headers = {
        "X-Internal-Service-Id": "l5d-workers",
        **s2s_auth.get_auth_headers()
    }
    
    response = httpx.get(endpoint, params=params, headers=headers, timeout=300.0)
    response.raise_for_status()
    return response.json()

def main():
    config = load_config()
    init_database(config.database_url)
    
    # Calculate date range (last 7 days for testing)
    end_date = datetime.now().date()
    start_date = end_date - timedelta(days=7)
    
    print("="*80)
    print("HOURS SYNC TEST")
    print("="*80)
    print()
    print(f"Date range: {start_date} to {end_date}")
    print()
    
    # Fetch raw data
    print("Step 1: Fetching raw data from API...")
    print("-" * 80)
    try:
        raw_data = fetch_raw_hours_data(
            config.l4b_data_access_url,
            start_date=str(start_date),
            end_date=str(end_date)
        )
        print(f"[OK] Fetched {len(raw_data)} records")
        print()
        
        # Handle different response formats
        if isinstance(raw_data, dict):
            # If it's a dict, it might be wrapped
            if "data" in raw_data:
                raw_data = raw_data["data"]
            elif "results" in raw_data:
                raw_data = raw_data["results"]
            else:
                print(f"[WARNING] Unexpected response format: {type(raw_data)}")
                print(f"Response keys: {list(raw_data.keys()) if isinstance(raw_data, dict) else 'N/A'}")
                print(f"Response: {json.dumps(raw_data, indent=2, default=str)[:500]}")
                return
        
        if not isinstance(raw_data, list):
            print(f"[ERROR] Expected list, got {type(raw_data)}")
            print(f"Response: {json.dumps(raw_data, indent=2, default=str)[:500]}")
            return
        
        if len(raw_data) == 0:
            print("[WARNING] No hours data found for the date range. Trying without date filter...")
            raw_data = fetch_raw_hours_data(config.l4b_data_access_url)
            if isinstance(raw_data, dict):
                if "data" in raw_data:
                    raw_data = raw_data["data"]
                elif "results" in raw_data:
                    raw_data = raw_data["results"]
            print(f"[OK] Fetched {len(raw_data) if isinstance(raw_data, list) else 'unknown'} records (no date filter)")
            print()
        
        if not isinstance(raw_data, list) or len(raw_data) == 0:
            print("[ERROR] No hours data available. Cannot proceed with test.")
            return
        
        # Show first raw record
        print("First raw record from API:")
        print(json.dumps(raw_data[0], indent=2, default=str))
        print()
        
    except Exception as e:
        print(f"[ERROR] Failed to fetch raw data: {e}")
        import traceback
        traceback.print_exc()
        return
    
    # Initialize job
    print("Step 2: Initializing HoursSyncJob...")
    print("-" * 80)
    job = HoursSyncJob(l4b_data_access_url=config.l4b_data_access_url)
    print("[OK] Job initialized")
    print()
    
    # Transform first few records
    print("Step 3: Transforming records...")
    print("-" * 80)
    transformed_records = []
    for i, raw_record in enumerate(raw_data[:5]):  # Test first 5 records
        try:
            transformed = job.transform_record(raw_record)
            transformed_records.append({
                "raw": raw_record,
                "transformed": transformed
            })
            print(f"\nRecord {i+1}:")
            print(f"  Raw keys: {list(raw_record.keys())}")
            print(f"  Transformed keys: {list(transformed.keys())}")
            print(f"  Transformed values:")
            for key, value in transformed.items():
                print(f"    {key}: {value} (type: {type(value).__name__})")
        except Exception as e:
            print(f"[ERROR] Failed to transform record {i+1}: {e}")
            import traceback
            traceback.print_exc()
    
    print()
    
    # Check database schema
    print("Step 4: Checking database schema...")
    print("-" * 80)
    db = get_db_session()
    try:
        schema_result = db.execute(text("""
            SELECT 
                COLUMN_NAME,
                DATA_TYPE,
                IS_NULLABLE,
                CHARACTER_MAXIMUM_LENGTH,
                NUMERIC_PRECISION,
                NUMERIC_SCALE
            FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = 'workforce' AND TABLE_NAME = 'Hours'
            ORDER BY ORDINAL_POSITION
        """))
        
        columns = schema_result.fetchall()
        print("Database columns:")
        for col in columns:
            nullable = "NULL" if col.IS_NULLABLE == "YES" else "NOT NULL"
            length = f"({col.CHARACTER_MAXIMUM_LENGTH})" if col.CHARACTER_MAXIMUM_LENGTH else ""
            precision = f"({col.NUMERIC_PRECISION},{col.NUMERIC_SCALE})" if col.NUMERIC_PRECISION else ""
            print(f"  {col.COLUMN_NAME}: {col.DATA_TYPE}{length}{precision} {nullable}")
        print()
        
    finally:
        db.close()
    
    # Test upsert for one record
    print("Step 5: Testing upsert for first record...")
    print("-" * 80)
    if transformed_records:
        test_record = transformed_records[0]
        db = get_db_session()
        try:
            # Generate source key
            source_key = test_record["transformed"].get("source_key") or job.generate_source_key(test_record["transformed"])
            print(f"Source key: {source_key}")
            print()
            
            # Try to upsert
            try:
                job.upsert_record(db, test_record["transformed"], source_key)
                db.commit()
                print("[OK] Upsert successful")
                print()
                
                # Check what was inserted
                print("Step 6: Checking inserted record...")
                print("-" * 80)
                inserted_result = db.execute(text("""
                    SELECT TOP 1
                        h.HourId,
                        h.OfficeId,
                        h.EmployeeId,
                        h.DepartmentId,
                        h.TeamId,
                        h.Date,
                        h.Hours,
                        h.EnterTime,
                        h.ExitTime,
                        h.BreakHours,
                        h.Type,
                        h.TypeName,
                        h.ProjectId,
                        h.SourceSystem,
                        h.SourceKey,
                        o.Name AS OfficeName,
                        e.SourceKey AS EmployeeSourceKey
                    FROM workforce.Hours h
                    INNER JOIN workforce.Offices o ON o.OfficeId = h.OfficeId
                    INNER JOIN workforce.Employees e ON e.EmployeeId = h.EmployeeId
                    WHERE h.SourceSystem = :source_system AND h.SourceKey = :source_key
                """), {
                    "source_system": "nostradamus",
                    "source_key": source_key
                })
                
                inserted = inserted_result.first()
                if inserted:
                    print("Inserted record:")
                    # Get column names from result keys
                    col_names = list(inserted_result.keys())
                    for i, col_name in enumerate(col_names):
                        value = inserted[i] if i < len(inserted) else None
                        print(f"  {col_name}: {value} (type: {type(value).__name__})")
                else:
                    print("[WARNING] Record not found in database after upsert")
                
            except Exception as e:
                db.rollback()
                print(f"[ERROR] Upsert failed: {e}")
                import traceback
                traceback.print_exc()
                
        finally:
            db.close()
    
    print()
    print("="*80)
    print("TEST COMPLETE")
    print("="*80)

if __name__ == "__main__":
    main()

