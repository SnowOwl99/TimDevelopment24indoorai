'use client'

import { useEffect, useMemo, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AlertTriangle, Box, CalendarDays, PackageCheck, Wrench } from 'lucide-react'
import type { FacilitiesOverviewAnalyticsResponse } from '@/lib/api/types'
import { facilitiesTicketingApi, opsFacilitiesTicketingApi } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import {
  SimpleBar,
  SimpleLine,
  SimplePie,
  useFacilitiesFilters,
} from './facilities-intelligence'
import { useTranslation } from 'react-i18next'

function KpiCard({
  title,
  value,
  subtitle,
  Icon,
}: {
  title: string
  value: string | number
  subtitle?: string
  Icon: React.ElementType
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardDescription>{title}</CardDescription>
          <Icon className="h-4 w-4 text-muted-foreground" />
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{value}</div>
        {subtitle ? <p className="text-xs text-muted-foreground mt-1">{subtitle}</p> : null}
      </CardContent>
    </Card>
  )
}

export default function FacilitiesOverviewPage() {
  const { t } = useTranslation()
  const { startDate, endDate, asOfDate, selectedRegion, selectedVenue } = useFacilitiesFilters()
  const { hasAnyPermission } = usePermissions()
  const [data, setData] = useState<FacilitiesOverviewAnalyticsResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canUseFacilitiesRoute = hasAnyPermission([
    'facilities-insights.read',
    'facilities-tickets.read',
    'facilities-tickets.review',
  ])
  const canUseOpsRoute = hasAnyPermission([
    'ops-facilities-insights.read',
    'ops-facilities-ticketing.read',
    'ops-facilities-ticketing.review',
  ])

  useEffect(() => {
    if (!canUseFacilitiesRoute && !canUseOpsRoute) return
    let cancelled = false
    async function load() {
      setLoading(true)
      setError(null)
      try {
        const filters = {
          start_date: startDate,
          end_date: endDate,
          as_of_date: asOfDate,
          venue_id: selectedVenue !== 'all' ? selectedVenue : undefined,
          region: selectedRegion !== 'all' ? selectedRegion : undefined,
          top_n: 5,
        }
        const response = canUseFacilitiesRoute
          ? await facilitiesTicketingApi.getOverviewAnalytics(filters)
          : await opsFacilitiesTicketingApi.getOverviewAnalytics(filters)
        if (!cancelled) setData(response)
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Failed to load facilities overview analytics')
          setData(null)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [asOfDate, canUseFacilitiesRoute, canUseOpsRoute, endDate, selectedRegion, selectedVenue, startDate])

  const impactPie = useMemo(
    () => (data?.impact_open_distribution ?? []).map((row) => ({ name: row.impact, value: row.count })),
    [data]
  )
  const agingByUrgency = useMemo(
    () =>
      (data?.aging_by_urgency_buckets ?? []).map((row) => ({
        month: row.bucket,
        critical: row.critical,
        high: row.high,
        medium: row.medium,
        low: row.low,
      })),
    [data]
  )
  const monthlySeries = useMemo(
    () =>
      (data?.monthly_flow ?? []).map((row) => ({
        month: row.month,
        openOnFirst: row.open_on_first,
        newTickets: row.new_tickets,
        closedTickets: row.closed_tickets,
      })),
    [data]
  )
  const hasMonthlyMovement = useMemo(
    () => monthlySeries.some((row) => row.newTickets > 0 || row.closedTickets > 0),
    [monthlySeries]
  )
  const topVenuesOpen = useMemo(
    () =>
      (data?.top_open_venues ?? []).map((row) => ({
        value: row.venue_name,
        openCount: row.open_count,
      })),
    [data]
  )
  const topVenueColors = ['bg-blue-500', 'bg-green-500', 'bg-yellow-500', 'bg-purple-500', 'bg-pink-500']
  const maxTopVenueOpenCount = useMemo(
    () => Math.max(...topVenuesOpen.map((row) => row.openCount || 0), 1),
    [topVenuesOpen]
  )
  const regionImpactBreakdown = useMemo(
    () =>
      (data?.regional_impact_open ?? []).map((row) => ({
        region: row.region,
        data: row.impacts.map((impact) => ({ name: impact.impact, value: impact.count })),
      })),
    [data]
  )
  const kpis = data?.kpis

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
        <KpiCard
          title={t('pages.facilitiesOverview.openTickets', { defaultValue: 'Open Tickets (as-of)' })}
          value={kpis?.open_tickets_as_of ?? 0}
          subtitle={`Snapshot on ${asOfDate}`}
          Icon={Wrench}
        />
        <KpiCard title="Closed Tickets (Period)" value={kpis?.closed_tickets_period ?? 0} subtitle="Within filter window" Icon={PackageCheck} />
        <KpiCard title="Open with Complication" value={kpis?.open_with_complication ?? 0} subtitle="Needs escalation tracking" Icon={AlertTriangle} />
        <KpiCard title="Materials Ordered (Open)" value={kpis?.open_with_materials_ordered ?? 0} subtitle="Supplier dependency risk" Icon={Box} />
        <KpiCard title="Critical Open > 8h" value={kpis?.critical_open_over_8h ?? 0} subtitle="Past critical SLA threshold" Icon={CalendarDays} />
      </div>

      {loading ? <Card><CardContent className="py-6 text-sm text-muted-foreground">Loading overview analytics...</CardContent></Card> : null}
      {error ? <Card><CardContent className="py-6 text-sm text-red-500">{error}</CardContent></Card> : null}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Open Tickets by Impact Level</CardTitle>
            <CardDescription>Current severity mix at snapshot date</CardDescription>
          </CardHeader>
          <CardContent>
            <SimplePie data={impactPie} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Aging Buckets by Urgency</CardTitle>
            <CardDescription>Open ticket age distribution split by urgency</CardDescription>
          </CardHeader>
          <CardContent>
            <SimpleBar
              data={agingByUrgency}
              xKey="month"
              bars={[
                { key: 'critical', color: '#ef4444', stackId: 'urgency' },
                { key: 'high', color: '#f97316', stackId: 'urgency' },
                { key: 'medium', color: '#facc15', stackId: 'urgency' },
                { key: 'low', color: '#22c55e', stackId: 'urgency' },
              ]}
            />
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Ticket Flow Trend per Month</CardTitle>
            <CardDescription>Open on first day vs new and closed during month</CardDescription>
          </CardHeader>
          <CardContent>
            <SimpleLine
              data={monthlySeries}
              lines={[
                { key: 'openOnFirst', color: '#2563eb', strokeWidth: 3, opacity: 1 },
                { key: 'newTickets', color: '#f97316', strokeWidth: 2, opacity: 0.75 },
                { key: 'closedTickets', color: '#16a34a', strokeWidth: 2, opacity: 0.75 },
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>New vs Closed Tickets per Month</CardTitle>
            <CardDescription>Monthly intake versus completions</CardDescription>
          </CardHeader>
          <CardContent>
            {hasMonthlyMovement ? (
              <SimpleBar
                data={monthlySeries}
                bars={[
                  { key: 'newTickets', color: '#f97316' },
                  { key: 'closedTickets', color: '#16a34a' },
                ]}
              />
            ) : (
              <div className="h-[320px] flex items-center justify-center text-sm text-muted-foreground">
                No new or closed tickets found for the selected date range and scope.
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Open Impact Mix per Region</CardTitle>
          <CardDescription>Region definitions follow Venue Management</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-4 gap-4">
          {regionImpactBreakdown.map((regionCard) => (
            <div key={regionCard.region} className="rounded-lg border p-3">
              <p className="text-sm font-semibold mb-2">{regionCard.region}</p>
              <SimplePie data={regionCard.data} height={220} />
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Top 5 Venues by Open Tickets</CardTitle>
          <CardDescription>Highest current open ticket load</CardDescription>
        </CardHeader>
        <CardContent>
          {topVenuesOpen.length === 0 ? (
            <div className="h-[320px] flex items-center justify-center text-sm text-muted-foreground">
              No open ticket backlog found for the selected date range and scope.
            </div>
          ) : (
            <div className="max-h-[320px] overflow-y-auto pr-1 space-y-4 scrollbar-dark">
              {topVenuesOpen.map((venue, index) => {
                const percentage = ((venue.openCount || 0) / maxTopVenueOpenCount) * 100
                return (
                  <div key={venue.value} className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium">{venue.value}</span>
                      <span className="text-muted-foreground">{venue.openCount}</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-muted">
                      <div
                        className={`h-2 rounded-full ${topVenueColors[index % topVenueColors.length]}`}
                        style={{ width: `${Math.min(percentage, 100)}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

