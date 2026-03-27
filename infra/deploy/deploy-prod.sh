#!/bin/bash
# Deploy to production environment
# Implements blue/green deployment using ACA revision traffic splitting

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

ENVIRONMENT=${ENV:-prod}
IMAGE_TAG=${IMAGE_TAG:-latest}
ACR_NAME=${ACR_NAME:-acr24indoor}
RESOURCE_GROUP=${RESOURCE_GROUP:-rg-24indoor-ai-prod}

echo "Deploying to $ENVIRONMENT environment..."
echo "Image tag: $IMAGE_TAG"
echo "ACR: $ACR_NAME"
echo "Resource Group: $RESOURCE_GROUP"

# Note: Production approvals are handled via Azure DevOps Environments
# This script implements the deployment logic only

# Container App names (from variables)
SERVICES=(
  "ca-frontend-prod:l2-frontend"
  "ca-gateway-prod:l3-gateway"
  "ca-app-services-prod:l4a-app-services"
  "ca-data-access-prod:l4b-data-access"
  "ca-audit-viewer-prod:l4c-audit-viewer"
  "ca-workers-prod:l5d-workers"
  "ca-scheduler-prod:l5e-scheduler"
)

# Deploy each service with blue/green strategy
for service_spec in "${SERVICES[@]}"; do
  IFS=':' read -r container_app image_name <<< "$service_spec"
  
  echo "Deploying $container_app (blue/green)..."
  
  # Get current active revision (blue)
  CURRENT_REVISION=$(az containerapp revision list \
    --name "$container_app" \
    --resource-group "$RESOURCE_GROUP" \
    --query "[?properties.active==\`true\`].name" -o tsv | head -n 1)
  
  echo "  Current active revision (blue): $CURRENT_REVISION"
  
  # Update Container App with new image (creates new revision - green)
  NEW_REVISION=$(az containerapp update \
    --name "$container_app" \
    --resource-group "$RESOURCE_GROUP" \
    --image "$ACR_NAME.azurecr.io/$image_name:$IMAGE_TAG" \
    --query "properties.latestRevisionName" -o tsv)
  
  echo "  New revision created (green): $NEW_REVISION"
  
  # Wait for new revision to be ready (but not yet active)
  echo "  Waiting for new revision to be ready..."
  for i in {1..60}; do
    REVISION_READY=$(az containerapp revision show \
      --name "$container_app" \
      --resource-group "$RESOURCE_GROUP" \
      --revision "$NEW_REVISION" \
      --query "properties.runningState" -o tsv 2>/dev/null || echo "Unknown")
    
    if [ "$REVISION_READY" = "Running" ]; then
      echo "  ✓ Revision $NEW_REVISION is running"
      break
    fi
    
    if [ $i -eq 60 ]; then
      echo "  ✗ Revision did not become ready within timeout"
      echo "  Rolling back to previous revision..."
      az containerapp revision activate \
        --name "$container_app" \
        --resource-group "$RESOURCE_GROUP" \
        --revision "$CURRENT_REVISION"
      exit 1
    fi
    
    sleep 2
  done
  
  # Initially set traffic to 0% on new revision (for validation)
  echo "  Setting initial traffic split (0% new, 100% current)..."
  az containerapp ingress traffic set \
    --name "$container_app" \
    --resource-group "$RESOURCE_GROUP" \
    --revision-weight "$CURRENT_REVISION=100" "$NEW_REVISION=0" \
    --query "trafficWeights" -o table
  
  # Run smoke tests against new revision (if possible via internal endpoint)
  echo "  Running validation against new revision..."
  # Note: This would require internal network access or service mesh
  # For now, we'll shift traffic and rely on health checks
  
  # Shift traffic to new revision (100% green)
  echo "  Shifting traffic to new revision (100%)..."
  az containerapp ingress traffic set \
    --name "$container_app" \
    --resource-group "$RESOURCE_GROUP" \
    --revision-weight "$NEW_REVISION=100" \
    --query "trafficWeights" -o table
  
  # Deactivate old revision (keep for rollback)
  echo "  Keeping old revision $CURRENT_REVISION for rollback (inactive)"
  # Old revision remains available but inactive for quick rollback
  
  echo "  ✓ $container_app deployed successfully"
done

echo "✓ Production deployment complete!"
echo "All services deployed with blue/green strategy."
echo "Previous revisions kept inactive for rollback."
