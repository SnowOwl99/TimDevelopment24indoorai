# Frontend UX Principles (L2)

This document defines practical UX/UI guardrails for frontend implementation.
It complements architecture rules and does not override them.

## Authority and Non-Conflict Rule

This document is subordinate to:

1. `docs/architecture/SAD.md`
2. `docs/architecture/core-boundary/routing-policy.md`
3. `docs/architecture/engineering-practice/design-principles.md`
4. `docs/architecture/engineering-practice/coding-principles.md`

If any guideline here conflicts with the documents above, the higher-level documents win.

## 1) L2 Scope and Responsibility

Frontend should:

- render UI and interactions,
- request data through L3 routes only,
- provide clear loading, empty, and error states.

Frontend should not:

- perform backend business logic,
- call L4/L5/L6 directly,
- bypass permission or scope boundaries defined by L3.

## 2) UX Consistency Rules

Use consistent page structure for reporting/admin pages:

1. **Page header**: title + short context.
2. **Control row**: filters/date-range/actions.
3. **Primary insight area**: KPI cards and/or key charts.
4. **Detail area**: tables or drill-down lists.
5. **Status area**: loading/empty/error feedback.

Prefer reusing shared components and design tokens over one-off styling.

## 3) State Handling Rules

Every data view must define all states explicitly:

- `loading`: skeleton/spinner + clear loading text when non-obvious,
- `empty`: no-data explanation + recommended user action,
- `error`: user-safe message + retry affordance.

Do not leave blank containers for failed/empty states.

## 4) Permission and Scope UX

Permission and scope are enforced by L3. L2 mirrors this for UX:

- hide or disable controls when permission is missing,
- show meaningful "no access" messaging where applicable,
- do not rely on UI hiding as security.

When scope limits data, communicate that context in filters or captions.

## 5) Data Visualization Guidelines

Pick visualization based on intent:

- trend over time -> line/area chart,
- category comparison -> bar chart,
- composition -> stacked bars/donut only when proportion is primary,
- exact values -> table.

Always show unit context (percent, hours, count, currency) and date range.
Avoid decorative charts that do not support a decision.

## 6) Filter and Query Behavior

- Keep filter controls close to the visualized data.
- Use explicit "Apply" for expensive queries; avoid accidental rapid refetch.
- Persist selected date range/filters in component state (or URL when appropriate).
- Validate filter combinations before sending request.

For heavy flows, align with async pattern (`202 + poll`) and show progress status.

## 7) Accessibility Baseline

Minimum expectations:

- semantic headings and landmarks,
- keyboard navigability for all controls,
- visible focus states,
- sufficient color contrast,
- non-color cues for status (icons/text),
- labels for all form inputs.

Charts must provide text alternatives (summary values or table fallback).

## 8) Performance and Resilience

- Prefer incremental rendering and component-level loading boundaries.
- Prevent duplicate in-flight requests for identical query sets.
- Debounce high-frequency inputs.
- Keep initial page payload small; lazy-load heavy visual components when needed.

If upstream/service errors occur, preserve page shell and fail gracefully per panel.

## 9) Implementation Checklist (for new pages)

- [ ] Route and placement align with `feature-specific/sitemap.md`.
- [ ] Data path aligns with SAD and routing policy (L2 -> L3 -> L4).
- [ ] Permission mapping is defined and enforced in L3.
- [ ] Loading/empty/error states implemented for every data block.
- [ ] Visuals include units, date range, and clear labels.
- [ ] Accessibility baseline checked.
- [ ] Related docs updated (usage map/contracts/coverage when behavior changes).

## Related Documents

- `docs/architecture/SAD.md`
- `docs/architecture/core-boundary/routing-policy.md`
- `docs/architecture/security-identity-access/permission-mappings.md`
- `docs/architecture/data-scope-schema/endpoint-usage-map.md`
- `docs/architecture/engineering-practice/design-principles.md`
- `docs/architecture/engineering-practice/coding-principles.md`
