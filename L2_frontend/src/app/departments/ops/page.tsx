'use client'

/**
 * Operations Department Page
 * Department-specific tools, dashboards, and resources
 */

import { useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { DashboardTile } from '@/components/dashboard/DashboardTile'
import { Search, Settings, Ticket, KanbanSquare } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePermissions } from '@/hooks/usePermissions'

interface Resource {
  id: string
  title: string
  description: string
  icon: React.ReactNode
  href: string
  type: 'tool' | 'extension' | 'integration' | 'link'
  permission?: string
}

const opsResources: Resource[] = [
  {
    id: 'kanban-board',
    title: 'Kanban Board',
    description: 'Visual workflow management for operations tasks and projects',
    icon: <KanbanSquare className="h-8 w-8" />,
    href: '/departments/ops/kanban',
    type: 'tool',
  },
  {
    id: 'facilities-ticketing',
    title: 'Facilities Ticketing',
    description: 'Create venue-based facilities tickets from the Facilities Matrix path',
    icon: <Ticket className="h-8 w-8" />,
    href: '/departments/ops/facilities-ticketing',
    type: 'tool',
  },
  {
    id: 'employee-management',
    title: 'Employee Management',
    description: 'Request and approve employee lifecycle (new, extension, change, ending) for your venues',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
      </svg>
    ),
    href: '/departments/ops/employee-management',
    type: 'tool',
    permission: 'hr-employee-management.read',
  },
]

export default function OpsPage() {
  const { t } = useTranslation()
  const { hasPermission } = usePermissions()
  const [searchQuery, setSearchQuery] = useState('')

  const visibleResources = opsResources.filter(
    (r) => !r.permission || hasPermission(r.permission)
  )
  const filteredResources = visibleResources.filter(
    (resource) =>
      resource.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      resource.description.toLowerCase().includes(searchQuery.toLowerCase())
  )

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <Settings className="h-6 w-6 text-primary" />
          <h1 className="text-3xl font-bold text-foreground">
            {t('pages.ops.title', { defaultValue: 'Operations Department' })}
          </h1>
        </div>
        <p className="text-muted-foreground">
          {t('pages.ops.subtitle', {
            defaultValue: 'Operations management, performance metrics, and tools for the Ops department',
          })}
        </p>
      </div>

      {/* Quick stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Avg Service Time</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">5m 32s</div>
            <p className="text-xs text-muted-foreground mt-1">-12% from last month</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Order Throughput</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">142/hr</div>
            <p className="text-xs text-muted-foreground mt-1">+8% improvement</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Inventory Alerts</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">3</div>
            <p className="text-xs text-muted-foreground mt-1">Items need restocking</p>
          </CardContent>
        </Card>
      </div>

      {/* Search */}
      <Card>
        <CardContent className="pt-6">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder={t('pages.ops.searchPlaceholder', { defaultValue: 'Search operations resources...' })}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
        </CardContent>
      </Card>

      {/* Resources */}
      <div>
        <h2 className="text-xl font-semibold mb-4">
          {t('pages.ops.toolsTitle', { defaultValue: 'Operations Tools & Integrations' })}
        </h2>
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

