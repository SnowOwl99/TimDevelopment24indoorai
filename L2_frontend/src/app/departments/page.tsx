'use client'

/**
 * Departments Page
 * Shows tiles for Department sub-items. Only departments the user is allowed to access are shown.
 */

import { useMemo } from 'react'
import { DashboardTile } from '@/components/dashboard/DashboardTile'
import { useDepartmentAccess } from '@/hooks/useDepartmentAccess'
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
    id: 'facilities',
    title: 'Facilities',
    description: 'Facility operations, maintenance, and planning',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 21h18M5 21V8l7-5 7 5v13M9 14h6M9 18h6" />
      </svg>
    ),
    href: '/departments/facilities',
  },
  {
    id: 'finance',
    title: 'Finance',
    description: 'Financial data and reports',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    href: '/departments/finance',
  },
  {
    id: 'hr',
    title: 'HR',
    description: 'People operations, staffing, and HR workflows',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5V4H2v16h5m10 0v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6m10 0H7m3-10h4m-4 4h4" />
      </svg>
    ),
    href: '/departments/hr',
  },
  {
    id: 'it-development',
    title: 'IT & Development',
    description: 'Development, infrastructure, and IT tools',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
      </svg>
    ),
    href: '/departments/it-development',
  },
  {
    id: 'ops',
    title: 'Ops',
    description: 'Operations management and tools',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
    href: '/departments/ops',
  },
  {
    id: 'marketing',
    title: 'Marketing',
    description: 'Marketing analytics and campaigns',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
      </svg>
    ),
    href: '/departments/marketing',
  },
  {
    id: 'commerce',
    title: 'Commerce',
    description: 'Commerce and sales data',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
      </svg>
    ),
    href: '/departments/commerce',
  },
  {
    id: 'service-centre',
    title: 'Service Centre/Sales',
    description: 'Service centre and sales management',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
      </svg>
    ),
    href: '/departments/service-centre',
  },
  {
    id: 'hq-expansion',
    title: 'HQ Expansion',
    description: 'Headquarters expansion planning and project management',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
      </svg>
    ),
    href: '/departments/hq-expansion',
  },
]

export default function DepartmentsPage() {
  const { t } = useTranslation()
  const { canAccessDepartment } = useDepartmentAccess()
  const visibleTiles = useMemo(
    () => tiles.filter((tile) => canAccessDepartment(tile.id)),
    [canAccessDepartment]
  )

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-3xl font-bold text-foreground">
          {t('pages.departments.title', { defaultValue: 'Departments' })}
        </h1>
        <p className="text-muted-foreground mt-2">
          {t('pages.departments.subtitle', { defaultValue: 'Access department-specific tools and resources' })}
        </p>
      </div>

      {/* Tiles grid – only departments the user is allowed to access */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {visibleTiles.map((tile) => (
          <DashboardTile key={tile.id} {...tile} />
        ))}
      </div>
    </div>
  )
}

