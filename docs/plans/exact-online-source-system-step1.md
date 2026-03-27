# Exact Online Source System — Step 1 (Implementation Summary)

Step 1 introduces Exact Online as a new source system: infrastructure (Chief Token Manager auth, L4b client, proxy and appdb routers), `exact.Divisions` sync job, job definitions, permissions, and venue management UI. Full implementation plan and bulletproofing are in the Cursor plan file.

## Steps 1–6 Delivered (schema, L4b, job defs, workers)

- **Schema:** `docs/setup/create-exact-schema.sql` — full schema for Steps 1–6: Divisions (+ staging), GLAccounts, Journals, FinancialPeriods, VATCodes, PaymentConditions, Accounts (+ staging), BankAccounts, CostCenters, CostUnits, TransactionLines (+ staging), Payments (+ staging), Receivables (+ staging), PurchaseInvoices (+ staging), SalesInvoices (+ staging), ReportingBalance (+ staging), AgingPayables, AgingReceivables.
- **L4b client:** Division-scoped fetch methods for all entities (Steps 2–6); `fetch_division_endpoint`, entity methods (e.g. `fetch_gl_accounts`, `fetch_accounts`, `fetch_transaction_lines` with optional year).
- **L4b proxy:** Routes `GET /exact/divisions/{division_code}/gl-accounts`, `journals`, `financial-periods`, `vat-codes`, `payment-conditions`, `accounts`, `bank-accounts`, `cost-centers`, `cost-units`, `transaction-lines` (?year=), `payments`, `receivables`, `purchase-invoices`, `sales-invoices`, `reporting-balance` (?year=), `aging-payables`, `aging-receivables`.
- **L5d:** All 18 job handlers registered. Step 1 (divisions) + Step 2 (5 jobs) + Step 3 (accounts, bank_accounts, cost_centers, cost_units) implemented with per-division fetch and upsert. Step 4–6 jobs (transaction_lines, payments, receivables, purchase_invoices, sales_invoices, reporting_balance, aging_payables, aging_receivables) are stubbed (raise NotImplementedError) — implement staging MERGE or snapshot DELETE+INSERT as per plan.
- **SQL:** `create-exact-job-definitions.sql` — all 18 job definitions and schedules (cron). `create-exact-permissions.sql` — `exact.read`.
- **L4a/L3/L2:** Unchanged (Step 1: GET /invoices/exact/divisions, venue dropdown).

## Full Data Entity Inventory (All Steps)

Roadmap of Exact Online data to sync in future steps:

| Step | Table | Source API | Volume | Staging | Job Name |
|------|--------|------------|--------|---------|----------|
| 1 | exact.Divisions | system/AllDivisions | ~80+ | Yes | exact.sync.divisions |
| 2 | exact.GLAccounts | financial/GLAccounts | ~5–10K | No | exact.sync.gl_accounts |
| 2 | exact.Journals | financial/Journals | ~500–1K | No | exact.sync.journals |
| 2 | exact.FinancialPeriods | financial/FinancialPeriods | ~200–500 | No | exact.sync.financial_periods |
| 2 | exact.VATCodes | vat/VATCodes | ~500–1K | No | exact.sync.vat_codes |
| 2 | exact.PaymentConditions | cashflow/PaymentConditions | ~200–500 | No | exact.sync.payment_conditions |
| 3 | exact.Accounts | crm/Accounts | ~20–100K | Yes | exact.sync.accounts |
| 3 | exact.BankAccounts | crm/BankAccounts | ~5–20K | No | exact.sync.bank_accounts |
| 3 | exact.CostCenters | hrm/Costcenters | ~500–2K | No | exact.sync.cost_centers |
| 3 | exact.CostUnits | hrm/Costunits | ~500–2K | No | exact.sync.cost_units |
| 4 | exact.TransactionLines | bulk/Financial/TransactionLines | 1M+ | Yes | exact.sync.transaction_lines |
| 4 | exact.Payments | bulk/Cashflow/Payments | ~50–500K | Yes | exact.sync.payments |
| 4 | exact.Receivables | bulk/Cashflow/Receivables | ~50–500K | Yes | exact.sync.receivables |
| 5 | exact.PurchaseInvoices | purchase/PurchaseInvoices | ~50–200K | Yes | exact.sync.purchase_invoices |
| 5 | exact.SalesInvoices | salesinvoice/SalesInvoices | varies | Yes | exact.sync.sales_invoices |
| 6 | exact.ReportingBalance | financial/ReportingBalance | ~10–100K | Yes | exact.sync.reporting_balance |
| 6 | exact.AgingPayables | read/financial/AgingPayablesList | ~1–10K | No* | exact.sync.aging_payables |
| 6 | exact.AgingReceivables | read/financial/AgingReceivablesList | ~1–10K | No* | exact.sync.aging_receivables |

\* Aging tables use snapshot replacement (DELETE + INSERT).

**Total: 18 tables, 8 staging tables (incl. Divisions), 18 sync jobs across 6 steps.**

## Key Conventions

- **Auth:** Chief Token Manager (EXACT_API_KEY, EXACT_CHIEF_TOKEN_ID) → short-lived Bearer token for Exact REST API.
- **Multi-division:** All endpoints use `{division}`; all tables (except Divisions) have `DivisionCode`.
- **SourceKey:** Divisions use `str(DivisionCode)`; other entities use Exact `ID` (Guid) stringified.
- **Standard columns:** `{Entity}Id`, `SourceId`, `SourceSystem`, `SourceKey`, `LastSyncedAt`, `CreatedAt`, `UpdatedAt`, unique on `(SourceSystem, SourceKey)`.

## Pipeline strategy (data cleaning, upsert, staging)

Same optimized pipeline as SpendCloud (ADR-0008):

- **Small tables** (e.g. Divisions ~80, GLAccounts ~5–10K, reference tables): per-record upsert via `upsert_record`; use `upsert_batch_size` (e.g. 5000) for batch commits. Do type cleaning and validation in `transform_record` (e.g. safe decimal/int, null handling).
- **Large tables** (Staging = Yes in the table above: TransactionLines 1M+, Payments, Receivables, PurchaseInvoices, SalesInvoices, ReportingBalance): use **staging + MERGE**:
  - Set `bulk_upsert_chunk_size` (e.g. 5000–10000).
  - Implement `upsert_bulk`: dedupe by `(SourceSystem, SourceKey)` per chunk; TRUNCATE staging; batched INSERT into staging (stay under SQL Server ~2100 params per statement); MERGE staging → target; return inserted/updated counts.
  - Use sub-batch size for INSERT (e.g. 60–80 rows per INSERT) to keep param count under limit.
  - Optional `finalize_bulk_upsert` for stale-record cleanup (e.g. delete rows not in this sync).
  - Data cleaning in `transform_record`: safe types, required fields, skip invalid rows (return `{}`).
