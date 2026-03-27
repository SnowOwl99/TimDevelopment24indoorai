'use client'

/**
 * Facilities Department Page
 * Department-specific tools: Kanban board
 */

import { useState } from 'react'
import { Card, CardContent, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { DashboardTile } from '@/components/dashboard/DashboardTile'
import { Search, Building2, KanbanSquare, Grid3X3, Ticket, ClipboardList } from 'lucide-react'
import { useTranslation } from 'react-i18next'

interface Resource {
  id: string
  title: string
  description: string
  icon: React.ReactNode
  href: string
  type: 'tool' | 'extension' | 'integration' | 'link'
}

const facilitiesResources: Resource[] = [
  {
    id: 'matrix',
    title: 'Matrix',
    description: 'Overview of facilities by location and category (maintenance, inspections, vendors)',
    icon: <Grid3X3 className="h-8 w-8" />,
    href: '/departments/facilities/matrix',
    type: 'tool',
  },
  {
    id: 'tickets',
    title: 'Tickets',
    description: 'Manage maintenance and work-order tickets across venues',
    icon: <Ticket className="h-8 w-8" />,
    href: '/departments/facilities/tickets',
    type: 'tool',
  },
  {
    id: 'kanban',
    title: 'Kanban Board',
    description: 'Visual workflow management for facilities tasks and projects',
    icon: <KanbanSquare className="h-8 w-8" />,
    href: '/departments/facilities/kanban',
    type: 'tool',
  },
  {
    id: 'preventive',
    title: 'Preventive Tasks',
    description: 'Scheduled maintenance, inspections, and compliance — calendar and list views',
    icon: <ClipboardList className="h-8 w-8" />,
    href: '/departments/facilities/preventive',
    type: 'tool',
  },
]

export default function FacilitiesPage() {
  const { t } = useTranslation()
  const [searchQuery, setSearchQuery] = useState('')

  const filteredResources = facilitiesResources.filter(
    (resource) =>
      resource.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      resource.description.toLowerCase().includes(searchQuery.toLowerCase())
  )

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 mb-2">
          <Building2 className="h-6 w-6 text-primary" />
          <h1 className="text-3xl font-bold text-foreground">
            {t('navigation.facilities', { defaultValue: 'Facilities' })}
          </h1>
        </div>
        <p className="text-muted-foreground">
          {t('pages.facilities.subtitle', { defaultValue: 'Facilities operations, maintenance, and planning workflows' })}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-6">
            <CardDescription>Active tickets</CardDescription>
            <div className="text-2xl font-bold mt-1">-</div>
            <p className="text-xs text-muted-foreground mt-1">Tracked on Kanban</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <CardDescription>Planned maintenance</CardDescription>
            <div className="text-2xl font-bold mt-1">-</div>
            <p className="text-xs text-muted-foreground mt-1">Managed by stream</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <CardDescription>Open vendor actions</CardDescription>
            <div className="text-2xl font-bold mt-1">-</div>
            <p className="text-xs text-muted-foreground mt-1">Visible in planning view</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder={t('pages.facilities.searchPlaceholder', { defaultValue: 'Search facilities resources...' })}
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

