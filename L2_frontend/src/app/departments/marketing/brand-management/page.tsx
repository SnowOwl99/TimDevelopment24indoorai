'use client'

/**
 * Marketing > Brand Management landing
 * Panel selector: Brand mapping & creator, Brand asset management
 * Gated by marketing.brands.read.
 */

import { DashboardTile } from '@/components/dashboard/DashboardTile'
import { useTranslation } from 'react-i18next'
import { usePermissions } from '@/hooks/usePermissions'
import Link from 'next/link'
import { Button } from '@/components/ui/button'

const tiles = [
  {
    id: 'brand-mapping',
    title: 'Brand mapping',
    description: 'Create and manage brands, assign venues to brands',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
      </svg>
    ),
    href: '/departments/marketing/brand-management/brand-mapping',
  },
  {
    id: 'asset-management',
    title: 'Brand asset management',
    description: 'Upload and manage headers, logos, and other brand assets (stored in blob)',
    icon: (
      <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
    ),
    href: '/departments/marketing/brand-management/asset-management',
  },
]

export default function BrandManagementPage() {
  const { t } = useTranslation()
  const { hasPermission } = usePermissions()
  const canAccess = hasPermission('marketing.brands.read')

  if (!canAccess) {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-bold text-foreground">
          {t('navigation.brand_management', { defaultValue: 'Brand Management' })}
        </h1>
        <p className="text-muted-foreground">
          You don&apos;t have access to brand management. Request <code className="text-xs bg-muted px-1 rounded">marketing.brands.read</code> from your administrator.
        </p>
        <Button variant="outline" asChild>
          <Link href="/departments/marketing">Back to Marketing</Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">
          {t('navigation.brand_management', { defaultValue: 'Brand Management' })}
        </h1>
        <p className="text-muted-foreground mt-2">
          {t('pages.brandManagement.subtitle', {
            defaultValue: 'Brand mapping, creator, and asset management (L5f blob)',
          })}
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {tiles.map((tile) => (
          <DashboardTile key={tile.id} {...tile} />
        ))}
      </div>
    </div>
  )
}
