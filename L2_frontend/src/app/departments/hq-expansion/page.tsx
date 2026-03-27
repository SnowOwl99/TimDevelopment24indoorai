'use client'

/**
 * HQ Expansion Department Page
 * Headquarters expansion planning and project management
 */

import { useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { DashboardTile } from '@/components/dashboard/DashboardTile'
import { Search, Building2, DollarSign, Calendar, MapPin } from 'lucide-react'
import { useTranslation } from 'react-i18next'

interface Resource {
  id: string
  title: string
  description: string
  icon: React.ReactNode
  href: string
  type: 'tool' | 'extension' | 'integration' | 'link'
}

const hqExpansionResources: Resource[] = [
  {
    id: 'project-management',
    title: 'Project Management Tool',
    description: 'Track HQ expansion projects, budgets, and timelines',
    icon: <Calendar className="h-8 w-8" />,
    href: '/departments/hq-expansion/project-management',
    type: 'tool',
  },
  {
    id: 'approval-workflow',
    title: 'Approval Workflow',
    description: 'Manage HQ expansion approval processes and workflows',
    icon: <DollarSign className="h-8 w-8" />,
    href: '/departments/hq-expansion/approval-workflow',
    type: 'tool',
  },
  {
    id: 'location-planning',
    title: 'Location Planning',
    description: 'Plan and analyze potential HQ expansion locations',
    icon: <MapPin className="h-8 w-8" />,
    href: '/departments/hq-expansion/location-planning',
    type: 'tool',
  },
  {
    id: 'project-software',
    title: 'Project Management Software Connector',
    description: 'Integration with project management tools (Asana, Jira, MS Project)',
    icon: <Building2 className="h-8 w-8" />,
    href: '/departments/hq-expansion/project-software-connector',
    type: 'integration',
  },
  {
    id: 'vendor-connector',
    title: 'Vendor Management Connector',
    description: 'Connect with vendor systems for expansion project tracking',
    icon: <Building2 className="h-8 w-8" />,
    href: '/departments/hq-expansion/vendor-connector',
    type: 'integration',
  },
]

export default function HQExpansionPage() {
  const { t } = useTranslation()
  const [searchQuery, setSearchQuery] = useState('')

  const filteredResources = hqExpansionResources.filter(
    (resource) =>
      resource.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      resource.description.toLowerCase().includes(searchQuery.toLowerCase())
  )

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <Building2 className="h-6 w-6 text-primary" />
          <h1 className="text-3xl font-bold text-foreground">
            {t('pages.hqExpansion.title', { defaultValue: 'HQ Expansion Department' })}
          </h1>
        </div>
        <p className="text-muted-foreground">
          {t('pages.hqExpansion.subtitle', {
            defaultValue: 'Headquarters expansion planning, project management, and location analysis',
          })}
        </p>
      </div>

      {/* Quick stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Expansion Budget</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">€2.4M</div>
            <p className="text-xs text-muted-foreground mt-1">Q1 2024 allocation</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Spent This Quarter</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">€1.8M</div>
            <p className="text-xs text-muted-foreground mt-1">75% of budget</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Active Projects</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">12</div>
            <p className="text-xs text-muted-foreground mt-1">3 require approval</p>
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
              placeholder={t('pages.hqExpansion.searchPlaceholder', { defaultValue: 'Search HQ expansion resources...' })}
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
          {t('pages.hqExpansion.toolsTitle', { defaultValue: 'HQ Expansion Tools & Integrations' })}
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

