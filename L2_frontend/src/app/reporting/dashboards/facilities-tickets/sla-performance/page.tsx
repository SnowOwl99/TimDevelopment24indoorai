'use client'

import { useEffect, useMemo, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AlertOctagon, CircleHelp, Clock4, Timer, X } from 'lucide-react'
import { facilitiesTicketingApi, opsFacilitiesTicketingApi } from '@/lib/api/client'
import type { FacilitiesSlaPerformanceResponse, FacilitiesTicket, FacilitiesTicketTimelineResponse } from '@/lib/api/types'
import { usePermissions } from '@/hooks/usePermissions'
import { SimpleLine, useFacilitiesFilters } from '../facilities-intelligence'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useTranslation } from 'react-i18next'

const ATTENTION_BAR_COLORS = ['#3B82F6', '#8B5CF6', '#14B8A6', '#F59E0B', '#EC4899', '#22C55E']
const URGENCY_BAR_COLORS: Record<string, string> = {
  critical: '#EF4444',
  high: '#F97316',
  medium: '#EAB308',
  low: '#22C55E',
}
const STATUS_STAGNATION_STYLES: Record<string, { barHex: string; dot: string; text: string }> = {
  unassigned: { barHex: '#FF4D6D', dot: 'bg-rose-500', text: 'text-rose-300' },
  assigned: { barHex: '#00E5FF', dot: 'bg-cyan-400', text: 'text-cyan-300' },
  planned: { barHex: '#FFC300', dot: 'bg-amber-400', text: 'text-amber-300' },
  awaiting_materials: { barHex: '#7C4DFF', dot: 'bg-violet-500', text: 'text-violet-300' },
}

function titleCase(value: string): string {
  return value
    .split(/[_\s-]+/g)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function addWorkingDays(start: Date, days: number): Date {
  const result = new Date(start)
  let remaining = Math.max(0, days)
  while (remaining > 0) {
    result.setDate(result.getDate() + 1)
    const weekday = result.getDay()
    if (weekday !== 0 && weekday !== 6) remaining -= 1
  }
  return result
}

function addCalendarMonth(start: Date): Date {
  const result = new Date(start)
  result.setMonth(result.getMonth() + 1)
  return result
}

function computeSlaDueFallback(createdAtIso: string, urgency: string): Date {
  const created = new Date(createdAtIso)
  const normalized = (urgency || 'medium').toLowerCase()
  if (normalized === 'critical') return new Date(created.getTime() + 8 * 60 * 60 * 1000)
  if (normalized === 'high') return new Date(created.getTime() + 24 * 60 * 60 * 1000)
  if (normalized === 'medium') return addWorkingDays(created, 5)
  return addCalendarMonth(created)
}

function attentionBarStyle(index: number, widthPct: number): React.CSSProperties {
  const color = ATTENTION_BAR_COLORS[index % ATTENTION_BAR_COLORS.length]
  return {
    width: `${Math.min(widthPct, 100)}%`,
    background: `linear-gradient(90deg, ${color} 0%, ${color}CC 100%)`,
    boxShadow: `0 0 8px ${color}44`,
  }
}

function urgencyBarStyle(urgency: string, widthPct: number): React.CSSProperties {
  const color = URGENCY_BAR_COLORS[(urgency || '').toLowerCase()] ?? '#3B82F6'
  return {
    width: `${Math.min(widthPct, 100)}%`,
    background: `linear-gradient(90deg, ${color} 0%, ${color}CC 100%)`,
    boxShadow: `0 0 8px ${color}44`,
  }
}

function Kpi({
  title,
  value,
  subtitle,
  Icon,
  helpText,
}: {
  title: string
  value: string | number
  subtitle: string
  Icon: React.ElementType
  helpText?: string
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1">
            <CardDescription>{title}</CardDescription>
            {helpText ? (
              <span title={helpText} className="text-muted-foreground/80 cursor-help">
                <CircleHelp className="h-3.5 w-3.5" />
              </span>
            ) : null}
          </div>
          <Icon className="h-4 w-4 text-muted-foreground" />
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{value}</div>
        <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>
      </CardContent>
    </Card>
  )
}

export default function SlaPerformancePage() {
  const { t } = useTranslation()
  const { startDate, endDate, asOfDate, selectedRegion, selectedVenue } = useFacilitiesFilters()
  const { hasAnyPermission } = usePermissions()
  const [data, setData] = useState<FacilitiesSlaPerformanceResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedVenueForDrill, setSelectedVenueForDrill] = useState<string>('all')
  const [selectedRegionForDrill, setSelectedRegionForDrill] = useState<string>('all')
  const [selectedHeatCategory, setSelectedHeatCategory] = useState<string>('all')
  const [selectedHeatSubcategory, setSelectedHeatSubcategory] = useState<string>('all')
  const [selectedTicket, setSelectedTicket] = useState<FacilitiesSlaPerformanceResponse['longest_aging_open_tickets'][number] | null>(null)
  const [ticketDetail, setTicketDetail] = useState<FacilitiesTicket | null>(null)
  const [ticketTimeline, setTicketTimeline] = useState<FacilitiesTicketTimelineResponse | null>(null)
  const [ticketDetailLoading, setTicketDetailLoading] = useState(false)
  const [ticketDetailError, setTicketDetailError] = useState<string | null>(null)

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
  const useFacilitiesApi = canUseFacilitiesRoute || !canUseOpsRoute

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
        }
        const response = canUseFacilitiesRoute
          ? await facilitiesTicketingApi.getSlaPerformanceAnalytics(filters)
          : await opsFacilitiesTicketingApi.getSlaPerformanceAnalytics(filters)
        if (!cancelled) setData(response)
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Failed to load SLA performance analytics')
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

  const monthlySlaTrend = useMemo(
    () =>
      (data?.monthly_sla_trend ?? []).map((row) => ({
        month: row.month,
        breachRate: row.breach_rate_pct,
        closed: row.closed_count,
        breaches: row.breaches_count,
      })),
    [data]
  )

  const mttrByRegion = useMemo(
    () =>
      (data?.mttr_by_region ?? []).map((row) => ({
        value: row.region,
        mttrHours: Number(row.mttr_hours.toFixed(2)),
      })),
    [data]
  )
  const maxMttrHours = useMemo(
    () => Math.max(...mttrByRegion.map((row) => row.mttrHours || 0), 1),
    [mttrByRegion]
  )
  const mttrByUrgencyForRegion = useMemo(() => {
    if (!data || selectedRegionForDrill === 'all') return []
    return data.mttr_by_region_urgency
      .filter((row) => row.region === selectedRegionForDrill)
      .map((row) => ({
        urgency: row.urgency,
        mttrHours: Number(row.mttr_hours.toFixed(2)),
        resolvedCount: row.resolved_count,
      }))
      .sort((a, b) => b.mttrHours - a.mttrHours)
  }, [data, selectedRegionForDrill])
  const maxMttrUrgencyHours = useMemo(
    () => Math.max(...mttrByUrgencyForRegion.map((row) => row.mttrHours || 0), 1),
    [mttrByUrgencyForRegion]
  )

  const heatmapCategoryRows = useMemo(() => {
    const grouped = new Map<string, { closed: number; breaches: number }>()
    for (const row of data?.breach_heatmap ?? []) {
      const prev = grouped.get(row.category_key) ?? { closed: 0, breaches: 0 }
      prev.closed += row.closed_count
      prev.breaches += row.breaches_count
      grouped.set(row.category_key, prev)
    }
    return Array.from(grouped.entries())
      .map(([category, totals]) => ({
        category,
        closed: totals.closed,
        breaches: totals.breaches,
        breachRate: totals.closed > 0 ? (totals.breaches / totals.closed) * 100 : 0,
      }))
      .sort((a, b) => b.breachRate - a.breachRate)
  }, [data])
  const heatmapSubcategoryRows = useMemo(() => {
    if (!data || selectedHeatCategory === 'all') return []
    const grouped = new Map<string, { closed: number; breaches: number }>()
    for (const row of data.breach_heatmap.filter((r) => r.category_key === selectedHeatCategory)) {
      const prev = grouped.get(row.sub_category_key) ?? { closed: 0, breaches: 0 }
      prev.closed += row.closed_count
      prev.breaches += row.breaches_count
      grouped.set(row.sub_category_key, prev)
    }
    return Array.from(grouped.entries())
      .map(([subcategory, totals]) => ({
        subcategory,
        closed: totals.closed,
        breaches: totals.breaches,
        breachRate: totals.closed > 0 ? (totals.breaches / totals.closed) * 100 : 0,
      }))
      .sort((a, b) => b.breachRate - a.breachRate)
  }, [data, selectedHeatCategory])
  const heatmapUrgencyRows = useMemo(() => {
    if (!data || selectedHeatCategory === 'all' || selectedHeatSubcategory === 'all') return []
    return data.breach_heatmap
      .filter((row) => row.category_key === selectedHeatCategory && row.sub_category_key === selectedHeatSubcategory)
      .map((row) => ({
        urgency: row.urgency,
        closed: row.closed_count,
        breaches: row.breaches_count,
        breachRate: row.breach_rate_pct,
      }))
      .sort((a, b) => b.breachRate - a.breachRate)
  }, [data, selectedHeatCategory, selectedHeatSubcategory])
  const maxHeatCategoryRate = useMemo(() => Math.max(...heatmapCategoryRows.map((row) => row.breachRate || 0), 1), [heatmapCategoryRows])
  const maxHeatSubcategoryRate = useMemo(() => Math.max(...heatmapSubcategoryRows.map((row) => row.breachRate || 0), 1), [heatmapSubcategoryRows])
  const maxHeatUrgencyRate = useMemo(() => Math.max(...heatmapUrgencyRows.map((row) => row.breachRate || 0), 1), [heatmapUrgencyRows])

  const venueMttrRanking = data?.venue_mttr_ranking ?? []
  const maxVenueMttrHours = useMemo(
    () => Math.max(...venueMttrRanking.map((row) => row.mttr_hours || 0), 1),
    [venueMttrRanking]
  )
  const agingTicketsForVenue = useMemo(() => {
    const rows = data?.longest_aging_open_tickets ?? []
    if (selectedVenueForDrill === 'all') return rows
    return rows.filter((row) => row.venue_id === selectedVenueForDrill)
  }, [data, selectedVenueForDrill])

  useEffect(() => {
    if (venueMttrRanking.length === 0) {
      setSelectedVenueForDrill('all')
      return
    }
    if (selectedVenueForDrill === 'all') return
    if (!venueMttrRanking.some((v) => v.venue_id === selectedVenueForDrill)) {
      setSelectedVenueForDrill('all')
    }
  }, [selectedVenueForDrill, venueMttrRanking])

  useEffect(() => {
    if (selectedRegionForDrill === 'all') return
    if (!mttrByRegion.some((row) => row.value === selectedRegionForDrill)) {
      setSelectedRegionForDrill('all')
    }
  }, [mttrByRegion, selectedRegionForDrill])

  useEffect(() => {
    if (selectedHeatCategory === 'all') {
      setSelectedHeatSubcategory('all')
      return
    }
    if (!heatmapCategoryRows.some((row) => row.category === selectedHeatCategory)) {
      setSelectedHeatCategory('all')
      setSelectedHeatSubcategory('all')
    }
  }, [heatmapCategoryRows, selectedHeatCategory])

  useEffect(() => {
    if (selectedHeatSubcategory === 'all') return
    if (!heatmapSubcategoryRows.some((row) => row.subcategory === selectedHeatSubcategory)) {
      setSelectedHeatSubcategory('all')
    }
  }, [heatmapSubcategoryRows, selectedHeatSubcategory])

  useEffect(() => {
    if (!selectedTicket) return
    const exists = (data?.longest_aging_open_tickets ?? []).some((row) => row.ticket_id === selectedTicket.ticket_id)
    if (!exists) setSelectedTicket(null)
  }, [data, selectedTicket])

  useEffect(() => {
    let cancelled = false
    async function loadTicketDetail() {
      if (!selectedTicket) {
        setTicketDetail(null)
        setTicketTimeline(null)
        setTicketDetailError(null)
        return
      }
      setTicketDetailLoading(true)
      setTicketDetailError(null)
      try {
        const api = useFacilitiesApi ? facilitiesTicketingApi : opsFacilitiesTicketingApi
        const scopedByVenueAndStatus = await api.listTickets({
          venue_id: selectedTicket.venue_id,
          status: selectedTicket.status,
          limit: 300,
          offset: 0,
        })
        let fullTicket = scopedByVenueAndStatus.tickets.find((t) => t.ticket_id === selectedTicket.ticket_id) ?? null
        if (!fullTicket) {
          const scopedByVenue = await api.listTickets({
            venue_id: selectedTicket.venue_id,
            limit: 300,
            offset: 0,
          })
          fullTicket = scopedByVenue.tickets.find((t) => t.ticket_id === selectedTicket.ticket_id) ?? null
        }
        if (!fullTicket) {
          throw new Error('Ticket details could not be loaded in current scope.')
        }
        const timeline = await api.getTicketTimeline(fullTicket.ticket_id)
        if (!cancelled) {
          setTicketDetail(fullTicket)
          setTicketTimeline(timeline)
        }
      } catch (e) {
        if (!cancelled) {
          setTicketDetail(null)
          setTicketTimeline(null)
          setTicketDetailError(e instanceof Error ? e.message : 'Failed to load ticket details')
        }
      } finally {
        if (!cancelled) setTicketDetailLoading(false)
      }
    }
    void loadTicketDetail()
    return () => {
      cancelled = true
    }
  }, [selectedTicket, useFacilitiesApi])

  const statusStagnationBars = useMemo(
    () =>
      (data?.status_stagnation ?? []).map((row) => ({
        value: row.status_key,
        openCount: row.open_count,
        breachedCount: row.breached_count,
        slaBreachedOpenCount: row.sla_breached_open_count,
        thresholdHours: row.threshold_hours,
        style: STATUS_STAGNATION_STYLES[row.status_key] ?? {
          bar: 'bg-blue-500',
          dot: 'bg-blue-500',
          text: 'text-blue-300',
        },
      })),
    [data]
  )

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
        <Kpi
          title={t('pages.slaPerformance.slaBreachesOpen', { defaultValue: 'SLA Breaches (Open)' })}
          value={data?.kpis.sla_breaches_open ?? 0}
          subtitle={`Past due at snapshot date (${asOfDate})`}
          helpText="Count of currently open tickets whose SLA due timestamp is before the selected snapshot date/time."
          Icon={AlertOctagon}
        />
        <Kpi
          title="Breaching in <= 3 days"
          value={data?.kpis.breaching_in_3_days ?? 0}
          subtitle={`Due within 3 days from snapshot (${asOfDate})`}
          helpText="Count of open tickets with SLA due timestamp between snapshot time and snapshot+3 days. This is snapshot-based, not today's wall-clock date."
          Icon={Clock4}
        />
        <Kpi title="Stuck Awaiting Materials > 7d" value={data?.kpis.stuck_awaiting_materials_over_7_days ?? 0} subtitle="Open >7 days since material-order event" Icon={Timer} />
        <Kpi
          title="Mean Time to Acknowledge"
          value={`${(data?.kpis.mtta_hours ?? 0).toFixed(1)}h`}
          subtitle="Closed tickets in selected period"
          helpText="Average hours from ticket creation to first acknowledgment event (assignment/status transition to assigned/planned/done) for closed tickets in the selected period."
          Icon={Clock4}
        />
        <Kpi
          title="Mean Time to Resolve"
          value={`${(data?.kpis.mttr_hours ?? 0).toFixed(1)}h`}
          subtitle="Closed tickets in selected period"
          helpText="Average hours from ticket creation to close (done) for closed tickets in the selected period."
          Icon={Timer}
        />
      </div>

      {loading ? <Card><CardContent className="py-6 text-sm text-muted-foreground">Loading SLA analytics...</CardContent></Card> : null}
      {error ? <Card><CardContent className="py-6 text-sm text-red-500">{error}</CardContent></Card> : null}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>SLA Breach Rate Trend (Closed Tickets)</CardTitle>
            <CardDescription>
              Monthly breach percentage from tickets closed in each month. Open-breach KPI is a separate snapshot metric.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SimpleLine
              data={monthlySlaTrend}
              lines={[
                { key: 'breachRate', color: '#ef4444', strokeWidth: 3, opacity: 1 },
                { key: 'closed', color: '#2563eb', strokeWidth: 2, opacity: 0.7 },
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>MTTR by Region</CardTitle>
            <CardDescription>Average resolve time in hours per region, with urgency drilldown</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {mttrByRegion.length === 0 ? (
              <div className="h-[320px] flex items-center justify-center text-sm text-muted-foreground">
                No resolved tickets found for the selected date range and scope.
              </div>
            ) : (
              <div className="max-h-[320px] overflow-y-auto pr-1 space-y-4 scrollbar-dark">
                {mttrByRegion.map((row, index) => {
                  const percentage = ((row.mttrHours || 0) / maxMttrHours) * 100
                  const active = selectedRegionForDrill === row.value
                  return (
                    <button
                      key={row.value}
                      type="button"
                      onClick={() => setSelectedRegionForDrill((prev) => (prev === row.value ? 'all' : row.value))}
                      className={`w-full text-left space-y-2 rounded-md p-2 transition-colors ${active ? 'bg-muted/50' : 'hover:bg-muted/40'}`}
                    >
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium">{row.value}</span>
                        <span className="text-muted-foreground">{row.mttrHours.toFixed(2)}h</span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-muted">
                        <div
                          className="h-2 rounded-full"
                          style={attentionBarStyle(index, percentage)}
                        />
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
            {selectedRegionForDrill !== 'all' ? (
              <div className="rounded-md border p-3 space-y-3">
                <div className="text-sm font-medium">
                  Average resolve time by urgency for <span className="text-primary">{selectedRegionForDrill}</span>
                </div>
                {mttrByUrgencyForRegion.length === 0 ? (
                  <div className="text-sm text-muted-foreground">No resolved tickets by urgency in this region.</div>
                ) : (
                  <div className="space-y-3">
                    {mttrByUrgencyForRegion.map((row, index) => {
                      const percentage = ((row.mttrHours || 0) / maxMttrUrgencyHours) * 100
                      return (
                        <div key={row.urgency} className="space-y-2">
                          <div className="flex items-center justify-between text-sm">
                            <span className="font-medium capitalize">{row.urgency}</span>
                            <span className="text-muted-foreground">
                              {row.mttrHours.toFixed(2)}h ({row.resolvedCount})
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-muted">
                            <div
                              className="h-2 rounded-full"
                              style={urgencyBarStyle(row.urgency, percentage)}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>SLA Breach Heatmap Drilldown</CardTitle>
          <CardDescription>Category to subcategory to urgency breach-rate drilldown with thin bar style</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {heatmapCategoryRows.length === 0 ? (
            <div className="py-6 text-sm text-muted-foreground">No closed tickets in selected period.</div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
              <div className="rounded-md border p-3 space-y-3">
                <div className="text-sm font-medium">1) Category</div>
                <div className="space-y-3">
                  {heatmapCategoryRows.map((row, index) => {
                    const percentage = ((row.breachRate || 0) / maxHeatCategoryRate) * 100
                    const active = selectedHeatCategory === row.category
                    return (
                      <button
                        key={row.category}
                        type="button"
                        onClick={() => setSelectedHeatCategory((prev) => (prev === row.category ? 'all' : row.category))}
                        className={`w-full text-left space-y-2 rounded-md p-2 transition-colors ${active ? 'bg-muted/50' : 'hover:bg-muted/40'}`}
                      >
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium">{titleCase(row.category || 'unknown')}</span>
                          <span className="text-muted-foreground">
                            {row.breachRate.toFixed(1)}% ({row.breaches}/{row.closed})
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-muted">
                          <div
                            className="h-2 rounded-full"
                            style={attentionBarStyle(index, percentage)}
                          />
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
              <div className="rounded-md border p-3 space-y-3">
                <div className="text-sm font-medium">2) Subcategory</div>
                {selectedHeatCategory === 'all' ? (
                  <div className="text-sm text-muted-foreground">Select a category to drill down.</div>
                ) : (
                  <div className="space-y-3">
                    {heatmapSubcategoryRows.map((row, index) => {
                      const percentage = ((row.breachRate || 0) / maxHeatSubcategoryRate) * 100
                      const active = selectedHeatSubcategory === row.subcategory
                      return (
                        <button
                          key={row.subcategory}
                          type="button"
                          onClick={() => setSelectedHeatSubcategory((prev) => (prev === row.subcategory ? 'all' : row.subcategory))}
                          className={`w-full text-left space-y-2 rounded-md p-2 transition-colors ${active ? 'bg-muted/50' : 'hover:bg-muted/40'}`}
                        >
                          <div className="flex items-center justify-between text-sm">
                            <span className="font-medium">{titleCase(row.subcategory || 'unknown')}</span>
                            <span className="text-muted-foreground">
                              {row.breachRate.toFixed(1)}% ({row.breaches}/{row.closed})
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-muted">
                            <div
                              className="h-2 rounded-full"
                              style={attentionBarStyle(index, percentage)}
                            />
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
              <div className="rounded-md border p-3 space-y-3">
                <div className="text-sm font-medium">3) Urgency</div>
                {selectedHeatCategory === 'all' || selectedHeatSubcategory === 'all' ? (
                  <div className="text-sm text-muted-foreground">Select category and subcategory to see urgency split.</div>
                ) : (
                  <div className="space-y-3">
                    {heatmapUrgencyRows.map((row, index) => {
                      const percentage = ((row.breachRate || 0) / maxHeatUrgencyRate) * 100
                      return (
                        <div key={row.urgency} className="space-y-2 rounded-md p-2">
                          <div className="flex items-center justify-between text-sm">
                            <span className="font-medium capitalize">{row.urgency}</span>
                            <span className="text-muted-foreground">
                              {row.breachRate.toFixed(1)}% ({row.breaches}/{row.closed})
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-muted">
                            <div
                              className="h-2 rounded-full"
                              style={attentionBarStyle(index, percentage)}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Venue-level MTTR Ranking</CardTitle>
            <CardDescription>Highest average resolution time first, with drill-through</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {venueMttrRanking.length === 0 ? (
              <div className="py-6 text-sm text-muted-foreground">No resolved tickets in selected period.</div>
            ) : (
              <div className="max-h-[240px] overflow-y-auto pr-1 space-y-4 scrollbar-dark">
                {venueMttrRanking.map((venue, index) => {
                  const percentage = ((venue.mttr_hours || 0) / maxVenueMttrHours) * 100
                  const active = selectedVenueForDrill === venue.venue_id
                  return (
                    <button
                      key={venue.venue_id}
                      type="button"
                      onClick={() => setSelectedVenueForDrill((prev) => (prev === venue.venue_id ? 'all' : venue.venue_id))}
                      className={`w-full text-left space-y-2 rounded-md p-2 transition-colors ${active ? 'bg-muted/50' : 'hover:bg-muted/40'}`}
                    >
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium">{venue.venue_name}</span>
                        <span className="text-muted-foreground">
                          {venue.mttr_hours.toFixed(2)}h ({venue.resolved_count})
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-muted">
                        <div
                          className="h-2 rounded-full"
                          style={attentionBarStyle(index, percentage)}
                        />
                      </div>
                    </button>
                  )
                })}
              </div>
            )}

            <div className="space-y-2">
              <div className="text-sm font-medium">Drill-through venue</div>
              <Select value={selectedVenueForDrill} onValueChange={setSelectedVenueForDrill}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All venues</SelectItem>
                  {venueMttrRanking.map((venue) => (
                    <SelectItem key={venue.venue_id} value={venue.venue_id}>
                      {venue.venue_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="h-[260px] overflow-y-auto border rounded-md">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 sticky top-0">
                  <tr className="text-left">
                    <th className="py-2 px-3">Ticket</th>
                    <th className="py-2 px-3">Venue</th>
                    <th className="py-2 px-3">Assigned Member</th>
                    <th className="py-2 px-3">Criticality</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3">Age (h)</th>
                  </tr>
                </thead>
                <tbody>
                  {agingTicketsForVenue.map((ticket) => (
                    <tr
                      key={ticket.ticket_id}
                      className="border-t border-border/60 cursor-pointer hover:bg-muted/40"
                      onClick={() => setSelectedTicket(ticket)}
                    >
                      <td className="py-2 px-3">{ticket.ticket_id.slice(0, 8)}</td>
                      <td className="py-2 px-3">{ticket.venue_name}</td>
                      <td className="py-2 px-3">{ticket.assigned_to_display_name ?? 'Unassigned'}</td>
                      <td className="py-2 px-3">
                        {titleCase(ticket.urgency)} / {titleCase(ticket.impact)}
                      </td>
                      <td className="py-2 px-3 capitalize">{ticket.status}</td>
                      <td className="py-2 px-3">{ticket.age_hours.toFixed(1)}</td>
                    </tr>
                  ))}
                  {agingTicketsForVenue.length === 0 ? (
                    <tr>
                      <td className="py-4 px-3 text-muted-foreground" colSpan={6}>
                        No open aging tickets in current selection.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
            <div className="text-xs text-muted-foreground">Click a ticket row to open detailed drawer.</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Status Stagnation Thresholds</CardTitle>
            <CardDescription>Per-status stagnation breaches and open SLA-breach counts by status</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="max-h-[280px] overflow-y-auto pr-1 space-y-4 scrollbar-dark">
              {statusStagnationBars.map((row) => {
                const percentage = row.openCount > 0 ? (row.breachedCount / row.openCount) * 100 : 0
                return (
                  <div key={row.value} className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className={`font-medium capitalize flex items-center gap-2 ${row.style.text}`}>
                        <span className={`h-2 w-2 rounded-full ${row.style.dot}`} />
                        {row.value.replace('_', ' ')}
                      </span>
                      <span className="text-muted-foreground">
                        {row.breachedCount}/{row.openCount} over {row.thresholdHours}h | SLA breached open: {row.slaBreachedOpenCount}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-muted">
                      <div
                        className="h-2 rounded-full"
                        style={{
                          width: `${Math.min(percentage, 100)}%`,
                          background: `linear-gradient(90deg, ${row.style.barHex} 0%, ${row.style.barHex}CC 100%)`,
                          boxShadow: `0 0 10px ${row.style.barHex}66`,
                        }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Complication-status Analytics</CardTitle>
          <CardDescription>Complication impact on backlog age, MTTR, and SLA breach rates</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Kpi
            title="Open with Complication"
            value={data?.complication_analytics?.open_with_complication ?? 0}
            subtitle="Current open snapshot"
            Icon={AlertOctagon}
          />
          <Kpi
            title="Avg Open Complication Age"
            value={`${(data?.complication_analytics?.avg_open_complication_age_hours ?? 0).toFixed(1)}h`}
            subtitle="Open complication tickets only"
            Icon={Timer}
          />
          <Kpi
            title="MTTR Delta (Comp - NonComp)"
            value={`${(
              (data?.complication_analytics?.mttr_hours_with_complication ?? 0) -
              (data?.complication_analytics?.mttr_hours_without_complication ?? 0)
            ).toFixed(1)}h`}
            subtitle="Closed tickets in selected period"
            Icon={Clock4}
          />
          <div className="md:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-md border p-3">
              <p className="text-sm font-medium">MTTR comparison</p>
              <p className="text-xs text-muted-foreground mt-1">
                With complication: {(data?.complication_analytics?.mttr_hours_with_complication ?? 0).toFixed(1)}h
              </p>
              <p className="text-xs text-muted-foreground">
                Without complication: {(data?.complication_analytics?.mttr_hours_without_complication ?? 0).toFixed(1)}h
              </p>
            </div>
            <div className="rounded-md border p-3">
              <p className="text-sm font-medium">SLA breach-rate comparison</p>
              <p className="text-xs text-muted-foreground mt-1">
                With complication: {(data?.complication_analytics?.breach_rate_with_complication_pct ?? 0).toFixed(1)}%
              </p>
              <p className="text-xs text-muted-foreground">
                Without complication: {(data?.complication_analytics?.breach_rate_without_complication_pct ?? 0).toFixed(1)}%
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {selectedTicket ? (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30">
          <div className="h-full w-full max-w-xl bg-background border-l border-border shadow-xl p-4 overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold">Ticket details</h3>
                <p className="text-sm text-muted-foreground">#{selectedTicket.ticket_id}</p>
              </div>
              <button
                type="button"
                aria-label="Close ticket drawer"
                onClick={() => {
                  setSelectedTicket(null)
                  setTicketDetail(null)
                  setTicketTimeline(null)
                  setTicketDetailError(null)
                }}
                className="inline-flex items-center justify-center rounded-md border border-border h-8 w-8 hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {ticketDetailLoading ? <div className="mt-4 text-sm text-muted-foreground">Loading full ticket details...</div> : null}
            {ticketDetailError ? <div className="mt-4 text-sm text-red-500">{ticketDetailError}</div> : null}
            {ticketDetail ? (
              <div className="mt-4 space-y-4 text-sm">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Status / urgency</p>
                    <p className="font-medium capitalize">{ticketDetail.status} / {ticketDetail.urgency}</p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Venue</p>
                    <p className="font-medium">{ticketDetail.venue_name ?? ticketDetail.venue_id}</p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Assigned to</p>
                    <p className="font-medium">{ticketDetail.assigned_to_display_name ?? ticketDetail.assigned_to_email ?? 'Unassigned'}</p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Requester</p>
                    <p className="font-medium">{ticketDetail.requested_by_display_name ?? ticketDetail.requested_by_email ?? ticketDetail.requested_by_user_id}</p>
                  </div>
                  <div className="rounded-md border p-3 md:col-span-2">
                    <p className="text-muted-foreground">Category path</p>
                    <p className="font-medium">{ticketDetail.category_label_snapshot} / {ticketDetail.sub_category_label_snapshot}</p>
                  </div>
                </div>

                <div className="rounded-md border p-3">
                  <p className="text-muted-foreground">Issue details</p>
                  <p className="font-medium mt-1">{ticketDetail.requirement_question_snapshot}</p>
                  <p className="text-muted-foreground">{ticketDetail.answer_label_snapshot}</p>
                  <p className="mt-2">{ticketDetail.description}</p>
                </div>

                {(ticketDetail.selected_answers?.length ?? 0) > 0 ? (
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground mb-1">Selected matrix answers</p>
                    <ul className="space-y-1">
                      {ticketDetail.selected_answers?.map((answer, index) => (
                        <li key={`${answer.ticket_requirement_answer_id}-${index}`} className="text-sm">
                          {answer.requirement_question_snapshot}: <span className="font-medium">{answer.answer_label_snapshot}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Created</p>
                    <p className="font-medium">{new Date(ticketDetail.created_at).toLocaleString()}</p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Updated</p>
                    <p className="font-medium">{new Date(ticketDetail.updated_at).toLocaleString()}</p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Planned date</p>
                    <p className="font-medium">{ticketDetail.planned_for_date ?? '—'}</p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">SLA due</p>
                    <p className="font-medium">
                      {ticketDetail.sla_due_at
                        ? new Date(ticketDetail.sla_due_at).toLocaleString()
                        : `${computeSlaDueFallback(ticketDetail.created_at, ticketDetail.urgency).toLocaleString()} (derived)`}
                    </p>
                  </div>
                </div>

                <div className="rounded-md border p-3">
                  <p className="text-muted-foreground mb-1">Flags</p>
                  <p>Materials ordered: <span className="font-medium">{ticketDetail.has_materials_ordered ? 'Yes' : 'No'}</span></p>
                  <p>Complication: <span className="font-medium">{ticketDetail.has_complication ? 'Yes' : 'No'}</span></p>
                  <p>SLA breached at snapshot: <span className="font-medium">{selectedTicket.sla_breached ? 'Yes' : 'No'}</span></p>
                  {(ticketDetail.complication_types?.length ?? 0) > 0 ? (
                    <p>Complication types: <span className="font-medium">{ticketDetail.complication_types?.join(', ')}</span></p>
                  ) : null}
                </div>

                {(ticketDetail.issue_attachments?.length ?? 0) > 0 ? (
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground mb-2">Issue attachments</p>
                    <div className="space-y-2">
                      {ticketDetail.issue_attachments?.map((attachment) => {
                        const url = useFacilitiesApi
                          ? facilitiesTicketingApi.getIssueAttachmentContentUrl(ticketDetail.ticket_id, attachment.attachment_id)
                          : opsFacilitiesTicketingApi.getIssueAttachmentContentUrl(ticketDetail.ticket_id, attachment.attachment_id)
                        return (
                          <a
                            key={attachment.attachment_id}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="block rounded border px-2 py-1 hover:bg-muted"
                          >
                            {attachment.original_file_name}
                          </a>
                        )
                      })}
                    </div>
                  </div>
                ) : null}

                <div className="rounded-md border p-3">
                  <p className="text-muted-foreground mb-2">Timeline</p>
                  {(ticketTimeline?.items ?? []).length === 0 ? (
                    <p className="text-muted-foreground">No timeline events found.</p>
                  ) : (
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1 scrollbar-dark">
                      {ticketTimeline?.items.map((item, index) => (
                        <div key={`${item.kind}-${item.occurred_at}-${index}`} className="rounded border p-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium">{item.title}</span>
                            <span className="text-xs text-muted-foreground">{new Date(item.occurred_at).toLocaleString()}</span>
                          </div>
                          {item.detail ? <p className="text-xs text-muted-foreground mt-1">{item.detail}</p> : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}

