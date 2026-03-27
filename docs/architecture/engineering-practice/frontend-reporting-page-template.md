# Frontend Reporting Page Template (L2)

Use this template when building a new reporting page from minimal requirements.

## Inputs You Need

- What to visualize (metrics, trends, comparisons, alerts).
- Where it should live (department + route/page).
- Who can access it (permission key(s), scope expectations).

## 1) Route and Placement

- Add/confirm page route in L2 under the requested department/reporting location.
- Confirm sitemap alignment in `docs/architecture/feature-specific/sitemap.md`.
- Keep page discoverability aligned with sidebar/navigation patterns.

## 2) Data Contract Decision

- Check existing contracts first:
  - `docs/architecture/_drawer/api-contracts/workforce-api-contract.md`
  - `docs/architecture/data-scope-schema/endpoint-usage-map.md`
- Reuse existing endpoints when possible.
- If no endpoint exists:
  - define L3 route under `/api/*` (or `/api/admin/*` only if truly admin),
  - route to L4a (and L4a -> L4b where required by SAD/routing policy),
  - document the contract/update usage map.

## 3) Permissions and Scope

- Map required permission(s) in `docs/architecture/security-identity-access/permission-mappings.md`.
- Enforce permission in L3 middleware (security boundary).
- In L2:
  - hide/disable non-allowed controls (UX),
  - provide clear no-access state where needed.
- Respect scope-filtered responses from L3; never attempt scope bypass in L2.

## 4) Page Skeleton

Recommended layout:

1. Header (title + context + last refresh)
2. Filters (date range, office/department, toggles)
3. KPI row (summary cards)
4. Main charts (trend/comparison/composition)
5. Detail table/list (drill-down)
6. Footnotes/status (scope notes, data freshness, errors)

## 5) Mandatory UI States

For each data panel:

- loading state (skeleton/spinner),
- empty state (explain why + next action),
- error state (safe message + retry).

Do not render blank chart/table containers on failures.

## 6) Visualization Choice Rules

- Trend over time -> line/area chart
- Category comparison -> bar chart
- Proportion/composition -> stacked chart or donut (only when proportion is key)
- Exact values/auditability -> table

Always show:

- units (`%`, `hours`, `count`, `EUR`, etc.),
- selected date range,
- filter context (office/department/scope).

## 7) Async and Heavy Data Pattern

If expected compute is heavy:

- use async contract (`202 + poll`) patterns,
- show progress/state in UI,
- avoid blocking initial render.

Follow principles in:

- `docs/architecture/SAD.md`
- `docs/architecture/core-boundary/routing-policy.md`
- `docs/architecture/engineering-practice/frontend-ux-principles.md`

## 8) Accessibility Baseline

- semantic headings and labels,
- keyboard support for controls,
- visible focus states,
- non-color status indicators,
- chart text summary or table fallback.

## 9) Done Checklist

- [ ] Route placement is correct and discoverable.
- [ ] Data source follows L2 -> L3 -> L4 boundaries.
- [ ] Permission and scope behavior is correct.
- [ ] Loading/empty/error states implemented per panel.
- [ ] Units/date/filter context shown on visuals.
- [ ] Accessibility baseline checked.
- [ ] Docs updated:
  - `docs/architecture/data-scope-schema/endpoint-usage-map.md`
  - `docs/architecture/_drawer/api-contracts/coverage-status.md`
  - contract doc(s) if endpoint behavior changed.
