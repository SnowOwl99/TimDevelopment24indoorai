# Azure DevOps Pipelines

This directory contains the Azure DevOps CI/CD pipeline configuration and templates.

## Overview

The CI/CD pipeline is organized as a modular, reusable structure:

- **Root `azure-pipelines.yml`** - Thin orchestrator that defines stages and calls templates
- **Templates** (`templates/`) - Reusable pipeline components
- **Variables** (`variables/`) - Environment-specific configuration (no secrets)
- **Deploy Scripts** (`../deploy/`) - Executable deployment logic (also runnable locally)

## Pipeline Flow

### On Pull Request

1. **CI Stage** - Runs linting and tests
   - Calls `infra/scripts/lint-all.sh`
   - Calls `infra/scripts/test-all.sh`
   - Blocks merge if any checks fail

### On Merge to Main

1. **CI Stage** - Same as PR (lint + test)

2. **Build & Push Stage** - Builds Docker images and pushes to ACR
   - Authenticates to Azure and ACR
   - Calls `infra/deploy/build_push.sh`
   - Tags images with commit SHA
   - Outputs image list for deployment stage

3. **Deploy to Staging** - Automatic deployment
   - Calls `infra/deploy/deploy-staging.sh`
   - Updates Azure Container Apps with new revisions
   - Runs health checks and smoke tests

4. **Deploy to Production** - Manual approval required
   - **Gated by Azure DevOps Environment approvals**
   - Calls `infra/deploy/deploy-prod.sh`
   - Implements blue/green deployment using ACA revision traffic splitting
   - Runs health checks and smoke tests

### Terraform Pipeline

- **Separate from application pipeline**
- Runs only when `/infra/terraform/**` changes
- Performs plan, then apply (gated for prod)
- Prevents accidental infrastructure changes during weekly releases

## Blue/Green Deployment (Production)

Production deployments use Azure Container Apps native revision traffic splitting:

1. **Create new revision (green)** - Update image creates new revision
2. **Initial traffic split** - Set traffic to 0% on new revision (for validation)
3. **Validate** - Health checks against new revision
4. **Shift traffic** - Move 100% traffic to new revision
5. **Keep old revision** - Previous revision remains inactive for instant rollback

**Rollback**: Use `infra/deploy/rollback_aca.sh` to shift traffic back to previous revision.

## Variables

### Structure

- **`shared.yml`** - Common non-secret values (ACR name, service connection, Terraform state)
- **`staging.yml`** - Staging environment variables (resource groups, container app names)
- **`prod.yml`** - Production environment variables

### Important Rules

- ✅ **No secrets in variable files** - Secrets are managed via Azure Key Vault
- ✅ **Consistent YAML format** - All variables use ADO YAML variable syntax
- ✅ **Environment-specific overrides** - Staging/prod only override differences

### Variable Naming

- `AzureSubscription` - Azure DevOps service connection name
- `ACR_NAME` - Azure Container Registry name
- `RESOURCE_GROUP` - Resource group name (environment-specific)
- `CA_*` - Container App names (e.g., `CA_GATEWAY`, `CA_APP`)

## Templates

### `ci.yml`
- Runs linting and tests
- Calls repository scripts (`lint-all.sh`, `test-all.sh`)
- **Planning note**: For v1, runs all services. Future optimization: run only changed services.

### `build-push.yml`
- Authenticates to Azure + ACR
- Calls `infra/deploy/build_push.sh`
- **Planning note**: Builds all services or uses path filters. Avoids relying solely on `git diff` unless full git history is guaranteed.

### `deploy-aca.yml`
- Deploys to specified environment (staging or prod)
- Calls appropriate deploy script
- Runs health checks and smoke tests
- **Planning note**: Production approvals handled via Azure DevOps Environments, not in scripts.

### `healthchecks.yml`
- Environment-specific health checks
- Checks through L3 Gateway (public endpoints)
- Verifies user-visible platform works, not just container status
- **Planning rule**: Health/smoke should verify "user-visible platform works"

### `terraform.yml`
- Runs Terraform plan/apply
- Separate from application pipeline
- Gated approvals for production
- **Planning rule**: Terraform pipeline should be separate from app pipeline stages

## Deploy Scripts

All deploy scripts are in `infra/deploy/` and are:

- **Executable** - Can be run locally or by pipelines
- **Deterministic** - No interactive prompts (approvals in ADO)
- **Idempotent** - Safe to run multiple times

### Scripts

- **`build_push.sh`** - Builds images, pushes to ACR, tags with commit SHA
- **`deploy-staging.sh`** - Updates staging ACA images, waits for readiness
- **`deploy-prod.sh`** - Blue/green deployment using ACA revision traffic splitting
- **`rollback_aca.sh`** - Switches traffic back to previous revision
- **`healthchecks.sh`** - Health checks via L3 endpoints + ACA revision status
- **`smoke_test.sh`** - Minimal smoke tests via public endpoints

## Path Filters

The pipeline uses path filters to avoid unnecessary builds:

- Triggers only on changes to: `L2_frontend/*`, `L3_gateway/*`, `L4_services/*`, `L5_runtime/*`, `shared/*`, `infra/*`, `env/*`
- Prevents builds when only documentation changes

## Approvals

- **Production deployments** - Gated by Azure DevOps Environment approvals
- **Terraform apply (prod)** - Gated by manual approval
- **No script-based approvals** - Scripts are automation-friendly and deterministic

## Rollback

To rollback a deployment:

```bash
# Rollback all services in an environment
./infra/deploy/rollback_aca.sh staging
./infra/deploy/rollback_aca.sh prod

# Rollback specific service
./infra/deploy/rollback_aca.sh prod ca-gateway-prod
```

Rollback shifts traffic back to the previous revision using ACA traffic splitting.

## Setup Requirements

### Azure DevOps

1. **Service Connection** - Configure `AzureSubscriptionServiceConnectionName` in Project Settings → Service Connections
2. **Environments** - Create `staging` and `prod` environments
   - Configure approvals on `prod` environment
3. **Variable Updates** - Update variable files with your actual resource names

### Azure Resources

- Azure Container Registry (ACR)
- Azure Container Apps Environment
- Resource Groups (staging and prod)
- Azure Key Vault (for secrets)

## Troubleshooting

### Pipeline Fails at Build Stage
- Check ACR connection and permissions
- Verify Dockerfile paths are correct
- Check image names match ACR repository names

### Deployment Fails
- Verify Container App names match variable files
- Check resource group exists and is accessible
- Verify image tags exist in ACR

### Health Checks Fail
- Check Container App ingress configuration
- Verify health endpoints are implemented
- Check network connectivity and firewall rules

## Future Optimizations

- **Incremental builds** - Build only changed services based on path filters
- **Parallel deployments** - Deploy services in parallel where safe
- **Canary deployments** - Gradual traffic shift for production
- **Automated rollback** - Auto-rollback on health check failures
