'use client'

/**
 * Budgetting App Page
 * Shows tiles for Budgetting sub-items
 */

import { DashboardTile } from '@/components/dashboard/DashboardTile'
import { Calculator } from 'lucide-react'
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
    id: 'budget-mapper',
    title: 'Budget Mapper',
    description: 'Map budgets across departments and projects',
    icon: <Calculator className="h-8 w-8" />,
    href: '/departments/finance/budgetting/mapper',
  },
  {
    id: 'budget-builder',
    title: 'Budget Builder',
    description: 'Create and structure new budgets',
    icon: <Calculator className="h-8 w-8" />,
    href: '/departments/finance/budgetting/builder',
  },
  {
    id: 'budget-viewer',
    title: 'Budget Viewer',
    description: 'View and analyze existing budgets',
    icon: <Calculator className="h-8 w-8" />,
    href: '/departments/finance/budgetting/viewer',
  },
]

export default function BudgettingPage() {
  const { t } = useTranslation()
  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-3xl font-bold text-foreground">
          {t('pages.budgetting.title', { defaultValue: 'Budgetting App' })}
        </h1>
        <p className="text-muted-foreground mt-2">
          {t('pages.budgetting.subtitle', { defaultValue: 'Comprehensive budgeting tools for financial planning' })}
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

