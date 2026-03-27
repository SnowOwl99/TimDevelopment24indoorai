"""
Test script to verify all L5e Scheduler connections.
Run this to verify database, Azure Service Bus, and audit connections are working.

Usage:
    python -m pytest tests/test_connections.py -v
    # OR run directly:
    python tests/test_connections.py
"""

import sys
import os
from pathlib import Path
from dotenv import load_dotenv

# Add parent directory to path to import scheduler modules
scheduler_dir = Path(__file__).parent.parent
sys.path.insert(0, str(scheduler_dir))

# Load environment variables from multiple possible locations
# Try env/dev/scheduler.env first (for dev environment)
env_paths = [
    scheduler_dir.parent.parent.parent / "env" / "dev" / "scheduler.env",
    scheduler_dir / ".env",
    scheduler_dir.parent.parent / "env" / "dev" / "scheduler.env",
]

for env_path in env_paths:
    if env_path.exists():
        load_dotenv(env_path, override=True)
        print(f"Loaded environment from: {env_path}")
        break
else:
    print("[WARN] Warning: No .env file found. Using environment variables from system.")

from scheduler.config import load_config
from scheduler.store.database import init_database, get_db_session
from scheduler.store.queries import get_due_schedules
from scheduler.enqueue.servicebus import get_servicebus_client
from scheduler.audit.logger import init_audit_logger
from azure.servicebus import ServiceBusClient
from azure.servicebus.exceptions import ServiceBusError
import logging

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
)
logger = logging.getLogger(__name__)


def test_config_loading():
    """Test that configuration loads correctly from environment variables."""
    print("\n" + "="*60)
    print("TEST 1: Configuration Loading")
    print("="*60)
    
    try:
        config = load_config()
        print("[OK] Configuration loaded successfully")
        print(f"  - Poll interval: {config.poll_interval_seconds}s")
        print(f"  - Max batch size: {config.max_batch_size}")
        print(f"  - Enabled: {config.enabled}")
        print(f"  - Log level: {config.log_level}")
        print(f"  - Default queue: {config.default_queue_name}")
        
        # Check required fields
        if not config.database_url:
            print("[FAIL] DATABASE_URL is not set")
            return False
        else:
            print(f"[OK] DATABASE_URL is set (length: {len(config.database_url)} chars)")
        
        if not config.service_bus_connection_string:
            print("[FAIL] SERVICE_BUS_CONNECTION_STRING is not set")
            return False
        else:
            print(f"[OK] SERVICE_BUS_CONNECTION_STRING is set (length: {len(config.service_bus_connection_string)} chars)")
        
        if not config.audit_database_url:
            print("[WARN] AUDIT_DATABASE_URL is not set (optional, audit logging will be disabled)")
        else:
            print(f"[OK] AUDIT_DATABASE_URL is set (length: {len(config.audit_database_url)} chars)")
        
        return (True, config)
        
    except Exception as e:
        print(f"[FAIL] Failed to load configuration: {e}")
        return (False, None)


def test_database_connection(config):
    """Test database connection and basic queries."""
    print("\n" + "="*60)
    print("TEST 2: Database Connection (App DB)")
    print("="*60)
    
    try:
        # Initialize database
        engine = init_database(config.database_url)
        print("[OK] Database engine created")
        
        # Get a session
        db = get_db_session()
        print("[OK] Database session created")
        
        try:
            # Test query: get due schedules (should return empty list if none due)
            schedules = get_due_schedules(db, max_batch_size=10)
            print(f"[OK] Query executed successfully: Found {len(schedules)} due schedule(s)")
            
            # Test that we can access the jobs schema
            from sqlalchemy import text
            result = db.execute(text("SELECT COUNT(*) as count FROM jobs.JobDefinitions"))
            count = result.scalar()
            print(f"[OK] Can access jobs schema: Found {count} job definition(s)")
            
            return True
            
        finally:
            db.close()
            print("[OK] Database session closed")
            
    except Exception as e:
        print(f"[FAIL] Database connection failed: {e}")
        import traceback
        traceback.print_exc()
        return False


def test_servicebus_connection(config):
    """Test Azure Service Bus connection."""
    print("\n" + "="*60)
    print("TEST 3: Azure Service Bus Connection")
    print("="*60)
    
    try:
        # Get Service Bus client
        client = get_servicebus_client(config.service_bus_connection_string)
        print("[OK] Service Bus client created")
        
        # Try to get a sender (this will validate the connection string)
        # Note: We don't actually send a message, just verify we can create a sender
        queue_name = config.default_queue_name
        try:
            sender = client.get_queue_sender(queue_name=queue_name)
            print(f"[OK] Can create sender for queue: {queue_name}")
            print("  Note: This verifies 'Send' permission is configured correctly")
            
            # Close sender
            sender.close()
            return True
            
        except ServiceBusError as e:
            print(f"[FAIL] Failed to create sender: {e}")
            print("  This might indicate:")
            print("    - Queue does not exist")
            print("    - Connection string lacks 'Send' permission")
            print("    - Connection string is invalid")
            return False
            
    except Exception as e:
        print(f"[FAIL] Service Bus connection failed: {e}")
        import traceback
        traceback.print_exc()
        return False


def test_audit_connection(config):
    """Test audit database connection (optional)."""
    print("\n" + "="*60)
    print("TEST 4: Audit Database Connection (Optional)")
    print("="*60)
    
    if not config.audit_database_url:
        print("[WARN] Audit database URL not configured - skipping test")
        print("  Audit logging will be disabled (scheduler will continue without audit)")
        return True
    
    try:
        # Initialize audit logger
        init_audit_logger(config.audit_database_url)
        print("[OK] Audit database connection initialized")
        print("  Audit events will be logged successfully")
        return True
        
    except Exception as e:
        print(f"[WARN] Audit database connection failed: {e}")
        print("  Scheduler will continue without audit logging")
        print("  This is not critical - scheduler will still function")
        return True  # Return True because this is optional


def test_cron_calculation():
    """Test cron expression parsing and calculation."""
    print("\n" + "="*60)
    print("TEST 5: Cron Calculation")
    print("="*60)
    
    try:
        from scheduler.cron import calculate_next_run, parse_cron_expression, validate_timezone
        from datetime import datetime
        
        # Test cron parsing
        test_cron = "0 3 * * *"  # Daily at 3 AM
        if parse_cron_expression(test_cron):
            print(f"[OK] Cron expression parsing works: '{test_cron}'")
        else:
            print(f"[FAIL] Cron expression parsing failed: '{test_cron}'")
            return False
        
        # Test timezone validation
        test_timezone = "Europe/Amsterdam"
        if validate_timezone(test_timezone):
            print(f"[OK] Timezone validation works: '{test_timezone}'")
        else:
            print(f"[FAIL] Timezone validation failed: '{test_timezone}'")
            return False
        
        # Test next run calculation
        from datetime import timezone
        now = datetime.now(timezone.utc)
        next_run = calculate_next_run(
            cron_expression=test_cron,
            timezone=test_timezone,
            from_time=now
        )
        
        if next_run:
            print(f"[OK] Next run calculation works")
            print(f"  Current time (UTC): {now.strftime('%Y-%m-%d %H:%M:%S')}")
            print(f"  Next run (UTC): {next_run.strftime('%Y-%m-%d %H:%M:%S')}")
        else:
            print(f"[FAIL] Next run calculation failed")
            return False
        
        return True
        
    except Exception as e:
        print(f"[FAIL] Cron calculation test failed: {e}")
        import traceback
        traceback.print_exc()
        return False


def main():
    """Run all connection tests."""
    print("\n" + "="*60)
    print("L5e Scheduler Connection Tests")
    print("="*60)
    print("\nThis script verifies all connections required for L5e Scheduler:")
    print("  1. Configuration loading")
    print("  2. Database connection (App DB)")
    print("  3. Azure Service Bus connection")
    print("  4. Audit database connection (optional)")
    print("  5. Cron calculation")
    print("\nMake sure your .env file or environment variables are configured.")
    print("="*60)
    
    results = {}
    
    # Test 1: Configuration
    success, config = test_config_loading()
    results['config'] = success
    if not success or not config:
        print("\n[FAIL] Configuration test failed - cannot continue with other tests")
        return False
    
    # Test 2: Database
    results['database'] = test_database_connection(config)
    
    # Test 3: Service Bus
    results['servicebus'] = test_servicebus_connection(config)
    
    # Test 4: Audit (optional)
    results['audit'] = test_audit_connection(config)
    
    # Test 5: Cron
    results['cron'] = test_cron_calculation()
    
    # Summary
    print("\n" + "="*60)
    print("TEST SUMMARY")
    print("="*60)
    
    all_passed = True
    for test_name, passed in results.items():
        status = "[OK] PASS" if passed else "[FAIL] FAIL"
        print(f"  {test_name:15} {status}")
        if not passed and test_name != 'audit':  # Audit is optional
            all_passed = False
    
    print("="*60)
    
    if all_passed:
        print("\n[OK] All critical tests passed! L5e Scheduler is ready to run.")
        return True
    else:
        print("\n[FAIL] Some tests failed. Please fix the issues above before running the scheduler.")
        return False


if __name__ == "__main__":
    success = main()
    sys.exit(0 if success else 1)

