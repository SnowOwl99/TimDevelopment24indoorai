# Features

Feature modules for the 24Indoor.AI frontend.

## Structure

Each feature module should be self-contained with:
- Components specific to that feature
- Hooks for feature-specific logic
- Types/interfaces for feature data
- Utilities for feature-specific operations

## Feature Modules

- **dashboards/** - Dashboard views and components
- **tools/** - Analysis and reporting tools
- (Additional features as needed)

## Example Structure

```
features/
  dashboards/
    components/
      dashboard-card.tsx
      kpi-widget.tsx
    hooks/
      use-dashboard-data.ts
    types.ts
    utils.ts
```

