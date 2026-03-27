'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ArrowLeft, Building2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { usePermissions } from '@/hooks/usePermissions'
import { DateRangeFilter } from '@/components/date-range-filter'
import { FacilitiesIntelligenceProvider, useFacilitiesFilters } from './facilities-intelligence'

const NAV_ITEMS = [
  { label: 'Overview', href: '/reporting/dashboards/facilities-tickets' },
  { label: 'SLA & Performance', href: '/reporting/dashboards/facilities-tickets/sla-performance' },
  { label: 'Preventive Analytics', href: '/reporting/dashboards/facilities-tickets/preventive-analytics' },
  { label: 'Asset Intelligence', href: '/reporting/dashboards/facilities-tickets/asset-intelligence' },
  { label: 'Financials', href: '/reporting/dashboards/facilities-tickets/financials' },
]

function FacilitiesTicketsLayoutContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? ''
  const { hasAnyPermission } = usePermissions()
  const { startDate, endDate, setStartDate, setEndDate, setAsOfDate } = useFacilitiesFilters()
  const canViewInsights = hasAnyPermission([
    'facilities-insights.read',
    'ops-facilities-insights.read',
    'facilities-tickets.read',
    'facilities-tickets.review',
    'ops-facilities-ticketing.read',
    'ops-facilities-ticketing.review',
  ])
  const handleDateChange = (start: string, end: string) => {
    setStartDate(start)
    setEndDate(end)
    // Keep "as-of" aligned with selected end date now that the separate snapshot picker is removed.
    setAsOfDate(end)
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" asChild aria-label="Back">
          <Link href="/reporting/dashboards">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <span className="text-muted-foreground">/</span>
        <span className="text-muted-foreground">Facilities intelligence</span>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <Building2 className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-semibold text-foreground">Facilities Intelligence</h1>
          </div>
          <p className="text-muted-foreground">
            Structured Facilities analytics for daily operations, performance control, preventive quality, asset health, and financial leverage.
          </p>
        </div>
        <DateRangeFilter startDate={startDate} endDate={endDate} onDateChange={handleDateChange} />
      </div>

      {!canViewInsights ? (
        <Card>
          <CardHeader>
            <CardTitle>Access restricted</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            You do not have permission to view Facilities Intelligence data.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1 border-b border-border">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-4 py-2 text-sm font-medium rounded-t-md border-b-2 -mb-px transition-colors ${
                    active
                      ? 'border-primary text-primary bg-background'
                      : 'border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50'
                  }`}
                >
                  {item.label}
                </Link>
              )
            })}
          </div>

          <div className="space-y-4">{children}</div>
        </div>
      )}
    </div>
  )
}

export default function FacilitiesTicketsLayout({ children }: { children: React.ReactNode }) {
  return (
    <FacilitiesIntelligenceProvider>
      <FacilitiesTicketsLayoutContent>{children}</FacilitiesTicketsLayoutContent>
    </FacilitiesIntelligenceProvider>
  )
}

