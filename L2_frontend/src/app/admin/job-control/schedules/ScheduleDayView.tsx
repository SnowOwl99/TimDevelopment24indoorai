'use client'

import { useEffect, useMemo, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { getRunTimesForDay, type RunTimeOnDay } from './scheduleRecurrence'
import { apiClient } from '@/lib/api/client'
import type { JobRun, JobSchedule } from '@/lib/api/types'
import { cn } from '@/lib/utils'
import { AlertTriangle, Calendar, ChevronLeft, ChevronRight, CalendarDays, CalendarRange } from 'lucide-react'

const HOURS_START = 0
const HOURS_END = 24
const TICK_INTERVAL_HOURS = 2
const MAX_BADGES_PER_DAY = 3
const TASK_BADGE_COLORS = [
  'bg-blue-500/20 text-blue-200 border-blue-400/30',
  'bg-emerald-500/20 text-emerald-200 border-emerald-400/30',
  'bg-amber-500/20 text-amber-200 border-amber-400/30',
  'bg-purple-500/20 text-purple-200 border-purple-400/30',
  'bg-rose-500/20 text-rose-200 border-rose-400/30',
  'bg-cyan-500/20 text-cyan-200 border-cyan-400/30',
] as const
const STATUS_SUCCESS_BADGE = 'bg-green-500/20 text-green-200 border-green-400/40'
const STATUS_FAILED_BADGE = 'bg-red-500/20 text-red-200 border-red-400/40'
const STATUS_SUCCESS_BG = 'border-green-500/40 bg-green-500/10 hover:bg-green-500/20'
const STATUS_FAILED_BG = 'border-red-500/40 bg-red-500/10 hover:bg-red-500/20'
const DEFAULT_ESTIMATED_DURATION_SECONDS = 60
const TIGHT_SPACING_WARNING_SECONDS = 120
const DURATION_VISUAL_SCALE = 8

export type ScheduleViewMode = 'day' | 'week' | 'month'

export interface ScheduleDayViewProps {
  schedules: JobSchedule[]
  getJobName: (schedule: JobSchedule) => string
  viewDate: string
  onViewDateChange: (date: string) => void
  className?: string
}

function timeToPercent(hr: number, min: number): number {
  return ((hr + min / 60) / (HOURS_END - HOURS_START)) * 100
}

function durationToPercent(seconds: number): number {
  return (Math.max(0, seconds) / (24 * 60 * 60)) * 100
}

function addDays(ymd: string, delta: number): string {
  const d = new Date(ymd + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + delta)
  return d.toISOString().slice(0, 10)
}

function getWeekDays(ymd: string): string[] {
  const d = new Date(ymd + 'T12:00:00Z')
  const day = d.getUTCDay()
  const start = new Date(d)
  start.setUTCDate(d.getUTCDate() - day)
  const out: string[] = []
  for (let i = 0; i < 7; i++) {
    const x = new Date(start)
    x.setUTCDate(start.getUTCDate() + i)
    out.push(x.toISOString().slice(0, 10))
  }
  return out
}

function getMonthDays(ymd: string): { date: string; isCurrentMonth: boolean }[] {
  const [y, m] = ymd.split('-').map(Number)
  const first = new Date(Date.UTC(y, m - 1, 1))
  const last = new Date(Date.UTC(y, m, 0))
  const startPad = first.getUTCDay()
  const daysInMonth = last.getUTCDate()
  const out: { date: string; isCurrentMonth: boolean }[] = []
  const start = new Date(first)
  start.setUTCDate(first.getUTCDate() - startPad)
  const totalCells = 42
  for (let i = 0; i < totalCells; i++) {
    const x = new Date(start)
    x.setUTCDate(start.getUTCDate() + i)
    out.push({
      date: x.toISOString().slice(0, 10),
      isCurrentMonth: x.getUTCMonth() === m - 1,
    })
  }
  return out
}

function hashString(input: string): number {
  let hash = 0
  for (let i = 0; i < input.length; i++) {
    hash = (hash << 5) - hash + input.charCodeAt(i)
    hash |= 0
  }
  return Math.abs(hash)
}

function parseUtcDate(input?: string | null): Date | null {
  if (!input) return null
  const normalized = /[zZ]$|[+-]\d{2}:\d{2}$/.test(input) ? input : `${input}Z`
  const d = new Date(normalized)
  return Number.isNaN(d.getTime()) ? null : d
}

function normalizeScheduleId(id?: string | null): string {
  return (id ?? '').trim().toLowerCase()
}

export function ScheduleDayView({
  schedules,
  getJobName,
  viewDate,
  onViewDateChange,
  className,
}: ScheduleDayViewProps) {
  const [viewMode, setViewMode] = useState<ScheduleViewMode>('day')
  const [nowUtc, setNowUtc] = useState(new Date())
  const [slotRunInfoBySchedule, setSlotRunInfoBySchedule] = useState<
    Record<string, { status: 'succeeded' | 'failed'; durationSeconds?: number }>
  >({})
  const [dayRunInfoBySchedule, setDayRunInfoBySchedule] = useState<
    Record<string, { status: 'succeeded' | 'failed'; durationSeconds?: number }>
  >({})
  const [workerCount, setWorkerCount] = useState<number>(1)
  const enabledSchedules = schedules.filter((s) => s.is_enabled)
  const scheduleIdsKey = useMemo(
    () => enabledSchedules.map((s) => s.job_schedule_id).sort().join(','),
    [enabledSchedules]
  )
  const todayUtc = nowUtc.toISOString().slice(0, 10)
  const isTodayView = viewDate === todayUtc
  const nowPercent = timeToPercent(nowUtc.getUTCHours(), nowUtc.getUTCMinutes())

  useEffect(() => {
    const t = setInterval(() => setNowUtc(new Date()), 30_000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    let cancelled = false
    const loadCapacity = async () => {
      try {
        const cap = await apiClient.jobControl.capacity.get()
        if (!cancelled) setWorkerCount(Math.max(1, cap.worker_count || 1))
      } catch {
        if (!cancelled) setWorkerCount(1)
      }
    }
    loadCapacity()
  }, [])

  useEffect(() => {
    let cancelled = false
    const loadRunStatuses = async () => {
      try {
        const res = await apiClient.jobControl.runs.getAll({ limit: 1000 })
        const slotMap: Record<string, { status: 'succeeded' | 'failed'; durationSeconds?: number; sortTs: number }> = {}
        const dayMap: Record<string, { status: 'succeeded' | 'failed'; durationSeconds?: number; sortTs: number }> = {}
        for (const run of res.runs || []) {
          const scheduleId = normalizeScheduleId(run.job_schedule_id)
          if (!scheduleId) continue
          const triggeredBy = (run.triggered_by ?? '').toLowerCase()
          // Day-view execution status should reflect scheduler-driven runs only.
          // Manual triggers are useful operationally but should not mark planned slots as already executed.
          if (triggeredBy !== 'schedule') continue
          const normalizedStatus = (run.status ?? '').toLowerCase()
          const status: 'succeeded' | 'failed' | null =
            normalizedStatus === 'failed' ? 'failed' : normalizedStatus === 'succeeded' ? 'succeeded' : null
          if (!status) continue
          // Day-view status should map to the scheduled slot. Prefer scheduled_for_utc; fallback to started_at_utc for backward compatibility.
          const scheduled = parseUtcDate(run.scheduled_for_utc) ?? parseUtcDate(run.started_at_utc)
          if (!scheduled) continue
          const dateKey = scheduled.toISOString().slice(0, 10)
          const hour = scheduled.getUTCHours()
          const minute = scheduled.getUTCMinutes()
          const slotKey = `${scheduleId}|${dateKey}|${hour}|${minute}`
          const dayKey = `${scheduleId}|${dateKey}`

          // Keep latest run attempt for the same slot/day.
          const finished = parseUtcDate(run.finished_at_utc)
          const started = parseUtcDate(run.started_at_utc)
          const enqueued = parseUtcDate(run.enqueued_at_utc)
          const created = parseUtcDate(run.created_at)
          const eventTs = finished ?? started ?? enqueued ?? created
          if (!eventTs) continue
          const durationStart =
            started ?? enqueued ?? created
          const durationFromTimestamps =
            finished && durationStart
              ? Math.max(0, Math.round((finished.getTime() - durationStart.getTime()) / 1000))
              : undefined
          const durationSeconds = run.duration_seconds ?? durationFromTimestamps
          const sortTs = eventTs.getTime()

          const existingSlot = slotMap[slotKey]
          if (!existingSlot || sortTs >= existingSlot.sortTs) {
            slotMap[slotKey] = { status, durationSeconds: durationSeconds ?? undefined, sortTs }
          }

          const existingDay = dayMap[dayKey]
          if (!existingDay || sortTs >= existingDay.sortTs) {
            dayMap[dayKey] = { status, durationSeconds: durationSeconds ?? undefined, sortTs }
          }
        }
        if (!cancelled) {
          const reducedSlots: Record<string, { status: 'succeeded' | 'failed'; durationSeconds?: number }> = {}
          for (const [k, v] of Object.entries(slotMap)) {
            reducedSlots[k] = { status: v.status, durationSeconds: v.durationSeconds }
          }

          const reducedDays: Record<string, { status: 'succeeded' | 'failed'; durationSeconds?: number }> = {}
          for (const [k, v] of Object.entries(dayMap)) {
            reducedDays[k] = { status: v.status, durationSeconds: v.durationSeconds }
          }

          setSlotRunInfoBySchedule(reducedSlots)
          setDayRunInfoBySchedule(reducedDays)
        }
      } catch {
        if (!cancelled) {
          setSlotRunInfoBySchedule({})
          setDayRunInfoBySchedule({})
        }
      }
    }
    loadRunStatuses()
  }, [scheduleIdsKey])

  const getScheduleSlotInfo = (
    scheduleId: string,
    date: string,
    hour: number,
    minute: number
  ) => slotRunInfoBySchedule[`${normalizeScheduleId(scheduleId)}|${date}|${hour}|${minute}`] ?? null
  const getScheduleDayInfo = (scheduleId: string, date: string) =>
    dayRunInfoBySchedule[`${normalizeScheduleId(scheduleId)}|${date}`] ?? null
  const getScheduleSlotStatus = (scheduleId: string, date: string, hour: number, minute: number): 'succeeded' | 'failed' | null =>
    getScheduleSlotInfo(scheduleId, date, hour, minute)?.status ?? null
  const getScheduleSlotDurationSeconds = (scheduleId: string, date: string, hour: number, minute: number): number | null => {
    const v = getScheduleSlotInfo(scheduleId, date, hour, minute)?.durationSeconds
    return v == null ? null : v
  }
  const getScheduleDayStatus = (scheduleId: string, date: string): 'succeeded' | 'failed' | null =>
    getScheduleDayInfo(scheduleId, date)?.status ?? null
  const getScheduleDayDurationSeconds = (scheduleId: string, date: string): number | null => {
    const v = getScheduleDayInfo(scheduleId, date)?.durationSeconds
    return v == null ? null : v
  }

  const getDayStatus = (date: string, daySchedules: JobSchedule[]): 'succeeded' | 'failed' | null => {
    let hasSucceeded = false
    for (const schedule of daySchedules) {
      const status = getScheduleDayStatus(schedule.job_schedule_id, date)
      if (status === 'failed') return 'failed'
      if (status === 'succeeded') hasSucceeded = true
    }
    return hasSucceeded ? 'succeeded' : null
  }

  const getTaskColorClass = (schedule: JobSchedule) =>
    TASK_BADGE_COLORS[hashString(schedule.job_schedule_id) % TASK_BADGE_COLORS.length]
  const getTaskColorByStatus = (schedule: JobSchedule, date: string) => {
    const status = getScheduleDayStatus(schedule.job_schedule_id, date)
    if (status === 'failed') return STATUS_FAILED_BADGE
    if (status === 'succeeded') return STATUS_SUCCESS_BADGE
    return getTaskColorClass(schedule)
  }
  const getDaySchedules = (date: string) =>
    enabledSchedules.filter(
      (s) => getRunTimesForDay(s.cron_expression ?? '', s.timezone ?? 'UTC', date, true).length > 0
    )
  const getEffectiveDurationSeconds = (schedule: JobSchedule, date: string): { seconds: number; source: 'actual' | 'average' | 'default' } => {
    const actual = getScheduleDayDurationSeconds(schedule.job_schedule_id, date)
    if (actual != null) return { seconds: Math.max(0, actual), source: 'actual' }
    if (schedule.average_succeeded_duration_seconds != null) {
      return { seconds: Math.max(0, Math.round(schedule.average_succeeded_duration_seconds)), source: 'average' }
    }
    return { seconds: DEFAULT_ESTIMATED_DURATION_SECONDS, source: 'default' }
  }

  const scheduleRuns: { schedule: JobSchedule; runs: RunTimeOnDay[] }[] = enabledSchedules
    .map((schedule) => ({
      schedule,
      runs: getRunTimesForDay(
        schedule.cron_expression ?? '',
        schedule.timezone ?? 'UTC',
        viewDate,
        true
      ),
    }))
    .filter((x) => x.runs.length > 0)

  const dayRunWindows = useMemo(() => {
    const entries: Array<{
      scheduleId: string
      scheduleName: string
      startSec: number
      endSec: number
    }> = []
    for (const item of scheduleRuns) {
      const eff = getEffectiveDurationSeconds(item.schedule, viewDate)
      for (const run of item.runs) {
        const startSec = run.hour * 3600 + run.minute * 60
        const endSec = Math.min(24 * 3600, startSec + eff.seconds)
        entries.push({
          scheduleId: item.schedule.job_schedule_id,
          scheduleName: getJobName(item.schedule),
          startSec,
          endSec: Math.max(startSec + 1, endSec),
        })
      }
    }
    return entries.sort((a, b) => a.startSec - b.startSec)
  }, [scheduleRuns, viewDate])

  const capacityAnalysis = useMemo(() => {
    if (viewMode !== 'day' || dayRunWindows.length === 0) {
      return { maxConcurrent: 0, overload: false, tightSpacing: false, conflictPairs: [] as Array<{ a: string; b: string }> }
    }

    const events: Array<{ t: number; delta: 1 | -1 }> = []
    for (const e of dayRunWindows) {
      events.push({ t: e.startSec, delta: 1 })
      events.push({ t: e.endSec, delta: -1 })
    }
    events.sort((x, y) => x.t - y.t || x.delta - y.delta)
    let current = 0
    let maxConcurrent = 0
    for (const ev of events) {
      current += ev.delta
      maxConcurrent = Math.max(maxConcurrent, current)
    }

    const conflictPairs: Array<{ a: string; b: string }> = []
    for (let i = 0; i < dayRunWindows.length; i++) {
      for (let j = i + 1; j < dayRunWindows.length; j++) {
        const a = dayRunWindows[i]
        const b = dayRunWindows[j]
        if (a.startSec < b.endSec && b.startSec < a.endSec) {
          conflictPairs.push({ a: a.scheduleName, b: b.scheduleName })
        }
      }
    }
    const uniquePairs = Array.from(new Set(conflictPairs.map((p) => `${p.a}|${p.b}`))).map((k) => {
      const [a, b] = k.split('|')
      return { a, b }
    })

    let tightSpacing = false
    for (let i = 1; i < dayRunWindows.length; i++) {
      const prev = dayRunWindows[i - 1]
      const cur = dayRunWindows[i]
      const gap = cur.startSec - prev.endSec
      if (gap >= 0 && gap < TIGHT_SPACING_WARNING_SECONDS) {
        tightSpacing = true
        break
      }
    }

    return {
      maxConcurrent,
      overload: maxConcurrent > workerCount,
      tightSpacing,
      conflictPairs: uniquePairs,
    }
  }, [viewMode, dayRunWindows, workerCount])

  const goPrev = () => {
    if (viewMode === 'day') onViewDateChange(addDays(viewDate, -1))
    else if (viewMode === 'week') onViewDateChange(addDays(viewDate, -7))
    else onViewDateChange(addDays(viewDate, -28))
  }
  const goNext = () => {
    if (viewMode === 'day') onViewDateChange(addDays(viewDate, 1))
    else if (viewMode === 'week') onViewDateChange(addDays(viewDate, 7))
    else onViewDateChange(addDays(viewDate, 28))
  }

  const handleDayClick = (date: string) => {
    onViewDateChange(date)
    setViewMode('day')
  }

  return (
    <Card className={cn(className)}>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              {viewMode === 'day' ? 'Day view' : viewMode === 'week' ? 'Week view' : 'Month view'}
            </CardTitle>
            <CardDescription>
              {viewMode === 'day'
                ? 'When each job is scheduled to run on the selected day (times in UTC)'
                : 'Click a day to zoom into the day view'}
            </CardDescription>
            {viewMode === 'day' && (
              <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-2.5 w-4 rounded-sm bg-primary" />
                  Estimated runtime (avg)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-2.5 w-4 rounded-sm bg-green-500" />
                  Actual runtime (completed run)
                </span>
                <span className="text-[10px] text-muted-foreground/80">
                  Widths are visually scaled for readability ({DURATION_VISUAL_SCALE}x)
                </span>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon" onClick={goPrev} aria-label="Previous">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Input
                id="schedule-view-date"
                type="date"
                value={viewDate}
                onChange={(e) => onViewDateChange(e.target.value)}
                className="w-[140px]"
              />
              <Button variant="outline" size="icon" onClick={goNext} aria-label="Next">
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
            <div className="flex rounded-md border border-border overflow-hidden">
              <button
                type="button"
                onClick={() => setViewMode('day')}
                className={cn(
                  'px-3 py-1.5 text-sm font-medium transition-colors',
                  viewMode === 'day'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted/50 text-muted-foreground hover:bg-muted'
                )}
                title="Single day"
              >
                <Calendar className="h-4 w-4 inline mr-1.5 align-middle" />
                Day
              </button>
              <button
                type="button"
                onClick={() => setViewMode('week')}
                className={cn(
                  'px-3 py-1.5 text-sm font-medium transition-colors border-l border-border',
                  viewMode === 'week'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted/50 text-muted-foreground hover:bg-muted'
                )}
                title="Week"
              >
                <CalendarRange className="h-4 w-4 inline mr-1.5 align-middle" />
                Week
              </button>
              <button
                type="button"
                onClick={() => setViewMode('month')}
                className={cn(
                  'px-3 py-1.5 text-sm font-medium transition-colors border-l border-border',
                  viewMode === 'month'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted/50 text-muted-foreground hover:bg-muted'
                )}
                title="Month"
              >
                <CalendarDays className="h-4 w-4 inline mr-1.5 align-middle" />
                Month
              </button>
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {viewMode === 'week' && (
          <div className="grid grid-cols-7 gap-1 text-sm">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="text-center text-muted-foreground font-medium py-1">
                {d}
              </div>
            ))}
            {getWeekDays(viewDate).map((date) => {
              const daySchedules = getDaySchedules(date)
              const hasRuns = daySchedules.length > 0
              const dayStatus = getDayStatus(date, daySchedules)
              const isSelected = date === viewDate
              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => handleDayClick(date)}
                  className={cn(
                    'min-h-[110px] p-2 rounded border text-left align-top transition-colors',
                    isSelected
                      ? 'border-primary bg-primary text-primary-foreground'
                      : hasRuns
                        ? dayStatus === 'failed'
                          ? STATUS_FAILED_BG
                          : dayStatus === 'succeeded'
                            ? STATUS_SUCCESS_BG
                            : 'border-border bg-primary/20 hover:bg-primary/30'
                        : 'border-border bg-muted/20 hover:bg-muted/40'
                  )}
                >
                  <div className="text-xs font-semibold mb-1">
                    {new Date(date + 'T12:00:00Z').getUTCDate()}
                  </div>
                  <div className="space-y-1">
                    {daySchedules.slice(0, MAX_BADGES_PER_DAY).map((schedule) => (
                      <div
                        key={schedule.job_schedule_id}
                        className={cn(
                          'text-[10px] leading-tight px-1.5 py-0.5 rounded border truncate',
                          getTaskColorByStatus(schedule, date)
                        )}
                        title={getJobName(schedule)}
                      >
                        {getJobName(schedule)}
                      </div>
                    ))}
                    {daySchedules.length > MAX_BADGES_PER_DAY && (
                      <div className="text-[10px] text-muted-foreground">
                        +{daySchedules.length - MAX_BADGES_PER_DAY} more ({daySchedules.length} total)
                      </div>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        )}

        {viewMode === 'month' && (
          <div className="grid grid-cols-7 gap-1 text-sm">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="text-center text-muted-foreground font-medium py-1">
                {d}
              </div>
            ))}
            {getMonthDays(viewDate).map(({ date, isCurrentMonth }) => {
              const daySchedules = getDaySchedules(date)
              const hasRuns = daySchedules.length > 0
              const dayStatus = getDayStatus(date, daySchedules)
              const isSelected = date === viewDate
              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => handleDayClick(date)}
                  className={cn(
                    'min-h-[88px] p-1.5 rounded border text-left align-top transition-colors text-xs',
                    !isCurrentMonth && 'text-muted-foreground/60',
                    isSelected
                      ? 'border-primary bg-primary text-primary-foreground'
                      : hasRuns
                        ? dayStatus === 'failed'
                          ? STATUS_FAILED_BG
                          : dayStatus === 'succeeded'
                            ? STATUS_SUCCESS_BG
                            : 'border-border bg-primary/20 hover:bg-primary/30'
                        : 'border-border bg-muted/20 hover:bg-muted/40'
                  )}
                >
                  <div className="text-[11px] font-semibold mb-1">
                    {new Date(date + 'T12:00:00Z').getUTCDate()}
                  </div>
                  <div className="space-y-0.5">
                    {daySchedules.slice(0, 2).map((schedule) => (
                      <div
                        key={schedule.job_schedule_id}
                        className={cn(
                          'text-[9px] leading-tight px-1 py-0.5 rounded border truncate',
                          getTaskColorByStatus(schedule, date)
                        )}
                        title={getJobName(schedule)}
                      >
                        {getJobName(schedule)}
                      </div>
                    ))}
                    {daySchedules.length > 2 && (
                      <div className="text-[9px] text-muted-foreground">
                        +{daySchedules.length - 2} ({daySchedules.length} total)
                      </div>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        )}

        {viewMode === 'day' && (
          <div className="w-full min-w-0 overflow-x-auto scrollbar-dark">
            {(capacityAnalysis.overload || capacityAnalysis.tightSpacing) && (
              <div
                className={cn(
                  'mb-3 rounded-md border px-3 py-2 text-xs',
                  capacityAnalysis.overload
                    ? 'border-red-400/40 bg-red-500/10 text-red-200'
                    : 'border-amber-400/40 bg-amber-500/10 text-amber-200'
                )}
              >
                <div className="flex items-center gap-2 font-medium">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {capacityAnalysis.overload
                    ? `Over-capacity risk: up to ${capacityAnalysis.maxConcurrent} concurrent runs vs ${workerCount} worker(s).`
                    : `Tight scheduling detected (runs are very close together).`}
                </div>
                {capacityAnalysis.overload && capacityAnalysis.conflictPairs.length > 0 && (
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    Examples: {capacityAnalysis.conflictPairs.slice(0, 3).map((p) => `${p.a} + ${p.b}`).join(', ')}
                    {capacityAnalysis.conflictPairs.length > 3 ? ' ...' : ''}
                  </div>
                )}
              </div>
            )}
            <div className="w-full min-w-0 space-y-3">
              <div className="flex text-xs text-muted-foreground border-b border-border pb-1">
                <div className="w-32 shrink-0" />
                <div className="flex-1 relative h-5">
                  {Array.from(
                    { length: (HOURS_END - HOURS_START) / TICK_INTERVAL_HOURS + 1 },
                    (_, i) => HOURS_START + i * TICK_INTERVAL_HOURS
                  ).map((h) => (
                    <span
                      key={h}
                      className="absolute -translate-x-1/2"
                      style={{ left: `${timeToPercent(h, 0)}%` }}
                    >
                      {h}:00
                    </span>
                  ))}
                  {isTodayView && (
                    <div
                      className="absolute top-0 bottom-0 w-px bg-green-400/90 shadow-[0_0_4px_rgba(74,222,128,0.9)]"
                      style={{ left: `${nowPercent}%` }}
                      title={`Current UTC time: ${String(nowUtc.getUTCHours()).padStart(2, '0')}:${String(nowUtc.getUTCMinutes()).padStart(2, '0')}`}
                    />
                  )}
                </div>
              </div>
              {scheduleRuns.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4">
                  No scheduled runs on this day, or no enabled schedules.
                </p>
              ) : (
                scheduleRuns.map(({ schedule, runs }) => (
                  <div key={schedule.job_schedule_id} className="flex items-center gap-2">
                    <div className="w-32 shrink-0 truncate text-sm font-medium" title={getJobName(schedule)}>
                      {getJobName(schedule)}
                    </div>
                    <div className="flex-1 relative h-8 rounded border border-border bg-muted/30">
                      {isTodayView && (
                        <div
                          className="absolute top-0 bottom-0 w-px bg-green-400/90 z-10 shadow-[0_0_4px_rgba(74,222,128,0.9)]"
                          style={{ left: `${nowPercent}%` }}
                          title={`Current UTC time: ${String(nowUtc.getUTCHours()).padStart(2, '0')}:${String(nowUtc.getUTCMinutes()).padStart(2, '0')}`}
                        />
                      )}
                      {runs.map((run, i) => {
                        const left = timeToPercent(run.hour, run.minute)
                        const timeStr = `${String(run.hour).padStart(2, '0')}:${String(run.minute).padStart(2, '0')}`
                        const runStatus = getScheduleSlotStatus(schedule.job_schedule_id, viewDate, run.hour, run.minute)
                        const actualDuration = getScheduleSlotDurationSeconds(schedule.job_schedule_id, viewDate, run.hour, run.minute)
                        const eff = getEffectiveDurationSeconds(schedule, viewDate)
                        const durationSeconds = eff.seconds
                        const widthPctRaw = durationToPercent(durationSeconds)
                        // On a 24h axis, second-long jobs are nearly invisible. Scale width for readability
                        // while preserving duration ordering.
                        const widthPct = Math.max(0.2, Math.min(40, widthPctRaw * DURATION_VISUAL_SCALE))
                        const maxWidthPct = Math.max(0.2, 100 - left)
                        const finalWidthPct = Math.min(widthPct, maxWidthPct)
                        const durationLabel = durationSeconds
                          ? durationSeconds < 60
                            ? `${durationSeconds}s`
                            : `${Math.floor(durationSeconds / 60)}m ${durationSeconds % 60}s`
                          : 'n/a'
                        const sourceLabel = actualDuration != null ? 'actual' : eff.source
                        const isActual = actualDuration != null
                        const showLabel = finalWidthPct >= 2.8
                        return (
                          <div key={i}>
                            <div
                              className={cn(
                                'absolute top-0 bottom-0 w-px z-10',
                                runStatus === 'failed'
                                  ? 'bg-red-400/90'
                                  : runStatus === 'succeeded'
                                    ? 'bg-green-400/90'
                                    : 'bg-primary/80'
                              )}
                              style={{ left: `${left}%` }}
                            />
                            <div
                              className={cn(
                                'absolute top-1/2 -translate-y-1/2 h-6 rounded flex items-center justify-center text-xs font-medium px-1.5 shadow-sm border',
                                runStatus === 'failed'
                                  ? isActual
                                    ? 'bg-red-500 text-white border-red-400'
                                    : 'bg-red-500/30 text-red-100 border-red-400/60 border-dashed'
                                  : runStatus === 'succeeded'
                                    ? isActual
                                      ? 'bg-green-500 text-white border-green-400'
                                      : 'bg-green-500/30 text-green-100 border-green-400/60 border-dashed'
                                    : isActual
                                      ? 'bg-primary text-primary-foreground border-primary/70'
                                      : 'bg-primary/35 text-primary-foreground border-primary/60 border-dashed'
                              )}
                              style={{ left: `${left}%`, width: `${finalWidthPct}%` }}
                              title={`${getJobName(schedule)} at ${timeStr} • ${sourceLabel} runtime: ${durationLabel}`}
                            >
                              {showLabel ? timeStr : ''}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
