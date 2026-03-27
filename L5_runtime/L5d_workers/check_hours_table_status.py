"""
Check the current state of the Hours table and see if we need to clear it.
"""

import sys
from pathlib import Path

_worker_dir = Path(__file__).parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

from worker.config import load_config
from worker.store.database import init_database, get_db_session
from sqlalchemy import text

def main():
    config = load_config()
    init_database(config.database_url)
    
    db = get_db_session()
    try:
        # Check column types
        print("="*80)
        print("CHECKING HOURS TABLE SCHEMA")
        print("="*80)
        print()
        
        schema_result = db.execute(text("""
            SELECT 
                COLUMN_NAME,
                DATA_TYPE,
                DATETIME_PRECISION,
                IS_NULLABLE
            FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = 'workforce' AND TABLE_NAME = 'Hours'
              AND COLUMN_NAME IN ('EnterTime', 'ExitTime')
            ORDER BY COLUMN_NAME
        """))
        
        columns = schema_result.fetchall()
        print("EnterTime and ExitTime column types:")
        for col in columns:
            precision = f"({col.DATETIME_PRECISION})" if col.DATETIME_PRECISION else ""
            nullable = "NULL" if col.IS_NULLABLE == "YES" else "NOT NULL"
            print(f"  {col.COLUMN_NAME}: {col.DATA_TYPE}{precision} {nullable}")
        print()
        
        # Check record count
        count_result = db.execute(text("""
            SELECT COUNT(*) as count
            FROM workforce.Hours
        """))
        total_count = count_result.scalar()
        print(f"Total records in workforce.Hours: {total_count}")
        print()
        
        # Check records with TIME vs DATETIME2 values
        if total_count > 0:
            # Check if there are any records with problematic time values
            # (This will help us understand if we need to clear)
            sample_result = db.execute(text("""
                SELECT TOP 5
                    HourId,
                    Date,
                    EnterTime,
                    ExitTime,
                    Hours,
                    SourceKey
                FROM workforce.Hours
                ORDER BY CreatedAt DESC
            """))
            
            samples = sample_result.fetchall()
            print("Sample records (latest 5):")
            for sample in samples:
                print(f"  SourceKey: {sample.SourceKey}")
                print(f"    Date: {sample.Date}")
                print(f"    EnterTime: {sample.EnterTime} (type: {type(sample.EnterTime).__name__})")
                print(f"    ExitTime: {sample.ExitTime} (type: {type(sample.ExitTime).__name__})")
                print(f"    Hours: {sample.Hours}")
                print()
        
        # Check for constraint violations
        print("Checking for constraint violations...")
        violation_result = db.execute(text("""
            SELECT COUNT(*) as count
            FROM workforce.Hours
            WHERE EnterTime IS NOT NULL 
              AND ExitTime IS NOT NULL
              AND ExitTime <= EnterTime
        """))
        violations = violation_result.scalar()
        print(f"Records with ExitTime <= EnterTime: {violations}")
        print()
        
        if violations > 0:
            print("[WARNING] Found records that violate the CHECK constraint!")
            print("These need to be cleared or fixed.")
        
    finally:
        db.close()

if __name__ == "__main__":
    main()

