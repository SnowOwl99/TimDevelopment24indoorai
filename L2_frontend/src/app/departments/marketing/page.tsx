'use client'

/**
 * Marketing Department Page
 * Brand management and assets (campaign tools removed per restructuring)
 */

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { DashboardTile } from '@/components/dashboard/DashboardTile'
import { Megaphone, Palette } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export default function MarketingPage() {
  const { t } = useTranslation()

  const resources = [
    {
      id: 'brand-management',
      title: t('pages.marketing.brandManagementTitle', { defaultValue: 'Brand Management' }),
      description: t('pages.marketing.brandManagementDescription', {
        defaultValue: 'Brand mapping and asset management (headers, logos) in blob storage',
      }),
      icon: <Palette className="h-8 w-8" />,
      href: '/departments/marketing/brand-management',
    },
  ]

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 mb-2">
          <Megaphone className="h-6 w-6 text-primary" />
          <h1 className="text-3xl font-bold text-foreground">
            {t('pages.marketing.title', { defaultValue: 'Marketing Department' })}
          </h1>
        </div>
        <p className="text-muted-foreground">
          {t('pages.marketing.subtitle', {
            defaultValue: 'Brand management, assets, and marketing operations',
          })}
        </p>
      </div>

      <div>
        <h2 className="text-xl font-semibold mb-4">
          {t('pages.marketing.toolsTitle', { defaultValue: 'Marketing Tools' })}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {resources.map((resource) => (
            <DashboardTile key={resource.id} {...resource} />
          ))}
        </div>
      </div>
    </div>
  )
}
