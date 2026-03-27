"""
Diagnostic script to investigate duplicate hours records in the database.
Checks for violations of UQ_Hours_EmployeeId_OfficeId_Date constraint.
"""

import sys
from pathlib import Path
from collections import defaultdict

# Add worker directory to path
_worker_dir = Path(__file__).parent.parent
sys.path.insert(0, str(_worker_dir))

from worker.store.database import get_db_session, init_database
from worker.config import load_config
from sqlalchemy import text

def check_duplicates_in_db():
    """Check for duplicate (EmployeeId, OfficeId, Date) combinations in the database."""
    print("=" * 80)
    print("CHECKING DATABASE FOR DUPLICATE HOURS RECORDS")
    print("=" * 80)
    
    with get_db_session() as db:
        # Find duplicate (EmployeeId, OfficeId, Date) combinations
        sql = text("""
            SELECT 
                EmployeeId,
                OfficeId,
                Date,
                COUNT(*) as RecordCount,
                STRING_AGG(CAST(SourceKey AS NVARCHAR(MAX)), ', ') WITHIN GROUP (ORDER BY SourceKey) as SourceKeys,
                STRING_AGG(CAST(HourId AS NVARCHAR(MAX)), ', ') WITHIN GROUP (ORDER BY HourId) as HourIds,
                SUM(Hours) as TotalHours,
                MIN(EnterTime) as EarliestEnter,
                MAX(ExitTime) as LatestExit
            FROM workforce.Hours
            GROUP BY EmployeeId, OfficeId, Date
            HAVING COUNT(*) > 1
            ORDER BY RecordCount DESC, Date DESC
        """)
        
        duplicates = db.execute(sql).fetchall()
        
        print(f"[INFO] Found {len(duplicates)} duplicate (EmployeeId, OfficeId, Date) combinations\n")
        
        if duplicates:
            print("=" * 80)
            print("DUPLICATE RECORDS (showing first 20)")
            print("=" * 80)
            
            for idx, row in enumerate(duplicates[:20], 1):
                print(f"\n[{idx}] Employee: {row.EmployeeId}, Office: {row.OfficeId}, Date: {row.Date}")
                print(f"    Number of records: {row.RecordCount}")
                print(f"    SourceKeys: {row.SourceKeys}")
                print(f"    HourIds: {row.HourIds}")
                print(f"    Total Hours (sum): {row.TotalHours}")
                print(f"    Earliest Enter: {row.EarliestEnter}")
                print(f"    Latest Exit: {row.LatestExit}")
            
            if len(duplicates) > 20:
                print(f"\n... and {len(duplicates) - 20} more duplicate combinations")
        
        # Check for records with invalid time data
        print("\n" + "=" * 80)
        print("CHECKING FOR INVALID TIME DATA (ExitTime <= EnterTime)")
        print("=" * 80)
        
        invalid_time_sql = text("""
            SELECT 
                HourId,
                SourceKey,
                EmployeeId,
                OfficeId,
                Date,
                EnterTime,
                ExitTime,
                Hours
            FROM workforce.Hours
            WHERE EnterTime IS NOT NULL 
                AND ExitTime IS NOT NULL
                AND CAST(ExitTime AS DATETIME2) <= CAST(EnterTime AS DATETIME2)
            ORDER BY Date DESC
        """)
        
        invalid_times = db.execute(invalid_time_sql).fetchall()
        
        print(f"[INFO] Found {len(invalid_times)} records with ExitTime <= EnterTime\n")
        
        if invalid_times:
            print("First 10 invalid time records:")
            for idx, row in enumerate(invalid_times[:10], 1):
                print(f"  [{idx}] HourId: {row.HourId}, SourceKey: {row.SourceKey}")
                print(f"       Employee: {row.EmployeeId}, Office: {row.OfficeId}, Date: {row.Date}")
                print(f"       Enter: {row.EnterTime}, Exit: {row.ExitTime}, Hours: {row.Hours}")
            
            if len(invalid_times) > 10:
                print(f"\n... and {len(invalid_times) - 10} more invalid time records")
        
        # Summary
        print("\n" + "=" * 80)
        print("SUMMARY")
        print("=" * 80)
        print(f"Duplicate (EmployeeId, OfficeId, Date) combinations: {len(duplicates)}")
        print(f"Records with invalid time data: {len(invalid_times)}")
        
        if duplicates:
            total_duplicate_records = sum(row.RecordCount for row in duplicates)
            print(f"\n[ANALYSIS] The database contains {total_duplicate_records} records that violate")
            print(f"          the UQ_Hours_EmployeeId_OfficeId_Date constraint.")
            print(f"          These records have multiple hour_id values for the same day.")
            print(f"          The MERGE statement should aggregate these (sum hours, earliest enter, latest exit).")
        
        if invalid_times:
            print(f"\n[ANALYSIS] Some records have ExitTime <= EnterTime, which violates")
            print(f"          the CK_Hours_ExitTimeAfterEnterTime constraint.")
            print(f"          These should have ExitTime set to NULL (invalid data).")

if __name__ == "__main__":
    try:
        # Load config and initialize database connection
        config = load_config()
        init_database(config.database_url)
        check_duplicates_in_db()
    except Exception as e:
        print(f"\n[ERROR] Diagnostic failed: {e}")
        import traceback
        traceback.print_exc()

