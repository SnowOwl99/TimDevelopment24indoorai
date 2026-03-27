# SpendCloud BigQuery Integration

**Date:** 2026-03-12
**Status:** Implementation complete, pending deployment

## Summary

Integrated SpendCloud (bookkeeping system) data via Google BigQuery into the 24Indoor.AI platform.
This enables cross-referencing invoice reminders received by the Invoice Router with invoices already booked in the bookkeeping system — the first step towards "full circle" on reminders (future: Exact integration for payment status).

## Architecture

**Pattern:** Local DB sync (mirrors the Nostradamus/workforce pattern).
BigQuery is an *external API*, so all access goes through L4b per SAD routing policy.

```
Google BigQuery (SpendCloud)
    ↓  (L4b: /spend-cloud/* proxy endpoints)
L5d Workers (sync jobs, triggered by L5e)
    ↓  (staging + MERGE into App DB)
Azure SQL - spendcloud.* schema (L5a)
    ↑  (L4b: /appdb/spendcloud/* read endpoints)
L4a (business logic, reconciliation)
    ↑
L3 Gateway → L2 Frontend
```

## Changes

### SQL Schema (`docs/setup/create-spendcloud-schema.sql`)
- New `spendcloud` schema with 5 main tables:
  - `Administrations` (~80 rows) — venue/entity mapping
  - `InvoiceStatuses` (~15 rows) — status definitions
  - `Relations` (~7K rows) — creditor/vendor master data
  - `Invoices` (~53K rows) — invoice headers with `PaymentReference` as reconciliation key
  - `InvoiceLines` (~150K rows) — line item details
- 2 staging tables for bulk MERGE: `InvoicesStaging`, `InvoiceLinesStaging`
- All tables follow the `SourceSystem`/`SourceKey`/`LastSyncedAt` pattern

### L4b Data Access
- **Dependencies:** `google-cloud-bigquery`, `google-auth`, `db-dtypes`
- **Config:** 3 new env vars: `GOOGLE_SERVICE_ACCOUNT_JSON`, `GOOGLE_BQ_PROJECT_ID`, `GOOGLE_BQ_DATASET`
- **Client:** `app/clients/spend_cloud_bigquery.py` — singleton BigQuery client with fetch methods per table
- **Routers:**
  - `app/api/spend_cloud.py` — raw BQ proxy endpoints (S2S only, for L5d workers)
  - `app/api/appdb_spendcloud.py` — local DB read endpoints (invoices, administrations, relations, summary, payment-ref lookup)

### L5d Workers
- **Base:** `worker/jobs/spendcloud/base.py` — `SpendCloudSyncJobBase` extending workforce base
- **Jobs:**
  - `administrations.py` — per-record upsert
  - `invoice_statuses.py` — per-record upsert
  - `relations.py` — per-record upsert (~7K rows)
  - `invoices.py` — bulk staging + MERGE (~53K rows)
  - `invoice_lines.py` — bulk staging + MERGE (~150K rows)
- **Registration:** `worker/jobs/spendcloud/__init__.py` registers 5 job handlers

### L5e Scheduler (`docs/setup/create-spendcloud-job-definitions.sql`)
- 5 job definitions + schedules:
  - Reference data: daily at 02:00–02:10 UTC
  - Transactional data: every 6 hours (02:15/08:15/14:15/20:15 for invoices, +15min for lines)

### L4a App Services
- **L4b Client:** 5 new methods in `l4b_client.py` (invoices, payment-ref lookup, administrations, relations, summary)
- **Endpoints (invoices router):**
  - `POST /invoices/reminders/reconcile-spendcloud` — cross-references open reminders with SpendCloud invoices by payment reference
  - `GET /invoices/spendcloud/invoices` — pass-through to L4b
  - `GET /invoices/spendcloud/administrations` — pass-through to L4b
  - `GET /invoices/spendcloud/relations` — pass-through to L4b
  - `GET /invoices/spendcloud/summary` — pass-through to L4b

### L3 Gateway
- **L4a Client:** 6 new methods (reconcile, invoices, administrations, relations, summary)
- **Routes:** 5 new routes in `invoices.routes.ts` under `/api/invoices/spendcloud/*` + reconcile trigger

### Documentation
- `gotchas.mdc` — #24: BigQuery OAuth scope requirement
- `environment-config.mdc` — SpendCloud env vars
- `endpoint-usage-map.md` — 6 new endpoint entries
- `database-schema-reference.md` — full SpendCloud schema documentation

## Key Learnings

1. **BigQuery scope:** Must use `https://www.googleapis.com/auth/bigquery` (not `bigquery.readonly`). The readonly scope blocks job creation even when IAM roles are correct.
2. **Service account:** `spend-cloud-service-account@review-api-484012.iam.gserviceaccount.com` with `bigquery.dataViewer` + `bigquery.jobUser` roles.
3. **Dataset:** `review-api-484012.spend_cloud_24indoor` — all views prefixed `raw_XX_` or `info_XX_`.

## Deployment Checklist

- [ ] Run `create-spendcloud-schema.sql` on production App DB
- [ ] Run `create-spendcloud-job-definitions.sql` on production App DB
- [ ] Add `GOOGLE_SERVICE_ACCOUNT_JSON` to L4b ACA secret
- [ ] Rebuild L4b, L5d, L4a, L3 container images (v1.2.0)
- [ ] Trigger initial sync jobs manually to populate tables
- [ ] Verify reconciliation endpoint returns matches
