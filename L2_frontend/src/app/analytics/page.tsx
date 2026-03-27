'use client'

/**
 * Analytics Page
 * Shows tiles for Analytics sub-items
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
    id: 'ai-analytics',
    title: 'AI Analytics',
    description: 'AI-powered analytics and insights',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
      </svg>
    ),
    href: '/analytics/ai-analytics',
  },
  {
    id: 'actionable-insights',
    title: 'Actionable insights',
    description: 'Get actionable insights from your data',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
      </svg>
    ),
    href: '/analytics/actionable-insights',
  },
]

export default function AnalyticsPage() {
  const { t } = useTranslation()
  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-3xl font-bold text-foreground">
          {t('pages.analytics.title', { defaultValue: 'Analytics' })}
        </h1>
        <p className="text-muted-foreground mt-2">
          {t('pages.analytics.subtitle', { defaultValue: 'Advanced analytics and AI-powered insights' })}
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

