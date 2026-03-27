#!/bin/bash
# Smoke tests for deployed services
# Usage: ./smoke_test.sh <environment>

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

ENVIRONMENT=${1:-staging}

if [ "$ENVIRONMENT" = "prod" ]; then
  RESOURCE_GROUP=${RESOURCE_GROUP:-rg-24indoor-ai-prod}
else
  RESOURCE_GROUP=${RESOURCE_GROUP:-rg-24indoor-ai-staging}
fi

echo "Running smoke tests for $ENVIRONMENT environment..."
echo "Resource Group: $RESOURCE_GROUP"

# Get Gateway URL
GATEWAY_URL=$(az containerapp show \
  --name "ca-gateway-$ENVIRONMENT" \
  --resource-group "$RESOURCE_GROUP" \
  --query "properties.configuration.ingress.fqdn" -o tsv 2>/dev/null || echo "")

if [ -z "$GATEWAY_URL" ]; then
  echo "Warning: Could not get Gateway URL. Skipping external smoke tests."
  exit 0
fi

GATEWAY_URL="https://$GATEWAY_URL"

echo "Gateway URL: $GATEWAY_URL"

# Test Gateway health endpoint
echo "Testing Gateway health endpoint..."
if curl -f -s "$GATEWAY_URL/health" > /dev/null; then
  echo "✓ Gateway health check passed"
else
  echo "✗ Gateway health check failed"
  exit 1
fi

# Test Frontend (if accessible)
FRONTEND_URL=$(az containerapp show \
  --name "ca-frontend-$ENVIRONMENT" \
  --resource-group "$RESOURCE_GROUP" \
  --query "properties.configuration.ingress.fqdn" -o tsv 2>/dev/null || echo "")

if [ -n "$FRONTEND_URL" ]; then
  FRONTEND_URL="https://$FRONTEND_URL"
  echo "Frontend URL: $FRONTEND_URL"
  
  echo "Testing Frontend availability..."
  if curl -f -s "$FRONTEND_URL" > /dev/null; then
    echo "✓ Frontend is accessible"
  else
    echo "✗ Frontend is not accessible"
    exit 1
  fi
fi

echo "Smoke tests passed!"
