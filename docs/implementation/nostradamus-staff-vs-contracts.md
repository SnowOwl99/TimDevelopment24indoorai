# Nostradamus: staff (employees) vs contracts endpoint

## Raw output: one employee from Nostradamus **staff** (element=staff)

We call `hours.board.fetch` with **element=staff** (and `skipCustomParams=0`). Below is the **raw JSON for one employee** as returned by the Nostradamus API (live run).

```json
{
  "office_id": "22",
  "office_name": "HQ",
  "card_id": "414",
  "card_accountant_number": "58",
  "card_name": "Carmen Clara",
  "card_start": "2025-06-23",
  "card_end": "",
  "card_contract_hours": "0",
  "card_hourly_salary": 13.5,
  "card_salary_rate": 21.44,
  "card_office": "22",
  "card_department": "43",
  "card_function": "215",
  "card_contract_number": "2.00",
  "card_contract_profile": "1",
  "show_address": 0,
  "show_phone": 0,
  "show_mobile": 0,
  "show_email": 0,
  "show_salary": 0,
  "show_birthday": 0,
  "loket_shift_number": "1",
  "card_date_of_birth": "2005-06-09",
  "card_gender": "0",
  "card_phone": "",
  "card_mobile": "0630744372",
  "card_email": "claracarmen0906@hotmail.com",
  "staff_name": "Carmen",
  "card_firstname": "Carmen",
  "card_insertion": "",
  "card_lastname": "Clara",
  "card_partner_insertion": "",
  "card_partner_lastname": "",
  "card_clock_number": "414",
  "card_address": "Blokkeel",
  "card_address_number": "11",
  "card_address_number_addition": null,
  "card_address_postal": "1834TN",
  "card_address_city": "Sint Pancras",
  "card_address_country": "NL",
  "card_fields": {
    "27": "0",
    "30": "1",
    "31": "0",
    "32": "0"
  }
}
```

So in **this** environment the staff response **does** include:
- `card_contract_hours` (here `"0"`)
- `card_contract_profile` (here `"1"`)
- `card_contract_number` (here `"2.00"`)

These are what we currently use to fill `workforce.Employees.ContractHours` and related fields in the L5d employee sync (`record.get("card_contract_hours")` etc.).

---

## Per Nostradamus SDK: contract hours only on **contracts** (Contracten)

According to Nostradamus’s documentation:

- The **employees/staff** endpoint is not specified to provide contract hours.
- The **contracts** endpoint (Contracten) is the one that provides contract data:
  - URL pattern: `method=hours.board.fetch&element=contracts`
  - Fields include: `contract_week_hours`, `contract_type`, `contract_start_date`, `contract_end_date`, `contract_number`, `parent_id`, `card_id`, `profile`, `cao`, etc.

So **canonically**, contract hours should come from **element=contracts**, not from staff.

---

## Current implementation vs contracts endpoint

| What we do today | What the SDK says |
|------------------|-------------------|
| We call only **element=staff**. | Contract hours are on **element=contracts** (e.g. `contract_week_hours`). |
| We read `card_contract_hours` from the staff response and write it to `workforce.Employees.ContractHours`. | Staff/employees endpoint is not documented as providing contract hours. |
| We have **no** Nostradamus **contracts** endpoint implemented in L4b. | Contracts should be fetched from `element=contracts` and linked e.g. by `card_id` / `parent_id`. |

So if staff in your instance does **not** return `card_contract_hours`, or you want to rely on the **official** contract API, use the contracts sync below.

---

## Implementation: contracts sync (done)

We have added a **separate table and job** for Nostradamus contracts to enrich analyses:

1. **L4b** – `GET /nostradamus/contracts` calls Nostradamus `element=contracts` and returns the raw contract list (S2S auth).
2. **Schema** – `workforce.Contracts` is extended via migration `docs/setup/add-contracts-nostradamus-sync.sql`: adds `SourceSystem`, `SourceKey`, `ContractNumber`, `Profile`, `Cao`, `ProbationEndDate`, `LastSyncedAt`, and unique `(SourceSystem, SourceKey)` for upsert.
3. **L5d** – Job `workforce.sync.contracts` (`worker/jobs/workforce/contracts.py`): fetches from L4b `/nostradamus/contracts`, transforms (id → SourceKey, card_id → resolve to EmployeeId, contract_week_hours → HoursPerWeek, contract_type → Type, plus profile, cao, contract_number, probation), MERGE into `workforce.Contracts`. Run **after** `workforce.sync.employees` (contracts are linked by `card_id` = `Employees.SourceKey`).
4. **Job definition** – `workforce.sync.contracts` is defined in `docs/setup/create-workforce-job-definitions.sql`.

**Using contract data in analyses:** Use `workforce.Contracts` (e.g. `HoursPerWeek`, `Profile`, `Cao`) as the canonical source for contract hours and contract metadata. You can join to `workforce.Employees` via `EmployeeId`. Staff’s `card_contract_hours` remains in `workforce.Employees.ContractHours` for backward compatibility; over time you can prefer contract hours from `workforce.Contracts` where available.

---

## Administration & HR: what are the “contract hours” values?

In **Administration & HR**, the numbers shown (e.g. in “Unrealistic contract hours: 173.33”) are the **raw values** stored in **workforce.Employees.ContractHours**. That field is filled from Nostradamus **staff** `card_contract_hours` during the employee sync.

- **They are not actual worked hours** — worked hours are in `workforce.Hours` (synced from Nostradamus hours/planning).
- **Unit is not guaranteed by the API:** Nostradamus does not document whether `card_contract_hours` is **per week** or **per month**. The **contracts** endpoint explicitly has `contract_week_hours` (weekly); the staff endpoint does not specify.
- **How we use them:** We **assume weekly** for validation. We flag “Unrealistic contract hours” when the value is **> 60** (treated as “max 60 hours per week”). The UI tooltip says contract hours are “typically per week”.
- **If you see many values in the 100–200 range** (e.g. 121, 173, 138): in many tenants `card_contract_hours` is **monthly** (e.g. 173 ≈ 40×4.33). In that case the “Unrealistic” warning is a **false positive** — the data is monthly, not weekly. To get **canonical weekly** contract hours, use **workforce.Contracts** (sync from Nostradamus `element=contracts`), which stores `HoursPerWeek` from `contract_week_hours`.

**Summary:** The numbers are **contract hours as returned by Nostradamus staff**; we treat them as weekly and flag > 60. If your source uses monthly hours, either ignore the “Unrealistic” flag for those values or switch to contract hours from `workforce.Contracts` (weekly) once the contracts sync is running.

---

## Administration & HR: contract hours source (Contracts preferred)

**Contract hours** in Administration & HR (HR issues, missing/excessive hours, average contract hours in dashboard stats) now come from **workforce.Contracts.HoursPerWeek** (Nostradamus contracts endpoint, weekly) when a row exists for that employee and is active at the reference date. If there is no such contract, we fall back to **workforce.Employees.ContractHours** (from Nostradamus staff `card_contract_hours`). So:

- Run **workforce.sync.contracts** after **workforce.sync.employees** so that `workforce.Contracts` is populated.
- HR issues and dashboard “average contract hours” then use canonical **weekly** hours from Contracts where available; only employees with no contract row use the staff-derived value.

---

## How to reproduce the raw staff response

From the L4b service directory:

```bash
cd L4_services/L4b_data_access
python scripts/fetch_one_staff_raw.py
```

Requires `NOSTRADAMUS_SUBDOMAIN` and `NOSTRADAMUS_API_TOKEN` in the environment (or .env).  
This prints one employee’s raw JSON from the Nostradamus **staff** endpoint to stdout.

To save the full staff response to a file (all records):

```bash
python scripts/fetch_staff_raw.py [--output path/to/output.json]
```
