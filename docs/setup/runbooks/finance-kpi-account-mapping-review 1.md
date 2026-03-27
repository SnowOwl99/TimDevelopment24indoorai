# LucaNet KPI Account Mapping — Finance Review

> **For:** Finance team
> **Purpose:** Confirm which LucaNet account groups map to each KPI
> **After review:** Return this table to IT&D. We will update the `lucanet.KpiDefinition` table with the confirmed values.

## How this works

Our reporting system pre-computes KPIs from LucaNet data. Each KPI is defined by:
- **WorkspaceFilter** — which LucaNet workspace to pull from (e.g. `WV` = P&L, `Balans` = Balance Sheet, `CF` = Cash Flow)
- **AccountFilter** — which **Level 2 account group name** to filter on (this is what we need you to confirm)
- **SignConvention** — whether to invert the sign for display (`-1` = credit-normal accounts like Revenue)

The `AccountFilter` must match the **exact Level 2 name** as it appears in LucaNet's account structure. We have pre-filled our best guesses based on common Dutch accounting terms, but these may not match your specific chart of accounts.

---

## Instructions

1. For each row below, fill in the **"Confirmed AccountFilter"** column with the exact Level 2 account group name from LucaNet
2. If the name we guessed is correct, write "OK"
3. If a KPI should use **multiple** Level 2 groups, list them comma-separated
4. If a KPI should use a **Level 1** name instead, note that with "(L1)" prefix
5. Add any KPIs we're missing in the blank rows at the bottom

---

## P&L KPIs (Workspace: WV)

| KPI Code | KPI Name | Our Guess (AccountFilter) | Confirmed AccountFilter | Sign | Notes |
|----------|----------|--------------------------|------------------------|------|-------|
| `REVENUE` | Total Revenue | `Omzet` | | -1 (credit) | |
| `COGS` | Cost of Goods Sold | `Kostprijs` | | +1 (debit) | |
| `OPEX` | Operating Expenses | `Bedrijfskosten` | | +1 (debit) | Excludes COGS |
| `DEPRECIATION` | Depreciation & Amortization | `Afschrijving` | | +1 (debit) | |
| `NET_PROFIT` | Net Profit | *(all WV accounts)* | | -1 (credit) | Bottom line — should this be ALL WV accounts summed, or a specific group? Yes|

### Derived P&L KPIs (calculated, no AccountFilter needed)

| KPI Code | Formula | Correct? |
|----------|---------|----------|
| `GROSS_PROFIT` | Revenue − COGS | Yes |
| `EBITDA` | Gross Profit − OPEX | Yes |
| `EBIT` | EBITDA − Depreciation | Yes  |
| `GROSS_MARGIN_%` | Gross Profit / Revenue × 100 | Yes |
| `EBITDA_MARGIN_%` | EBITDA / Revenue × 100 | Yes  |
| `NET_PROFIT_MARGIN_%` | Net Profit / Revenue × 100 | Yes  |

---

## Balance Sheet KPIs (Workspace: Balans)

| KPI Code | KPI Name | Our Guess (AccountFilter) | Confirmed AccountFilter | Sign | Notes |
|----------|----------|--------------------------|------------------------|------|-------|
| `TOTAL_ASSETS` | Total Assets | `ACTIVA` | | +1 (debit) | |
| `TOTAL_LIABILITIES` | Total Liabilities | `PASSIVA` | | -1 (credit) | |
| `TOTAL_EQUITY` | Shareholders' Equity | `Eigen Vermogen` | | -1 (credit) | |

In the balancesheet, activa should always equal passiva

### Additional Balance Sheet questions

| Question | Your Answer |
|----------|-------------|
| Is there a separate "Current Assets" group? If so, what is the Level 2 name? | Inventory Accounts Receivables Intercompany Receivables Taxes and Social Security Receivables Other Receivables Cash and Cash Equivalents|
| Is there a separate "Current Liabilities" group? If so, what is the Level 2 name? | Repayments < 1 Year
Trade Payables
Intercompany Payables
Taxes and Social Security Payables
Personnel Related Payables
Other Payables
Differences Participation|
| Are "Long-term Liabilities" separate from "Current Liabilities"? What names? | Yes, should be seperated and be split into: Bank Loans
Vendor Loans
Related Parties Loans
Other Loans
Intercompany Loans (Payable)|

### Derived Balance Sheet KPIs

| KPI Code | Formula | Correct? |
|----------|---------|----------|
| `WORKING_CAPITAL` | Current Assets − Current Liabilities | Yes |
| `CURRENT_RATIO` | Current Assets / Current Liabilities | Yes  |
| `DEBT_TO_EQUITY` | Total Liabilities / Total Equity | No formula should be: total of Non-current Liabilities / Total Equity |

---

## Cash Flow KPIs (Workspace: CF)

| KPI Code | KPI Name | Our Guess (AccountFilter) | Confirmed AccountFilter | Sign | Notes |
|----------|----------|--------------------------|------------------------|------|-------|
| `OPERATING_CF` | Operating Cash Flow | `Operationeel` | | +1 | |
| `INVESTING_CF` | Investing Cash Flow | `Investering` | | +1 | |
| `FINANCING_CF` | Financing Cash Flow | `Financiering` | | +1 | |

### Derived Cash Flow KPIs

| KPI Code | Formula | Correct? |
|----------|---------|----------|
| `NET_CASH_FLOW` | Operating + Investing + Financing | Yes / No |

---

## Missing KPIs

Are there any KPIs you need that we haven't included? Fill in below:

| KPI Name | Workspace | Account Group (Level 2) | Sign | Description |
|----------|-----------|------------------------|------|-------------|
| | | | | |
| | | | | |
| | | | | |
| | | | | |

---

## Workspace Verification

We identified these workspaces in LucaNet. Please confirm which workspace maps to which reporting area:

| LucaNet Workspace | Our Mapping | Correct? | Notes |
|-------------------|-------------|----------|-------|
| WV | P&L / Income Statement | Yes| Part of Three statement Model |
| Balans | Balance Sheet | Yes | Part of Three statement Model|
| CF | Cash Flow Statement | Yes | Part of Three statement Model|
| NB | *(unknown — what is this?)* |Excludes | |
| 2.1 Cost Control | Cost Control reporting |Yes |  |
| 2.2 Revenue Control | Revenue Control reporting |Yes | |
| 2.3 Finance KPI | Finance KPI reporting | Yes| |

---

## Data Level Verification

Which LucaNet Data Level ID represents **Actuals** and which represents **Budget**?

| Scenario | Data Level ID | Data Level Name |
|----------|---------------|-----------------|
| Actuals | `1201` (our default) | |
| Budget / Plan | `2600008` | |
| Forecast | Varies per month: for example Januari 2026 is FY26 LE 1+11 `2631990` | |

---

## Sign Convention Verification

LucaNet stores credit-normal accounts (Revenue, Liabilities, Equity) as **negative** values. We invert the sign for display using the `SignConvention` field.

Please confirm:
- Revenue is stored as **negative** in LucaNet? (Yes): ______
- Liabilities are stored as **negative** in LucaNet? (Yes): ______
- Equity is stored as **negative** in LucaNet? (Yes): If credit
- Expenses/Assets are stored as **positive** in LucaNet? (No): Epenses are positive (debit) and Assets as well.

---

*Return completed form to IT&D. We will update the system and re-run the data pipeline.*
