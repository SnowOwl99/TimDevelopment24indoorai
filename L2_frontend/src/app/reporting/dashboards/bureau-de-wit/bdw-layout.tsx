'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DateRangeFilter } from '@/components/date-range-filter'
import { bdwApi, type BdwVenueScope } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'

const BDW_BASE = '/reporting/dashboards/bureau-de-wit'

type LocationMapEntry = { venue_name: string; venue_code: string; region?: string | null; country?: string | null }

type DateRangeContextValue = {
  startDate: string
  endDate: string
  setStartDate: (s: string) => void
  setEndDate: (s: string) => void
  handleDateChange: (start: string, end: string) => void
  /** BDW LocationId -> internal venue name/code (for display name override) */
  locationMap: Record<string, LocationMapEntry> | null
  venueScope: BdwVenueScope
  setVenueScope: (s: BdwVenueScope) => void
}

const DateRangeContext = createContext<DateRangeContextValue | null>(null)

export function useBdwDateRange(): DateRangeContextValue {
  const ctx = useContext(DateRangeContext)
  if (!ctx) throw new Error('useBdwDateRange must be used within BdwDashboardLayout')
  return ctx
}

function getDefaultDates(): { start: string; end: string } {
  const now = new Date()
  const start = new Date(now)
  start.setMonth(start.getMonth() - 6)
  const fmt = (d: Date) => d.toISOString().slice(0, 10)
  return { start: fmt(start), end: fmt(now) }
}

const TAB_ROUTES = [
  { segment: 'overview', label: 'Overview' },
  { segment: 'sections', label: 'Sections' },
  { segment: 'issues', label: 'Issues' },
  { segment: 'venues', label: 'Venues' },
  { segment: 'trends', label: 'Trends' },
] as const

export function BdwDashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? ''
  const base = pathname.replace(/\/$/, '').startsWith(BDW_BASE)
    ? pathname.slice(0, pathname.indexOf(BDW_BASE) + BDW_BASE.length)
    : BDW_BASE
  const relativePath = pathname.replace(base, '').replace(/^\//, '') || 'overview'

  const { hasPermission } = usePermissions()
  const hasBdwRead = hasPermission('bdw.read')
  const hasFranchiseRead = hasPermission('bdw.franchise.read')

  const defaultDates = useMemo(getDefaultDates, [])
  const [startDate, setStartDate] = useState(defaultDates.start)
  const [endDate, setEndDate] = useState(defaultDates.end)
  const handleDateChange = useCallback((start: string, end: string) => {
    setStartDate(start)
    setEndDate(end)
  }, [])

  const [locationMap, setLocationMap] = useState<Record<string, LocationMapEntry> | null>(null)
  const defaultScope: BdwVenueScope = hasBdwRead ? 'all' : 'franchise'
  const [venueScope, setVenueScope] = useState<BdwVenueScope>(defaultScope)

  const scopeOptions = useMemo(() => {
    const opts: { value: BdwVenueScope; label: string }[] = []
    if (hasBdwRead && hasFranchiseRead) opts.push({ value: 'all', label: 'All' })
    if (hasBdwRead) opts.push({ value: 'own', label: '24indoor' })
    if (hasFranchiseRead) opts.push({ value: 'franchise', label: 'Franchise' })
    return opts
  }, [hasBdwRead, hasFranchiseRead])

  useEffect(() => {
    bdwApi.getMappedLocationIds(venueScope)
      .then((res) => {
        setLocationMap(res.location_map ?? {})
      })
      .catch(() => {
        setLocationMap({})
      })
  }, [venueScope])

  const dateContext = useMemo<DateRangeContextValue>(
    () => ({
      startDate,
      endDate,
      setStartDate,
      setEndDate,
      handleDateChange,
      locationMap,
      venueScope,
      setVenueScope,
    }),
    [startDate, endDate, handleDateChange, locationMap, venueScope]
  )

  return (
    <DateRangeContext.Provider value={dateContext}>
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild aria-label="Back">
            <Link href="/reporting/dashboards">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <span className="text-muted-foreground">/</span>
          <Link href={BDW_BASE} className="text-muted-foreground hover:text-foreground">
            Bureau de Wit
          </Link>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-foreground">Bureau de Wit</h1>
            <p className="text-muted-foreground">Inspection audit scores, issues, and trends across venues</p>
          </div>
          <div className="flex items-center gap-3">
            {scopeOptions.length > 1 && (
              <div className="flex rounded-lg border overflow-hidden shrink-0">
                {scopeOptions.map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                      venueScope === value
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-background text-muted-foreground hover:text-foreground hover:bg-accent'
                    }`}
                    onClick={() => setVenueScope(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <DateRangeFilter startDate={startDate} endDate={endDate} onDateChange={handleDateChange} />
          </div>
        </div>

        <div className="flex flex-wrap gap-1 border-b border-border">
          {TAB_ROUTES.map(({ segment, label }) => {
            const href = segment === 'overview' ? base : `${base}/${segment}`
            const active =
              segment === 'overview'
                ? relativePath === 'overview' || relativePath === ''
                : relativePath === segment || relativePath.startsWith(segment + '/')
            return (
              <Link
                key={segment}
                href={href}
                className={`px-4 py-2 text-sm font-medium rounded-t-md border-b-2 -mb-px transition-colors ${
                  active
                    ? 'border-primary text-primary bg-background'
                    : 'border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50'
                }`}
              >
                {label}
              </Link>
            )
          })}
        </div>

        {children}
      </div>
    </DateRangeContext.Provider>
  )
}
