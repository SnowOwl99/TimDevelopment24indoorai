#!/bin/bash
# Build and push Docker images to ACR
# Builds only changed services based on git diff, or all services if FULL_BUILD=true

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

ACR_NAME=${ACR_NAME:-acr24indoor}
IMAGE_TAG=${IMAGE_TAG:-$(git rev-parse --short HEAD)}
FULL_BUILD=${FULL_BUILD:-false}

echo "Building and pushing images to ACR: $ACR_NAME"
echo "Image tag: $IMAGE_TAG"
echo "Full build: $FULL_BUILD"

# Login to ACR (if not already logged in)
az acr login --name "$ACR_NAME"

# Function to build and push a service
build_and_push() {
  local service_name=$1
  local dockerfile_path=$2
  local image_name="$service_name"
  
  echo "Building $image_name..."
  docker build -t "$ACR_NAME.azurecr.io/$image_name:$IMAGE_TAG" \
               -t "$ACR_NAME.azurecr.io/$image_name:latest" \
               -f "$dockerfile_path" \
               "$PROJECT_ROOT"
  
  echo "Pushing $image_name:$IMAGE_TAG..."
  docker push "$ACR_NAME.azurecr.io/$image_name:$IMAGE_TAG"
  docker push "$ACR_NAME.azurecr.io/$image_name:latest"
  
  echo "✓ $image_name built and pushed"
}

# Determine which services to build
if [ "$FULL_BUILD" = "true" ] || [ -z "${CI}" ]; then
  # Build all services
  echo "Building all services..."
  SERVICES=(
    "l2-frontend:L2_frontend/Dockerfile"
    "l3-gateway:L3_gateway/Dockerfile"
    "l4a-app-services:L4_services/L4a_app_services/Dockerfile"
    "l4b-data-access:L4_services/L4b_data_access/Dockerfile"
    "l4c-audit-viewer:L4_services/L4c_audit_viewer/Dockerfile"
    "l5d-workers:L5_runtime/L5d_Workers/Dockerfile"
    "l5e-scheduler:L5_runtime/L5e_Scheduler/Dockerfile"
  )
else
  # Build only changed services based on git diff
  echo "Detecting changed services..."
  CHANGED_FILES=$(git diff --name-only HEAD~1 HEAD || echo "")
  
  SERVICES=()
  
  if echo "$CHANGED_FILES" | grep -q "^L2_frontend/"; then
    SERVICES+=("l2-frontend:L2_frontend/Dockerfile")
  fi
  
  if echo "$CHANGED_FILES" | grep -q "^L3_gateway/"; then
    SERVICES+=("l3-gateway:L3_gateway/Dockerfile")
  fi
  
  if echo "$CHANGED_FILES" | grep -q "^L4_services/L4a_app_services/"; then
    SERVICES+=("l4a-app-services:L4_services/L4a_app_services/Dockerfile")
  fi
  
  if echo "$CHANGED_FILES" | grep -q "^L4_services/L4b_data_access/"; then
    SERVICES+=("l4b-data-access:L4_services/L4b_data_access/Dockerfile")
  fi
  
  if echo "$CHANGED_FILES" | grep -q "^L4_services/L4c_audit_viewer/"; then
    SERVICES+=("l4c-audit-viewer:L4_services/L4c_audit_viewer/Dockerfile")
  fi
  
  if echo "$CHANGED_FILES" | grep -q "^L5_runtime/L5d_Workers/"; then
    SERVICES+=("l5d-workers:L5_runtime/L5d_Workers/Dockerfile")
  fi
  
  if echo "$CHANGED_FILES" | grep -q "^L5_runtime/L5e_Scheduler/"; then
    SERVICES+=("l5e-scheduler:L5_runtime/L5e_Scheduler/Dockerfile")
  fi
  
  # If shared or infra changed, build all
  if echo "$CHANGED_FILES" | grep -qE "^(shared/|infra/)"; then
    echo "Shared or infra changed, building all services..."
    FULL_BUILD=true
  fi
  
  if [ ${#SERVICES[@]} -eq 0 ] && [ "$FULL_BUILD" != "true" ]; then
    echo "No service changes detected. Skipping build."
    exit 0
  fi
fi

# Build and push each service
for service_spec in "${SERVICES[@]}"; do
  IFS=':' read -r service_name dockerfile_path <<< "$service_spec"
  build_and_push "$service_name" "$dockerfile_path"
done

echo "✓ All images built and pushed successfully!"

