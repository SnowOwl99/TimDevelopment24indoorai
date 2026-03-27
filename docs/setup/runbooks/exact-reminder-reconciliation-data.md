# Exact reminder reconciliation – data sources

Reminder–Exact reconciliation uses **TransactionLines only** (PurchaseInvoices is not used). Required data:

## How “Received” vs “Paid” is determined

**Exact API (official):** From [Exact REST API – TransactionLines](https://start.exactonline.nl/docs/HlpRestAPIResourcesDetails.aspx?name=FinancialTransactionTransactionLines):

- **Status** (Edm.Int16): **20 = Open, 50 = Processed.** So Status 50 means the line/entry is processed (we use this for “paid”).
- **Type** (transaction type): 10=Opening balance, 20=Sales entry, 21=Sales credit note, **30=Purchase entry**, 31=Purchase credit note, **40=Cash flow**, 50=VAT return, 70–76=Asset, etc. So **Type** is the kind of transaction (purchase, cash flow, etc.), not payment status.
- **AmountDC**: Amount in the company’s default currency; sign indicates debit (positive) vs credit (negative).
- **EntryID**: All lines that belong to one financial entry share the same EntryID.

**Our logic:** For a given invoice number (ref), when it’s paid in Exact there is typically **one debit line** (positive AmountDC) and **one credit line** (negative AmountDC) that **add together to 0**. Not every invoice has been paid, so not every ref will have this.

- **Paid:** For that ref we have matching TransactionLines whose **sum of AmountDC is (approximately) zero** (debit + credit = 0), or at least one line has **Status = 50** (Processed).
- **Received:** At least one matching line exists for that ref, but the lines do not net to zero and none has Status 50 (invoice in Exact, not yet paid).

### Exact UI vs TransactionLines fields

In the **Exact Online UI** (creditor ledger / subadministratie), columns map as follows:

| Exact UI column | Meaning | Our TransactionLines field | Use |
|----------------|--------|----------------------------|-----|
| **Uw ref.** (Your ref) | Creditor's invoice number | **YourRef** | **Primary match** for reminder invoice number |
| **Onze ref.** (Our ref) | Exact's internal reference | EntryNumber / PaymentReference | We also match on these |
| **Bkst.nr.** | Document/entry number | EntryNumber | Match fallback |
| **Debet** / **Credit** | Amounts | **AmountDC** (sign = debit/credit) | Debit + credit net to 0 = paid |
| **Grootboekrekening** | GL account | AccountCode / AccountName | Filter by creditor (e.g. 1600 = Crediteuren) |

Example: for a creditor like "Interfastfood Services" you see lines with **Uw ref.** 510978, 511649, 513702, 521388, 588074 (invoice numbers). Credit lines (invoice received) and debit lines (payment) share the same **Uw ref.** and net to zero when paid. We match our reminder invoice number to **YourRef** (= Uw ref.) so we can find those lines and compute received/paid.

### TransactionLines table (from Exact API)

We sync from Exact’s `FinancialTransaction/TransactionLines`. Key fields we use:

| Field | Exact API | Our use |
|-------|-----------|--------|
| **Status** | 20 = Open, 50 = Processed | 50 ⇒ “paid”; else “received” |
| **Type** | Transaction type (30=Purchase, 40=Cash flow, …) | Informational |
| **AmountDC** | Amount in default currency (sign = debit/credit) | Debit+credit pair ⇒ “paid” |
| **YourRef** | Uw ref. in Exact UI = creditor invoice number | **Only field used** to match reminder invoice number |
| **PaymentReference**, **EntryNumber** | Onze ref. / Bkst.nr. (Exact's refs) | Not used for matching |
| **Account**, **AccountCode**, **AccountName** | Supplier account | Filter by creditor |
| **GLAccountCode** | Ledger (e.g. 1600 = Crediteuren subadministratie) | Filter to **1600** only for reminder reconciliation |

1. **`exact.TransactionLines`**  
   Used to determine whether an invoice (by reference) is present in Exact and its status (e.g. open vs processed).  
   Matching is done **only on YourRef** (Uw ref. = creditor invoice number). PaymentReference and EntryNumber are not used for matching.  
   Rows are filtered by `DivisionCode`, by **GLAccountCode = 1600** (creditors subadministration), and optionally by supplier (`Account` GUID or `AccountCode`).  
   Status 50 = Processed (paid); otherwise treated as received.

2. **`exact.Accounts`**  
   Used to resolve the reminder creditor to an Exact supplier (by `Name` or `Code`) per division, so we can restrict TransactionLines to that supplier.

3. **Division**  
   The Exact division (e.g. `DivisionCode` **69147**) is **linked through venue management**:  
   `um.VenueMappings` with `SourceSystem = 'exact'` maps the reminder’s intended entity (venue) to the Exact division.  
   So: **Reminder → IntendedEntityId → VenueMappings (exact) → DivisionCode**.

## No financial year filter

Reconciliation does **not** filter by financial year: we read all synced TransactionLines for the division (and GL 1600, YourRef, supplier). The **TransactionLines sync job** should be run **without** `financial_year` in the payload so that all years (including the current year, e.g. 2026) are synced. If the job was run with a year filter in the past, re-run it with an empty payload `{}` so that Simply Lunch (and other) lines for the current year are present in `exact.TransactionLines` and can be matched.

## Exact API: what the docs say for TransactionLines fetch

Our sync uses the **bulk** endpoint; Exact also offers a **sync** endpoint. Both apply to the same data.

### Bulk endpoint (what we use)

- **URL:** `GET /api/v1/{division}/bulk/Financial/TransactionLines`
- **Docs:** [BulkFinancialTransactionLines](https://start.exactonline.nl/docs/HlpRestAPIResourcesDetails.aspx?name=BulkFinancialTransactionLines)
- **Page size:** 1000 records per response.
- **Filtering:** “This API allows to filter only on specific fields.” **FinancialYear and FinancialPeriod can be used for filtering only together** — filter by both or omit both. No other filter is required.
- **Non-scoped calls:** When **no** `$filter` is sent, the API does **not** state a default limit or time window; it is intended to return “all kinds of transactions” with pagination via `__next`. So in theory we get all transaction lines by following `__next` until it’s empty.
- **Confirmed:** Unscoped calls return at most one page (1000 rows) per division. Use **`{"full_sync_by_year_period": true}`** to fetch per (FinancialYear, FinancialPeriod) for the last 3 years and merge.

For full coverage, run with `{"full_sync_by_year_period": true}` or a single slice e.g. `{"financial_year": 2026, "financial_period": 3}` (year and period together, gotcha #28). If lines are still missing, possible causes: (1) **Pagination bug** — e.g. `__next` URL not followed correctly for this instance. (2) **Unstated API limit** — bulk endpoint might apply an undocumented default (e.g. by date or row count) when no filter is used. (3) **Order** — no default order is documented; if the API returns “newest first” and we stop early, we could miss older lines (we don’t stop early unless we hit 500 pages). To get a single year reliably, the job can be run with a payload like `{"financial_year": 2026, "financial_period": 1}` and repeated for each period (or for the whole year by calling once per period and merging), since **FinancialYear and FinancialPeriod must be used together** (gotcha #28).

### Sync endpoint (alternative)

- **URL:** `GET /api/v1/{division}/sync/Financial/TransactionLines`
- **Docs:** [SyncFinancialTransactionLines](https://start.exactonline.nl/docs/HlpRestAPIResourcesDetails.aspx?name=SyncFinancialTransactionLines)
- **What it does:** Incremental sync via **row versioning**. Each record has a numeric **Timestamp** that increases on any change. You may only pass **timestamp**. **First run (full pull):** Call with `$filter=timestamp gt 1` (or SyncTimestamp API) to get **all** lines for that division; store the **max Timestamp** from the response. **Later runs (delta):** Call with `$filter=timestamp gt {stored_max}` to get **only new or changed** records; update stored max. Same 1000/page; follow `__next` for the initial full pull, then small deltas. If a division is moved in Exact, timestamps reset — re-sync with `timestamp gt 1`. We currently use bulk; switching to sync would mean one full pull per division, store max timestamp per division, then periodic jobs with `timestamp gt {stored}` for deltas only.
- **Parameter:** Only **timestamp** is allowed. First time: use “timestamp &gt; 1” or the SyncTimestamp API; then pass the stored timestamp to get only new/changed records. No `$filter` by year.
- **Purpose:** “Keep the data between Exact Online and a 3rd party application the same” via row versioning; “more reliable than modified date” and “best performance when retrieving records.” If we ever switch to the sync API, we would do an initial full pull with `timestamp>1`, store the max timestamp, and then poll with that timestamp for deltas.

### Is 54k records for 78 divisions low?

Unscoped bulk fetch giving **54,376** records across **78 divisions** is ~**697 rows per division** on average. For divisions open multiple years, you'd often expect **thousands** of lines per division, so 54k total does look low. **Back-of-envelope:** 54,376 ÷ 1000 ≈ 54 full pages total across all divisions. If every division returned one full page we'd have 78×1000 = 78,000; we have less, so either (1) we get **one page per division** and ~54 divisions return 1000 rows (24 return 0 or few), or (2) the API **caps at 1000 per division** when no filter is used, or (3) we **stop or fail** after ~54 divisions. **Next check:** Log per division how many pages and rows were fetched (e.g. "division 153797: 3 pages, 2847 rows"). If we see "1 page, 1000 rows" for many divisions, the bulk endpoint may be capping at 1000 per division unscoped; then scope by **FinancialYear + FinancialPeriod** and run multiple passes (e.g. 2024–2026, period 1–12) and merge.

## Summary

| Source              | Role                                      |
|---------------------|-------------------------------------------|
| `exact.TransactionLines` | Invoice/reference + amount + status (only source; PurchaseInvoices not used) |
| `exact.Accounts`    | Creditor → supplier per division           |
| `um.VenueMappings`  | Entity → Exact division                   |

## Reconcile on open (same for SpendCloud and Exact)

Both are **auto-loaded when you open the Reminders page** (useQuery, 60s stale), and both have a **manual refresh** button:

- **SpendCloud:** `useQuery` runs `reconcileRemindersWithSpendcloud()` on page load; “Reconcile with SpendCloud” refetches.
- **Exact:** `useQuery` runs `reconcileRemindersWithExact(undefined, false)` on page load; “Reconcile with Exact” refetches. After Exact reconcile completes, the app refetches the reminder list so the grid shows updated Exact status.

An optional **L5d scheduled job** (`invoices.router.reconcile-exact`) can still run e.g. daily to refresh Exact status in the background; the UI does not depend on it.

See also: `docs/setup/scripts/explore-exact-data.sql` for exploring table contents and `docs/setup/scripts/lookup-exact-invoices.sql` for ad‑hoc invoice lookups.
