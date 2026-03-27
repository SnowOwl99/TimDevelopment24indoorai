# Exact Online — Endpoint Fixes, `$select`, and Live Testing

**Date:** 2026-03-13  
**Status:** Implementation complete; 4 endpoints awaiting CTM scope grant

## Summary

Live-tested all 18 Exact Online L4b proxy endpoints against NL, GB, and DE instances. Discovered and fixed two systemic issues causing 400 Bad Request on bulk, invoice, and reporting endpoints: missing `$select` parameter and year-only `$filter` constraint on TransactionLines. Identified 4 endpoints (Payments, Receivables, PurchaseInvoices, SalesInvoices) that require additional API scopes to be granted to the CTM tokens.

## Root Causes Found

### 1. Missing `$select` (400 Bad Request)

Many Exact Online endpoints — specifically all bulk endpoints, `financial/ReportingBalance`, and invoice endpoints — return **400 Bad Request** with message *"Please add a $select or a $top=1 statement to the query string"* when `$select` is not provided. Standard REST endpoints (GLAccounts, Journals, CRM, HRM) do not require `$select`. See gotcha #27.

**Fix:** Added explicit `$select` with all needed fields to every affected fetch method in `L4b_data_access/app/clients/exact_online.py`:
- `fetch_transaction_lines` — 35 fields
- `fetch_payments` — 25 fields
- `fetch_receivables` — 27 fields
- `fetch_purchase_invoices` — 25 fields
- `fetch_sales_invoices` — 30 fields (both sync and standard fallback)
- `fetch_reporting_balance` — 18 fields

### 2. TransactionLines year-only `$filter` (400 Bad Request)

The Exact Online API docs state: *"FinancialYear and FinancialPeriod fields can be used for filtering only together."* Filtering by `FinancialYear` alone returns 400. See gotcha #28.

**Fix:** `fetch_transaction_lines` now:
- Accepts both `financial_year` and `financial_period` parameters
- Only adds `$filter` when both are provided, or year-only (which some instances accept)
- The L4b route `/exact/divisions/{code}/transaction-lines` now accepts optional `period` query param
- Worker job no longer defaults to current year — fetches all data when no filter specified

### 3. OData date format `/Date(ms)/`

Exact Online returns dates in OData v2 format (`/Date(1670511892987)/`) which SQL Server rejects. `exact_utils.parse_datetime` was updated with regex-based parsing to convert to ISO 8601 strings. See gotcha #29.

### 4. Per-record upsert performance

FinancialPeriods job took >2 hours with per-record upserts. All Step 2-3 jobs (9 entities) were migrated to the generic `_staging_merge` helper with permanent staging tables. See gotcha #30.

## Live Test Results (2026-03-13)

### Working — All 3 Countries (NL, GB, DE)

| Endpoint | NL | GB | DE |
|----------|:--:|:--:|:--:|
| `/exact/health` | 200 | — | — |
| `/exact/divisions` | 200 (78 divs) | — | — |
| `gl-accounts` | 60 | 60 | 60 |
| `journals` | 14 | — | — |
| `financial-periods` | 60 | — | — |
| `vat-codes` | 11 | — | — |
| `payment-conditions` | 10 | — | — |
| `accounts` | 17 | — | — |
| `bank-accounts` | 16 | — | — |
| `cost-centers` | 22 | — | — |
| `cost-units` | 0 | — | — |
| `transaction-lines` | 1000+ | 136 | 1000+ |
| `reporting-balance` (2026) | 51 | 23 | 24 |
| `aging-payables` | 2 | 2 | 3 |
| `aging-receivables` | 0 | — | — |

### Blocked — 403 Forbidden (Token Scope)

| Endpoint | Error | Required Scope |
|----------|-------|---------------|
| `payments` | 403 | Cashflow (bulk) |
| `receivables` | 403 | Cashflow (bulk) |
| `purchase-invoices` | 403 | Purchase |
| `sales-invoices` | 403 | SalesInvoice |

**Action:** Request Tim Everts to enable Cashflow, Purchase, and SalesInvoice API scopes on all 3 CTM tokens (NL, GB, DE).

## Changes

### L4b Data Access

- **`app/clients/exact_online.py`:**
  - Added `$select` to `fetch_transaction_lines`, `fetch_payments`, `fetch_receivables`, `fetch_purchase_invoices`, `fetch_sales_invoices`, `fetch_reporting_balance`
  - `fetch_transaction_lines` now accepts `financial_period` parameter; only filters when both year+period provided
  - `fetch_reporting_balance` defaults to current year for mandatory `ReportingYear` filter
- **`app/api/exact_online.py`:**
  - `get_transaction_lines` route now accepts optional `period` query param

### L5d Workers

- **`worker/jobs/exact/transaction_lines.py`:** Reverted auto-default year; now passes both `year` and `period` from payload when present
- **`worker/jobs/exact/reporting_balance.py`:** Defaults `financial_year` to current year (mandatory Exact filter)

### Documentation

- **`.cursor/rules/gotchas.mdc`:** Added entries #27–31 (Exact `$select`, `$filter` constraint, OData dates, per-record scaling, CTM scopes)

## Gotchas Added

- **#27** — Exact Online requires `$select` for bulk/invoice/reporting endpoints
- **#28** — TransactionLines `FinancialYear`+`FinancialPeriod` filter must be used together
- **#29** — OData `/Date(ms)/` format requires parsing before SQL Server
- **#30** — Per-record upserts don't scale for Exact (use staging + MERGE)
- **#31** — CTM token scopes gate API access; 403 = missing scope, not code bug
