'use client'

/**
 * Email landing page
 * Panel selector for Templates, Builder, Mailing Rules (like Job Control)
 */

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

const tiles: Tile[] = [
  {
    id: 'templates',
    title: 'Templates',
    description: 'Manage email templates and versions (content, variables)',
    permission: 'admin.email.read',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
      </svg>
    ),
    href: '/admin/email-templates',
  },
  {
    id: 'builder',
    title: 'Builder',
    description: 'Visual drag-and-drop email template builder with brand integration',
    permission: 'admin.email.write',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
      </svg>
    ),
    href: '/admin/email-builder',
  },
  {
    id: 'mailing-rules',
    title: 'Mailing Rules',
    description: 'Configure email workflow rules and triggers (when and to whom)',
    permission: 'admin.mailing.read',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
      </svg>
    ),
    href: '/admin/mailing-rules',
  },
]

export default function EmailPage() {
  const { t } = useTranslation()
  const { hasPermission } = usePermissions()

  const visibleTiles = tiles.filter((tile) => {
    if (tile.permission) return hasPermission(tile.permission)
    return true
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">
          {t('navigation.email', { defaultValue: 'Email' })}
        </h1>
        <p className="text-muted-foreground mt-2">
          {t('pages.email.subtitle', {
            defaultValue: 'Templates, visual builder, and mailing rules',
          })}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {visibleTiles.map((tile) => (
          <DashboardTile key={tile.id} {...tile} />
        ))}
      </div>
    </div>
  )
}
