'use client'

/**
 * HR Department Page
 * Selector dashboard: all HR pages as pillars (Kanban, Employee Management, etc.)
 */

import { useState, useMemo } from 'react'
import { Card, CardContent, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { DashboardTile } from '@/components/dashboard/DashboardTile'
import { usePermissions } from '@/hooks/usePermissions'
import { Search, Users, KanbanSquare, UserCog, LayoutDashboard } from 'lucide-react'
import { useTranslation } from 'react-i18next'

interface Resource {
  id: string
  title: string
  description: string
  icon: React.ReactNode
  href: string
  type: 'tool' | 'extension' | 'integration' | 'link'
  permission?: string
}

const hrResources: Resource[] = [
  {
    id: 'dashboard',
    title: 'Dashboard',
    description: 'Headcount, contract expiry, onboarding pipeline, and salary overview',
    icon: <LayoutDashboard className="h-8 w-8" />,
    href: '/departments/hr/dashboard',
    type: 'tool',
    permission: 'hr-overview.read',
  },
  {
    id: 'kanban',
    title: 'Kanban Board',
    description: 'Visual workflow management for HR tasks and projects',
    icon: <KanbanSquare className="h-8 w-8" />,
    href: '/departments/hr/kanban',
    type: 'tool',
  },
  {
    id: 'employee-management',
    title: 'Employee Management',
    description: 'Employee requests, contract mapping, salary mappings, and employee types',
    icon: <UserCog className="h-8 w-8" />,
    href: '/departments/hr/employee-management',
    type: 'tool',
    permission: 'hr-overview.read',
  },
]

export default function HrPage() {
  const { t } = useTranslation()
  const { hasPermission } = usePermissions()
  const [searchQuery, setSearchQuery] = useState('')

  const visibleResources = useMemo(
    () =>
      hrResources.filter((r) => {
        if (r.permission && !hasPermission(r.permission)) return false
        return true
      }),
    [hasPermission]
  )

  const filteredResources = visibleResources.filter(
    (resource) =>
      resource.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      resource.description.toLowerCase().includes(searchQuery.toLowerCase())
  )

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 mb-2">
          <Users className="h-6 w-6 text-primary" />
          <h1 className="text-3xl font-bold text-foreground">{t('navigation.hr', { defaultValue: 'HR' })}</h1>
        </div>
        <p className="text-muted-foreground">
          {t('pages.hr.subtitle', { defaultValue: 'People operations, staffing, and HR workflow tools' })}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-6">
            <CardDescription>Active workflows</CardDescription>
            <div className="text-2xl font-bold mt-1">—</div>
            <p className="text-xs text-muted-foreground mt-1">Tracked on Kanban</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <CardDescription>Open actions</CardDescription>
            <div className="text-2xl font-bold mt-1">—</div>
            <p className="text-xs text-muted-foreground mt-1">Assigned per stream</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <CardDescription>Recurring cycles</CardDescription>
            <div className="text-2xl font-bold mt-1">—</div>
            <p className="text-xs text-muted-foreground mt-1">Planning view enabled</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder={t('pages.hr.searchPlaceholder', { defaultValue: 'Search HR resources...' })}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
        </CardContent>
      </Card>

      <div>
        <h2 className="text-xl font-semibold mb-4">{t('pages.common.toolsTitle', { defaultValue: 'Tools' })}</h2>
        {filteredResources.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredResources.map((resource) => (
              <DashboardTile key={resource.id} {...resource} />
            ))}
          </div>
        ) : (
          <Card>
            <CardContent className="pt-6">
              <div className="text-center py-12">
                <Search className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-muted-foreground">
                  {t('pages.common.noResourcesFound', { defaultValue: 'No resources found matching your search.' })}
                </p>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}

