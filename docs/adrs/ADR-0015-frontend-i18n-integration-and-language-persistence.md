# ADR-0015: Frontend i18n Integration and Language Persistence

## Status

Accepted

## Context

The application requires consistent multilingual behavior (EN/NL/DE) across all major user-facing pages, including:

- shared layout/navigation components
- department/reporting/admin branches
- profile and auth callback UX states
- legal pages and entry routes

Before this ADR, translation behavior was partially implemented and drifted per page/branch. We needed one predictable integration pattern that keeps routing/API contracts unchanged while enabling full language switching from the user menu.

## Decision

We standardize i18n as a frontend concern in L2 with these constraints:

1. **Library stack**
   - `i18next` + `react-i18next` + `i18next-browser-languagedetector`.
2. **Single provider scope**
   - `I18nProvider` wraps app layout so translations are available across routes/components.
3. **Client-side language persistence**
   - Persist language in `localStorage` key: `pa.language`.
   - Detection order: `localStorage` then browser navigator.
4. **Single namespace resource file per locale**
   - `src/locales/en/common.json`
   - `src/locales/nl/common.json`
   - `src/locales/de/common.json`
5. **API remains language-neutral**
   - L3/L4 contracts do not depend on selected language.
   - Translation is performed in L2 only.
6. **Fallback strategy**
   - Use explicit `defaultValue` in `t(...)` during migration to avoid broken UX when keys are missing.

## Data Flow

1. User selects language in profile menu.
2. L2 calls `i18n.changeLanguage(lang)`.
3. Selected language is cached in `localStorage` (`pa.language`).
4. React components re-render via `useTranslation`.
5. On next page load, detector restores language from `localStorage`.

No language selection request is sent to L3/L4 as part of normal flow.

## Scope and Cross-Cutting Alignment

- **Sitemap alignment:** route-level i18n rollout must track concrete pages listed in `src/app/sitemap.ts`.
- **Docs alignment:** architecture/docs should reflect that i18n is client-side and APIs stay language-neutral.
- **Profile permissions UI:** language changes must also apply to permission category/resource labels and summary strings.

## Consequences

### Positive

- Fast and predictable language switch (no backend dependency).
- No API contract changes required for localization.
- Incremental rollout possible with safe default fallback values.
- Consistent language behavior across nested/admin/reporting branches.

### Negative

- Large locale JSON files can cause merge churn.
- Missing translation keys can silently fall back to default text if not audited.
- Turbopack HMR can become noisy on repeated locale JSON edits during development.

### Mitigations

- Keep key naming structured (`pages.*`, `navigation.*`, `common.*`, etc.).
- Periodically run key coverage audits against `t(...)` usage.
- Normalize locale files as valid UTF-8 JSON after bulk edits.

## Implementation Notes

- Language switcher is in the user menu settings area.
- `useTranslation` is required on client-rendered pages/components that present static UI text.
- Locale resources should avoid schema drift between EN/NL/DE.
- For profile permission derivation, language labels are translated in L2 while permission identities remain canonical keys from API.

## References

- `L2_frontend/src/lib/i18n.ts`
- `L2_frontend/src/components/providers/I18nProvider.tsx`
- `L2_frontend/src/components/layout/UserMenu.tsx`
- `L2_frontend/src/locales/en/common.json`
- `L2_frontend/src/locales/nl/common.json`
- `L2_frontend/src/locales/de/common.json`
- `L2_frontend/src/app/sitemap.ts`
- `docs/architecture/core-boundary/api-structure.md`
