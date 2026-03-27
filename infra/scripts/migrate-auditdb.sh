#!/bin/bash
# Run database migrations for audit database

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

echo "Running audit database migrations..."

cd "$PROJECT_ROOT/L5_runtime/migrations/auditdb"
# Add migration command here (e.g., alembic upgrade head)

echo "Audit database migrations complete!"

