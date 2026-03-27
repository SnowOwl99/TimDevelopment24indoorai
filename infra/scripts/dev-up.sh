#!/bin/bash
# Start all services for local development

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

echo "Starting development environment..."

cd "$PROJECT_ROOT/infra/docker"
docker-compose -f docker-compose.dev.yml up -d

echo "Development environment started!"
echo "Frontend: http://localhost:3000"
echo "Gateway: http://localhost:3001"
echo "App Services: http://localhost:8000"
echo "Data Access: http://localhost:8001"
echo "Audit Viewer: http://localhost:8002"

