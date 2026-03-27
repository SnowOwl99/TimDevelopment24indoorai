"""
Entry point for running the worker as a module.
Usage: python -m worker

This file delegates to worker.main — do NOT duplicate logic here.
"""

import sys
from pathlib import Path

# Add the parent directory to path to ensure imports work
_worker_dir = Path(__file__).parent.parent
if str(_worker_dir) not in sys.path:
    sys.path.insert(0, str(_worker_dir))

if __name__ == "__main__":
    from worker.main import main

    try:
        print("=" * 60, flush=True)
        print("L5d Workers - Starting", flush=True)
        print("=" * 60, flush=True)
        main()
    except KeyboardInterrupt:
        print("\nWorker stopped by user", flush=True)
        sys.exit(0)
    except Exception as e:
        print(f"\nFATAL ERROR: {e}", flush=True, file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)
