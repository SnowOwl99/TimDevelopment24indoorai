---
name: CI/CD Pipeline Setup
overview: Fix the existing CI/CD scaffold to match the real Azure infrastructure, then implement a working end-to-end pipeline with support for both GitHub Actions and Azure DevOps Pipelines as platform options.
todos:
  - id: fix-shared-vars
    content: Fix shared.yml, prod.yml, staging.yml variable files to match real Azure infrastructure (ACR name, RG, container app names)
    status: pending
  - id: fix-build-push
    content: "Rewrite build_push.sh: add --platform linux/amd64, fix build contexts, handle L2 --build-arg, fix ACR name, fix path casing, add L6"
    status: pending
  - id: fix-deploy-scripts
    content: "Fix deploy-prod.sh, deploy-staging.sh, rollback_aca.sh, healthchecks.sh, smoke_test.sh: align container app names and resource groups with reality"
    status: pending
  - id: fix-ci-scripts
    content: "Fix lint-all.sh and test-all.sh: remove || true, add L2 lint/typecheck, fix L5 directory names"
    status: pending
  - id: fix-ado-templates
    content: Fix ADO pipeline templates (ci.yml, build-push.yml, deploy-aca.yml, healthchecks.yml) to use corrected variables and naming
    status: pending
  - id: create-gh-actions
    content: Create .github/workflows/ with ci.yml, build-push.yml, deploy-staging.yml, deploy-prod.yml
    status: pending
  - id: docs-and-devlog
    content: Update infra/pipelines/README.md, create build.env.example, update versioning.md, write devlog
    status: pending
isProject: false
---

# CI/CD Pipeline — End-to-End Plan

## Current State Assessment

### Real Azure Infrastructure (discovered via `az` CLI)

- **Resource Group**: `RG_24indoor_AI` (single environment)
- **ACR**: `acr24indoorai.azurecr.io`
- **Container Apps** (names as deployed):


| ACA Name            | Image               | Ingress  |
| ------------------- | ------------------- | -------- |
| `l2-frontend`       | `l2-frontend`       | Public   |
| `l3-gateway`        | `l3-gateway`        | Public   |
| `l4a-app-services`  | `l4a-app-services`  | Internal |
| `l4b-data-access`   | `l4b-data-access`   | Internal |
| `l5d-workers`       | `l5d-workers`       | None     |
| `l5e-scheduler`     | `l5e-scheduler`     | None     |
| `l6-aggregator-api` | `l6-aggregator-api` | None     |


- **No staging environment** exists yet — only one resource group / ACA environment

### Bugs in Existing Scaffold

The existing templates in `infra/pipelines/` and `infra/deploy/` have multiple mismatches with reality:

1. **ACR name**: `shared.yml` says `acr24indoor`, real is `acr24indoorai`
2. **Resource groups**: Templates assume `rg-24indoor-ai-prod` / `rg-24indoor-ai-staging`, real is `RG_24indoor_AI`
3. **Container app names**: Templates assume `ca-frontend-prod`, real is `l2-frontend`
4. `**build_push.sh`**: Missing `--platform linux/amd64`, no L2 `--build-arg` handling, wrong build context (uses project root but Dockerfiles expect service dir), path casing wrong (`L5d_Workers` vs `L5d_workers`)
5. `**healthchecks.yml`**: Uses `l2-frontend-{env}` / `l3-gateway-{env}` naming — different from both the real names AND the variable templates
6. `**smoke_test.sh`**: Typo on line 45 (`-name` instead of `--name`)
7. `**lint-all.sh` / `test-all.sh**`: Use `|| true` which swallows failures — useless for CI gates
8. **L5d path**: Scripts reference `L5_runtime/L5d_Workers/Dockerfile` but real path is `L5_runtime/L5d_workers/Dockerfile`

### Pipeline Flow (Target)

```mermaid
flowchart LR
    subgraph trigger [Triggers]
        PR[Pull Request]
        Merge[Merge to main]
        Manual[Manual Dispatch]
    end

    subgraph ci [CI Stage]
        Lint[Lint all layers]
        TypeCheck[TypeCheck L2/L3]
        Test[Unit tests]
    end

    subgraph build [Build Stage]
        Detect[Detect changed layers]
        BuildImg["Build linux/amd64 images"]
        PushACR[Push to ACR]
        TagSemver["Tag: semver + SHA"]
    end

    subgraph deploy_stg [Deploy Staging]
        UpdateStg[Update ACA revisions]
        HealthStg[Health checks]
        SmokeStg[Smoke tests]
    end

    subgraph deploy_prod [Deploy Production]
        Approval[Manual approval gate]
        BlueGreen[Blue/green revision swap]
        HealthProd[Health checks]
        SmokeProd[Smoke tests]
    end

    PR --> ci
    Merge --> ci --> build --> deploy_stg
    deploy_stg --> deploy_prod
    Manual --> deploy_prod
```



---

## Phase 1: Fix Shared Foundation (platform-agnostic)

These changes fix the shell scripts and variable files that BOTH pipeline platforms will use. All work happens in existing files.

### 1.1 Fix `infra/pipelines/variables/shared.yml`

- `ACR_NAME`: `acr24indoor` → `acr24indoorai`

### 1.2 Fix `infra/pipelines/variables/prod.yml`

Update to match real ACA names:

```yaml
variables:
  ENV: "prod"
  RESOURCE_GROUP: "RG_24indoor_AI"
  ACA_ENV: "orangeflower-4a7bdffa"
  CA_FRONTEND: "l2-frontend"
  CA_GATEWAY: "l3-gateway"
  CA_APP: "l4a-app-services"
  CA_DATA: "l4b-data-access"
  CA_WORKERS: "l5d-workers"
  CA_SCHEDULER: "l5e-scheduler"
  CA_AGGREGATOR: "l6-aggregator-api"
```

### 1.3 Create/update `infra/pipelines/variables/staging.yml`

Staging does not exist yet. Two options:

- **(A)** Keep as placeholder with `rg-24indoor-ai-staging` naming for future provisioning
- **(B)** Point it at the same `RG_24indoor_AI` but use different revision labels

Recommendation: keep as placeholder (A) — staging infra can be provisioned via Terraform later.

### 1.4 Rewrite `infra/deploy/build_push.sh`

Critical fixes:

- Add `--platform linux/amd64` to ALL docker build commands
- Fix build context: each service builds from its own directory, not project root
- Handle L2 `--build-arg` for `NEXT_PUBLIC_`* values (read from environment variables or a `build.env` file)
- Fix ACR name: `acr24indoorai`
- Fix path casing: `L5d_workers` not `L5d_Workers`
- Support SemVer tag alongside SHA tag (pass `SEMVER_TAG` env var)
- Add `L6_aggregator_api` to the service list

Key structure:

```bash
build_and_push() {
  local service_name=$1
  local context_dir=$2
  local extra_args=${3:-""}

  docker build --platform linux/amd64 \
    -t "$ACR_FQDN/$service_name:$IMAGE_TAG" \
    -t "$ACR_FQDN/$service_name:$SEMVER_TAG" \
    $extra_args \
    "$context_dir"

  docker push "$ACR_FQDN/$service_name:$IMAGE_TAG"
  docker push "$ACR_FQDN/$service_name:$SEMVER_TAG"
}

# L2 gets special treatment
L2_BUILD_ARGS="--build-arg NEXT_PUBLIC_GATEWAY_URL=$NEXT_PUBLIC_GATEWAY_URL ..."
build_and_push "l2-frontend" "$PROJECT_ROOT/L2_frontend" "$L2_BUILD_ARGS"
```

### 1.5 Fix `infra/deploy/deploy-prod.sh` and `deploy-staging.sh`

- Replace `ca-*-prod` / `ca-*-staging` names with the actual names (`l2-frontend`, `l3-gateway`, etc.)
- Replace hardcoded resource group names with `$RESOURCE_GROUP`

### 1.6 Fix `infra/deploy/healthchecks.sh`

- Align container app names with reality
- Use parameterized names, not the `ca-*-$ENVIRONMENT` pattern

### 1.7 Fix `infra/deploy/smoke_test.sh`

- Fix `--name` typo on line 45
- Align container app names

### 1.8 Fix `infra/deploy/rollback_aca.sh`

- Same naming fixes

### 1.9 Fix `infra/scripts/lint-all.sh` and `test-all.sh`

- Remove `|| true` — failures must break CI
- Add L2 frontend: `npm run lint` and `npm run build` (type checking)
- Fix L5 component directory names

### 1.10 Fix `infra/pipelines/templates/healthchecks.yml`

- Align naming with real container apps

---

## Phase 2A: GitHub Actions Implementation

Create `.github/workflows/` with the following workflows.

### `ci.yml` — PR Checks

```yaml
on:
  pull_request:
    paths: [L2_frontend/**, L3_gateway/**, L4_services/**, L5_runtime/**, L6_aggregator_api/**]

jobs:
  lint-and-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: bash infra/scripts/lint-all.sh
      - run: bash infra/scripts/test-all.sh
```

### `build-push.yml` — Build + Push on Merge to Main

```yaml
on:
  push:
    branches: [main]
    paths: [L2_frontend/**, L3_gateway/**, L4_services/**, L5_runtime/**, L6_aggregator_api/**]

permissions:
  id-token: write   # OIDC
  contents: read

jobs:
  detect-changes:
    # Matrix output: which layers changed
  build-push:
    needs: detect-changes
    strategy:
      matrix: ${{ fromJson(needs.detect-changes.outputs.matrix) }}
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: azure/login@v2          # OIDC federated credential
      - run: az acr login --name acr24indoorai
      - run: bash infra/deploy/build_push.sh
        env:
          IMAGE_TAG: ${{ github.sha }}
          SEMVER_TAG: ${{ vars.NEXT_RELEASE_TAG }}
          NEXT_PUBLIC_GATEWAY_URL: ${{ secrets.NEXT_PUBLIC_GATEWAY_URL }}
          # ... other L2 build args from secrets
```

### `deploy-staging.yml` — Auto-deploy to Staging

```yaml
on:
  workflow_run:
    workflows: ["Build & Push"]
    types: [completed]

jobs:
  deploy:
    if: ${{ github.event.workflow_run.conclusion == 'success' }}
    environment: staging
    runs-on: ubuntu-latest
    steps:
      - uses: azure/login@v2
      - run: bash infra/deploy/deploy-staging.sh
      - run: bash infra/deploy/healthchecks.sh staging
      - run: bash infra/deploy/smoke_test.sh staging
```

### `deploy-prod.yml` — Manual Production Deploy

```yaml
on:
  workflow_dispatch:
    inputs:
      image_tag:
        description: "Image tag to deploy (e.g. v1.1.0)"
        required: true

jobs:
  deploy:
    environment: production   # GitHub environment with required reviewers
    runs-on: ubuntu-latest
    steps:
      - uses: azure/login@v2
      - run: bash infra/deploy/deploy-prod.sh
        env:
          IMAGE_TAG: ${{ github.event.inputs.image_tag }}
      - run: bash infra/deploy/healthchecks.sh prod
      - run: bash infra/deploy/smoke_test.sh prod
```

### GitHub Setup Requirements


| Item                      | Where                          | What                                                                                                                                                                                        |
| ------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OIDC Federated Credential | Entra ID App Registration      | Create federated credential for `repo:24Indoor/24Indoor-APP-V2.0:ref:refs/heads/main`                                                                                                       |
| Repository Secrets        | GitHub Settings > Secrets      | `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`                                                                                                                               |
| Repository Secrets        | GitHub Settings > Secrets      | `NEXT_PUBLIC_GATEWAY_URL`, `NEXT_PUBLIC_ENTRA_TENANT_ID`, `NEXT_PUBLIC_ENTRA_CLIENT_ID`, `NEXT_PUBLIC_REDIRECT_URI`, `NEXT_PUBLIC_AG_CHARTS_LICENSE_KEY`, `NEXT_PUBLIC_AG_GRID_LICENSE_KEY` |
| Environments              | GitHub Settings > Environments | Create `staging` and `production` with required reviewers on `production`                                                                                                                   |


---

## Phase 2B: Azure DevOps Pipelines Implementation

Update the existing `azure-pipelines.yml` and templates.

### Fix `azure-pipelines.yml`

- Update to use corrected templates and variables

### Fix `infra/pipelines/templates/build-push.yml`

- Pass environment variables for L2 build args (from ADO variable groups or Key Vault)
- Add `SEMVER_TAG` and `IMAGE_TAG` as parameters

### Fix `infra/pipelines/templates/ci.yml`

- Remove `|| true` from lint/test calls
- Add L2 lint/typecheck step

### Fix `infra/pipelines/templates/deploy-aca.yml`

- Pass correct resource group and container app names

### ADO Setup Requirements


| Item               | Where                        | What                                                                 |
| ------------------ | ---------------------------- | -------------------------------------------------------------------- |
| Service Connection | ADO Project Settings         | ARM service connection to Azure subscription                         |
| Variable Group     | ADO Pipelines > Library      | `cicd-shared` with ACR name, subscription ID                         |
| Variable Group     | ADO Pipelines > Library      | `cicd-l2-build-args` with `NEXT_PUBLIC_*` values (secret)            |
| Environments       | ADO Pipelines > Environments | Create `staging` and `prod`, add approval check on `prod`            |
| Pipeline           | ADO Pipelines                | Create pipeline pointing to `azure-pipelines.yml` on the GitHub repo |


---

## Phase 3: Documentation and Versioning Update

### 3.1 Update `infra/pipelines/README.md`

- Document both platform options
- Update naming to match real infrastructure
- Add "choosing between GH Actions and ADO" section

### 3.2 Create `infra/deploy/build.env.example`

- Template file showing which env vars the build script expects
- Gitignored `build.env` for local use

### 3.3 Update `versioning.md`

- Add note about CI/CD tagging strategy (SemVer + SHA)
- Document that `build_push.sh` is the canonical build entry point

### 3.4 Create devlog

- `docs/devlogs/2026-03-12-cicd-pipeline-setup.md`

---

## Decision Matrix: GitHub Actions vs Azure DevOps


| Criterion        | GitHub Actions               | Azure DevOps                                                      |
| ---------------- | ---------------------------- | ----------------------------------------------------------------- |
| Repo location    | Native (repo is on GitHub)   | External (needs service connection to GitHub)                     |
| Setup effort     | Lower (OIDC + secrets)       | Higher (service connection + variable groups + pipeline creation) |
| PR integration   | Native status checks         | Requires GitHub App or webhook                                    |
| Approval gates   | Environment protection rules | Environment approvals (more mature)                               |
| Free tier        | 2,000 min/month (private)    | 1,800 min/month (free)                                            |
| Secrets          | GitHub Secrets (simple)      | Variable Groups + Key Vault integration (richer)                  |
| Matrix builds    | Built-in                     | Possible but verbose                                              |
| Existing work    | None (start fresh)           | Skeleton exists (needs fixes)                                     |
| Team familiarity | TBD                          | TBD                                                               |


