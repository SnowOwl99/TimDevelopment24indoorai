import type { MetadataRoute } from 'next'

// NOTE:
// - Keep this list in sync with concrete `src/app/**/page.tsx` routes.
// - Exclude dynamic routes (`[id]`) and callback-only routes that should not be indexed.
// - This sitemap intentionally reflects product/admin pages that have first-class UI entry points.
const ROUTES = [
  '/',
  '/admin',
  '/admin/job-control',
  '/admin/job-control/capacity',
  '/admin/job-control/jobs',
  '/admin/job-control/runs',
  '/admin/job-control/schedules',
  '/admin/role-management',
  '/admin/session-management',
  '/admin/user-management',
  '/admin/venue-management',
  '/analytics',
  '/analytics/actionable-insights',
  '/analytics/ai-analytics',
  '/auth/callback',
  '/departments',
  '/departments/commerce',
  '/departments/facilities',
  '/departments/facilities/kanban',
  '/departments/facilities/matrix',
  '/departments/facilities/preventive',
  '/departments/facilities/tickets',
  '/departments/finance',
  '/departments/finance/contracts',
  '/departments/finance/kanban',
  '/departments/hq-expansion',
  '/departments/hr',
  '/departments/hr/kanban',
  '/departments/it-development',
  '/departments/it-development/ideas',
  '/departments/it-development/kanban',
  '/departments/marketing',
  '/departments/marketing/brand-shop-management',
  '/departments/marketing/design',
  '/departments/marketing/design/brand-portal-manager',
  '/departments/marketing/design/branding-studio',
  '/departments/ops',
  '/departments/ops/facilities-ticketing',
  '/departments/ops/kanban',
  '/departments/service-centre',
  '/privacy',
  '/profile',
  '/reporting',
  '/reporting/dashboards',
  '/reporting/dashboards/facilities-tickets',
  '/reporting/dashboards/facilities-tickets/asset-intelligence',
  '/reporting/dashboards/facilities-tickets/financials',
  '/reporting/dashboards/facilities-tickets/preventive-analytics',
  '/reporting/dashboards/facilities-tickets/sla-performance',
  '/reporting/dashboards/kitchen-efficiency',
  '/reporting/dashboards/staff-insights',
  '/reporting/dashboards/staff-insights/analysis',
  '/reporting/dashboards/staff-insights/analysis/administration',
  '/reporting/dashboards/staff-insights/analysis/compliance',
  '/reporting/dashboards/staff-insights/analysis/descriptives',
  '/reporting/dashboards/staff-insights/analysis/hr',
  '/reporting/dashboards/staff-insights/analysis/planning',
  '/reporting/dashboards/staff-insights/analysis/productivity',
  '/reporting/dashboards/staff-insights/analysis/stability',
  '/reporting/dashboards/staff-insights/departments',
  '/reporting/dashboards/staff-insights/employees',
  '/reporting/dashboards/staff-insights/overview',
  '/reporting/dashboards/staff-insights/sickness-leave',
  '/reporting/reports',
  '/reporting/reports/create',
  '/start',
  '/start/brand-portal',
  '/start/brand-store',
  '/start/faq',
  '/start/manuals',
  '/terms',
] as const

export default function sitemap(): MetadataRoute.Sitemap {
  // `NEXT_PUBLIC_APP_URL` must point to the canonical host in each environment.
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'
  // Use one timestamp for the generated snapshot to avoid per-route drift.
  const lastModified = new Date()

  return ROUTES.map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified,
  }))
}

