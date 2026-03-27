"""Test database connection directly."""
import pyodbc
from app.core.config import settings

# Parse the connection string
# Format: mssql+pyodbc://user:pass@host:port/db?driver=...&params...
conn_str = settings.database_url

# Remove the mssql+pyodbc:// prefix
if conn_str.startswith("mssql+pyodbc://"):
    conn_str = conn_str.replace("mssql+pyodbc://", "")

# Extract components
parts = conn_str.split("@")
if len(parts) == 2:
    auth_part = parts[0]
    server_part = parts[1]
    
    user_pass = auth_part.split(":")
    if len(user_pass) == 2:
        username = user_pass[0]
        password = user_pass[1]
        
        # URL decode the password
        import urllib.parse
        password = urllib.parse.unquote(password)
        
        # Extract server and database
        server_db = server_part.split("/")
        if len(server_db) == 2:
            server = server_db[0]
            db_and_params = server_db[1]
            db = db_and_params.split("?")[0]
            
            # Extract driver and other params
            params = db_and_params.split("?")[1] if "?" in db_and_params else ""
            driver = "ODBC Driver 18 for SQL Server"
            if "driver=" in params:
                driver_part = [p for p in params.split("&") if p.startswith("driver=")][0]
                driver = driver_part.split("=")[1].replace("+", " ")
            
            # Build pyodbc connection string
            pyodbc_conn_str = (
                f"DRIVER={{{driver}}};"
                f"SERVER={server};"
                f"DATABASE={db};"
                f"UID={username};"
                f"PWD={password};"
                f"Encrypt=yes;"
                f"TrustServerCertificate=no;"
                f"Connection Timeout=30;"
            )
            
            print("=" * 80)
            print("Testing direct pyodbc connection")
            print("=" * 80)
            print(f"Server: {server}")
            print(f"Database: {db}")
            print(f"Username: {username}")
            print(f"Driver: {driver}")
            print()
            
            try:
                conn = pyodbc.connect(pyodbc_conn_str, timeout=10)
                print("✅ Connection successful!")
                cursor = conn.cursor()
                cursor.execute("SELECT @@VERSION")
                version = cursor.fetchone()[0]
                print(f"SQL Server version: {version[:100]}...")
                conn.close()
            except Exception as e:
                print(f"❌ Connection failed: {e}")
                import traceback
                traceback.print_exc()
        else:
            print(f"Error: Could not parse server/database from: {server_part}")
    else:
        print(f"Error: Could not parse username/password from: {auth_part}")
else:
    print(f"Error: Could not parse connection string: {conn_str}")

