#!/usr/bin/env python
"""Simple wrapper to run the scheduler with proper setup."""

import sys
import subprocess
from pathlib import Path

# Get the scheduler directory
_scheduler_dir = Path(__file__).parent
main_py = _scheduler_dir / "scheduler" / "main.py"

print("=" * 60)
print("L5e Scheduler - Starting")
print("=" * 60)
print(f"Running: python {main_py}")
print()

# Run the scheduler as a subprocess
# This ensures it runs as a proper script with __name__ == "__main__"
try:
    result = subprocess.run(
        [sys.executable, str(main_py)],
        cwd=str(_scheduler_dir),
    )
    sys.exit(result.returncode)
except KeyboardInterrupt:
    print("\nScheduler stopped by user")
    sys.exit(0)
except Exception as e:
    print(f"\nFATAL ERROR: {e}")
    import traceback
    traceback.print_exc()
    sys.exit(1)
