#!/usr/bin/env python
"""Test script to verify scheduler can run."""

import sys
from pathlib import Path

# Add scheduler directory to path
_scheduler_dir = Path(__file__).parent
sys.path.insert(0, str(_scheduler_dir))

print("=" * 60)
print("L5e Scheduler Test Run")
print("=" * 60)
print()

try:
    print("1. Testing config loading...")
    from scheduler.config import load_config
    config = load_config()
    print(f"   ✓ Config loaded - Enabled: {config.enabled}")
    print(f"   ✓ DB URL: {config.database_url[:50]}...")
    print(f"   ✓ ASB: {'Set' if config.service_bus_connection_string else 'Not set'}")
    print()
    
    if not config.enabled:
        print("⚠ Scheduler is disabled in config. Exiting.")
        sys.exit(0)
    
    print("2. Testing database connection...")
    from scheduler.store.database import init_database
    engine = init_database(config.database_url)
    print("   ✓ Database engine created")
    print()
    
    print("3. Testing ASB connection...")
    from scheduler.enqueue.servicebus import get_servicebus_client
    client = get_servicebus_client(config.service_bus_connection_string)
    print("   ✓ Service Bus client created")
    print()
    
    print("4. Starting scheduler main loop...")
    print("   (Press Ctrl+C to stop)")
    print()
    
    from scheduler.main import main
    main()
    
except KeyboardInterrupt:
    print("\n✓ Scheduler stopped by user")
except Exception as e:
    print(f"\n✗ Error: {e}")
    import traceback
    traceback.print_exc()
    sys.exit(1)

