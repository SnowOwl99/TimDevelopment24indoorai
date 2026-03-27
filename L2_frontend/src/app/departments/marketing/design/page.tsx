'use client'

/**
 * Design Page
 * Marketing design tools and resources
 */

import { DashboardTile } from '@/components/dashboard/DashboardTile'
import { Palette, Image as ImageIcon, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'

const designTools = [
  {
    id: 'brand-portal-manager',
    title: 'Brand Portal Manager',
    description: 'Manage brand assets, fonts, images, videos, and assign categories and tags',
    icon: <ImageIcon className="h-8 w-8" />,
    href: '/departments/marketing/design/brand-portal-manager',
  },
  {
    id: 'branding-studio',
    title: 'Branding Studio',
    description: 'Create custom posters, banners, and marketing materials with brand assets',
    icon: <Sparkles className="h-8 w-8" />,
    href: '/departments/marketing/design/branding-studio',
  },
]

export default function DesignPage() {
  const { t } = useTranslation()
  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <Palette className="h-6 w-6 text-primary" />
          <h1 className="text-3xl font-bold text-foreground">
            {t('pages.design.title', { defaultValue: 'Design' })}
          </h1>
        </div>
        <p className="text-muted-foreground">
          {t('pages.design.subtitle', { defaultValue: 'Design tools and resources for creating marketing materials' })}
        </p>
      </div>

      {/* Tools grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {designTools.map((tool) => (
          <DashboardTile key={tool.id} {...tool} />
        ))}
      </div>
    </div>
  )
}

