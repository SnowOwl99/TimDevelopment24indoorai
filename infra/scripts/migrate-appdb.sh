#!/bin/bash
# Run database migrations for application database

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

echo "Running application database migrations..."

cd "$PROJECT_ROOT/L5_runtime/migrations/appdb"
# Add migration command here (e.g., alembic upgrade head)

echo "Application database migrations complete!"

