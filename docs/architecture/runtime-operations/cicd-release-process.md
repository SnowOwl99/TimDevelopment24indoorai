# CI/CD Release Process

This document describes the continuous integration and deployment process for the 24Indoor.AI platform.

## Overview

The CI/CD pipeline is implemented using Azure DevOps and follows a modular, reusable structure. The pipeline is organized into stages that run automatically on pull requests and merges to main.

## Pipeline Structure

### Directory Organization

```
24indoor.ai/
├── azure-pipelines.yml              # Thin orchestrator only
│
└── infra/
    ├── pipelines/
    │   ├── README.md                # Pipeline documentation
    │   ├── templates/               # Reusable pipeline templates
    │   │   ├── ci.yml               # Lint/test stage
    │   │   ├── build-push.yml       # Build/push images
    │   │   ├── deploy-aca.yml      # Deploy to ACA
    │   │   ├── terraform.yml        # Terraform plan/apply
    │   │   └── healthchecks.yml     # Post-deploy checks
    │   └── variables/               # Environment variables
    │       ├── shared.yml           # Common vars
    │       ├── staging.yml          # Staging vars
    │       └── prod.yml             # Prod vars
    │
    └── deploy/                      # Executable deployment scripts
        ├── build_push.sh            # Build images, push to ACR
        ├── deploy-staging.sh       # Deploy to staging
        ├── deploy-prod.sh          # Blue/green to prod
        ├── rollback_aca.sh         # Rollback revisions
        ├── healthchecks.sh         # Health checks
        └── smoke_test.sh           # Smoke tests
```

### Key Principles

- **Separation of Concerns**: Pipeline YAML defines structure, scripts contain logic
- **Reusability**: Templates can be called with parameters
- **Environment Isolation**: Separate variables for staging and production
- **No Secrets in Code**: All secrets managed via Azure Key Vault
- **Deterministic Scripts**: No interactive prompts, automation-friendly

## Pipeline Flow

### Pull Request Flow

When a pull request is created:

1. **CI Stage** - Runs automatically
   - Executes `infra/scripts/lint-all.sh` (linting for all services)
   - Executes `infra/scripts/test-all.sh` (tests for all services)
   - Blocks merge if any checks fail

**Path Filters**: Pipeline only runs if changes are in:
- `L2_frontend/*`
- `L3_gateway/*`
- `L4_services/*`
- `L5_runtime/*`
- `shared/*`
- `infra/*`

### Main Branch Flow

When code is merged to `main`:

1. **CI Stage** - Same as PR (lint + test)

2. **Build & Push Stage** - Builds and pushes Docker images
   - Authenticates to Azure and Azure Container Registry (ACR)
   - Calls `infra/deploy/build_push.sh`
   - Builds Docker images for all services (or changed services based on path filters)
   - Tags images with commit SHA: `sha-<commit>`
   - Pushes to ACR with tags: `<commit-sha>` and `latest`
   - Outputs image list artifact for deployment stage

3. **Deploy to Staging** - Automatic deployment
   - Calls `infra/deploy/deploy-staging.sh`
   - Updates Azure Container Apps with new image tags
   - Creates new revisions
   - Waits for revision readiness
   - Runs health checks via `infra/deploy/healthchecks.sh`
   - Runs smoke tests via `infra/deploy/smoke_test.sh`

4. **Deploy to Production** - Manual approval required
   - **Gated by Azure DevOps Environment approvals**
   - Calls `infra/deploy/deploy-prod.sh`
   - Implements blue/green deployment (see below)
   - Runs health checks and smoke tests

### Terraform Pipeline

Terraform infrastructure changes are handled separately:

- **Trigger**: Only when `/infra/terraform/**` changes
- **Stages**:
  1. Terraform Plan - Validates and plans changes
  2. Terraform Apply - Applies changes (gated for production)
- **Separation**: Kept separate from application pipeline to prevent accidental infrastructure changes during weekly releases

## Blue/Green Deployment (Production)

Production deployments use Azure Container Apps native revision traffic splitting for zero-downtime deployments.

### Process

1. **Create New Revision (Green)**
   - Update Container App image creates a new revision
   - New revision is created but not yet active

2. **Initial Traffic Split**
   - Set traffic to 0% on new revision (100% remains on current/blue)
   - Allows validation without affecting production traffic

3. **Validate New Revision**
   - Health checks against new revision (if internal endpoint available)
   - Verify revision is running and ready

4. **Shift Traffic to New Revision**
   - Gradually or immediately shift 100% traffic to new revision
   - Old revision remains available but inactive

5. **Keep Old Revision for Rollback**
   - Previous revision stays available for instant rollback
   - Can be reactivated if issues are detected

### Rollback

To rollback to previous revision:

```bash
# Rollback all services
./infra/deploy/rollback_aca.sh prod

# Rollback specific service
./infra/deploy/rollback_aca.sh prod ca-gateway-prod
```

Rollback uses ACA traffic splitting to shift traffic back to previous revision.

## Environment Configuration

### Variables

Environment configuration is managed through variable files:

- **`infra/pipelines/variables/shared.yml`** - Common values:
  - Azure service connection name
  - ACR name
  - Terraform state configuration

- **`infra/pipelines/variables/staging.yml`** - Staging-specific:
  - Resource group name
  - Container App names
  - Environment identifier

- **`infra/pipelines/variables/prod.yml`** - Production-specific:
  - Resource group name
  - Container App names
  - Environment identifier

### Secrets Management

- **No secrets in variable files** - All secrets are retrieved from Azure Key Vault at runtime
- **Key Vault Integration** - Services use managed identity or service principal to access Key Vault
- **Secrets Include**:
  - Database connection strings
  - Redis connection strings
  - Service Bus connection strings
  - API keys for external services
  - Authentication tokens

## Approvals and Gates

### Production Deployment

- **Azure DevOps Environments** - Production environment requires manual approval
- **No Script-Based Approvals** - Scripts are deterministic and automation-friendly
- **Approval Process**:
  1. Build completes successfully
  2. Staging deployment succeeds
  3. Manual approval required in Azure DevOps
  4. Production deployment proceeds

### Terraform Apply (Production)

- **Manual Approval Required** - Terraform apply for production requires explicit approval
- **Plan Review** - Review Terraform plan before approval
- **Gated Apply** - Apply only after approval

## Health Checks and Smoke Tests

### Health Checks (`healthchecks.sh`)

- **Public Endpoints** - Checks L3 Gateway health endpoint
- **Revision Status** - Verifies Container App revisions are running
- **User-Visible** - Verifies "user-visible platform works", not just container status

### Smoke Tests (`smoke_test.sh`)

- **Minimal Tests** - Basic functionality checks via public endpoints
- **Gateway Health** - Verifies Gateway responds
- **Frontend Access** - Verifies Frontend is accessible (if public)

## Build Optimization

### Path-Based Filtering

- Pipeline triggers only on changes to relevant paths
- Prevents unnecessary builds when only documentation changes

### Incremental Builds (Future)

- **Current**: Builds all services on main branch merge
- **Future**: Build only changed services based on path filters
- **Note**: Avoids relying solely on `git diff` unless full git history is guaranteed

## Deployment Scripts

All deployment scripts are in `infra/deploy/` and are:

- **Executable Locally** - Can be run manually for testing
- **Deterministic** - No interactive prompts, automation-friendly
- **Idempotent** - Safe to run multiple times
- **Environment-Aware** - Use environment variables for configuration

### Script Responsibilities

- **`build_push.sh`** - Builds Docker images, tags with commit SHA, pushes to ACR
- **`deploy-staging.sh`** - Updates staging Container Apps, waits for readiness
- **`deploy-prod.sh`** - Implements blue/green deployment with traffic splitting
- **`rollback_aca.sh`** - Rolls back to previous revision
- **`healthchecks.sh`** - Runs health checks via public endpoints
- **`smoke_test.sh`** - Runs minimal smoke tests

## Monitoring and Observability

### Deployment Status

- Azure DevOps pipeline logs
- Container App revision status
- Health check results

### Post-Deployment

- Monitor application logs
- Check metrics and alerts
- Verify user-facing functionality

## Troubleshooting

### Common Issues

1. **Build Failures**
   - Check ACR permissions
   - Verify Dockerfile paths
   - Check image naming

2. **Deployment Failures**
   - Verify Container App names
   - Check resource group access
   - Verify image tags exist in ACR

3. **Health Check Failures**
   - Check ingress configuration
   - Verify health endpoints
   - Check network connectivity

## Future Enhancements

- **Canary Deployments** - Gradual traffic shift (e.g., 10% → 50% → 100%)
- **Automated Rollback** - Auto-rollback on health check failures
- **Parallel Deployments** - Deploy services in parallel where safe
- **Advanced Testing** - Integration tests in staging before production
- **Performance Testing** - Load tests before production deployment

## Related Documentation

- [Pipeline README](../../infra/pipelines/README.md) - Detailed pipeline documentation
- [Architecture Documentation](../SAD.md) - System architecture
- [Module Network](../core-boundary/module-network.md) - Service dependencies
