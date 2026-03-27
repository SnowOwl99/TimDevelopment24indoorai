# Deployment Scripts

Deployment scripts for Azure Container Apps (ACA).

## Scripts

- `deploy-staging.sh` - Deploy to staging environment
- `deploy-prod.sh` - Deploy to production environment

## Usage

These scripts handle:
- Building and pushing Docker images to Azure Container Registry (ACR)
- Updating Azure Container Apps revisions
- Running health checks and validation

## Prerequisites

- Azure CLI configured
- Docker logged into ACR
- Appropriate permissions for ACA updates

