import pyodbc

conn_str = (
    "DRIVER={ODBC Driver 18 for SQL Server};"
    "SERVER=24-sql01.database.windows.net,1433;"
    "DATABASE=DB_App;"
    "UID=dev_local;"
    "PWD=Dv18902azkYY!;"
    "Encrypt=yes;TrustServerCertificate=no;Connection Timeout=30"
)
conn = pyodbc.connect(conn_str)
cursor = conn.cursor()

office_id = '935D0E55-D979-478F-AF8A-B55874ED381F'
start = '2026-02-23'
end = '2026-03-01'

# Check Turnover columns first
print("=== workforce.Turnover COLUMNS ===")
cursor.execute("""
    SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA='workforce' AND TABLE_NAME='Turnover'
    ORDER BY ORDINAL_POSITION
""")
for c in cursor.fetchall():
    print(f"  {c.COLUMN_NAME} ({c.DATA_TYPE})")

# Check Prognosis columns
print("\n=== workforce.Prognosis COLUMNS ===")
cursor.execute("""
    SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA='workforce' AND TABLE_NAME='Prognosis'
    ORDER BY ORDINAL_POSITION
""")
for c in cursor.fetchall():
    print(f"  {c.COLUMN_NAME} ({c.DATA_TYPE})")

# Check Summaries columns
print("\n=== workforce.Summaries COLUMNS ===")
cursor.execute("""
    SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA='workforce' AND TABLE_NAME='Summaries'
    ORDER BY ORDINAL_POSITION
""")
for c in cursor.fetchall():
    print(f"  {c.COLUMN_NAME} ({c.DATA_TYPE})")

# Check Planning columns
print("\n=== workforce.Planning COLUMNS ===")
cursor.execute("""
    SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA='workforce' AND TABLE_NAME='Planning'
    ORDER BY ORDINAL_POSITION
""")
for c in cursor.fetchall():
    print(f"  {c.COLUMN_NAME} ({c.DATA_TYPE})")

# Check GuestTypes columns
print("\n=== workforce.GuestTypes COLUMNS ===")
cursor.execute("""
    SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA='workforce' AND TABLE_NAME='GuestTypes'
    ORDER BY ORDINAL_POSITION
""")
for c in cursor.fetchall():
    print(f"  {c.COLUMN_NAME} ({c.DATA_TYPE})")

conn.close()
