# HR Employee Management — Consolidation and Split (Plan)

This document captures the target structure for HR Employee Management: consolidation of employee types, role permissions, salary mappings, and the split between contract template management and contract mapping. It also explains **Email Templates** vs **Mailing Rules**.

---

## 1. Email Templates vs Mailing Rules

| Concept | Purpose | Permission |
|--------|---------|------------|
| **Email Templates** | **Content**: reusable HTML/subject and variable definitions. Define *what* the email looks like (from, subject, body, `{{variables}}`). | `admin.email` |
| **Mailing Rules** | **Automation**: when to send, to whom, and which template (or inline content). Define *when* and *to whom* (triggers, recipients, schedule). | `admin.mailing` |

Templates are edited in Admin → Email Templates. Rules reference a template (or use inline subject/body) and add trigger logic and recipient resolution. One template can be used by many rules.

---

## 2. Target HR Employee Management Structure

### 2.1 Ops (Venue-scoped)

- **Employee requests** with **split views**:
  - **Pending my approval**: requests with status `pending_approval` (only RM and higher can approve, depending on requested employee type; VM cannot approve).
  - **My requests**: requests submitted by the current user (`requester_user_id === current user`).
- Copy and language: all UI in English when app language is English; no mixed Dutch/English.

### 2.2 HR Employee Management (Cross-venue)

Single entry **HR → Employee Management** with the following **sections** (tabs or cards):

1. **Employee requests** — View and filter all requests (existing).
2. **Employee types & role permissions** (consolidated):
   - **Employee types**: as allocated by Loket (function types that Ops can request).
   - **Loket mapping**: mapping from internal employee type to Loket function.
   - **Role permissions**: which level on the venue management scale (VM, RM, CM, MD) can request which employee types (and request types: new, extension, change, ending).
   - Implement as one config surface: employee type list with Loket mapping and “allowed requester roles” per type.
3. **Salary mappings** (consolidated under employee types):
   - **AG Grid** with expandable rows:
     - **Top row**: Employee type name, Loket mapping, roles allowed to request.
     - **Foldout (detail)**: per **age group** within that job: base salary, holiday pay, holiday money (all per hour). Editable.
   - One grid = employee types; expand row = age-band salary lines for that type.
4. **Contract mapping** (on the same “employee mapping” surface):
   - Map **Employee type + age + contract type** (and optionally venue) to **Loket contract template**.
   - Used by the flow for contract generation and uploads.
5. **Contract template management** (separate page):
   - **Fetch** Loket templates, **upload** DOCX, manage template list (name, category, venue, template ID).
   - Separate from the mapping table so that “which template to use” (mapping) and “what templates exist” (management) are clear.

### 2.3 Suggested Consolidation and Splits

| Current / Idea | Recommendation |
|----------------|-----------------|
| Employee types + Role permissions | **Consolidate** into one “Employee types & role permissions” section: one list of types, each with Loket mapping and “which roles can request this type”. |
| Salary mappings | **Consolidate under Employee types**: one AG Grid by employee type, with foldout for age-band pay (base, holiday pay, holiday money per hour). |
| Contract types / Contract template mapper | **Split**: (1) **Contract template management** = separate page (fetch templates, upload DOCX, CRUD template list). (2) **Contract mapping** = on the employee mapping / config page: “For this employee type + age + contract type (and optional venue), use this Loket template.” |
| Administration Mapper (venue → Loket admin ID) | Keep as is; optional: add **contract mapping** to this same “mapping” area so all “our ID → Loket ID” config is in one place. |

---

## 3. Implementation Notes

- **Backend**: Ensure list endpoints return `requester_user_id` (and optionally `request_id` alias) so “My requests” can be filtered.
- **Approval copy**: Only RM and higher (depending on employee type) can approve; VM cannot. Copy and (future) permission checks should reflect this.
- **i18n**: Use locale consistently; avoid hardcoded Dutch when the app is set to English.
- **AG Grid**: Use master/detail or tree data for employee type → age-band salary rows; all amount fields editable.

---

## 4. References

- Permission mappings: `docs/architecture/security-identity-access/permission-mappings.md`
- Database schema (HR): `docs/architecture/data-scope-schema/database-schema-reference.md`
- Loket integration: `docs/devlogs/2026-03-16-loket-hr-integration-and-email-manager.md`
