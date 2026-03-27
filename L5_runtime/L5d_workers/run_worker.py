#!/usr/bin/env python
"""
Launcher script for L5d Workers.
Run this instead of worker/main.py directly.
"""

import sys
import os
from pathlib import Path

# Get the project root (parent of this script's directory)
_project_root = Path(__file__).parent.resolve()

# Add to Python path
if str(_project_root) not in sys.path:
    sys.path.insert(0, str(_project_root))

# Change to project root
os.chdir(_project_root)

# Now import and run
if __name__ == "__main__":
    try:
        print("=" * 60, flush=True)
        print("L5d Workers - Starting", flush=True)
        print("=" * 60, flush=True)
        print(f"Working directory: {os.getcwd()}", flush=True)
        print(f"Python path: {sys.path[0]}", flush=True)
        print("", flush=True)
        
        # Run the worker module directly (same pattern as scheduler)
        import runpy
        runpy.run_module('worker', run_name='__main__')
    except KeyboardInterrupt:
        print("\nWorker stopped by user", flush=True)
        sys.exit(0)
    except Exception as e:
        print(f"\nFATAL ERROR: {e}", flush=True, file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

