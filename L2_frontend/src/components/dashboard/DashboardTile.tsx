'use client'

/**
 * Dashboard Tile Component
 * Reusable tile for dashboard grid
 */

import Link from 'next/link'
import { useTranslation } from 'react-i18next'

interface DashboardTileProps {
  id: string
  title: string
  description: string
  icon: React.ReactNode
  href?: string
}

export function DashboardTile({ title, description, icon, href }: DashboardTileProps) {
  const { t } = useTranslation()
  const content = (
    <div className="bg-card border border-card-border rounded-lg p-6 hover:shadow-lg hover-elevate transition-all duration-200 h-full flex flex-col">
      <div className="flex items-start justify-between mb-4">
        <div className="p-2 rounded-lg bg-primary/10 text-primary">
          {icon}
        </div>
      </div>
      <h3 className="text-lg font-semibold text-foreground mb-2">{title}</h3>
      <p className="text-sm text-muted-foreground flex-1">{description}</p>
      {href && (
        <div className="mt-4 flex items-center text-sm text-primary font-medium">
          <span>{t('common.open', { defaultValue: 'Open' })}</span>
          <svg className="ml-1 h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </div>
      )}
    </div>
  )

  if (href) {
    return (
      <Link href={href} className="block h-full">
        {content}
      </Link>
    )
  }

  return content
}

