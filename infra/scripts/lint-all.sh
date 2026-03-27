#!/bin/bash
# Run linters for all services

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

echo "Running linters..."

# L3 Gateway (TypeScript)
if [ -d "$PROJECT_ROOT/L3_gateway" ]; then
  echo "Linting L3 Gateway..."
  cd "$PROJECT_ROOT/L3_gateway"
  npm run lint || true
fi

# L4 Services (Python)
for service in L4a_app_services L4b_data_access L4c_audit_viewer; do
  if [ -d "$PROJECT_ROOT/L4_services/$service" ]; then
    echo "Linting $service..."
    cd "$PROJECT_ROOT/L4_services/$service"
    ruff check . || true
    mypy . || true
  fi
done

# L5 Runtime (Python)
for component in workers scheduler; do
  if [ -d "$PROJECT_ROOT/L5_runtime/$component" ]; then
    echo "Linting L5 $component..."
    cd "$PROJECT_ROOT/L5_runtime/$component"
    ruff check . || true
    mypy . || true
  fi
done

echo "Linting complete!"

