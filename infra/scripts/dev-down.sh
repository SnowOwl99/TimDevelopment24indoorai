#!/bin/bash
# Stop all services for local development

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

echo "Stopping development environment..."

cd "$PROJECT_ROOT/infra/docker"
docker-compose -f docker-compose.dev.yml down

echo "Development environment stopped!"

