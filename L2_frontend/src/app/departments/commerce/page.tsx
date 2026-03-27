'use client'

/**
 * Commerce Department Page
 * Department-specific tools, dashboards, and resources
 */

import { useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { DashboardTile } from '@/components/dashboard/DashboardTile'
import { Search, ShoppingCart, TrendingUp, BarChart3 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

interface Resource {
  id: string
  title: string
  description: string
  icon: React.ReactNode
  href: string
  type: 'tool' | 'extension' | 'integration' | 'link'
}

const commerceResources: Resource[] = [
  {
    id: 'sales-forecasting',
    title: 'Sales Forecasting Tool',
    description: 'Predict future sales trends and demand with AI assistance',
    icon: <BarChart3 className="h-8 w-8" />,
    href: '/departments/commerce/sales-forecasting',
    type: 'tool',
  },
  {
    id: 'pricing-optimizer',
    title: 'Pricing Optimizer',
    description: 'Dynamic pricing tool for product optimization',
    icon: <ShoppingCart className="h-8 w-8" />,
    href: '/departments/commerce/pricing-optimizer',
    type: 'tool',
  },
  {
    id: 'ecommerce-connector',
    title: 'E-commerce Platform Connector',
    description: 'Integration with online sales platforms and marketplaces',
    icon: <ShoppingCart className="h-8 w-8" />,
    href: '/departments/commerce/ecommerce-connector',
    type: 'integration',
  },
  {
    id: 'payment-processor',
    title: 'Payment Processor Integration',
    description: 'Connect with payment gateways and processors',
    icon: <TrendingUp className="h-8 w-8" />,
    href: '/departments/commerce/payment-connector',
    type: 'integration',
  },
]

export default function CommercePage() {
  const { t } = useTranslation()
  const [searchQuery, setSearchQuery] = useState('')

  const filteredResources = commerceResources.filter(
    (resource) =>
      resource.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      resource.description.toLowerCase().includes(searchQuery.toLowerCase())
  )

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <ShoppingCart className="h-6 w-6 text-primary" />
          <h1 className="text-3xl font-bold text-foreground">
            {t('pages.commerce.title', { defaultValue: 'Commerce Department' })}
          </h1>
        </div>
        <p className="text-muted-foreground">
          {t('pages.commerce.subtitle', {
            defaultValue: 'Sales data, product analytics, and commerce tools for the Commerce department',
          })}
        </p>
      </div>

      {/* Quick stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Daily Sales</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">€8,240</div>
            <p className="text-xs text-muted-foreground mt-1">+5.2% from yesterday</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Top Product</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">Pizza Margherita</div>
            <p className="text-xs text-muted-foreground mt-1">142 units sold today</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Avg Order Value</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">€24.50</div>
            <p className="text-xs text-muted-foreground mt-1">+€2.10 from last week</p>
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
              placeholder={t('pages.commerce.searchPlaceholder', { defaultValue: 'Search commerce resources...' })}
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
          {t('pages.commerce.toolsTitle', { defaultValue: 'Commerce Tools & Integrations' })}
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

