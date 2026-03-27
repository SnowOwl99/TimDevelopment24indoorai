'use client'

/**
 * Preventive Maintenance (Preventive Tasks) – Facilities
 * List and Calendar views. Schedules with checklist templates and upcoming occurrences.
 */

import { type ChangeEvent, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ClipboardList,
  Filter,
  LayoutList,
  Plus,
  Trash2,
} from 'lucide-react'
import { apiClient } from '@/lib/api/client'
import type {
  FacilitiesTicketingVenueOption,
  PreventiveFrequency,
  PreventiveInstanceContext,
  PreventiveInstance,
  PreventiveSchedule,
  PreventiveScheduleStatus,
  PreventiveScheduleType,
} from '@/lib/api/types'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useTranslation } from 'react-i18next'

type ViewMode = 'list' | 'calendar'
const FREQUENCY_LABELS: Record<PreventiveFrequency, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  yearly: 'Yearly',
}

const TYPE_LABELS: Record<PreventiveScheduleType, string> = {
  maintenance: 'Maintenance',
  inspection: 'Inspection',
  safety: 'Safety',
  cleaning: 'Cleaning',
  vendor: 'Vendor',
}

const STATUS_LABELS: Record<PreventiveScheduleStatus, string> = {
  active: 'Active',
  paused: 'Paused',
  archived: 'Archived',
}

function nextChecklistRowId(): string {
  return `cl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export default function PreventiveMaintenancePage() {
  const { t } = useTranslation()
  const [viewMode, setViewMode] = useState<ViewMode>('list')
  const [filtersOpen, setFiltersOpen] = useState(true)
  const [statusFilter, setStatusFilter] = useState<string>('active')
  const [typeFilter, setTypeFilter] = useState<string>('all')
  const [venueFilter, setVenueFilter] = useState<string>('all')
  const [frequencyFilter, setFrequencyFilter] = useState<string>('all')
  const [selectedSchedule, setSelectedSchedule] = useState<PreventiveSchedule | null>(null)
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [venues, setVenues] = useState<FacilitiesTicketingVenueOption[]>([])
  const [venuesLoading, setVenuesLoading] = useState(true)
  const [schedulesRaw, setSchedulesRaw] = useState<PreventiveSchedule[]>([])
  const [instancesRaw, setInstancesRaw] = useState<PreventiveInstance[]>([])
  const [loading, setLoading] = useState(true)
  const [createSaving, setCreateSaving] = useState(false)
  const [createTaskName, setCreateTaskName] = useState('')
  const [createType, setCreateType] = useState<PreventiveScheduleType>('inspection')
  const [createVenueId, setCreateVenueId] = useState('')
  const [createChecklistRows, setCreateChecklistRows] = useState<{ id: string; label: string; required: boolean }[]>([
    { id: nextChecklistRowId(), label: '', required: false },
  ])
  const [createFrequency, setCreateFrequency] = useState<PreventiveFrequency>('monthly')
  const [createInterval, setCreateInterval] = useState(1)
  const [createStartDate, setCreateStartDate] = useState(() => {
    const d = new Date()
    return d.toISOString().slice(0, 10)
  })
  const [createHorizonMonths, setCreateHorizonMonths] = useState(12)
  const [reviewQueue, setReviewQueue] = useState<PreventiveInstanceContext[]>([])
  const [reviewLoading, setReviewLoading] = useState(false)
  const [reviewError, setReviewError] = useState<string | null>(null)
  const [reviewCommentByInstance, setReviewCommentByInstance] = useState<Record<string, string>>({})
  const [reviewReturnStateByInstance, setReviewReturnStateByInstance] = useState<Record<string, 'todo' | 'in_progress'>>({})
  const [reviewSubmittingId, setReviewSubmittingId] = useState<string | null>(null)
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const d = new Date()
    return { year: d.getFullYear(), month: d.getMonth() }
  })

  useEffect(() => {
    let cancelled = false
    setVenuesLoading(true)
    apiClient.facilitiesTicketing
      .getAccessibleVenues()
      .then((res) => {
        if (!cancelled && res?.venues) setVenues(res.venues)
      })
      .catch(() => {
        if (!cancelled) setVenues([])
      })
      .finally(() => {
        if (!cancelled) setVenuesLoading(false)
      })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    let cancelled = false
    setReviewLoading(true)
    setReviewError(null)
    apiClient.facilitiesPreventive
      .listReviewQueue()
      .then((res) => {
        if (cancelled) return
        setReviewQueue(res.items ?? [])
      })
      .catch((e) => {
        if (cancelled) return
        setReviewError(e instanceof Error ? e.message : 'Failed to load preventive review queue')
        setReviewQueue([])
      })
      .finally(() => {
        if (!cancelled) setReviewLoading(false)
      })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    Promise.all([
      apiClient.facilitiesPreventive.listSchedules(),
      apiClient.facilitiesPreventive.listInstances(),
    ])
      .then(([scheduleRes, instanceRes]) => {
        if (cancelled) return
        setSchedulesRaw(scheduleRes?.schedules ?? [])
        setInstancesRaw(instanceRes?.instances ?? [])
      })
      .catch(() => {
        if (cancelled) return
        setSchedulesRaw([])
        setInstancesRaw([])
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [])

  const schedules = useMemo(() => {
    let list = [...schedulesRaw]
    if (statusFilter !== 'all') list = list.filter((s) => s.status === statusFilter)
    if (typeFilter !== 'all') list = list.filter((s) => s.type === typeFilter)
    if (venueFilter !== 'all') list = list.filter((s) => s.venue_id === venueFilter)
    if (frequencyFilter !== 'all') list = list.filter((s) => s.frequency === frequencyFilter)
    return list
  }, [schedulesRaw, statusFilter, typeFilter, venueFilter, frequencyFilter])

  const instancesBySchedule = useMemo(() => {
    const map = new Map<string, PreventiveInstance[]>()
    for (const i of instancesRaw) {
      const arr = map.get(i.schedule_id) ?? []
      arr.push(i)
      map.set(i.schedule_id, arr)
    }
    for (const arr of map.values()) arr.sort((a, b) => a.due_date.localeCompare(b.due_date))
    return map
  }, [instancesRaw])

  const kpis = useMemo(() => {
    const active = schedules.filter((s) => s.status === 'active').length
    const dueThisWeek = instancesRaw.filter((i) => {
      if (i.status !== 'due' && i.status !== 'scheduled') return false
      const due = new Date(i.due_date)
      const now = new Date()
      const weekEnd = new Date(now)
      weekEnd.setDate(weekEnd.getDate() + 7)
      return due >= now && due <= weekEnd
    }).length
    const overdue = instancesRaw.filter((i) => i.status === 'overdue').length
    const completedThisMonth = instancesRaw.filter((i) => {
      if (!i.completed_at) return false
      const d = new Date(i.completed_at)
      const now = new Date()
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()
    }).length
    return {
      activeSchedules: active,
      dueThisWeek: dueThisWeek,
      overdue,
      completedThisMonth,
    }
  }, [instancesRaw, schedules])

  const calendarDays = useMemo(() => {
    const { year, month } = calendarMonth
    const first = new Date(year, month, 1)
    const last = new Date(year, month + 1, 0)
    const startPad = first.getDay()
    const daysInMonth = last.getDate()
    const totalCells = Math.ceil((startPad + daysInMonth) / 7) * 7
    const days: { date: Date; isCurrentMonth: boolean; instances: PreventiveInstance[] }[] = []
    for (let i = 0; i < totalCells; i++) {
      const dayOffset = i - startPad
      const date = new Date(year, month, 1 + dayOffset)
      const isCurrentMonth = date.getMonth() === month
      const dateStr = date.toISOString().slice(0, 10)
      const instances = instancesRaw.filter(
        (inst) => inst.due_date === dateStr || (inst.completed_at && inst.completed_at.slice(0, 10) === dateStr)
      )
      days.push({ date, isCurrentMonth, instances })
    }
    return days
  }, [calendarMonth, instancesRaw])

  const prevMonth = () =>
    setCalendarMonth((prev) => (prev.month === 0 ? { year: prev.year - 1, month: 11 } : { year: prev.year, month: prev.month - 1 }))
  const nextMonth = () =>
    setCalendarMonth((prev) => (prev.month === 11 ? { year: prev.year + 1, month: 0 } : { year: prev.year, month: prev.month + 1 }))

  const handleCreateSchedule = async () => {
    const name = createTaskName.trim()
    const checklist_template = createChecklistRows
      .map((r) => ({ label: r.label.trim(), required: r.required }))
      .filter((r) => r.label.length > 0)
    if (!name || !createStartDate || (!createVenueId && createVenueId !== 'all')) return
    setCreateSaving(true)
    try {
      await apiClient.facilitiesPreventive.createSchedule({
        name,
        type: createType,
        ...(createVenueId !== 'all' ? { venue_id: createVenueId } : {}),
        apply_to_all_venues: createVenueId === 'all',
        area: 'General',
        frequency: createFrequency,
        interval: createInterval,
        start_date: createStartDate,
        end_date: null,
        generate_horizon_months: createHorizonMonths,
        checklist_template,
      })
      const [scheduleRes, instanceRes] = await Promise.all([
        apiClient.facilitiesPreventive.listSchedules(),
        apiClient.facilitiesPreventive.listInstances(),
      ])
      setSchedulesRaw(scheduleRes?.schedules ?? [])
      setInstancesRaw(instanceRes?.instances ?? [])
      setCreateDialogOpen(false)
    } finally {
      setCreateSaving(false)
    }
  }

  const handleReviewInstance = async (
    instanceId: string,
    decision: 'approve' | 'reject'
  ) => {
    setReviewSubmittingId(instanceId)
    setReviewError(null)
    try {
      await apiClient.facilitiesPreventive.reviewInstance(instanceId, {
        decision,
        review_comment: reviewCommentByInstance[instanceId]?.trim() || undefined,
        ...(decision === 'reject'
          ? {
              return_to_state:
                reviewReturnStateByInstance[instanceId] ?? 'todo',
            }
          : {}),
      })
      const [reviewRes, scheduleRes, instanceRes] = await Promise.all([
        apiClient.facilitiesPreventive.listReviewQueue(),
        apiClient.facilitiesPreventive.listSchedules(),
        apiClient.facilitiesPreventive.listInstances(),
      ])
      setReviewQueue(reviewRes.items ?? [])
      setSchedulesRaw(scheduleRes?.schedules ?? [])
      setInstancesRaw(instanceRes?.instances ?? [])
    } catch (e) {
      setReviewError(e instanceof Error ? e.message : 'Failed to review preventive hand-in')
    } finally {
      setReviewSubmittingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <Link
            href="/departments/facilities"
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="h-4 w-4" />
            Facilities
          </Link>
          <div className="flex items-center gap-2 mt-1">
            <ClipboardList className="h-6 w-6 text-primary" />
            <h1 className="text-3xl font-bold text-foreground">
              {t('navigation.preventive_tasks', { defaultValue: 'Preventive Tasks' })}
            </h1>
          </div>
          <p className="text-muted-foreground mt-1">
            Scheduled maintenance and inspections. Plan workload and track completion.
          </p>
        </div>
        <Button onClick={() => setCreateDialogOpen(true)}>
          <Plus className="h-4 w-4 mr-2" />
          Create Preventive Task
        </Button>
      </div>

      {/* View switcher + Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-md border border-input bg-background p-1">
          <Button
            variant={viewMode === 'list' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setViewMode('list')}
          >
            <LayoutList className="h-4 w-4 mr-1.5" />
            List
          </Button>
          <Button
            variant={viewMode === 'calendar' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setViewMode('calendar')}
          >
            <CalendarIcon className="h-4 w-4 mr-1.5" />
            Calendar
          </Button>
        </div>
        <Button variant="outline" size="sm" onClick={() => setFiltersOpen((o) => !o)}>
          <Filter className="h-4 w-4 mr-1.5" />
          Filters
        </Button>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">Active Schedules</p>
            <p className="text-2xl font-bold">{kpis.activeSchedules}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">Due This Week</p>
            <p className="text-2xl font-bold">{kpis.dueThisWeek}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">Overdue</p>
            <p className="text-2xl font-bold text-destructive">{kpis.overdue}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">Completed This Month</p>
            <p className="text-2xl font-bold">{kpis.completedThisMonth}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Review category</CardTitle>
          <CardDescription>
            Preventive hand-ins from Ops (VM/RM/CM/MD) waiting for Facilities review.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {reviewError && <p className="text-sm text-destructive">{reviewError}</p>}
          {reviewLoading ? (
            <p className="text-sm text-muted-foreground">Loading review queue...</p>
          ) : reviewQueue.length === 0 ? (
            <p className="text-sm text-muted-foreground">No preventive hand-ins are waiting for review.</p>
          ) : (
            <div className="space-y-3">
              {reviewQueue.map((item) => {
                const reviewComment = reviewCommentByInstance[item.instance.id] ?? ''
                const hasReviewComment = reviewComment.trim().length > 0
                return (
                <div key={item.instance.id} className="rounded-md border p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{item.instance.status}</Badge>
                    <span className="text-sm font-medium">
                      {item.instance.schedule_name ?? item.instance.schedule_id}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {item.instance.venue_name ?? item.instance.venue_id}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Due: {item.instance.due_date}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Submitted by: {item.instance.submitted_by_name ?? 'Unknown'}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">Checklist submission</p>
                    <ul className="space-y-1">
                      {(item.latest_submission?.checklist_items ?? []).map((row) => (
                        <li key={row.submission_item_id} className="text-xs">
                          <span className="font-medium">{row.checked ? '✓' : '✗'}</span> {row.label}
                          {row.required ? ' (required)' : ''} {row.note ? ` - ${row.note}` : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Review comment</Label>
                    <Textarea
                      className="min-h-[70px]"
                      value={reviewComment}
                      onChange={(e: ChangeEvent<HTMLTextAreaElement>) =>
                        setReviewCommentByInstance((prev) => ({
                          ...prev,
                          [item.instance.id]: e.target.value,
                        }))
                      }
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Review comment is required before you can approve or reject.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value={reviewReturnStateByInstance[item.instance.id] ?? 'todo'}
                      onValueChange={(v) =>
                        setReviewReturnStateByInstance((prev) => ({
                          ...prev,
                          [item.instance.id]: v as 'todo' | 'in_progress',
                        }))
                      }
                    >
                      <SelectTrigger className="w-[180px] h-8">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="todo">Reject - To do</SelectItem>
                        <SelectItem value="in_progress">Reject - In progress</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleReviewInstance(item.instance.id, 'approve')}
                      disabled={reviewSubmittingId === item.instance.id || !hasReviewComment}
                      title={!hasReviewComment ? 'Add review comment first' : undefined}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => void handleReviewInstance(item.instance.id, 'reject')}
                      disabled={reviewSubmittingId === item.instance.id || !hasReviewComment}
                      title={!hasReviewComment ? 'Add review comment first' : undefined}
                    >
                      Reject
                    </Button>
                  </div>
                </div>
              )})}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex gap-6">
        {/* Filter sidebar */}
        {filtersOpen && (
          <aside className="w-56 shrink-0 space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Filters</CardTitle>
                <CardDescription className="text-xs">Sticky filter panel</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Status</Label>
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="h-8">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All</SelectItem>
                      {Object.entries(STATUS_LABELS).map(([k, v]) => (
                        <SelectItem key={k} value={k}>{v}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Type</Label>
                  <Select value={typeFilter} onValueChange={setTypeFilter}>
                    <SelectTrigger className="h-8">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All</SelectItem>
                      {Object.entries(TYPE_LABELS).map(([k, v]) => (
                        <SelectItem key={k} value={k}>{v}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Venue</Label>
                  <Select value={venueFilter} onValueChange={setVenueFilter} disabled={venuesLoading}>
                    <SelectTrigger className="h-8">
                      <SelectValue placeholder={venuesLoading ? 'Loading…' : 'All venues'} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All venues</SelectItem>
                      {venues.map((v) => (
                        <SelectItem key={v.venue_id} value={v.venue_id}>{v.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Frequency</Label>
                  <Select value={frequencyFilter} onValueChange={setFrequencyFilter}>
                    <SelectTrigger className="h-8">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All</SelectItem>
                      {Object.entries(FREQUENCY_LABELS).map(([k, v]) => (
                        <SelectItem key={k} value={k}>{v}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>
          </aside>
        )}

        {/* Main content */}
        <div className="flex-1 min-w-0">
          {viewMode === 'list' && (
            <Card>
              <CardHeader>
                <CardTitle>Schedules</CardTitle>
                <CardDescription>Sort by soonest due, overdue first, or venue</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/50">
                        <th className="text-left p-3 font-medium">Task Name</th>
                        <th className="text-left p-3 font-medium">Type</th>
                        <th className="text-left p-3 font-medium">Venue</th>
                        <th className="text-left p-3 font-medium">Area</th>
                        <th className="text-left p-3 font-medium">Frequency</th>
                        <th className="text-left p-3 font-medium">Next Due</th>
                        <th className="text-left p-3 font-medium">Last Completed</th>
                        <th className="text-left p-3 font-medium">Assigned To</th>
                        <th className="text-left p-3 font-medium">Status</th>
                        <th className="text-left p-3 font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {schedules.map((s) => {
                        const inst = instancesBySchedule.get(s.id) ?? []
                        const nextDue = inst.find((i) => i.status === 'due' || i.status === 'scheduled' || i.status === 'overdue')
                        const lastCompleted = [...inst].filter((i) => i.completed_at).sort((a, b) => (b.completed_at!).localeCompare(a.completed_at!))[0]
                        const overdue = inst.some((i) => i.status === 'overdue')
                        const dueSoon = nextDue && (nextDue.status === 'due' || nextDue.status === 'overdue')
                        const statusLabel = overdue ? 'Overdue' : dueSoon ? 'Due Soon' : 'On Track'
                        return (
                          <tr
                            key={s.id}
                            className="border-b hover:bg-muted/30 cursor-pointer"
                            onClick={() => setSelectedSchedule(s)}
                          >
                            <td className="p-3 font-medium">{s.name}</td>
                            <td className="p-3">{TYPE_LABELS[s.type]}</td>
                            <td className="p-3">{s.venue_name}</td>
                            <td className="p-3">{s.area}</td>
                            <td className="p-3">{FREQUENCY_LABELS[s.frequency]}</td>
                            <td className="p-3">{nextDue ? nextDue.due_date : '—'}</td>
                            <td className="p-3">{lastCompleted?.completed_at?.slice(0, 10) ?? '—'}</td>
                            <td className="p-3">{s.assigned_to_name ?? '—'}</td>
                            <td className="p-3">
                              <Badge variant={overdue ? 'destructive' : dueSoon ? 'secondary' : 'outline'}>
                                {statusLabel}
                              </Badge>
                            </td>
                            <td className="p-3">
                              <Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); setSelectedSchedule(s); }}>
                                View
                              </Button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                {schedules.length === 0 && (
                  <div className="p-8 text-center text-muted-foreground">
                    {loading ? 'Loading schedules...' : 'No schedules match the current filters.'}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {viewMode === 'calendar' && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Calendar</CardTitle>
                  <CardDescription>Month view — click a day or task to open details</CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={prevMonth}>
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="text-sm font-medium min-w-[140px] text-center">
                    {new Date(calendarMonth.year, calendarMonth.month).toLocaleString('default', { month: 'long', year: 'numeric' })}
                  </span>
                  <Button variant="outline" size="sm" onClick={nextMonth}>
                    <ChevronLeft className="h-4 w-4 rotate-180" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-7 gap-px bg-border rounded-md overflow-hidden border">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                    <div key={d} className="bg-muted/50 p-2 text-center text-xs font-medium">
                      {d}
                    </div>
                  ))}
                  {calendarDays.map(({ date, isCurrentMonth, instances }, i) => (
                    <div
                      key={i}
                      className={`min-h-[80px] p-2 bg-background ${!isCurrentMonth ? 'text-muted-foreground opacity-60' : ''}`}
                    >
                      <span className="text-sm">{date.getDate()}</span>
                      <div className="mt-1 space-y-1">
                        {instances.slice(0, 2).map((inst) => {
                          const s = schedulesRaw.find((x) => x.id === inst.schedule_id)
                          return (
                            <button
                              key={inst.id}
                              type="button"
                              className={`block w-full text-left text-xs rounded px-1.5 py-0.5 truncate ${
                                inst.status === 'overdue'
                                  ? 'bg-destructive/20 text-destructive'
                                  : inst.status === 'due'
                                    ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                    : 'bg-primary/10 text-primary'
                              }`}
                              onClick={() => s && setSelectedSchedule(s)}
                            >
                              {s?.name ?? 'Task'}
                            </button>
                          )
                        })}
                        {instances.length > 2 && (
                          <span className="text-xs text-muted-foreground">+{instances.length - 2}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

        </div>
      </div>

      {/* Detail drawer (right side) */}
      <Dialog
        open={!!selectedSchedule}
        onOpenChange={(open) => !open && setSelectedSchedule(null)}
        contentPosition="right"
      >
        <DialogContent className="fixed right-0 top-0 h-screen max-h-screen w-[min(96vw,560px)] max-w-none translate-x-0 translate-y-0 rounded-none border-l border-t-0 border-b-0 p-0">
          {selectedSchedule && (
            <>
              <DialogHeader className="border-b px-5 py-4">
                <DialogTitle>{selectedSchedule.name}</DialogTitle>
                <DialogDescription>
                  {TYPE_LABELS[selectedSchedule.type]} · {FREQUENCY_LABELS[selectedSchedule.frequency]}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-6 overflow-y-auto p-5">
                <div>
                  <h4 className="text-sm font-medium mb-2">Frequency rule</h4>
                  <p className="text-sm text-muted-foreground">{selectedSchedule.recurrence_rule}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Auto-assigned: {selectedSchedule.assigned_to_name ?? '—'} · Status: {STATUS_LABELS[selectedSchedule.status]}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Start: {selectedSchedule.start_date} {selectedSchedule.end_date ? `· End: ${selectedSchedule.end_date}` : ''}
                  </p>
                </div>
                <div>
                  <h4 className="text-sm font-medium mb-2">Location</h4>
                  <p className="text-sm">{selectedSchedule.venue_name} · {selectedSchedule.area}</p>
                </div>
                <div>
                  <h4 className="text-sm font-medium mb-2">Checklist template</h4>
                  <ul className="list-none space-y-1.5">
                    {selectedSchedule.checklist_template.map((item) => (
                      <li key={item.id} className="flex items-center gap-2 text-sm">
                        <Checkbox checked={false} disabled />
                        <span>{item.label}</span>
                        {item.required && <Badge variant="secondary" className="text-[10px]">Required</Badge>}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="text-sm font-medium mb-2">Upcoming occurrences</h4>
                  <ul className="space-y-1">
                    {(instancesBySchedule.get(selectedSchedule.id) ?? [])
                      .filter((i) => i.status !== 'completed')
                      .slice(0, 5)
                      .map((i) => (
                        <li key={i.id} className="flex items-center justify-between text-sm">
                          <span>{i.due_date}</span>
                          <Badge variant={i.status === 'overdue' ? 'destructive' : i.status === 'due' ? 'secondary' : 'outline'}>
                            {i.status}
                          </Badge>
                        </li>
                      ))}
                  </ul>
                </div>
                <div className="flex gap-2 pt-2">
                  <Button variant="outline" size="sm">Pause schedule</Button>
                  <Button variant="outline" size="sm">Edit</Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Create task placeholder */}
      <Dialog
        open={createDialogOpen}
        onOpenChange={(open) => {
          setCreateDialogOpen(open)
          if (!open) {
            setCreateTaskName('')
            setCreateType('inspection')
            setCreateVenueId('')
            setCreateChecklistRows([{ id: nextChecklistRowId(), label: '', required: false }])
            setCreateFrequency('monthly')
            setCreateInterval(1)
            const d = new Date()
            setCreateStartDate(d.toISOString().slice(0, 10))
            setCreateHorizonMonths(12)
          }
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Create Preventive Task</DialogTitle>
            <DialogDescription>
              Add a new schedule and generate recurring preventive instances.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Task name</Label>
              <Input
                placeholder="e.g. Fire extinguisher inspection"
                value={createTaskName}
                onChange={(e) => setCreateTaskName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Type</Label>
                <Select value={createType} onValueChange={(v) => setCreateType(v as PreventiveScheduleType)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(TYPE_LABELS).map(([k, v]) => (
                      <SelectItem key={k} value={k}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Venue</Label>
                <Select
                  value={createVenueId || undefined}
                  onValueChange={(v) => setCreateVenueId(v ?? '')}
                  disabled={venuesLoading}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={venuesLoading ? 'Loading venues…' : 'Select venue'} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All venues</SelectItem>
                    {venues.map((v) => (
                      <SelectItem key={v.venue_id} value={v.venue_id}>{v.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Choose one venue or &quot;All venues&quot; to apply this schedule everywhere.
                </p>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Checklist template</Label>
              <p className="text-xs text-muted-foreground mb-2">
                Add one row per checklist item. Tick Required for items that must be completed to close the task.
              </p>
              <div className="rounded-md border overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="text-left p-2 font-medium">Item</th>
                      <th className="w-24 text-left p-2 font-medium">Required</th>
                      <th className="w-10 p-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {createChecklistRows.map((row) => (
                      <tr key={row.id} className="border-b last:border-b-0">
                        <td className="p-2">
                          <Input
                            placeholder="e.g. Check pressure gauge"
                            value={row.label}
                            onChange={(e) =>
                              setCreateChecklistRows((prev) =>
                                prev.map((r) => (r.id === row.id ? { ...r, label: e.target.value } : r))
                              )
                            }
                            className="h-8 border-0 rounded-none bg-transparent focus-visible:ring-1"
                          />
                        </td>
                        <td className="p-2 align-middle">
                          <Checkbox
                            checked={row.required}
                            onChange={(e) =>
                              setCreateChecklistRows((prev) =>
                                prev.map((r) => (r.id === row.id ? { ...r, required: e.target.checked } : r))
                              )
                            }
                          />
                        </td>
                        <td className="p-2 align-middle">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            onClick={() =>
                              setCreateChecklistRows((prev) =>
                                prev.length > 1 ? prev.filter((r) => r.id !== row.id) : prev
                              )
                            }
                            disabled={createChecklistRows.length <= 1}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="p-2 border-t bg-muted/20">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8"
                    onClick={() =>
                      setCreateChecklistRows((prev) => [
                        ...prev,
                        { id: nextChecklistRowId(), label: '', required: false },
                      ])
                    }
                  >
                    <Plus className="h-4 w-4 mr-1.5" />
                    Add row
                  </Button>
                </div>
              </div>
            </div>
            <div className="space-y-4 pt-2 border-t">
              <h4 className="text-sm font-medium">Schedule & instance generation</h4>
              <p className="text-xs text-muted-foreground">
                When the schedule is saved, the backend will create recurring instances based on these settings.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Frequency</Label>
                  <Select value={createFrequency} onValueChange={(v) => setCreateFrequency(v as PreventiveFrequency)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(FREQUENCY_LABELS).map(([k, v]) => (
                        <SelectItem key={k} value={k}>{v}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Every (interval)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={99}
                    value={createInterval}
                    onChange={(e) => setCreateInterval(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                  />
                  <p className="text-xs text-muted-foreground">
                    e.g. 2 with Weekly = every 2 weeks
                  </p>
                </div>
                <div className="space-y-2">
                  <Label>Start date</Label>
                  <Input
                    type="date"
                    value={createStartDate}
                    onChange={(e) => setCreateStartDate(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    First due date for generated instances
                  </p>
                </div>
                <div className="space-y-2">
                  <Label>Generate instances for next (months)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={60}
                    value={createHorizonMonths}
                    onChange={(e) =>
                      setCreateHorizonMonths(Math.max(1, Math.min(60, Number(e.target.value) || 1)))
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    How far ahead to pre-create due instances
                  </p>
                </div>
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateSchedule} disabled={createSaving}>
              {createSaving ? 'Creating...' : 'Create'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
