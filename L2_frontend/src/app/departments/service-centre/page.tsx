'use client'

/**
 * Service Centre/Sales Department Page
 * Department-specific tools, dashboards, and resources
 */

import { useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { DashboardTile } from '@/components/dashboard/DashboardTile'
import { Search, Headphones, Users, MessageSquare } from 'lucide-react'
import { useTranslation } from 'react-i18next'

interface Resource {
  id: string
  title: string
  description: string
  icon: React.ReactNode
  href: string
  type: 'tool' | 'extension' | 'integration' | 'link'
}

const serviceCentreResources: Resource[] = [
  {
    id: 'ticket-management',
    title: 'Ticket Management System',
    description: 'Manage customer service tickets, inquiries, and support requests',
    icon: <MessageSquare className="h-8 w-8" />,
    href: '/departments/service-centre/ticket-management',
    type: 'tool',
  },
  {
    id: 'crm-connector',
    title: 'CRM Integration',
    description: 'Connect with CRM systems (Salesforce, HubSpot) for customer data',
    icon: <Users className="h-8 w-8" />,
    href: '/departments/service-centre/crm-connector',
    type: 'integration',
  },
  {
    id: 'live-chat',
    title: 'Live Chat Connector',
    description: 'Integration with live chat platforms for real-time support',
    icon: <MessageSquare className="h-8 w-8" />,
    href: '/departments/service-centre/live-chat-connector',
    type: 'integration',
  },
  {
    id: 'feedback-collector',
    title: 'Feedback Collection Tool',
    description: 'Collect and manage customer feedback and satisfaction surveys',
    icon: <Headphones className="h-8 w-8" />,
    href: '/departments/service-centre/feedback-collector',
    type: 'tool',
  },
]

export default function ServiceCentrePage() {
  const { t } = useTranslation()
  const [searchQuery, setSearchQuery] = useState('')

  const filteredResources = serviceCentreResources.filter(
    (resource) =>
      resource.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      resource.description.toLowerCase().includes(searchQuery.toLowerCase())
  )

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <Headphones className="h-6 w-6 text-primary" />
          <h1 className="text-3xl font-bold text-foreground">
            {t('navigation.service_centre_sales', { defaultValue: 'Service Centre/Sales' })}
          </h1>
        </div>
        <p className="text-muted-foreground">
          {t('pages.serviceCentre.subtitle', {
            defaultValue: 'Customer service management, support tools, and sales resources',
          })}
        </p>
      </div>

      {/* Quick stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Open Tickets</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">24</div>
            <p className="text-xs text-muted-foreground mt-1">8 high priority</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Avg Resolution Time</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">2h 15m</div>
            <p className="text-xs text-muted-foreground mt-1">-18% from last week</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Customer Satisfaction</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">4.6/5</div>
            <p className="text-xs text-muted-foreground mt-1">Based on 342 reviews</p>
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
              placeholder={t('pages.serviceCentre.searchPlaceholder', { defaultValue: 'Search service centre resources...' })}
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
          {t('pages.serviceCentre.toolsTitle', { defaultValue: 'Service Centre Tools & Integrations' })}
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

