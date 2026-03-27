# App Router Pages Structure

This directory follows Next.js App Router conventions. Each route is defined by a `page.tsx` file in a directory.

## Current Structure

```
src/app/
├── page.tsx              # Root route: / (Landing page)
├── layout.tsx            # Root layout (wraps all pages)
└── auth/
    └── callback/
        └── page.tsx      # Route: /auth/callback (OAuth callback)
```

## Page Organization Pattern

**Keep pages organized in subdirectories by feature/domain:**

### Authentication Pages
- `/auth/callback` → `auth/callback/page.tsx` ✅ (already exists)
- `/auth/login` → `auth/login/page.tsx` (if needed)
- `/auth/logout` → `auth/logout/page.tsx` (if needed)

### Dashboard Pages
- `/start` → `start/page.tsx`
- `/reporting` → `reporting/page.tsx`
- `/analytics` → `analytics/page.tsx`
- `/departments` → `departments/page.tsx`
- `/admin` → `admin/page.tsx`

### Feature Pages
- `/tools` → `tools/page.tsx`
- `/tools/calculator` → `tools/calculator/page.tsx`
- `/tools/reports` → `tools/reports/page.tsx`

### Other Pages
- `/profile` → `profile/page.tsx`
- `/settings` → `settings/page.tsx`
- `/help` → `help/page.tsx`

## Rules

1. **Root page stays at root**: `src/app/page.tsx` serves `/` (the landing page)
2. **All other pages go in subdirectories**: Keep related pages grouped by feature
3. **Each route needs a `page.tsx`**: The file must be named `page.tsx` to be a route
4. **Layouts are optional**: Add `layout.tsx` in a directory to wrap that route segment
5. **Use descriptive directory names**: Match the URL path structure

## Examples

### Creating a new header page:
```
src/app/start/
├── layout.tsx    # Layout for all /start/* routes
└── page.tsx      # /start route (shows tiles for sub-items)
```

### Creating a nested route:
```
src/app/reporting/dashboards/page.tsx  → Route: /reporting/dashboards
```

### Adding a layout for a section:
```
src/app/reporting/
├── layout.tsx    # Layout for all /reporting/* routes
└── page.tsx      # /reporting route (shows tiles for sub-items)
```

