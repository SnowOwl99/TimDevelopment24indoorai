#!/bin/bash
# Health checks for deployed services
# Usage: ./healthchecks.sh <environment>

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

ENVIRONMENT=${1:-staging}
TIMEOUT=${TIMEOUT:-300}

if [ "$ENVIRONMENT" = "prod" ]; then
  RESOURCE_GROUP=${RESOURCE_GROUP:-rg-24indoor-ai-prod}
else
  RESOURCE_GROUP=${RESOURCE_GROUP:-rg-24indoor-ai-staging}
fi

echo "Running health checks for $ENVIRONMENT environment..."
echo "Resource Group: $RESOURCE_GROUP"
echo "Timeout: ${TIMEOUT}s"

# Get Gateway URL (public endpoint)
GATEWAY_URL=$(az containerapp show \
  --name "ca-gateway-$ENVIRONMENT" \
  --resource-group "$RESOURCE_GROUP" \
  --query "properties.configuration.ingress.fqdn" -o tsv 2>/dev/null || echo "")

if [ -z "$GATEWAY_URL" ]; then
  echo "Warning: Could not get Gateway URL. Some health checks may be skipped."
  GATEWAY_URL=""
else
  GATEWAY_URL="https://$GATEWAY_URL"
  echo "Gateway URL: $GATEWAY_URL"
fi

# Health check function
check_health() {
  local service_name=$1
  local health_endpoint=$2
  local max_attempts=30
  local attempt=1
  
  echo "Checking $service_name health..."
  
  while [ $attempt -le $max_attempts ]; do
    if curl -f -s "$health_endpoint" > /dev/null 2>&1; then
      echo "  ✓ $service_name is healthy"
      return 0
    fi
    
    if [ $attempt -lt $max_attempts ]; then
      echo "  Attempt $attempt/$max_attempts: Waiting for $service_name..."
      sleep 10
    fi
    
    attempt=$((attempt + 1))
  done
  
  echo "  ✗ $service_name health check failed after $max_attempts attempts"
  return 1
}

# Check Gateway health (public endpoint)
if [ -n "$GATEWAY_URL" ]; then
  check_health "L3 Gateway" "$GATEWAY_URL/health" || exit 1
fi

# Check Frontend (if accessible)
FRONTEND_URL=$(az containerapp show \
  --name "ca-frontend-$ENVIRONMENT" \
  --resource-group "$RESOURCE_GROUP" \
  --query "properties.configuration.ingress.fqdn" -o tsv 2>/dev/null || echo "")

if [ -n "$FRONTEND_URL" ]; then
  FRONTEND_URL="https://$FRONTEND_URL"
  echo "Frontend URL: $FRONTEND_URL"
  
  check_health "L2 Frontend" "$FRONTEND_URL" || exit 1
fi

# Internal service health checks (would require internal network access)
# For now, we check if revisions are running
echo "Checking Container App revision status..."

SERVICES=(
  "ca-gateway-$ENVIRONMENT"
  "ca-app-services-$ENVIRONMENT"
  "ca-data-access-$ENVIRONMENT"
  "ca-audit-viewer-$ENVIRONMENT"
  "ca-workers-$ENVIRONMENT"
  "ca-scheduler-$ENVIRONMENT"
)

for service in "${SERVICES[@]}"; do
  REVISION_STATE=$(az containerapp revision list \
    --name "$service" \
    --resource-group "$RESOURCE_GROUP" \
    --query "[?properties.active==\`true\`].properties.runningState" -o tsv | head -n 1)
  
  if [ "$REVISION_STATE" = "Running" ]; then
    echo "  ✓ $service revision is running"
  else
    echo "  ✗ $service revision state: $REVISION_STATE"
    exit 1
  fi
done

echo "✓ All health checks passed!"

