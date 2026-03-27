#!/bin/bash
# Rollback Azure Container Apps to previous revision
# Usage: ./rollback_aca.sh <environment> [service-name]

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

ENVIRONMENT=${1:-staging}
SERVICE=${2:-""} # If empty, rollback all services

if [ "$ENVIRONMENT" = "prod" ]; then
  RESOURCE_GROUP=${RESOURCE_GROUP:-rg-24indoor-ai-prod}
  SERVICES=(
    "ca-frontend-prod:l2-frontend"
    "ca-gateway-prod:l3-gateway"
    "ca-app-services-prod:l4a-app-services"
    "ca-data-access-prod:l4b-data-access"
    "ca-audit-viewer-prod:l4c-audit-viewer"
    "ca-workers-prod:l5d-workers"
    "ca-scheduler-prod:l5e-scheduler"
  )
else
  RESOURCE_GROUP=${RESOURCE_GROUP:-rg-24indoor-ai-staging}
  SERVICES=(
    "ca-frontend-staging:l2-frontend"
    "ca-gateway-staging:l3-gateway"
    "ca-app-services-staging:l4a-app-services"
    "ca-data-access-staging:l4b-data-access"
    "ca-audit-viewer-staging:l4c-audit-viewer"
    "ca-workers-staging:l5d-workers"
    "ca-scheduler-staging:l5e-scheduler"
  )
fi

echo "Rolling back $ENVIRONMENT environment..."
echo "Resource Group: $RESOURCE_GROUP"

rollback_service() {
  local container_app=$1
  local image_name=$2
  
  echo "Rolling back $container_app..."
  
  # Get current active revision
  CURRENT_REVISION=$(az containerapp revision list \
    --name "$container_app" \
    --resource-group "$RESOURCE_GROUP" \
    --query "[?properties.active==\`true\`].name" -o tsv | head -n 1)
  
  if [ -z "$CURRENT_REVISION" ]; then
    echo "  ✗ No active revision found for $container_app"
    return 1
  fi
  
  echo "  Current active revision: $CURRENT_REVISION"
  
  # Get previous revision (most recent inactive revision)
  PREVIOUS_REVISION=$(az containerapp revision list \
    --name "$container_app" \
    --resource-group "$RESOURCE_GROUP" \
    --query "[?properties.active==\`false\`] | sort_by(@, &properties.createdTime) | [-1].name" -o tsv)
  
  if [ -z "$PREVIOUS_REVISION" ]; then
    echo "  ✗ No previous revision found for $container_app"
    return 1
  fi
  
  echo "  Previous revision: $PREVIOUS_REVISION"
  
  # Activate previous revision (shift 100% traffic)
  echo "  Activating previous revision..."
  az containerapp ingress traffic set \
    --name "$container_app" \
    --resource-group "$RESOURCE_GROUP" \
    --revision-weight "$PREVIOUS_REVISION=100" \
    --query "trafficWeights" -o table
  
  # Activate the revision
  az containerapp revision activate \
    --name "$container_app" \
    --resource-group "$RESOURCE_GROUP" \
    --revision "$PREVIOUS_REVISION"
  
  echo "  ✓ Rolled back $container_app to $PREVIOUS_REVISION"
}

if [ -n "$SERVICE" ]; then
  # Rollback single service
  # Find the service in the list
  for service_spec in "${SERVICES[@]}"; do
    IFS=':' read -r container_app image_name <<< "$service_spec"
    if [ "$container_app" = "$SERVICE" ] || [ "$image_name" = "$SERVICE" ]; then
      rollback_service "$container_app" "$image_name"
      exit 0
    fi
  done
  echo "Service $SERVICE not found"
  exit 1
else
  # Rollback all services
  for service_spec in "${SERVICES[@]}"; do
    IFS=':' read -r container_app image_name <<< "$service_spec"
    rollback_service "$container_app" "$image_name" || echo "  Failed to rollback $container_app"
  done
fi

echo "✓ Rollback complete!"
