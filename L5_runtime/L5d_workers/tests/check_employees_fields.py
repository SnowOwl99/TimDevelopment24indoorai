"""
Check if Bhv, VogDate, SocialeHygiene, Sleutelhouder fields are stored in the database.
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

def main():
    """Check employee fields."""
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
            # Check if fields have any non-NULL values
            result = db.execute(text("""
                SELECT 
                    COUNT(*) as total,
                    COUNT(Bhv) as has_bhv,
                    COUNT(Vog) as has_vog,
                    COUNT(SocialeHygiene) as has_sociale_hygiene,
                    COUNT(Sleutelhouder) as has_sleutelhouder
                FROM workforce.Employees
            """))
            stats = result.first()
            
            print(f"{'='*80}")
            print(f"Employee Field Storage Status")
            print(f"{'='*80}\n")
            print(f"Total employees: {stats.total}")
            print(f"  - Bhv: {stats.has_bhv} records have values ({stats.has_bhv}/{stats.total} = {stats.has_bhv/stats.total*100:.1f}%)")
            print(f"  - Vog: {stats.has_vog} records have values ({stats.has_vog}/{stats.total} = {stats.has_vog/stats.total*100:.1f}%)")
            print(f"  - SocialeHygiene: {stats.has_sociale_hygiene} records have values ({stats.has_sociale_hygiene}/{stats.total} = {stats.has_sociale_hygiene/stats.total*100:.1f}%)")
            print(f"  - Sleutelhouder: {stats.has_sleutelhouder} records have values ({stats.has_sleutelhouder}/{stats.total} = {stats.has_sleutelhouder/stats.total*100:.1f}%)")
            print()
            
            # Show sample records with these fields
            print(f"Sample records with certification fields (first 20):")
            print("-" * 100)
            result = db.execute(text("""
                SELECT TOP 20
                    e.AccountantNumber,
                    e.Status,
                    e.Bhv,
                    e.Vog,
                    e.SocialeHygiene,
                    e.Sleutelhouder,
                    o.Name AS OfficeName
                FROM workforce.Employees e
                LEFT JOIN workforce.Offices o ON o.OfficeId = e.OfficeId
                WHERE e.Bhv IS NOT NULL 
                   OR e.Vog IS NOT NULL 
                   OR e.SocialeHygiene IS NOT NULL 
                   OR e.Sleutelhouder IS NOT NULL
                ORDER BY e.LastSyncedAt DESC
            """))
            
            print(f"{'Accountant#':<15} {'Office':<25} {'Bhv':<15} {'Vog':<15} {'SocialeHygiene':<20} {'Sleutelhouder':<15}")
            print("-" * 100)
            for row in result:
                office_name = row.OfficeName or 'N/A'
                bhv = str(row.Bhv) if row.Bhv else 'NULL'
                vog = str(row.Vog) if row.Vog else 'NULL'
                sociale_hygiene = str(row.SocialeHygiene) if row.SocialeHygiene else 'NULL'
                sleutelhouder = str(row.Sleutelhouder) if row.Sleutelhouder else 'NULL'
                print(f"{row.AccountantNumber or 'N/A':<15} {office_name:<25} {bhv:<15} {vog:<15} {sociale_hygiene:<20} {sleutelhouder:<15}")
            
            if stats.has_bhv == 0 and stats.has_vog == 0 and stats.has_sociale_hygiene == 0 and stats.has_sleutelhouder == 0:
                print("\n[WARNING] No records have these fields populated. They may not be in the API response.")
            
        finally:
            db.close()
            
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()

