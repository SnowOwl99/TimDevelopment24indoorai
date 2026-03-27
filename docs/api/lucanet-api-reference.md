# LucaNet Source Database API Reference (Dimensions & Discovery)

> **Status**: Fact query endpoints have been **removed**. All financial reporting
> now uses the `/api/finance/*` endpoints — see `docs/architecture/data-scope-schema/finance-api-reference.md`.
>
> This document covers only the **dimension** and **discovery** endpoints that
> remain active for dropdown population and admin/debug tooling.
>
> **Permission**: `finance.lucanet.read` (run `docs/setup/create-lucanet-permissions.sql`).
> **Base URL**: All routes are under `/api/lucanet/*` via the L3 gateway.

## Architecture

```
Dimensions & discovery:
  L2 (Frontend) → L3 (Gateway) → L4b (Data Access, cached) → L6 → LucaNet DB

Financial reporting (v2 — separate doc):
  L2 (Frontend) → L3 (/api/finance/*) → L4a → L5a (pre-aggregated lucanet.* tables)
```

## Data Model (Star Schema)

LucaNet exports a star schema via the #4042 BI export tool. The central table is `Facts` (~9.4M rows, **heap — no indexes**). All queries aggregate at the DB level.

### Tables

| Table | Rows | Purpose | Cache TTL |
|-------|------|---------|-----------|
| **Facts** | 9,416,500 | Financial values (extracted by sync pipeline) | N/A (extraction only) |
| **AccountStructure** | 6,783 | Chart of accounts with 7-level hierarchy | 1 hour |
| **OrganisationStructure** | 566 | Legal entities with 6-level hierarchy | 1 hour |
| **Period** | 60 | Time dimension (YYYY-MM) | 1 hour |
| **DataLevel** | 41 | Actuals vs Budget/Plan levels | 1 hour |
| **AdjustmentLevel** | 26 | Consolidation adjustments | 1 hour |
| **TransactionTypeStructure** | 91 | Transaction types | 1 hour |
| **PartnerStructure** | 84 | Intercompany partners | 1 hour |
| **ExchangeRate** | 1,104 | Currency exchange rates | 1 hour |
| **Workspace** | 7 | Report categories (Balans, P&L, etc.) | 1 hour |
| **MetaInfo** | 1,119 | Export metadata | uncached |
| **Prefix** | 1 | Export configuration | N/A |

### Key Relationships

```
Facts.OrganisationElementID  → OrganisationStructure.OrganisationElementID
Facts.ReportElementID        → AccountStructure.ReportElementID
Facts.PeriodID               → Period.PeriodID
Facts.DataLevelID            → DataLevel.DataLevelID
Facts.AdjustmentLevelID      → AdjustmentLevel.AdjustmentLevelID
Facts.PartnerID              → PartnerStructure.PartnerID
Facts.TransactionTypeID      → TransactionTypeStructure.TransactionTypeID
AccountStructure.WorkspaceID → Workspace.WorkspaceID
```

### Venue Mapping

`OrganisationStructure.OrganisationElementID` maps to `um.VenueMappings` where:
- `SourceSystem = 'lucanet'`
- `SourceVenueId = OrganisationElementID` (as string)

Admin → Venue Management now includes "LucaNet (Financial Consolidation)" in the source system dropdown.

---

## Dimension Endpoints

These return small, fully-cacheable reference data (1-hour cache at L4b).

### GET `/api/lucanet/organisations`

Returns all LucaNet legal entities (566 records).

**Query Parameters:**
| Param | Type | Description |
|-------|------|-------------|
| `refresh` | boolean | Optional. Skip cache and fetch fresh data. |

**Response:**
```json
{
  "organisations": [
    {
      "OrganisationElementID": 2412830,
      "OrganisationElementName": "24 Indoor Holding B.V.",
      "AccountingOrConsolidationArea": "24 Indoor Holding B.V.",
      "SourceType": "AccountingArea",
      "ReportingEntityID": 2400340,
      "DefaultTransactionCurrency": "EUR",
      "OrganisationLevel1ID": "2412829",
      "OrganisationLevel1": "1. Legal Structure",
      "OrganisationLevel2ID": "2412830",
      "OrganisationLevel2": "24 Indoor Holding B.V.",
      "OrganisationLevel3ID": "",
      "OrganisationLevel3": ""
    }
  ],
  "total": 566
}
```

**Key fields for dropdowns:**
- `OrganisationElementID` — unique ID (use as `org_id`/`org_ids` in fact queries)
- `OrganisationElementName` — display name
- `SourceType` — "AccountingArea" or "ConsolidationArea"
- `DefaultTransactionCurrency` — usually "EUR"

### GET `/api/lucanet/accounts`

Returns chart of accounts (6,783 records). Includes a 7-level hierarchy.

**Query Parameters:**
| Param | Type | Description |
|-------|------|-------------|
| `workspace_id` | string | Filter by workspace (e.g. "Balans", "WV"). |
| `refresh` | boolean | Skip cache. |

**Response:**
```json
{
  "accounts": [
    {
      "WorkspaceID": "Balans",
      "ReportElementID": "12781",
      "AccountName": "Share Premium",
      "BalanceType": "Debit",
      "IsFormula": 0,
      "IsTotalLine": 0,
      "AccountLevel1ID": "1710", "AccountLevel1": "Balans",
      "AccountLevel2ID": "1712", "AccountLevel2": "PASSIVA",
      "AccountLevel3ID": "2413054", "AccountLevel3": "Capital Base",
      "AccountLevel4ID": "1713", "AccountLevel4": "Equity",
      "AccountLevel5ID": "12781", "AccountLevel5": "Share Premium (OID: 12781)"
    }
  ],
  "total": 6783
}
```

**Key fields:**
- `ReportElementID` — use as `account_ids` in fact queries
- `WorkspaceID` — one of: "Balans", "V&W", "2.1 Cost Control", "2.2 Revenue Control", "2.3 Finance KPI", "3.1 Personnel stats", "3.2 Personnel stats detail"
- `IsFormula`, `IsTotalLine` — filter these out for leaf-node accounts

### GET `/api/lucanet/periods`

Returns available time periods (60 records, 2022-01 through 2026-12).

**Response:**
```json
{
  "periods": [
    {
      "PeriodID": "2022-01",
      "Month": 1,
      "Year": 2022,
      "Quarter": 1,
      "Semester": 1,
      "MonthName": "Jan",
      "QuarterName": "Q1"
    }
  ],
  "total": 60
}
```

**Key field:** `PeriodID` (format `YYYY-MM`) — used as `period_from` / `period_to` in fact queries.

### GET `/api/lucanet/data-levels`

Returns available data levels (41 records). "Actuals" = real data; others are budgets/plans.

**Response:**
```json
{
  "data_levels": [
    {
      "DataLevelID": 1201,
      "DataLevelName": "Actuals",
      "DataLevelType": "ActualDataLevel",
      "PeriodFrom": "2017-12",
      "PeriodTo": "2026-12",
      "IsClosed": 0,
      "IsArchived": 0
    },
    {
      "DataLevelID": 2438970,
      "DataLevelName": "Budget 2023",
      "DataLevelType": "PlanningDataLevel",
      "PeriodFrom": "2023-01",
      "PeriodTo": "2023-12",
      "IsClosed": 0,
      "IsArchived": 0
    }
  ],
  "total": 41
}
```

**Important:** `DataLevelID = 1201` is **Actuals**. Budget IDs vary by year.

### GET `/api/lucanet/adjustment-levels`

Returns adjustment/consolidation levels (26 records).

**Response:**
```json
{
  "adjustment_levels": [
    {
      "AdjustmentLevelID": 2410875,
      "AdjustmentLevelName": "Rapportage",
      "AdjustmentLevelType": "AdjustmentLevelGroup",
      "AdjustmentLevelOrder": 18
    }
  ],
  "total": 26
}
```

**Common filter:** Use `AdjustmentLevelID = 2410875` ("Rapportage") for standard reporting.

### GET `/api/lucanet/workspaces`

Returns available workspaces (7 records).

**Response:**
```json
{
  "workspaces": [
    { "WorkspaceID": "Balans", "WorkspaceName": "Balans", "Type": "Financial ledger", "TransactionTypeCategoryID": 0 },
    { "WorkspaceID": "V&W", "WorkspaceName": "V&W", "Type": "Financial ledger", "TransactionTypeCategoryID": 0 },
    { "WorkspaceID": "2.1 Cost Control", "WorkspaceName": "2.1 Cost Control", "Type": "Statistical ledger", "TransactionTypeCategoryID": 0 }
  ],
  "total": 7
}
```

**Key workspaces (from live database):**
- `Balans` — Balance Sheet (General ledger)
- `WV` — Profit & Loss / Winst & Verlies (Subledger)
- `CF` — Cash Flow (Statistical ledger)
- `NB` — Statistical ledger
- `2.1 Cost Control` — Cost Control (Statistical ledger)
- `2.2 Revenue Control` — Revenue Control (Statistical ledger)
- `2.3 Finance KPI` — Finance KPIs (Statistical ledger)

### GET `/api/lucanet/transaction-types`

Returns transaction type structures (91 records).

### GET `/api/lucanet/partners`

Returns intercompany partner structures (84 records).

### GET `/api/lucanet/exchange-rates`

Returns currency exchange rates (1,104 records).

**Query Parameters:**
| Param | Type | Description |
|-------|------|-------------|
| `period_from` | string | Filter from period (YYYY-MM). |
| `period_to` | string | Filter to period (YYYY-MM). |
| `refresh` | boolean | Skip cache. |

### GET `/api/lucanet/last-export`

Returns metadata about the most recent LucaNet export.

**Response:**
```json
{
  "last_export": {
    "ExportID": 1,
    "ExportStart": "2023-06-14T12:48:03",
    "ExportEnd": "2023-06-14T12:48:39",
    "ExportDuration": "00:00:36",
    "ExportUser": "timeverts",
    "ExportLineQuantity": 218654,
    "LucaNetDatabaseName": "24indoor"
  }
}
```

---

## Financial Reporting (v2)

> **All financial reporting has moved to `/api/finance/*` endpoints.**
> See `docs/architecture/data-scope-schema/finance-api-reference.md` for the full reference.
>
> The v2 architecture queries pre-aggregated `lucanet.*` tables in L5a (Azure SQL),
> not the LucaNet source database. Use `financeApi` from `L2_frontend/src/lib/api/finance.ts`.

---

## Frontend API Client (Dimensions Only)

Dimension endpoints are accessible via `apiClient.lucanet.*` in `L2_frontend/src/lib/api/client.ts`:

```typescript
import { apiClient } from '@/lib/api/client';

const { organisations } = await apiClient.lucanet.getOrganisations();
const { accounts } = await apiClient.lucanet.getAccounts({ workspace_id: 'Balans' });
const { periods } = await apiClient.lucanet.getPeriods();
const { data_levels } = await apiClient.lucanet.getDataLevels();
const { adjustment_levels } = await apiClient.lucanet.getAdjustmentLevels();
const { workspaces } = await apiClient.lucanet.getWorkspaces();
const { transaction_types } = await apiClient.lucanet.getTransactionTypes();
const { partners } = await apiClient.lucanet.getPartners();
const { exchange_rates } = await apiClient.lucanet.getExchangeRates({ period_from: '2025-01', period_to: '2025-12' });
const { last_export } = await apiClient.lucanet.getLastExport();
```

For financial reporting, use the dedicated `financeApi` client:
```typescript
import { financeApi } from '@/lib/api/finance';

const overview = await financeApi.getOverview({ period_from: '2025-01', period_to: '2025-03' });
const pnl = await financeApi.getPnl({ period_from: '2025-01', period_to: '2025-12' });
```

---

## Known LucaNet Organisation IDs

These are the key legal entities discovered from the live database:

| OrganisationElementID | Name | SourceType | Currency |
|----------------------|------|------------|----------|
| 2412830 | 24 Indoor Holding B.V. | AccountingArea | EUR |
| 2412833 | 24 Indoor Capital B.V. | AccountingArea | EUR |
| 2412835 | 24 Indoor Support B.V. | AccountingArea | EUR |

Full list via `GET /api/lucanet/organisations` (566 entries including consolidation areas).

## Known DataLevel IDs

| DataLevelID | Name | Type | Period Range |
|-------------|------|------|-------------|
| 1201 | Actuals | ActualDataLevel | 2017-12 → 2026-12 |
| 2438970 | Budget 2023 | PlanningDataLevel | 2023-01 → 2023-12 |
| 2453701 | Budget 2022 | PlanningDataLevel | 2022-01 → 2022-12 |

Full list via `GET /api/lucanet/data-levels`.

## Known AdjustmentLevel IDs

| AdjustmentLevelID | Name | Type |
|-------------------|------|------|
| 1110 | Normalisaties | AdjustmentLevel |
| 1120 | Brongegevens | AdjustmentLevel |
| 2410875 | **Rapportage** | AdjustmentLevelGroup |

Use `2410875` (Rapportage) for standard reporting views.

---

## Performance Notes

1. **Facts table is a heap** (no indexes, 9.4M rows). Every query is a full table scan.
2. All fact queries aggregate with `GROUP BY` at the SQL level — never raw row transfer.
3. Dimension data is cached 1 hour at L4b (Redis). Fact results cached 15 minutes.
4. Use `refresh=true` to bypass cache when debugging or after a LucaNet re-export.
5. Fact query timeouts are 120 seconds end-to-end.
6. For large date ranges across many organisations, consider narrowing either `org_ids` or `period_from/period_to`.

## Setup Checklist

1. Run `docs/setup/create-lucanet-permissions.sql` to create `finance.lucanet.read` permission
2. Assign permission to appropriate roles (VALAR / SUPER_ADMIN done by script)
3. Map LucaNet organisations to venues in Admin → Venue Management (source system: "LucaNet")
4. Users must log out and log back in after permission/role changes (gotcha #34)
5. Verify L6 health: `GET /health` should show `"lucanet_db": "ok"`
