#!/usr/bin/env python
"""Debug script to see what's happening with main.py"""

import sys
from pathlib import Path

# Add scheduler directory to path
_scheduler_dir = Path(__file__).parent
sys.path.insert(0, str(_scheduler_dir))

print("=" * 60)
print("Debug: Testing scheduler/main.py execution")
print("=" * 60)
print()

# Test imports first
print("1. Testing imports...")
try:
    from scheduler.config import load_config
    print("   [OK] config imported")
except Exception as e:
    print(f"   [FAIL] config failed: {e}")
    import traceback
    traceback.print_exc()
    sys.exit(1)

try:
    from scheduler.store import init_database
    print("   [OK] store imported")
except Exception as e:
    print(f"   [FAIL] store failed: {e}")
    import traceback
    traceback.print_exc()
    sys.exit(1)

print()
print("2. Testing config loading...")
try:
    config = load_config()
    print(f"   [OK] Config loaded - Enabled: {config.enabled}")
except Exception as e:
    print(f"   [FAIL] Config load failed: {e}")
    import traceback
    traceback.print_exc()
    sys.exit(1)

print()
print("3. Reading main.py and checking for main() function...")
main_py_path = _scheduler_dir / "scheduler" / "main.py"
with open(main_py_path, 'r') as f:
    content = f.read()
    if 'def main():' in content:
        print("   [OK] main() function found in file")
    else:
        print("   [FAIL] main() function NOT found in file")
    
    if 'if __name__ == "__main__":' in content:
        print("   [OK] __main__ block found in file")
    else:
        print("   [FAIL] __main__ block NOT found in file")

print()
print("4. Attempting to execute main.py...")
print("   (This should show output from the scheduler)")
print()

# Execute main.py
try:
    namespace = {
        '__name__': '__main__',
        '__file__': str(main_py_path),
        '__package__': None,
    }
    exec(compile(content, str(main_py_path), 'exec'), namespace)
    print()
    print("Execution completed (scheduler should run forever, so this is unexpected)")
except SystemExit as e:
    print(f"\nScript exited with code: {e.code}")
    if e.code != 0:
        import traceback
        traceback.print_exc()
except KeyboardInterrupt:
    print("\nInterrupted by user")
except Exception as e:
    print(f"\nError during execution: {e}")
    import traceback
    traceback.print_exc()

