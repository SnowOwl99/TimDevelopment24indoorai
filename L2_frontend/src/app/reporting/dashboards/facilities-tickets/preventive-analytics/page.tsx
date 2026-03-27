'use client'

import { useEffect, useMemo, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CheckCircle2, CircleHelp, RefreshCw, ShieldCheck, Wrench } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { facilitiesPreventiveApi, facilitiesTicketingApi, opsFacilitiesTicketingApi } from '@/lib/api/client'
import type {
  FacilitiesTicket,
  PreventiveInstance,
  PreventiveInstanceContext,
  PreventiveSchedule,
} from '@/lib/api/types'
import { usePermissions } from '@/hooks/usePermissions'
import { SimpleLine, monthKey, monthLabel, useFacilitiesFilters } from '../facilities-intelligence'
import { useTranslation } from 'react-i18next'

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

export default function PreventiveAnalyticsPage() {
  const { t } = useTranslation()
  const { startDate, endDate, asOfDate, selectedRegion, selectedVenue } = useFacilitiesFilters()
  const { hasAnyPermission } = usePermissions()
  const [instances, setInstances] = useState<PreventiveInstance[]>([])
  const [schedules, setSchedules] = useState<PreventiveSchedule[]>([])
  const [tickets, setTickets] = useState<FacilitiesTicket[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [instanceContextById, setInstanceContextById] = useState<Record<string, PreventiveInstanceContext>>({})
  const [selectedLagWeeks, setSelectedLagWeeks] = useState<string>('4')
  const [selectedHeatCell, setSelectedHeatCell] = useState<{ venue: string; monthKey: string } | null>(null)

  const canUseFacilitiesRoute = hasAnyPermission([
    'facilities-insights.read',
    'facilities-preventive.read',
    'facilities-tickets.read',
    'facilities-tickets.review',
  ])
  const canUseOpsRoute = hasAnyPermission([
    'ops-facilities-insights.read',
    'ops-facilities-ticketing.preventive.read',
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
        if (canUseFacilitiesRoute) {
          const [scheduleRes, instanceRes, ticketRes] = await Promise.all([
            facilitiesPreventiveApi.listSchedules({
              venue_id: selectedVenue !== 'all' ? selectedVenue : undefined,
            }),
            facilitiesPreventiveApi.listInstances(),
            facilitiesTicketingApi.listTickets({
              venue_id: selectedVenue !== 'all' ? selectedVenue : undefined,
              limit: 1000,
              offset: 0,
            }),
          ])
          if (!cancelled) {
            setSchedules(scheduleRes.schedules ?? [])
            setInstances(instanceRes.instances ?? [])
            setTickets(ticketRes.tickets ?? [])
          }
        } else {
          const [scheduleRes, instanceRes, ticketRes] = await Promise.all([
            opsFacilitiesTicketingApi.listPreventiveSchedules({
              venue_id: selectedVenue !== 'all' ? selectedVenue : undefined,
            }),
            opsFacilitiesTicketingApi.listPreventiveInstances(),
            opsFacilitiesTicketingApi.listTickets({
              venue_id: selectedVenue !== 'all' ? selectedVenue : undefined,
              limit: 1000,
              offset: 0,
            }),
          ])
          if (!cancelled) {
            setSchedules(scheduleRes.schedules ?? [])
            setInstances(instanceRes.instances ?? [])
            setTickets(ticketRes.tickets ?? [])
          }
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Failed to load preventive analytics')
          setSchedules([])
          setInstances([])
          setTickets([])
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [canUseFacilitiesRoute, canUseOpsRoute, selectedVenue])

  const scheduleById = useMemo(() => new Map(schedules.map((s) => [s.id, s])), [schedules])
  const venueRegionById = useMemo(() => {
    const map = new Map<string, string>()
    for (const schedule of schedules) {
      if (schedule.venue_id && schedule.region) map.set(schedule.venue_id, schedule.region)
    }
    return map
  }, [schedules])

  const scopedInstances = useMemo(
    () =>
      instances.filter((instance) => {
        const schedule = scheduleById.get(instance.schedule_id)
        if (selectedVenue !== 'all') {
          const venueId = instance.venue_id ?? schedule?.venue_id
          if (venueId !== selectedVenue) return false
        }
        if (selectedRegion !== 'all') {
          const region = (schedule?.region ?? '').toLowerCase()
          if (!region || region !== selectedRegion.toLowerCase()) return false
        }
        return true
      }),
    [instances, scheduleById, selectedRegion, selectedVenue]
  )
  const scopedReactiveTickets = useMemo(
    () =>
      tickets.filter((ticket) => {
        if (selectedVenue !== 'all' && ticket.venue_id !== selectedVenue) return false
        if (selectedRegion !== 'all') {
          const region = (venueRegionById.get(ticket.venue_id) ?? '').toLowerCase()
          if (!region || region !== selectedRegion.toLowerCase()) return false
        }
        return true
      }),
    [tickets, selectedVenue, selectedRegion, venueRegionById]
  )

  const start = useMemo(() => new Date(`${startDate}T00:00:00`), [startDate])
  const end = useMemo(() => new Date(`${endDate}T23:59:59`), [endDate])
  const asOf = useMemo(() => new Date(`${asOfDate}T23:59:59`), [asOfDate])
  const instancesInPeriod = useMemo(
    () =>
      scopedInstances.filter((instance) => {
        const due = new Date(`${instance.due_date}T12:00:00`)
        return due >= start && due <= end
      }),
    [end, scopedInstances, start]
  )

  useEffect(() => {
    let cancelled = false
    async function loadContexts() {
      if ((!canUseFacilitiesRoute && !canUseOpsRoute) || instancesInPeriod.length === 0) {
        setInstanceContextById({})
        return
      }
      const targetIds = instancesInPeriod.map((i) => i.id).slice(0, 200)
      try {
        const rows = await Promise.all(
          targetIds.map((id) =>
            canUseFacilitiesRoute
              ? facilitiesPreventiveApi.getInstanceContext(id)
              : opsFacilitiesTicketingApi.getPreventiveInstanceContext(id)
          )
        )
        if (cancelled) return
        const next: Record<string, PreventiveInstanceContext> = {}
        for (const row of rows) next[row.instance.id] = row
        setInstanceContextById(next)
      } catch {
        if (!cancelled) setInstanceContextById({})
      }
    }
    void loadContexts()
    return () => {
      cancelled = true
    }
  }, [canUseFacilitiesRoute, canUseOpsRoute, instancesInPeriod])

  const totalDue = instancesInPeriod.length
  const completedCount = instancesInPeriod.filter((i) => !!i.completed_at).length
  const completionRate = totalDue > 0 ? Math.round((completedCount / totalDue) * 100) : 0
  const onTimeCompletedCount = instancesInPeriod.filter((instance) => {
    if (!instance.completed_at) return false
    return new Date(instance.completed_at) <= new Date(`${instance.due_date}T23:59:59`)
  }).length
  const onTimeRate = totalDue > 0 ? Math.round((onTimeCompletedCount / totalDue) * 100) : 0
  const overduePreventive = instancesInPeriod.filter((i) => i.status === 'overdue').length
  const waitingForApproval = scopedInstances.filter((instance) => instance.status === 'under_review').length
  const submittedBase = instancesInPeriod.filter((instance) => !!instance.submitted_at)
  const reviewPassRate = submittedBase.length
    ? Math.round(
        (submittedBase.filter((i) => i.status === 'approved' || i.status === 'completed').length /
          submittedBase.length) *
          100
      )
    : 0
  const loopRate = submittedBase.length
    ? Math.round(
        (submittedBase.filter((i) => i.status === 'todo' || i.status === 'in_progress').length /
          submittedBase.length) *
          100
      )
    : 0

  const rollingMonths = useMemo(() => {
    const endRef = new Date(`${endDate}T00:00:00`)
    return Array.from({ length: 12 }, (_, i) => {
      const d = new Date(endRef)
      d.setMonth(endRef.getMonth() - 11 + i, 1)
      return d
    })
  }, [endDate])

  const monthlyPreventiveTrend = useMemo(
    () =>
      rollingMonths.map((monthDate) => {
        const key = monthKey(monthDate)
        const monthPreventive = scopedInstances.filter(
          (instance) => monthKey(new Date(`${instance.due_date}T12:00:00`)) === key
        )
        const onTime = monthPreventive.filter((instance) => {
          if (!instance.completed_at) return false
          return new Date(instance.completed_at) <= new Date(`${instance.due_date}T23:59:59`)
        }).length
        return {
          month: monthLabel(monthDate),
          preventiveCount: monthPreventive.length,
          onTimeRate: monthPreventive.length ? Math.round((onTime / monthPreventive.length) * 100) : 0,
        }
      }),
    [rollingMonths, scopedInstances]
  )

  const lagDays = useMemo(() => Number(selectedLagWeeks) * 7, [selectedLagWeeks])
  const preventiveVsReactiveLagged = useMemo(
    () =>
      rollingMonths.map((monthDate) => {
        const monthStart = new Date(monthDate)
        const monthEnd = new Date(monthDate)
        monthEnd.setMonth(monthEnd.getMonth() + 1, 1)
        const preventiveMonth = scopedInstances.filter((instance) => {
          const due = new Date(`${instance.due_date}T12:00:00`)
          return due >= monthStart && due < monthEnd
        })
        const onTime = preventiveMonth.filter((instance) => {
          if (!instance.completed_at) return false
          return new Date(instance.completed_at) <= new Date(`${instance.due_date}T23:59:59`)
        }).length
        const reactiveStart = new Date(monthStart)
        reactiveStart.setDate(reactiveStart.getDate() + lagDays)
        const reactiveEnd = new Date(monthEnd)
        reactiveEnd.setDate(reactiveEnd.getDate() + lagDays)
        const reactiveCount = scopedReactiveTickets.filter((ticket) => {
          const created = new Date(ticket.created_at)
          return created >= reactiveStart && created < reactiveEnd
        }).length
        return {
          month: monthLabel(monthDate),
          onTimeRate: preventiveMonth.length ? Math.round((onTime / preventiveMonth.length) * 100) : 0,
          reactivePer100Preventives:
            preventiveMonth.length > 0
              ? Number(((reactiveCount / preventiveMonth.length) * 100).toFixed(1))
              : 0,
        }
      }),
    [rollingMonths, scopedInstances, lagDays, scopedReactiveTickets]
  )

  const statusOrder = ['scheduled', 'due', 'overdue', 'under_review', 'todo', 'in_progress', 'approved', 'completed']
  const statusLabels: Record<string, string> = {
    scheduled: 'Scheduled',
    due: 'Due',
    overdue: 'Overdue',
    under_review: 'Submitted / Under Review',
    todo: 'Returned To Do',
    in_progress: 'Returned In Progress',
    approved: 'Approved',
    completed: 'Completed',
  }
  const statusColors: Record<string, string> = {
    scheduled: '#6366F1',
    due: '#0EA5E9',
    overdue: '#EF4444',
    under_review: '#A855F7',
    todo: '#F97316',
    in_progress: '#EAB308',
    approved: '#22C55E',
    completed: '#16A34A',
  }
  const statusFunnel = useMemo(
    () =>
      statusOrder
        .map((status) => {
          const rows = instancesInPeriod.filter((i) => i.status === status)
          const count = rows.length
          const avgDaysInStatus =
            count > 0
              ? Number(
                  (
                    rows.reduce((acc, row) => {
                      const context = instanceContextById[row.id]
                      const latest = context?.latest_submission
                      const dueStart = new Date(`${row.due_date}T00:00:00`)
                      const dueEnd = new Date(`${row.due_date}T23:59:59`)

                      let enteredAt: Date
                      if (status === 'under_review') {
                        enteredAt = new Date(latest?.submitted_at ?? row.submitted_at ?? row.completed_at ?? dueStart)
                      } else if (status === 'todo' || status === 'in_progress') {
                        enteredAt = new Date(
                          latest?.reviewed_at ??
                            latest?.submitted_at ??
                            row.submitted_at ??
                            row.completed_at ??
                            dueStart
                        )
                      } else if (status === 'approved' || status === 'completed') {
                        enteredAt = new Date(
                          latest?.reviewed_at ??
                            row.completed_at ??
                            latest?.submitted_at ??
                            row.submitted_at ??
                            dueStart
                        )
                      } else if (status === 'overdue') {
                        enteredAt = dueEnd
                      } else if (status === 'due') {
                        enteredAt = dueStart
                      } else {
                        enteredAt = dueStart
                      }
                      return acc + Math.max(0, (asOf.getTime() - enteredAt.getTime()) / 86400000)
                    }, 0) / count
                  ).toFixed(1)
                )
              : 0
          return { status, count, avgDaysInStatus, color: statusColors[status] ?? '#3B82F6' }
        })
        .filter((row) => row.count > 0),
    [asOf, instanceContextById, instancesInPeriod]
  )
  const maxStatusCount = useMemo(() => Math.max(...statusFunnel.map((row) => row.count), 1), [statusFunnel])

  const heatmapVenues = useMemo(() => {
    const names = new Set<string>()
    for (const instance of scopedInstances) {
      const schedule = scheduleById.get(instance.schedule_id)
      const venue = instance.venue_name ?? schedule?.venue_name ?? instance.venue_id ?? 'Unknown'
      names.add(venue)
    }
    return Array.from(names).sort()
  }, [scopedInstances, scheduleById])
  const complianceByVenueMonth = useMemo(() => {
    const map = new Map<string, { total: number; onTime: number }>()
    for (const instance of scopedInstances) {
      const schedule = scheduleById.get(instance.schedule_id)
      const venue = instance.venue_name ?? schedule?.venue_name ?? instance.venue_id ?? 'Unknown'
      const mKey = monthKey(new Date(`${instance.due_date}T12:00:00`))
      const key = `${venue}::${mKey}`
      const prev = map.get(key) ?? { total: 0, onTime: 0 }
      prev.total += 1
      if (instance.completed_at && new Date(instance.completed_at) <= new Date(`${instance.due_date}T23:59:59`)) {
        prev.onTime += 1
      }
      map.set(key, prev)
    }
    return map
  }, [scopedInstances, scheduleById])
  const failedForSelectedHeatCell = useMemo(() => {
    if (!selectedHeatCell) return []
    return scopedInstances.filter((instance) => {
      const schedule = scheduleById.get(instance.schedule_id)
      const venue = instance.venue_name ?? schedule?.venue_name ?? instance.venue_id ?? 'Unknown'
      const mKey = monthKey(new Date(`${instance.due_date}T12:00:00`))
      if (venue !== selectedHeatCell.venue || mKey !== selectedHeatCell.monthKey) return false
      if (!instance.completed_at) return true
      return new Date(instance.completed_at) > new Date(`${instance.due_date}T23:59:59`)
    })
  }, [selectedHeatCell, scopedInstances, scheduleById])

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-4">
        <Kpi
          title={t('pages.preventiveAnalytics.onTimeCompletionRate', { defaultValue: 'On-time completion rate' })}
          value={`${onTimeRate}%`}
          subtitle="Completed before due date"
          helpText="(On-time completed instances in selected period / total due instances in selected period) x 100. On-time means completed_at <= due_date end-of-day."
          Icon={ShieldCheck}
        />
        <Kpi
          title="Completion rate"
          value={`${completionRate}%`}
          subtitle="Completed vs due in period"
          helpText="(Completed instances in selected period / total due instances in selected period) x 100, regardless of whether completion was on-time."
          Icon={CheckCircle2}
        />
        <Kpi
          title="Waiting for approval"
          value={waitingForApproval}
          subtitle={`Current under-review backlog (snapshot ${asOfDate})`}
          helpText="Count of preventive instances currently in status under_review within your current venue/region scope."
          Icon={Wrench}
        />
        <Kpi
          title="Overdue preventive"
          value={overduePreventive}
          subtitle="Due-date misses in period"
          helpText="Count of preventive instances due in the selected period whose current status is overdue."
          Icon={RefreshCw}
        />
        <Kpi
          title="Quality pass rate"
          value={`${reviewPassRate}%`}
          subtitle="Latest review outcome pass rate"
          helpText="(Submitted instances in selected period with latest status approved/completed / submitted instances in selected period) x 100. Current implementation uses latest known status as pass proxy."
          Icon={ShieldCheck}
        />
        <Kpi
          title="Rework loop rate"
          value={`${loopRate}%`}
          subtitle="Submitted then returned to work"
          helpText="(Submitted instances in selected period with latest status todo/in_progress / submitted instances in selected period) x 100. Indicates review return/rework loops."
          Icon={RefreshCw}
        />
      </div>

      {loading ? (
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">Loading preventive analytics...</CardContent>
        </Card>
      ) : null}
      {error ? (
        <Card>
          <CardContent className="py-6 text-sm text-red-500">{error}</CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Preventive Compliance Trend</CardTitle>
            <CardDescription>Monthly preventive volume and on-time completion ratio</CardDescription>
          </CardHeader>
          <CardContent>
            <SimpleLine
              data={monthlyPreventiveTrend}
              lines={[
                { key: 'onTimeRate', color: '#16a34a', strokeWidth: 3, opacity: 1 },
                { key: 'preventiveCount', color: '#2563eb', strokeWidth: 2, opacity: 0.8 },
              ]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Preventive vs Reactive (Lagged)</CardTitle>
            <CardDescription>Lagged relationship between preventive quality and reactive load</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">Lag</span>
              <Select value={selectedLagWeeks} onValueChange={setSelectedLagWeeks}>
                <SelectTrigger className="w-[120px] h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">0 weeks</SelectItem>
                  <SelectItem value="2">2 weeks</SelectItem>
                  <SelectItem value="4">4 weeks</SelectItem>
                  <SelectItem value="8">8 weeks</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <SimpleLine
              data={preventiveVsReactiveLagged}
              lines={[
                { key: 'onTimeRate', color: '#16a34a', strokeWidth: 3, opacity: 1 },
                { key: 'reactivePer100Preventives', color: '#f97316', strokeWidth: 2, opacity: 0.9 },
              ]}
            />
            <p className="text-xs text-muted-foreground">
              Orange line = reactive tickets per 100 preventives, shifted by selected lag.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Preventive Backlog Funnel</CardTitle>
          <CardDescription>Status distribution with average days currently spent in each status bucket</CardDescription>
        </CardHeader>
        <CardContent>
          {statusFunnel.length === 0 ? (
            <div className="py-6 text-sm text-muted-foreground">No preventive instances in current scope.</div>
          ) : (
            <div className="space-y-3">
              {statusFunnel.map((row) => {
                const width = (row.count / maxStatusCount) * 100
                return (
                  <div key={row.status} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <span>{statusLabels[row.status] ?? row.status}</span>
                      <span className="text-muted-foreground">
                        {row.count} | avg {row.avgDaysInStatus}d
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-muted">
                      <div
                        className="h-2 rounded-full"
                        style={{
                          width: `${Math.min(width, 100)}%`,
                          backgroundColor: row.color,
                          boxShadow: `0 0 6px ${row.color}66`,
                        }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Compliance Heatmap (Venue x Month)</CardTitle>
          <CardDescription>Click a cell to drill into failed preventives</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {heatmapVenues.length === 0 ? (
            <div className="py-6 text-sm text-muted-foreground">No venue-level preventive data in current scope.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-separate border-spacing-1">
                <thead>
                  <tr>
                    <th className="text-left py-1 pr-2 sticky left-0 bg-background">Venue</th>
                    {rollingMonths.map((monthDate) => (
                      <th key={monthKey(monthDate)} className="text-right py-1 px-2 whitespace-nowrap">
                        {monthLabel(monthDate)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {heatmapVenues.map((venue) => (
                    <tr key={venue}>
                      <td className="text-left py-1 pr-2 sticky left-0 bg-background font-medium">{venue}</td>
                      {rollingMonths.map((monthDate) => {
                        const mKey = monthKey(monthDate)
                        const agg = complianceByVenueMonth.get(`${venue}::${mKey}`)
                        const rate = agg && agg.total > 0 ? Math.round((agg.onTime / agg.total) * 100) : null
                        const selected =
                          selectedHeatCell?.venue === venue && selectedHeatCell?.monthKey === mKey
                        const bg =
                          rate == null
                            ? 'rgba(148,163,184,0.15)'
                            : `rgba(${Math.max(16, 239 - rate * 2)}, ${Math.max(30, 68 + rate * 1.6)}, ${Math.max(20, 68 - rate * 0.5)}, 0.55)`
                        return (
                          <td key={`${venue}-${mKey}`} className="text-right">
                            <button
                              type="button"
                              className={`w-full rounded px-2 py-1 ${selected ? 'ring-1 ring-primary' : ''}`}
                              style={{ backgroundColor: bg }}
                              onClick={() => setSelectedHeatCell({ venue, monthKey: mKey })}
                              title={
                                rate == null
                                  ? 'No preventives due'
                                  : `${rate}% on-time (${agg?.onTime ?? 0}/${agg?.total ?? 0})`
                              }
                            >
                              {rate == null ? '-' : `${rate}%`}
                            </button>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {selectedHeatCell ? (
            <div className="rounded-md border p-3 space-y-2">
              <div className="text-sm font-medium">
                Failed preventives - {selectedHeatCell.venue} - {selectedHeatCell.monthKey}
              </div>
              <div className="max-h-[220px] overflow-y-auto border rounded-md">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 sticky top-0">
                    <tr className="text-left">
                      <th className="py-2 px-3">Schedule</th>
                      <th className="py-2 px-3">Due</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3">Submitted by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {failedForSelectedHeatCell.map((instance) => (
                      <tr key={instance.id} className="border-t border-border/60">
                        <td className="py-2 px-3">{instance.schedule_name ?? instance.schedule_id}</td>
                        <td className="py-2 px-3">{instance.due_date}</td>
                        <td className="py-2 px-3">{instance.status}</td>
                        <td className="py-2 px-3">{instance.submitted_by_name ?? '-'}</td>
                      </tr>
                    ))}
                    {failedForSelectedHeatCell.length === 0 ? (
                      <tr>
                        <td className="py-3 px-3 text-muted-foreground" colSpan={4}>
                          No failed preventives in this venue/month.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}

