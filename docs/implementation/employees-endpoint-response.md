# Employees endpoint – raw response shape

The **employees** API does **not** return contract hours, employment type, or contract type. Those fields exist in the same DB table (`workforce.Employees`) but are **not** selected or exposed by the employees endpoint.

## How to see the raw response

**Option A – Browser console (while logged in to the app):**

1. Open the app (e.g. Staff Insights or any page that uses the gateway).
2. Open DevTools → Console.
3. Run:

```javascript
fetch('/api/workforce/employees?limit=1&active_only=true')
  .then(r => r.json())
  .then(data => {
    console.log('Full response:', JSON.stringify(data, null, 2));
    if (data.employees?.length) console.log('One employee:', JSON.stringify(data.employees[0], null, 2));
  });
```

**Option B – L4b directly (with S2S token):**

If you have an internal token for L4a→L4b, you can call L4b and see its raw `data` array:

- `GET {L4B_URL}/appdb/workforce/employees?active_only=true&limit=1`
- Header: `X-Internal-Token: <token>`

---

## What the employees endpoint returns

### L4b `GET /appdb/workforce/employees`

**SELECT** (no ContractHours, EmploymentType, ContractType):

```sql
SELECT e.SourceKey, e.StartDate, e.EndDate, e.Status, e.OfficeId, e.DepartmentId, e.AccountantNumber,
       d.Name AS DepartmentName, f.Name AS FunctionName, e.Vog, e.Bhv, e.SocialeHygiene, e.Sleutelhouder
FROM workforce.Employees e
LEFT JOIN workforce.Departments d ON d.DepartmentId = e.DepartmentId
LEFT JOIN workforce.Functions f ON f.FunctionId = e.FunctionId
```

So each item in `data` has **only**:

| Field              | Source                    |
|--------------------|---------------------------|
| id                 | e.SourceKey               |
| start_date         | e.StartDate               |
| end_date           | e.EndDate                 |
| status             | e.Status                  |
| office_id          | e.OfficeId                |
| department_id      | e.DepartmentId           |
| personnel_number   | e.AccountantNumber        |
| accountant_number  | (same)                    |
| department_name    | d.Name                    |
| function           | f.Name                    |
| vog, bhv, sociale_hygiene, sleutelhouder | e.* compliance |

**Not in this response:** `contract_hours`, `employment_type`, `contract_type`, `date_of_birth`, `address_city`, etc.

### L4a → L3 response shape

L4a maps L4b `data` to `EmployeeResponse` and returns `{ employees, total }`. So the **gateway** returns something like:

```json
{
  "employees": [
    {
      "id": "...",
      "first_name": null,
      "insertion": null,
      "last_name": null,
      "start_date": "2024-01-15",
      "status": "active",
      "office_id": "...",
      "office_name": "...",
      "department_id": "...",
      "department_name": "...",
      "function": "Job title",
      "personnel_number": "12345",
      "vog": null,
      "bhv": null,
      "sociale_hygiene": null,
      "sleutelhouder": null
    }
  ],
  "total": 1
}
```

Again: **no** `contract_hours`, `employment_type`, or `contract_type`.

---

## Where contract/employment data is used

- **Stored in DB:** L5d worker syncs from Nostradamus into `workforce.Employees`, including `ContractHours`, `EmploymentType`, `ContractType` (see `worker/jobs/workforce/employees.py`).
- **Exposed only here:** The **HR issues** (Administration & HR) logic in L4b runs a **separate** query that selects `e.ContractHours`, `e.EmploymentType`, `f.Name AS FunctionName` from the same table to compute “missing contract hours” and “nul uren” rules. So contract/employment data is **not** coming from the employees REST response; it’s read directly from the DB in that other endpoint.
- **Contract endpoint:** There is currently **no** dedicated “contract” or “employee contract” API. If you want contract/employment data in the UI or in a single canonical API, you could either extend the employees endpoint to include these fields or add a dedicated contract endpoint that reads from `workforce.Employees` (and/or a future contracts table if you add one).
