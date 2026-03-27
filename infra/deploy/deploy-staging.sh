#!/bin/bash
# Deploy to staging environment
# Updates Azure Container Apps with new revisions (blue/green using ACA revisions)

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

ENVIRONMENT=${ENV:-staging}
IMAGE_TAG=${IMAGE_TAG:-latest}
ACR_NAME=${ACR_NAME:-acr24indoor}
RESOURCE_GROUP=${RESOURCE_GROUP:-rg-24indoor-ai-staging}

echo "Deploying to $ENVIRONMENT environment..."
echo "Image tag: $IMAGE_TAG"
echo "ACR: $ACR_NAME"
echo "Resource Group: $RESOURCE_GROUP"

# Container App names (from variables)
SERVICES=(
  "ca-frontend-staging:l2-frontend"
  "ca-gateway-staging:l3-gateway"
  "ca-app-services-staging:l4a-app-services"
  "ca-data-access-staging:l4b-data-access"
  "ca-audit-viewer-staging:l4c-audit-viewer"
  "ca-workers-staging:l5d-workers"
  "ca-scheduler-staging:l5e-scheduler"
)

# Deploy each service
for service_spec in "${SERVICES[@]}"; do
  IFS=':' read -r container_app image_name <<< "$service_spec"
  
  echo "Deploying $container_app..."
  
  # Update Container App with new image (creates new revision)
  NEW_REVISION=$(az containerapp update \
    --name "$container_app" \
    --resource-group "$RESOURCE_GROUP" \
    --image "$ACR_NAME.azurecr.io/$image_name:$IMAGE_TAG" \
    --query "properties.latestRevisionName" -o tsv)
  
  echo "  New revision created: $NEW_REVISION"
  
  # Wait for revision to be ready
  echo "  Waiting for revision to be ready..."
  for i in {1..30}; do
    REVISION_STATUS=$(az containerapp revision show \
      --name "$container_app" \
      --resource-group "$RESOURCE_GROUP" \
      --revision "$NEW_REVISION" \
      --query "properties.active" -o tsv 2>/dev/null || echo "false")
    
    if [ "$REVISION_STATUS" = "true" ]; then
      echo "  ✓ Revision $NEW_REVISION is active"
      break
    fi
    
    if [ $i -eq 30 ]; then
      echo "  ✗ Revision did not become active within timeout"
      exit 1
    fi
    
    sleep 2
  done
done

echo "✓ Staging deployment complete!"
echo "All services deployed to new revisions. Traffic automatically shifted to new revisions."
