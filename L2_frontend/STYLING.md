# L2 Frontend Styling & Design System Guide

This document defines the visual design system, component conventions, and styling rules for the 24Indoor.AI frontend (L2). It is derived from the codebase's `tailwind.config.ts`, `globals.css`, shared UI components, and established page patterns.

It complements (and is subordinate to) the architectural guidelines in:
- `docs/architecture/engineering-practice/frontend-ux-principles.md`
- `docs/architecture/engineering-practice/frontend-reporting-page-template.md`
- `docs/architecture/engineering-practice/design-principles.md`

---

## 1. Brand Identity

**24Indoor** uses a **Navy Blue + Green** dual-accent palette.

| Role | Light Mode | Dark Mode | Usage |
|------|-----------|-----------|-------|
| Primary | Navy `hsl(228 45% 29%)` | Brighter navy `hsl(228 45% 45%)` | Buttons, active toggles, primary CTAs |
| Accent | Green `hsl(128 48% 42%)` | Green `hsl(128 45% 40%)` | Success states, focus rings, sidebar highlights |
| Destructive | Red `hsl(0 72% 51%)` | Red `hsl(0 62% 45%)` | Errors, deletions, danger actions |

The sidebar is dark navy (`hsl(228 45% 18%)`) in both modes, with green accent highlights. This gives the app a grounded, professional feel.

---

## 2. Color System

### 2.1 Semantic Tokens

All colors are defined as HSL CSS custom properties in `globals.css` and consumed via Tailwind utility classes. **Never use raw hex/rgb values for theme-level colors.**

| Token | Tailwind Class | Purpose |
|-------|---------------|---------|
| `--background` | `bg-background` | Page background |
| `--foreground` | `text-foreground` | Primary text |
| `--card` | `bg-card` | Card/panel surfaces |
| `--card-foreground` | `text-card-foreground` | Text on cards |
| `--muted` | `bg-muted` | Subtle backgrounds (table headers, inactive toggles) |
| `--muted-foreground` | `text-muted-foreground` | Secondary/helper text, labels |
| `--border` | `border-border` | Default borders |
| `--primary` | `bg-primary` / `text-primary` | Brand navy — primary actions |
| `--accent` | `bg-accent` | Brand green — success/active |
| `--destructive` | `bg-destructive` | Red — errors/danger |
| `--ring` | `ring-ring` | Focus ring (green) |

### 2.2 Chart Colors

Five chart slots defined as `--chart-1` through `--chart-5`:

| Slot | Light | Dark | Semantic |
|------|-------|------|----------|
| chart-1 | Navy blue | Light blue | Primary series |
| chart-2 | Green | Bright green | Secondary / positive |
| chart-3 | Sky blue | Sky blue | Tertiary |
| chart-4 | Amber | Amber | Warning / highlight |
| chart-5 | Red | Light red | Negative / alert |

Use `hsl(var(--chart-N))` or the Tailwind `text-chart-1` classes.

For multi-venue/multi-series charts with more than 5 series, use the extended palette:

```
#60a5fa  #f97316  #a78bfa  #f472b6  #34d399
#fbbf24  #e879f9  #2dd4bf  #fb923c  #818cf8
#f87171  #4ade80  #c084fc  #38bdf8  #facc15
#a3e635  #fb7185  #22d3ee  #d946ef  #fdba74
```

### 2.3 Status Colors

| Status | Value | Usage |
|--------|-------|-------|
| Online | `rgb(34 197 94)` — green-500 | User/service online |
| Away | `rgb(245 158 11)` — amber-500 | Idle/warning |
| Busy | `rgb(239 68 68)` — red-500 | Occupied/error |
| Offline | `rgb(156 163 175)` — gray-400 | Inactive |

### 2.4 Semantic Score Colors

For score-based coloring (inspection scores, KPIs):

| Condition | Color | Class |
|-----------|-------|-------|
| Score >= 80 (good) | Green | `text-green-600` |
| Score 60-79 (warning) | Yellow/amber | `text-yellow-600` or `text-amber-600` |
| Score < 60 (poor) | Red | `text-red-600` |
| Neutral / no data | Muted | `text-muted-foreground` |

### 2.5 Dark Mode

Dark mode is toggled via a `.dark` class on `<html>`. The `ThemeProvider` handles persistence (localStorage key: `24indoor-theme`) and supports `light`, `dark`, and `system` modes.

**Rules:**
- Always use semantic token classes (`bg-card`, `text-foreground`), never raw colors.
- When using Tailwind color utilities (e.g., `bg-blue-100`), always pair with a `dark:` variant (e.g., `dark:bg-blue-900/30`).
- For AG Charts, detect dark mode via `document.documentElement.classList.contains('dark')` and switch between `'ag-default'` and `'ag-default-dark'` themes.
- Set chart `background: { fill: 'transparent' }` so the card surface shows through.

---

## 3. Typography

### 3.1 Font Stack

| Family | Variable | Fonts |
|--------|----------|-------|
| Sans (default) | `--font-sans` | Roboto, Open Sans, sans-serif |
| Serif | `--font-serif` | Georgia, serif |
| Mono | `--font-mono` | Menlo, monospace |

Body text uses `font-sans antialiased` by default.

### 3.2 Text Scale (Tailwind defaults)

| Class | Size | Usage |
|-------|------|-------|
| `text-2xl` | 1.5rem | Page titles, KPI values |
| `text-lg` | 1.125rem | Section headings |
| `text-base` | 1rem | Card titles, sub-headings |
| `text-sm` | 0.875rem | Body text, table cells, descriptions |
| `text-xs` | 0.75rem | Labels, badges, helper text, table headers |
| `text-[10px]` | 0.625rem | Micro labels (group headers, chart annotations) |
| `text-[11px]` | 0.6875rem | Tag badges in tables |

### 3.3 Font Weight

| Class | Usage |
|-------|-------|
| `font-bold` | KPI values, emphasis |
| `font-semibold` | Section titles, group headers |
| `font-medium` | Card titles, table headers, button text, active items |
| (default/normal) | Body text |

### 3.4 Tabular Numbers

Use `tabular-nums` on all numeric columns (scores, counts, percentages) to ensure digit alignment in tables.

---

## 4. Spacing & Layout

### 4.1 Base Unit

The spacing scale is `0.25rem` (4px) based. Use Tailwind spacing: `p-2` (8px), `p-3` (12px), `p-4` (16px), `p-6` (24px).

### 4.2 Page Layout Pattern

```
<div className="space-y-6">
  {/* KPI Row */}
  <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">...</div>

  {/* Chart sections */}
  <div className="rounded-lg border bg-card">
    <div className="px-4 py-3 border-b">header</div>
    <div className="p-4">content</div>
  </div>

  {/* Side-by-side panels */}
  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">...</div>

  {/* Data table */}
  <div className="rounded-lg border bg-card">
    <div className="px-4 py-3 border-b">header + controls</div>
    <div className="overflow-x-auto">table</div>
  </div>
</div>
```

### 4.3 Card / Panel Pattern

All content panels use:
- `rounded-lg border bg-card` as the container
- `px-4 py-3 border-b` for the header area
- `p-4` for the content area
- Header contains: `text-lg font-medium` title + `text-sm text-muted-foreground` subtitle

### 4.4 Section Spacing

- Between major sections: `space-y-6` (24px)
- Between cards in a grid: `gap-4` (16px)
- Internal card padding: `p-4` (16px) or `p-6` (24px)

---

## 5. Border Radius

| Token | Size | Usage |
|-------|------|-------|
| `rounded-sm` | 3px | Small elements, inner corners |
| `rounded-md` | 6px | Buttons, inputs, badges |
| `rounded-lg` | 9px | Cards, panels, dialogs |
| `rounded-full` | 50% | Pill badges, avatar circles, dots |

---

## 6. Shadows

A 7-step shadow scale is defined via CSS variables:

| Variable | Usage |
|----------|-------|
| `--shadow-2xs` | Subtle lift (table rows) |
| `--shadow-xs` | Light lift |
| `--shadow-sm` | Cards (default via `shadow-sm`) |
| `--shadow` | Elevated cards |
| `--shadow-md` | Dropdowns, popovers |
| `--shadow-lg` | Modals, dialogs |
| `--shadow-xl` | Floating panels |

Dark mode shadows use higher opacity values for visibility against dark backgrounds.

---

## 7. Component Library

### 7.1 Foundation

Components use [shadcn/ui](https://ui.shadcn.com/) patterns built on:
- **Radix UI** primitives (Dialog, Popover, Select, Accordion, etc.)
- **class-variance-authority (cva)** for variant styling
- **`cn()`** utility (from `@/lib/utils`) for conditional class merging

### 7.2 Available Base Components

Located in `src/components/ui/`:

| Component | Variants | Notes |
|-----------|----------|-------|
| `Button` | default, destructive, outline, secondary, ghost × default, sm, lg, icon | Primary interaction element |
| `Badge` | default, secondary, destructive, outline | Status indicators, tags |
| `Card` | — | Surface container with Header/Title/Description/Content/Footer |
| `Input` | — | Text input with focus ring |
| `Select` | — | Radix-based dropdown |
| `Checkbox` | — | Radix checkbox |
| `Switch` | — | Toggle switch |
| `Label` | — | Form labels |
| `Textarea` | — | Multi-line input |
| `Table` | — | Semantic table wrapper |
| `Tabs` | — | Radix tabs |
| `Dialog` | — | Modal dialog |
| `Popover` | — | Floating content |
| `Accordion` | — | Collapsible sections |
| `Skeleton` | — | Loading placeholder |

### 7.3 Custom Components

| Component | Location | Usage |
|-----------|----------|-------|
| `ThemeProvider` / `ThemeToggle` | `src/components/theme/` | Dark mode management |
| `DateRangeFilter` | `src/components/date-range-filter.tsx` | Date range picker for reporting pages |

### 7.4 Icons

Use **Lucide React** (`lucide-react`) for all icons. Import individual icons:

```tsx
import { TrendingUp, Award, Target, ArrowUp, ArrowDown, Minus } from 'lucide-react'
```

Standard icon sizes:
- `h-3 w-3` — inline with text-xs (badges, small indicators)
- `h-4 w-4` — inline with text-sm (KPI cards, table cells, buttons)
- `h-5 w-5` — standalone small icons

---

## 8. Data Visualization

The codebase uses two charting libraries. **AG Charts Enterprise** is the standard for all new development. **Recharts** is legacy and will be replaced over time.

### 8.0 Library Status

| Library | Status | Used In | Notes |
|---------|--------|---------|-------|
| **AG Charts Enterprise** | Active / standard | Bureau de Wit trends, new dashboards | Full enterprise license, all new charts use this |
| **Recharts** | Legacy / migrate away | Staff Insights, Facilities Tickets, shared `ChartView` component | Wrap in `ResponsiveContainer`, uses `hsl(var(--*))` tokens |
| **TanStack Table** | Active (data tables) | Shared `DataTableView` component | Not a chart library — used for sortable/paginated data tables |

### 8.0.1 Recharts Legacy Conventions

Existing Recharts charts follow these patterns (maintain when editing, but prefer AG Charts for new work):

- **Container**: Always wrap in `<ResponsiveContainer width="100%" height="100%">`
- **Colors**: Use CSS variable tokens: `fill="hsl(var(--primary))"`, `stroke="hsl(var(--chart-2))"`, etc.
- **Tooltips**: Style with theme tokens for dark mode compatibility:
  ```tsx
  contentStyle={{ backgroundColor: 'hsl(var(--popover))', borderColor: 'hsl(var(--border))', borderRadius: '8px', color: 'hsl(var(--popover-foreground))' }}
  labelStyle={{ color: 'hsl(var(--popover-foreground))' }}
  cursor={{ fill: 'hsl(var(--muted))', opacity: 0.22 }}
  ```
- **Grid**: `<CartesianGrid strokeDasharray="3 3" className="stroke-border" />`
- **Bar radius**: `radius={[4, 4, 0, 0]}` for top-rounded bars
- **Conditional bar colors**: Use `<Cell>` elements with `hsl(var(--chart-2))` (green/good), `hsl(38, 92%, 50%)` (amber/warning), `hsl(var(--chart-5))` (red/bad)

### 8.0.2 TanStack Table Conventions

`DataTableView` (`src/components/reporting/DataTableView.tsx`) provides:
- Sortable columns with `getSortedRowModel()`
- Pagination with `getPaginationRowModel()`
- Built on the shared `<Table>` UI component from `src/components/ui/table.tsx`

### 8.1 AG Charts Setup

AG Charts Enterprise is configured via `src/lib/ag-charts-setup.ts`:
- Registers `AllEnterpriseModule` for all chart types
- Sets license key from `NEXT_PUBLIC_AG_CHARTS_LICENSE_KEY`
- Import `'@/lib/ag-charts-setup'` at the top of any page using charts

### 8.2 Chart Theming

```tsx
const options: AgChartOptions = {
  theme: isDark ? 'ag-default-dark' : 'ag-default',
  background: { fill: 'transparent' },
  // ...
}
```

Detect dark mode with:
```tsx
function useIsDark() {
  const [dark, setDark] = useState(false)
  useEffect(() => {
    const check = () => setDark(document.documentElement.classList.contains('dark'))
    check()
    const obs = new MutationObserver(check)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => obs.disconnect()
  }, [])
  return dark
}
```

### 8.3 Series Color Conventions

| Semantic | Light | Dark | Usage |
|----------|-------|------|-------|
| Primary line | `#2563eb` | `#60a5fa` | Main metric (mean, average) |
| Secondary line | `#d97706` | `#f59e0b` | Rolling average, secondary metric |
| Positive / target | `#22c55e` | `#22c55e` | 80% target line, good thresholds |
| Median | `#7c3aed` | `#a78bfa` | Statistical median |
| Negative | `#ef4444` | `#ef4444` | Below-threshold indicators |
| Neutral | `#a3a3a3` | `#525252` | Zero-state, inactive |

### 8.4 Reference Lines

Use a `line` series with constant data for reference/target lines:
```tsx
{
  type: 'line',
  xKey: 'period',
  yKey: 'refLine80',
  yName: '80% Target',
  stroke: '#22c55e',
  strokeWidth: 1,
  lineDash: [6, 3],
  marker: { enabled: false },
  tooltip: { enabled: false },
}
```

### 8.5 Tooltip Rendering (AG Charts v13+)

Tooltip renderers must return an **HTML string**, not an object:

```tsx
tooltip: {
  renderer: ({ datum }: { datum: Record<string, unknown> }) =>
    `<div class="ag-chart-tooltip-title">${datum.period}</div>` +
    `<div class="ag-chart-tooltip-content">Value: ${datum.value}%</div>`,
}
```

### 8.6 Chart Types by Intent

| Intent | Chart Type | Notes |
|--------|-----------|-------|
| Trend over time | `line` series | Connect missing data with `connectMissingData: true` |
| Score distribution | `range-area` + `line` | IQR band (P25-P75) with mean/median overlays |
| Statistical summary | `box-plot` + `line` | Box-and-whisker with mean overlay |
| Category comparison | `bar` series | Use `itemStyler` for per-bar colors |
| Funnel / progression | `funnel` series | Enterprise feature |
| Multi-venue comparison | Multiple `line` series | Use extended palette, set `strokeOpacity: 0.7` |

### 8.7 Standard Chart Dimensions

| Context | Height | Padding |
|---------|--------|---------|
| Inline KPI chart | `200-220px` | `{ top: 5, right: 20, bottom: 5, left: 0 }` |
| Standard chart | `280-320px` | `{ top: 10, right: 20, bottom: 0, left: 0 }` |
| Full-width detail | `400px` | `{ top: 10, right: 20, bottom: 0, left: 0 }` |

---

## 9. Table Patterns

### 9.1 Standard Table

```tsx
<div className="overflow-x-auto">
  <table className="w-full text-sm">
    <thead>
      <tr className="border-b bg-muted/50">
        <th className="px-3 py-2 text-left font-medium">Column</th>
      </tr>
    </thead>
    <tbody>
      <tr className="border-b last:border-0 hover:bg-muted/20">
        <td className="px-3 py-2">Value</td>
      </tr>
    </tbody>
  </table>
</div>
```

### 9.2 Sticky Column

For tables with horizontal scroll, pin key columns:
```tsx
<th className="px-3 py-2 text-left font-medium sticky left-0 bg-muted/50 z-10">Venue</th>
<td className="px-3 py-2 font-medium sticky left-0 bg-card z-10">Name</td>
```

### 9.3 Merged Cells (Parent-Child Grouping)

For hierarchical grouping (Country > Region > Venue), use `rowSpan` on parent cells:
- Compute spans by iterating sorted rows and counting consecutive identical groups
- Only render the `<td>` on the first row of each group
- Apply the group's color as background fill on the merged cell
- Add `align-top` and `border-r` for visual separation

### 9.4 Numeric Formatting

- Percentages: `${value}%` with `tabular-nums` class
- Deltas: `+X.X` / `-X.X` with green/red coloring + arrow icon
- Counts: plain number, `text-muted-foreground` for secondary counts

### 9.5 Group Color Palette

For color-coding categorical groups (countries, regions, teams):

```
blue     emerald   violet   amber
rose     cyan      orange   teal
```

Each as `bg-{color}-100 dark:bg-{color}-900/30` + `text-{color}-700 dark:text-{color}-300`.

Offset region colors by +3 positions to avoid matching their parent country color.

---

## 10. KPI Cards

Standard KPI card pattern:

```tsx
<div className="rounded-lg border bg-card p-4">
  <div className="flex items-center gap-2 mb-1">
    <Icon className="h-4 w-4 text-{accent}" />
    <p className="text-sm text-muted-foreground">{title}</p>
  </div>
  <p className="text-2xl font-bold tabular-nums text-{accent}">{value}</p>
  <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
</div>
```

KPI accent mapping:
- Green (`text-green-600`): positive metrics (improving, on streak)
- Red (`text-red-600`): negative metrics (worsening, at risk)
- Yellow (`text-yellow-600`): warning thresholds
- Blue (`text-blue-600`): neutral/informational (eligible, target)

KPI rows use `grid grid-cols-2 lg:grid-cols-5 gap-4`.

---

## 11. Badge & Status Patterns

### 11.1 Inline Status Badges

```tsx
<span className="inline-flex items-center gap-1 rounded-full bg-blue-100 dark:bg-blue-900/30 px-2 py-0.5 text-xs font-medium text-blue-700 dark:text-blue-300">
  <Icon className="h-3 w-3" /> Label
</span>
```

Color mapping:
- Blue: eligible, active, info
- Green: good, achieved
- Amber: rebuilding, in-progress, warning
- Red: retracted, failed, danger
- Gray/muted: inactive, none

### 11.2 Delta Badges

```tsx
const cls = delta > 0 ? 'text-green-600' : delta < 0 ? 'text-red-600' : 'text-muted-foreground'
const Icon = delta > 0 ? ArrowUp : delta < 0 ? ArrowDown : Minus
```

Always use `text-xs font-medium` with an inline arrow icon.

---

## 12. Toggle / Filter Controls

For view mode toggles within a panel header:

```tsx
<div className="flex gap-1">
  {options.map(([key, label]) => (
    <button
      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
        active === key
          ? 'bg-primary text-primary-foreground'
          : 'bg-muted text-muted-foreground hover:bg-muted/80'
      }`}
    >
      {label}
    </button>
  ))}
</div>
```

Sort preset buttons use the same pattern. Place toggles in the panel header, right-aligned.

---

## 13. Loading, Empty, and Error States

### Loading
```tsx
<div className="space-y-4 animate-pulse">
  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
    {[...Array(4)].map((_, i) => <div key={i} className="h-24 rounded-lg bg-muted" />)}
  </div>
  <div className="h-64 rounded-lg bg-muted" />
</div>
```

### Empty
```tsx
<div className="text-center text-muted-foreground py-8">No data for the selected period</div>
```

### Error
```tsx
<div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive">
  {error.message}
</div>
```

---

## 14. Scrollbars

Custom thin scrollbars are defined globally (6px wide, rounded 3px thumb):
- Use `scrollbar-dark` class for card-level scrollable areas
- Use `scrollbar-sidebar` class for sidebar navigation
- Both adapt to light/dark mode automatically

---

## 15. Elevation Utilities

Interactive surfaces use overlay-based elevation:
- `hover-elevate` — subtle background overlay on hover
- `active-elevate` — overlay on click
- `hover-elevate-2` / `active-elevate-2` — stronger overlay

These use `::after` pseudo-elements with `--elevate-1` / `--elevate-2` variables. They auto-adapt to light (darken) and dark (lighten) modes.

---

## 16. Accessibility Baseline

Per `frontend-ux-principles.md`:
- Semantic headings and landmarks
- Keyboard navigability for all controls
- Visible focus states (using `focus-visible:ring-1 ring-ring`)
- Sufficient color contrast
- Non-color cues for status (always pair color with icon or text)
- Labels for all form inputs
- Charts must provide text alternatives (summary values or table fallback)

---

## 17. File Organization

```
src/
├── styles/
│   └── globals.css              # CSS variables, base styles, utilities
├── components/
│   ├── ui/                      # shadcn/ui base components (button, card, badge, ...)
│   ├── theme/                   # ThemeProvider, ThemeToggle
│   └── date-range-filter.tsx    # Shared date range picker
├── lib/
│   ├── utils.ts                 # cn() utility
│   └── ag-charts-setup.ts       # AG Charts license + module registration
└── app/
    └── reporting/
        └── dashboards/          # Dashboard pages (self-contained with local components)
```

Dashboard pages may define local helper components (chart wrappers, KPI cards, table bodies) inline when they are page-specific and not reused. Extract to `src/components/` when a pattern is used across 2+ pages.

---

## 18. AG Grid Data Grids

AG Grid is used for interactive data tables that need sorting, filtering, and column management. All AG Grid instances must follow the 24Indoor card-based theme.

### 18.1 Setup & Imports

```tsx
import { AgGridReact } from 'ag-grid-react'
import type { ColDef, ValueFormatterParams } from 'ag-grid-community'
import '@/lib/ag-grid-setup'
import 'ag-grid-community/styles/ag-grid.css'
import 'ag-grid-community/styles/ag-theme-quartz.css'
```

AG Grid Enterprise is configured via `src/lib/ag-grid-setup.ts` (license key + module registration).

### 18.2 Theme Integration

AG Grid uses the `ag-theme-quartz` / `ag-theme-quartz-dark` base themes, customized with the `staff-mix-ag-grid` CSS class that maps AG Grid CSS variables to 24Indoor design tokens.

**Container pattern:**
```tsx
<div className={cn('w-full staff-mix-ag-grid', isDark ? 'ag-theme-quartz-dark' : 'ag-theme-quartz')}
     style={{ height: 460 }}>
  <AgGridReact ... />
</div>
```

**Required AG Grid props:**
```tsx
<AgGridReact
  ref={gridRef}
  rowData={rows}
  columnDefs={colDefs}
  defaultColDef={defaultColDef}
  getRowId={(params) => String(params.data.id_field)}
  theme="legacy"
  animateRows
  suppressRowClickSelection
  pagination={false}
  overlayNoRowsTemplate="No data available"
/>
```

Key points:
- Always set `theme="legacy"` to use the CSS-variable-based theming (not AG Grid's built-in theme engine)
- Always set `getRowId` for stable row identity
- Detect dark mode with the `useIsDark()` hook and switch theme class accordingly

### 18.3 CSS Variables (globals.css)

The `staff-mix-ag-grid` class in `globals.css` maps AG Grid variables to 24Indoor design tokens:

```css
.staff-mix-ag-grid.ag-theme-quartz,
.staff-mix-ag-grid.ag-theme-quartz-dark {
  border: 1px solid hsl(var(--card-border));
  border-radius: calc(var(--radius) - 2px);
  overflow: hidden;
  --ag-font-family: var(--font-sans);
  --ag-font-size: 12px;
  --ag-background-color: hsl(var(--card));
  --ag-foreground-color: hsl(var(--card-foreground));
  --ag-border-color: hsl(var(--border));
  --ag-header-background-color: hsl(var(--muted));
  --ag-header-foreground-color: hsl(var(--foreground));
  --ag-row-border-color: hsl(var(--border));
  --ag-odd-row-background-color: hsl(var(--muted) / 0.18);
  --ag-row-hover-color: hsl(var(--muted) / 0.4);
  --ag-selected-row-background-color: hsl(var(--primary) / 0.16);
  --ag-range-selection-background-color: hsl(var(--primary) / 0.22);
  --ag-input-border-color: hsl(var(--input));
  --ag-input-focus-border-color: hsl(var(--ring));
  --ag-checkbox-checked-color: hsl(var(--primary));
}
```

This ensures the grid blends with the card surface, uses the standard font, and respects light/dark mode.

### 18.4 Default Column Definition

```tsx
const defaultColDef = useMemo<ColDef>(() => ({
  sortable: true,
  filter: true,
  floatingFilter: true,
  resizable: true,
  suppressHeaderMenuButton: false,
}), [])
```

- Floating filters provide inline filter inputs directly below headers
- Use `filter: 'agNumberColumnFilter'` for numeric columns
- Text columns use the default text filter

### 18.5 Grid Footer

Every AG Grid instance should include a footer row with a record count and Reset/Clear controls:

```tsx
<div className="space-y-2">
  <div className={cn('w-full staff-mix-ag-grid', isDark ? 'ag-theme-quartz-dark' : 'ag-theme-quartz')}
       style={{ height: 460 }}>
    <AgGridReact ... />
  </div>
  <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
    <span>{total} records</span>
    <div className="flex items-center gap-2">
      <Button variant="outline" size="sm" className="h-6 text-xs" onClick={resetFilters}>Reset filters</Button>
      <Button variant="outline" size="sm" className="h-6 text-xs" onClick={clearSorting}>Clear sorting</Button>
    </div>
  </div>
</div>
```

Reset/clear handlers:
```tsx
const resetFilters = () => {
  const api = gridRef.current?.api
  if (!api) return
  api.setFilterModel(null)
  api.onFilterChanged()
}

const clearSorting = () => {
  const api = gridRef.current?.api
  if (!api) return
  api.applyColumnState({ defaultState: { sort: null } })
}
```

### 18.6 Conditional Cell Styling

For heatmap-style cells (e.g., diverging positive/negative values), use `cellStyle` on the column definition:

```tsx
cellStyle: (params) => {
  const val = Number(params.value ?? 0)
  if (val === 0) return {}
  const intensity = Math.min(Math.abs(val) / 8, 1)
  const bg = val > 0
    ? `rgba(16, 185, 129, ${0.12 + intensity * 0.38})`   // emerald
    : `rgba(239, 68, 68, ${0.12 + intensity * 0.38})`     // red
  return { backgroundColor: bg, fontWeight: Math.abs(val) >= 4 ? '600' : 'normal' }
}
```

For threshold-based styling (e.g., cost share warnings):

```tsx
cellStyle: (params) => {
  const val = Number(params.value ?? 0)
  if (val >= 60) return { backgroundColor: 'rgba(239, 68, 68, 0.18)', fontWeight: '600' }  // red
  if (val >= 40) return { backgroundColor: 'rgba(245, 158, 11, 0.15)' }                     // amber
  return {}
}
```

### 18.7 Grid Heights

| Context | Height | Notes |
|---------|--------|-------|
| Employee detail grid | `460px` | ~15-20 visible rows |
| Venue outlier grid | `340px` | ~10 visible rows |
| Compact summary grid | `240px` | ~7 visible rows |

Always use a fixed pixel height via `style={{ height: N }}` on the wrapper div. Avoid `domLayout="autoHeight"` as it bypasses AG Grid's virtual row rendering.
