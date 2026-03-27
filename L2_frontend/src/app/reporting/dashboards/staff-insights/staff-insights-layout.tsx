'use client'

/**
 * Staff Insights layout: tab navigation and date range context.
 * Used by layout.tsx to wrap all staff-insights sub-routes.
 */

import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, Shield, AlertTriangle, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DateRangeFilter } from '@/components/date-range-filter'

const STAFF_INSIGHTS_BASE = '/reporting/dashboards/staff-insights'

type DateRangeContextValue = {
  startDate: string
  endDate: string
  setStartDate: (s: string) => void
  setEndDate: (s: string) => void
  handleDateChange: (start: string, end: string) => void
}

const DateRangeContext = createContext<DateRangeContextValue | null>(null)

export function useStaffInsightsDateRange(): DateRangeContextValue {
  const ctx = useContext(DateRangeContext)
  if (!ctx) {
    throw new Error('useStaffInsightsDateRange must be used within StaffInsightsLayout')
  }
  return ctx
}

function getDefaultDates(): { start: string; end: string } {
  const now = new Date()
  const lastWeek = new Date(now)
  lastWeek.setDate(lastWeek.getDate() - 7)
  const getMonday = (d: Date) => {
    const day = d.getDay()
    const diff = d.getDate() - day + (day === 0 ? -6 : 1)
    return new Date(d.setDate(diff))
  }
  const mon = getMonday(new Date(lastWeek))
  const sun = new Date(mon)
  sun.setDate(sun.getDate() + 6)
  const fmt = (d: Date) => d.toISOString().slice(0, 10)
  return { start: fmt(mon), end: fmt(sun) }
}

const TAB_ROUTES = [
  { segment: 'overview', labelKey: 'dashboard.tabs.overview', defaultLabel: 'Overview' },
  { segment: 'labor-costs', labelKey: 'dashboard.tabs.futurePast', defaultLabel: 'Labor Costs %' },
  { segment: 'employees', labelKey: 'dashboard.tabs.employees', defaultLabel: 'Employees' },
  { segment: 'departments', labelKey: 'dashboard.tabs.departments', defaultLabel: 'Departments' },
  { segment: 'sickness-leave', labelKey: 'dashboard.tabs.sicknessLeave', defaultLabel: 'Sickness / Leave' },
  { segment: 'analysis', labelKey: 'dashboard.tabs.analysis', defaultLabel: 'Analysis' },
] as const

export function StaffInsightsLayout({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation()
  const pathname = usePathname() ?? ''
  const base = pathname.replace(/\/$/, '').startsWith(STAFF_INSIGHTS_BASE)
    ? pathname.slice(0, pathname.indexOf(STAFF_INSIGHTS_BASE) + STAFF_INSIGHTS_BASE.length)
    : STAFF_INSIGHTS_BASE
  const relativePath = pathname.replace(base, '').replace(/^\//, '') || 'overview'

  const defaultDates = useMemo(getDefaultDates, [])
  const [startDate, setStartDate] = useState(defaultDates.start)
  const [endDate, setEndDate] = useState(defaultDates.end)
  const handleDateChange = useCallback((start: string, end: string) => {
    setStartDate(start)
    setEndDate(end)
  }, [])
  const dateContext = useMemo<DateRangeContextValue>(
    () => ({ startDate, endDate, setStartDate, setEndDate, handleDateChange }),
    [startDate, endDate, handleDateChange]
  )

  return (
    <DateRangeContext.Provider value={dateContext}>
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild aria-label={t('common.back')}>
            <Link href="/reporting/dashboards">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <span className="text-muted-foreground">/</span>
          <Link href={STAFF_INSIGHTS_BASE} className="text-muted-foreground hover:text-foreground">
            Staff Insights
          </Link>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-foreground">{t('dashboard.title')}</h1>
            <p className="text-muted-foreground">{t('dashboard.subtitle')}</p>
          </div>
          <DateRangeFilter startDate={startDate} endDate={endDate} onDateChange={handleDateChange} />
        </div>

        {/* Main tabs */}
        <div className="flex flex-wrap gap-1 border-b border-border">
          {TAB_ROUTES.map(({ segment, labelKey, defaultLabel }) => {
            const href = segment === 'overview' ? base : `${base}/${segment}`
            const active = segment === 'overview' ? relativePath === 'overview' || relativePath === '' : relativePath === segment || relativePath.startsWith(segment + '/')
            return (
              <Link
                key={segment}
                href={href}
                className={`px-4 py-2 text-sm font-medium rounded-t-md border-b-2 -mb-px transition-colors ${
                  active ? 'border-primary text-primary bg-background' : 'border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50'
                }`}
              >
                {t(labelKey, defaultLabel)}
              </Link>
            )
          })}
        </div>

        {children}
      </div>
    </DateRangeContext.Provider>
  )
}
