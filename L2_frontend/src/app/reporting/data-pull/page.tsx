'use client'

import { DashboardTile } from '@/components/dashboard/DashboardTile'
import { usePermissions } from '@/hooks/usePermissions'
import { useTranslation } from 'react-i18next'

interface Tile {
  id: string
  title: string
  description: string
  icon: React.ReactNode
  href: string
  permission?: string
}

export default function DataPullPage() {
  const { t } = useTranslation()
  const { hasPermission } = usePermissions()

  const tiles: Tile[] = [
    {
      id: 'budget-prognosis',
      title: t('pages.dataPull.budgetPrognosis.title', { defaultValue: 'Budget Prognosis' }),
      description: t('pages.dataPull.budgetPrognosis.description', {
        defaultValue: 'Upload budgeted hours and personnel costs per venue',
      }),
      permission: 'data-pull.read',
      icon: (
        <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z"
          />
        </svg>
      ),
      href: '/reporting/data-pull/budget-prognosis',
    },
  ]

  const visibleTiles = tiles.filter((tile) => {
    if (tile.permission) {
      return hasPermission(tile.permission)
    }
    return true
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">
          {t('pages.dataPull.title', { defaultValue: 'Data Pull' })}
        </h1>
        <p className="text-muted-foreground mt-2">
          {t('pages.dataPull.subtitle', { defaultValue: 'Upload and manage external data sources' })}
        </p>
      </div>

      {visibleTiles.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleTiles.map((tile) => (
            <DashboardTile key={tile.id} {...tile} />
          ))}
        </div>
      ) : (
        <div className="text-center py-12">
          <p className="text-muted-foreground">
            {t('pages.dataPull.noAccess', {
              defaultValue: "You don't have permission to access data pull features.",
            })}
          </p>
        </div>
      )}
    </div>
  )
}
