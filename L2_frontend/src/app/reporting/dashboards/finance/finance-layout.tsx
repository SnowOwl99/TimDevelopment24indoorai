'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, DollarSign } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { exactAnalyticsApi, type ExactDivision } from '@/lib/api/exact-analytics'

const FINANCE_BASE = '/reporting/dashboards/finance'

interface FinanceContextValue {
  divisionIds: string
  setDivisionIds: (ids: string) => void
  divisions: ExactDivision[]
  loading: boolean
}

const FinanceContext = createContext<FinanceContextValue | null>(null)

export function useFinanceContext(): FinanceContextValue {
  const ctx = useContext(FinanceContext)
  if (!ctx) throw new Error('useFinanceContext must be used within FinanceLayout')
  return ctx
}

const TAB_ROUTES = [
  { segment: 'creditors/overview', labelKey: 'finance.tabs.creditors', defaultLabel: 'Creditors' },
  { segment: 'creditors/aging', labelKey: 'finance.tabs.creditorsAging', defaultLabel: 'Creditors Aging' },
  { segment: 'creditors/by-entity', labelKey: 'finance.tabs.creditorsByEntity', defaultLabel: 'By Entity' },
  { segment: 'debtors/overview', labelKey: 'finance.tabs.debtors', defaultLabel: 'Debtors' },
  { segment: 'debtors/aging', labelKey: 'finance.tabs.debtorsAging', defaultLabel: 'Debtors Aging' },
  { segment: 'payment-plan', labelKey: 'finance.tabs.paymentPlan', defaultLabel: 'Payment Plan' },
] as const

export function FinanceLayout({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation()
  const pathname = usePathname() ?? ''
  const relativePath = pathname.replace(FINANCE_BASE, '').replace(/^\//, '') || 'creditors/overview'

  const [divisionIds, setDivisionIds] = useState('')
  const [divisions, setDivisions] = useState<ExactDivision[]>([])
  const [loading, setLoading] = useState(true)
  const [divisionError, setDivisionError] = useState<string | null>(null)
  const [selectedDivision, setSelectedDivision] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setDivisionError(null)
    exactAnalyticsApi.getDivisions().then((res) => {
      if (cancelled) return
      setDivisions(res.data ?? [])
      setLoading(false)
    }).catch((err) => {
      if (!cancelled) {
        setDivisionError(err instanceof Error ? err.message : 'Failed to load divisions')
        setLoading(false)
      }
    })
    return () => { cancelled = true }
  }, [])

  const handleDivisionChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value
    setSelectedDivision(val)
    setDivisionIds(val)
  }, [])

  const ctx = useMemo<FinanceContextValue>(
    () => ({ divisionIds, setDivisionIds, divisions, loading }),
    [divisionIds, divisions, loading],
  )

  /** On creditor routes, hide Debtors tabs so this section stays creditor-focused. */
  const tabRoutes = useMemo(() => {
    if (relativePath.startsWith('creditors')) {
      return TAB_ROUTES.filter((r) => !r.segment.startsWith('debtors'))
    }
    return TAB_ROUTES
  }, [relativePath])

  const layoutCompact = relativePath.startsWith('creditors')

  return (
    <FinanceContext.Provider value={ctx}>
      <div className={layoutCompact ? 'space-y-2' : 'space-y-4'}>
        {/* Breadcrumb */}
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild aria-label={t('common.back', { defaultValue: 'Back' })}>
            <Link href="/reporting/dashboards">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <span className="text-muted-foreground">/</span>
          <Link href={FINANCE_BASE} className="text-muted-foreground hover:text-foreground">
            {t('finance.title', { defaultValue: 'Finance — Exact Online' })}
          </Link>
        </div>

        {/* Header with division filter */}
        <div className={`flex flex-wrap items-start justify-between ${layoutCompact ? 'gap-2' : 'gap-4'}`}>
          <div>
            <h1
              className={`font-semibold text-foreground flex items-center gap-2 ${
                layoutCompact ? 'text-lg' : 'text-2xl'
              }`}
            >
              <DollarSign className={layoutCompact ? 'h-5 w-5' : 'h-6 w-6'} />
              {t('finance.title', { defaultValue: 'Finance — Exact Online' })}
            </h1>
            <p className={`text-muted-foreground ${layoutCompact ? 'text-xs' : ''}`}>
              {layoutCompact
                ? t('finance.subtitleCreditors', {
                    defaultValue: 'Open payables, aging, and payment planning (Exact Online).',
                  })
                : t('finance.subtitle', { defaultValue: 'Creditor and debtor analysis, aging, and payment planning' })}
            </p>
          </div>

          <select
            value={selectedDivision}
            onChange={handleDivisionChange}
            className={`rounded-md border border-input bg-background ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring ${
              layoutCompact ? 'h-8 max-w-[min(100%,20rem)] px-2 text-xs' : 'h-9 px-3 text-sm'
            }`}
          >
            <option value="">
              {t('finance.allDivisions', { defaultValue: 'All divisions' })}
            </option>
            {divisions.map((d) => (
              <option key={d.DivisionCode} value={d.DivisionCode}>
                {d.DivisionName} ({d.DivisionCode})
              </option>
            ))}
          </select>
        </div>

        {divisionError && (
          <div className="rounded-md border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-800 p-4">
            <p className="text-sm text-red-800 dark:text-red-200">{divisionError}</p>
          </div>
        )}

        {/* Tab navigation */}
        <div className="flex flex-wrap gap-1 border-b border-border">
          {tabRoutes.map(({ segment, labelKey, defaultLabel }) => {
            const href = `${FINANCE_BASE}/${segment}`
            const active =
              relativePath === segment || relativePath.startsWith(segment + '/')
            return (
              <Link
                key={segment}
                href={href}
                className={`text-xs sm:text-sm font-medium rounded-t-md border-b-2 -mb-px transition-colors ${
                  layoutCompact ? 'px-2.5 py-1.5' : 'px-4 py-2'
                } ${
                  active
                    ? 'border-primary text-primary bg-background'
                    : 'border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50'
                }`}
              >
                {t(labelKey, { defaultValue: defaultLabel })}
              </Link>
            )
          })}
        </div>

        {children}
      </div>
    </FinanceContext.Provider>
  )
}
