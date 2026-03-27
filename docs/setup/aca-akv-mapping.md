# ACA <-> AKV Secret Mapping (Current)

This document is the runtime source of truth for how Azure Container Apps map Key Vault secrets to environment variable names expected by code.

## Principle

- **AKV secret object name** can be arbitrary (your naming convention).
- **ACA env var name** must match what the application code reads.
- **ACA** resolves AKV values via **Managed Identity** at runtime/revision deploy.

---

## Current AKV secret names

- `L4a-SERVICE-BUS-CONNECTION-STRING`
- `L5d-SERVICE-BUS-CONNECTION-STRING`
- `L5e-SERVICE-BUS-CONNECTION-STRING`
- `INTERNAL-S2S-SECRET`
- `L3-SESSION-SECRET`
- `L4B-DATA-ACCESS-URL`
- `L5a-DATABASE-URL`
- `NEXT-PUBLIC-ENTRA-CLIENT-ID`
- `NEXT-PUBLIC-ENTRA-TENANT-ID`
- `NEXT-PUBLIC-GATEWAY-URL`
- `NEXT-PUBLIC-REDIRECT-URI`
- `NOSTRADAMUS-API-TOKEN`
- `NOSTRADAMUS-SUBDOMAIN`
- `REDIS-URL`

---

## Service mapping

## L3 Gateway (`aca-l3-gateway`)

| ACA env var (code expects) | AKV secret name |
|---|---|
| `SESSION_SECRET` | `L3-SESSION-SECRET` |
| `INTERNAL_S2S_SECRET` | `INTERNAL-S2S-SECRET` |
| `L4B_DATA_ACCESS_URL` | `L4B-DATA-ACCESS-URL` |

Plain ACA env (non-secret): `PORT`, `NODE_ENV`, `SESSION_MAX_AGE`, `L4A_APP_SERVICES_URL`, `L4C_AUDIT_VIEWER_URL`, `SERVICE_ID`, `ALLOWED_ORIGINS`.

## L4a App Services (`aca-l4a-app-services`)

| ACA env var (code expects) | AKV secret name |
|---|---|
| `L5a_DATABASE_URL` | `L5a-DATABASE-URL` |
| `SERVICE_BUS_CONNECTION_STRING` | `L4a-SERVICE-BUS-CONNECTION-STRING` |
| `INTERNAL_S2S_SECRET` | `INTERNAL-S2S-SECRET` |
| `L4B_DATA_ACCESS_URL` | `L4B-DATA-ACCESS-URL` |
| `REDIS_URL` | `REDIS-URL` |

Plain ACA env (non-secret): `ALLOWED_INTERNAL_SERVICES`, app flags/log level.

## L4b Data Access (`aca-l4b-data-access`)

| ACA env var (code expects) | AKV secret name |
|---|---|
| `INTERNAL_S2S_SECRET` | `INTERNAL-S2S-SECRET` |
| `NOSTRADAMUS_API_TOKEN` | `NOSTRADAMUS-API-TOKEN` |
| `NOSTRADAMUS_SUBDOMAIN` | `NOSTRADAMUS-SUBDOMAIN` |
| `APP_DATABASE_URL` | `L5a-DATABASE-URL` |
| `REDIS_URL` | `REDIS-URL` |

Plain ACA env (non-secret): `ALLOWED_INTERNAL_SERVICES`.

## L5d Workers (`aca-l5d-workers`)

| ACA env var (code expects) | AKV secret name |
|---|---|
| `DATABASE_URL` | `L5a-DATABASE-URL` |
| `SERVICE_BUS_CONNECTION_STRING` | `L5d-SERVICE-BUS-CONNECTION-STRING` |
| `INTERNAL_S2S_SECRET` | `INTERNAL-S2S-SECRET` |
| `L4B_DATA_ACCESS_URL` | `L4B-DATA-ACCESS-URL` |
| `REDIS_URL` | `REDIS-URL` |

Plain ACA env (non-secret): `DEFAULT_QUEUE_NAME`, `MAX_CONCURRENT_JOBS`, `MESSAGE_RECEIVE_TIMEOUT`, `MAX_MESSAGE_LOCK_DURATION`, `LOG_LEVEL`, `WORKER_INSTANCE_ID`.

## L5e Scheduler (`aca-l5e-scheduler`)

| ACA env var (code expects) | AKV secret name |
|---|---|
| `DATABASE_URL` | `L5a-DATABASE-URL` |
| `SERVICE_BUS_CONNECTION_STRING` | `L5e-SERVICE-BUS-CONNECTION-STRING` |

Plain ACA env (non-secret): `SCHEDULER_POLL_INTERVAL_SECONDS`, `SCHEDULER_MAX_BATCH_SIZE`, `SCHEDULER_ENABLED`, `DEFAULT_QUEUE_NAME`, `LOG_LEVEL`.

## L2 Frontend (`aca-l2-frontend`)

These values are public in browser bundles (`NEXT_PUBLIC_*`), but can still be sourced from AKV for deployment consistency.

| ACA env var (code expects) | AKV secret name |
|---|---|
| `NEXT_PUBLIC_GATEWAY_URL` | `NEXT-PUBLIC-GATEWAY-URL` |
| `NEXT_PUBLIC_ENTRA_TENANT_ID` | `NEXT-PUBLIC-ENTRA-TENANT-ID` |
| `NEXT_PUBLIC_ENTRA_CLIENT_ID` | `NEXT-PUBLIC-ENTRA-CLIENT-ID` |
| `NEXT_PUBLIC_REDIRECT_URI` | `NEXT-PUBLIC-REDIRECT-URI` |

---

## Managed Identity & access

For each ACA app:

1. Assign MI (system or user-assigned).
2. Grant MI `Key Vault Secrets User` on the vault (least privilege preferred).
3. Add ACA secrets as Key Vault references.
4. Map each ACA env var to `secretref:<aca-secret-name>`.
5. Deploy new revision / restart app.

---

## Notes

- Keep code env var names unchanged unless you intentionally refactor aliases.
- AKV names use `-`; code env names use `_` by convention.
- `REDIS-URL` value must be a full Redis URL (typically `rediss://:<key>@<host>:6380`), not only the access key.
