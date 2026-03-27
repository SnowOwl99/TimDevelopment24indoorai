'use client'

/**
 * Reporting Page
 * Shows tiles for Reporting sub-items
 */

import { DashboardTile } from '@/components/dashboard/DashboardTile'
import { useTranslation } from 'react-i18next'

interface Tile {
  id: string
  title: string
  description: string
  icon: React.ReactNode
  href: string
}

const tiles: Tile[] = [
  {
    id: 'dashboards',
    title: 'Dashboards',
    description: 'View and manage reporting dashboards',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
      </svg>
    ),
    href: '/reporting/dashboards',
  },
  {
    id: 'reports',
    title: 'Reports',
    description: 'Generate and view reports',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
    ),
    href: '/reporting/reports',
  },
  {
    id: 'data-pull',
    title: 'Data pull',
    description: 'Extract and download data',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
      </svg>
    ),
    href: '/reporting/data-pull',
  },
]

export default function ReportingPage() {
  const { t } = useTranslation()
  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-3xl font-bold text-foreground">
          {t('pages.reporting.title', { defaultValue: 'Reporting' })}
        </h1>
        <p className="text-muted-foreground mt-2">
          {t('pages.reporting.subtitle', { defaultValue: 'Access reporting tools and dashboards' })}
        </p>
      </div>

      {/* Tiles grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {tiles.map((tile) => (
          <DashboardTile key={tile.id} {...tile} />
        ))}
      </div>
    </div>
  )
}

