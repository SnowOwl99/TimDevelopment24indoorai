#!/usr/bin/env python3
"""Export the OpenAPI spec from the FastAPI app as a YAML file.

Usage:
    python scripts/export_openapi.py > openapi.yaml
"""

import json
import sys

try:
    import yaml
    HAS_YAML = True
except ImportError:
    HAS_YAML = False

from app.main import app

spec = app.openapi()

if HAS_YAML:
    yaml.dump(spec, sys.stdout, default_flow_style=False, sort_keys=False)
else:
    json.dump(spec, sys.stdout, indent=2)
    print()
