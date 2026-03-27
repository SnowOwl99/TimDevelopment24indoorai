'use client'

import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, Mail } from 'lucide-react'
import { Button } from '@/components/ui/button'

const BASE = '/departments/finance/invoice-router'

const TAB_ROUTES = [
  { segment: '', labelKey: 'invoiceRouter.tabs.queue', defaultLabel: 'Queue' },
  { segment: 'explorer', labelKey: 'invoiceRouter.tabs.explorer', defaultLabel: 'Explorer' },
  { segment: 'history', labelKey: 'invoiceRouter.tabs.history', defaultLabel: 'History' },
  { segment: 'reminders', labelKey: 'invoiceRouter.tabs.reminders', defaultLabel: 'Reminders' },
  { segment: 'config', labelKey: 'invoiceRouter.tabs.config', defaultLabel: 'Configuration' },
] as const

export function InvoiceRouterLayout({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation()
  const pathname = usePathname() ?? ''
  const relativePath = pathname.replace(BASE, '').replace(/^\//, '')

  return (
    <div className="flex flex-col h-full gap-4">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" asChild aria-label={t('common.back', 'Back')}>
          <Link href="/departments/finance">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <span className="text-muted-foreground">/</span>
        <div className="flex items-center gap-2">
          <Mail className="h-5 w-5 text-primary" />
          <h1 className="text-2xl font-bold text-foreground">
            {t('invoiceRouter.title', 'Invoice Router')}
          </h1>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-border">
        {TAB_ROUTES.map(({ segment, labelKey, defaultLabel }) => {
          const href = segment === '' ? BASE : `${BASE}/${segment}`
          const active =
            segment === ''
              ? relativePath === ''
              : relativePath === segment || relativePath.startsWith(segment + '/')
          return (
            <Link
              key={segment || 'queue'}
              href={href}
              className={`px-4 py-2 text-sm font-medium rounded-t-md border-b-2 -mb-px transition-colors ${
                active
                  ? 'border-primary text-primary bg-background'
                  : 'border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50'
              }`}
            >
              {t(labelKey, defaultLabel)}
            </Link>
          )
        })}
      </div>

      {children}
    </div>
  )
}
