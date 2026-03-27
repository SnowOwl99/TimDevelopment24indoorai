'use client'

/**
 * Admin Page
 * Shows tiles for Admin sub-items
 * Filters tiles based on user permissions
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
  permission?: string // Optional permission required to see this tile
}

const tiles: Tile[] = [
  {
    id: 'role-management',
    title: 'Role management',
    description: 'Manage user roles and permissions',
    permission: 'roles.read', // Required to see this tile
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
      </svg>
    ),
    href: '/admin/role-management',
  },
  {
    id: 'user-management',
    title: 'User management',
    description: 'Manage users and accounts',
    permission: 'users.read', // Required to see this tile
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
      </svg>
    ),
    href: '/admin/user-management',
  },
  {
    id: 'venue-management',
    title: 'Venue management',
    description: 'Manage venues and locations',
    permission: 'admin.venues.read',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
      </svg>
    ),
    href: '/admin/venue-management',
  },
  {
    id: 'session-management',
    title: 'Session management',
    description: 'Manage user sessions and authentication',
    permission: 'admin.sessions.read',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    href: '/admin/session-management',
  },
  {
    id: 'job-control',
    title: 'Job control',
    description: 'Manage background jobs, schedules, runs, and capacity',
    permission: 'admin.job_control.read',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
    ),
    href: '/admin/job-control',
  },
  {
    id: 'integrations',
    title: 'Integrations',
    description: 'OAuth providers (e.g. Loket): connect, disconnect, refresh',
    permission: 'admin.integrations.read',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
      </svg>
    ),
    href: '/admin/integrations',
  },
  {
    id: 'email',
    title: 'Email',
    description: 'Templates, visual builder, and mailing rules',
    permission: 'admin.email.read',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
      </svg>
    ),
    href: '/admin/email',
  },
]

export default function AdminPage() {
  const { t } = useTranslation()
  const { hasPermission } = usePermissions()

  // Filter tiles based on permissions
  const visibleTiles = tiles.filter((tile) => {
    // If tile has permission requirement, check it
    if (tile.permission) {
      return hasPermission(tile.permission)
    }
    // If no permission specified, show it
    return true
  })

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-3xl font-bold text-foreground">
          {t('pages.admin.title', { defaultValue: 'Admin' })}
        </h1>
        <p className="text-muted-foreground mt-2">
          {t('pages.admin.subtitle', { defaultValue: 'Administrative tools and system management' })}
        </p>
      </div>

      {/* Tiles grid */}
      {visibleTiles.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleTiles.map((tile) => (
            <DashboardTile key={tile.id} {...tile} />
          ))}
        </div>
      ) : (
        <div className="text-center py-12">
          <p className="text-muted-foreground">
            {t('pages.admin.noAccess', { defaultValue: "You don't have permission to access any admin features." })}
          </p>
        </div>
      )}
    </div>
  )
}

