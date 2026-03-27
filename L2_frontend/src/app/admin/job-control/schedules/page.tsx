'use client'

/**
 * Schedules Page
 * Manage job schedules and recurring tasks
 */

import { useState, useEffect, useMemo } from 'react'
import { apiClient } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Search, Plus, Edit, Play, Eye, Loader2, X, CheckCircle2, XCircle, Clock, AlertCircle, Calendar, Trash2 } from 'lucide-react'
import type { JobSchedule, JobScheduleCreateRequest, JobDefinition } from '@/lib/api/types'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { ScheduleDateTimeRepeat } from './ScheduleDateTimeRepeat'
import { ScheduleDayView } from './ScheduleDayView'
import {
  defaultScheduleRecurrence,
  scheduleRecurrenceToCron,
  cronToScheduleRecurrence,
  type ScheduleRecurrence,
} from './scheduleRecurrence'
import { useTranslation } from 'react-i18next'

export default function SchedulesPage() {
  const { t } = useTranslation()
  const { hasPermission } = usePermissions()
  const [schedules, setSchedules] = useState<JobSchedule[]>([])
  const [jobs, setJobs] = useState<JobDefinition[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [editingSchedule, setEditingSchedule] = useState<JobSchedule | null>(null)
  const [saving, setSaving] = useState(false)
  const [formData, setFormData] = useState<JobScheduleCreateRequest>({
    job_definition_id: '',
    cron_expression: '',
    timezone: 'Europe/Amsterdam',
    is_enabled: true,
  })
  const [schedulePayload, setSchedulePayload] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [useDateRange, setUseDateRange] = useState(false)
  const [isRollingDate, setIsRollingDate] = useState(false)
  const [showAdvancedPayload, setShowAdvancedPayload] = useState(false)
  const [currentTime, setCurrentTime] = useState(new Date())
  const [scheduleRecurrence, setScheduleRecurrence] = useState<ScheduleRecurrence>(defaultScheduleRecurrence)
  const [useAdvancedCron, setUseAdvancedCron] = useState(false)
  const [viewDate, setViewDate] = useState(() => new Date().toISOString().slice(0, 10))

  const canRead = hasPermission('admin.job_control.read')
  const canCreate = hasPermission('admin.job_control.create')
  const canUpdate = hasPermission('admin.job_control.update')
  const canDelete = hasPermission('admin.job_control.delete')

  useEffect(() => {
    if (canRead) {
      loadData()
    }
  }, [canRead])

  // Update current time every second
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(new Date())
    }, 1000)
    return () => clearInterval(interval)
  }, [])

  async function loadData() {
    try {
      setLoading(true)
      const [schedulesRes, jobsRes] = await Promise.all([
        apiClient.jobControl.schedules.getAll({ limit: 1000 }),
        apiClient.jobControl.jobs.getAll({ limit: 1000 }),
      ])
      setSchedules(schedulesRes.schedules || [])
      setJobs(jobsRes.jobs || [])
      if (!jobsRes.jobs || jobsRes.jobs.length === 0) {
        console.warn('No job definitions found. Run docs/setup/create-workforce-job-definitions.sql to create them.')
      }
    } catch (error) {
      console.error('Failed to load data:', error)
      // Don't use mock data - show empty state
      setSchedules([])
      setJobs([])
      alert('Failed to load schedules/jobs. Check console for details.')
    } finally {
      setLoading(false)
    }
  }

  /** Resolve job display name from schedule (backend may not return job_name). */
  const getScheduleJobName = (schedule: JobSchedule) =>
    schedule.job_name ?? jobs.find((j) => j.job_definition_id === schedule.job_definition_id)?.name ?? 'Unknown'

  const filteredSchedules = useMemo(() => {
    return schedules.filter((schedule) => {
      const name = getScheduleJobName(schedule)
      return (
        name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (schedule.cron_expression ?? '').toLowerCase().includes(searchQuery.toLowerCase())
      )
    })
  }, [schedules, jobs, searchQuery])

  function handleCreate() {
    setEditingSchedule(null)
    setFormData({
      job_definition_id: '',
      cron_expression: '',
      timezone: 'Europe/Amsterdam',
      is_enabled: true,
    })
    setSchedulePayload('')
    setDateFrom('')
    setDateTo('')
    setUseDateRange(false)
    setIsRollingDate(false)
    setShowAdvancedPayload(false)
    setScheduleRecurrence(defaultScheduleRecurrence)
    setUseAdvancedCron(false)
    setShowCreateModal(true)
  }

  function handleEdit(schedule: JobSchedule) {
    setEditingSchedule(schedule)
    const cron = schedule.cron_expression || ''
    setFormData({
      job_definition_id: schedule.job_definition_id,
      cron_expression: cron,
      timezone: schedule.timezone || 'Europe/Amsterdam',
      is_enabled: schedule.is_enabled,
    })
    const parsed = cronToScheduleRecurrence(cron)
    if (parsed) {
      setScheduleRecurrence(parsed)
      setUseAdvancedCron(false)
    } else {
      setScheduleRecurrence(defaultScheduleRecurrence)
      setUseAdvancedCron(true)
    }

    // Parse existing payload to extract date filters
    const payload = schedule.schedule_payload_json as any
    if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
      setDateFrom(payload.date_from || '')
      setDateTo(payload.date_to || '')
      setUseDateRange(!!(payload.date_from || payload.date_to))
      const looksRolling = (v: string) => /^today([+-]\d+[dw])?$/.test((v || '').trim())
      setIsRollingDate(looksRolling(payload.date_from) || looksRolling(payload.date_to))
      const otherFields: any = {}
      for (const key in payload) {
        if (key !== 'date_from' && key !== 'date_to') {
          otherFields[key] = payload[key]
        }
      }
      setSchedulePayload(Object.keys(otherFields).length > 0 ? JSON.stringify(otherFields, null, 2) : '')
      setShowAdvancedPayload(Object.keys(otherFields).length > 0)
    } else {
      setDateFrom('')
      setDateTo('')
      setUseDateRange(false)
      setIsRollingDate(false)
      setSchedulePayload(typeof payload === 'string' ? payload : (payload ? JSON.stringify(payload, null, 2) : ''))
      setShowAdvancedPayload(!!payload)
    }
    setShowEditModal(true)
  }

  async function handleSave() {
    try {
      setSaving(true)
      const data = { ...formData }
      if (!useAdvancedCron) {
        data.cron_expression = scheduleRecurrenceToCron(scheduleRecurrence)
      }
      // Build payload from date range and advanced JSON
      const payload: any = {}
      
      // Add date filters if enabled
      if (useDateRange) {
        if (dateFrom) payload.date_from = dateFrom
        if (dateTo) payload.date_to = dateTo
      }
      
      // Add advanced payload fields (merge with date filters)
      if (showAdvancedPayload && schedulePayload && schedulePayload.trim()) {
        try {
          const advancedPayload = JSON.parse(schedulePayload)
          Object.assign(payload, advancedPayload)
        } catch (e) {
          alert('Invalid JSON in advanced payload. Please fix it or disable advanced mode.')
          return
        }
      } else if (!useDateRange && schedulePayload && schedulePayload.trim()) {
        // Legacy: if date range not used but payload exists, use it as-is
        try {
          const parsed = JSON.parse(schedulePayload)
          Object.assign(payload, parsed)
        } catch (e) {
          alert('Invalid JSON in payload. Please fix it.')
          return
        }
      }
      
      if (Object.keys(payload).length > 0) {
        data.schedule_payload_json = payload
      }
      if (editingSchedule) {
        await apiClient.jobControl.schedules.update(editingSchedule.job_schedule_id, data)
      } else {
        await apiClient.jobControl.schedules.create(data)
      }
      await loadData()
      setShowCreateModal(false)
      setShowEditModal(false)
      setEditingSchedule(null)
    } catch (error) {
      console.error('Failed to save schedule:', error)
      alert('Failed to save schedule. Check console for details.')
    } finally {
      setSaving(false)
    }
  }

  async function handleTrigger(scheduleId: string) {
    try {
      await apiClient.jobControl.schedules.triggerNow(scheduleId)
      alert('Schedule triggered successfully!')
    } catch (error) {
      console.error('Failed to trigger schedule:', error)
      alert('Failed to trigger schedule. Check console for details.')
    }
  }

  async function handleDelete(schedule: JobSchedule) {
    const scheduleName = getScheduleJobName(schedule)
    const ok = window.confirm(
      `Delete schedule "${scheduleName}"?\n\nThis will stop future automatic runs for this schedule.`
    )
    if (!ok) return

    try {
      await apiClient.jobControl.schedules.delete(schedule.job_schedule_id)
      await loadData()
    } catch (error) {
      console.error('Failed to delete schedule:', error)
      alert('Failed to delete schedule. Check console for details.')
    }
  }

  function formatDuration(seconds: number): string {
    if (seconds > 0 && seconds < 1) return '<1s'
    if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s`
    const m = Math.floor(seconds / 60)
    const s = Math.round(seconds % 60)
    if (m < 60) return s > 0 ? `${m}m ${s}s` : `${m}m`
    const h = Math.floor(m / 60)
    const min = m % 60
    return min > 0 ? `${h}h ${min}m` : `${h}h`
  }

  function parseUtcDate(input?: string | null): Date | null {
    if (!input) return null
    const normalized = /[zZ]$|[+-]\d{2}:\d{2}$/.test(input) ? input : `${input}Z`
    const date = new Date(normalized)
    return Number.isNaN(date.getTime()) ? null : date
  }

  function formatUtcDateTime(input?: string | null): string {
    const d = parseUtcDate(input)
    return d ? d.toLocaleString(undefined, { timeZone: 'UTC' }) : '-'
  }

  function getStatusBadge(status?: string) {
    const normalized = (status ?? '').toString().trim().toLowerCase()
    switch (normalized) {
      case 'succeeded':
        return <Badge variant="default" className="bg-green-500"><CheckCircle2 className="h-3 w-3 mr-1" />Succeeded</Badge>
      case 'failed':
        return <Badge variant="destructive"><XCircle className="h-3 w-3 mr-1" />Failed</Badge>
      case 'cancelled':
        return <Badge variant="secondary">Cancelled</Badge>
      case 'running':
        return <Badge variant="secondary">Running</Badge>
      case 'queued':
        return <Badge variant="secondary">Queued</Badge>
      default:
        return <Badge variant="secondary">-</Badge>
    }
  }

  if (!canRead) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-center">
          <AlertCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">
            {t('pages.schedules.noPermission', { defaultValue: "You don't have permission to view schedules." })}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{t('pages.schedules.title', { defaultValue: 'Schedules' })}</h1>
          <p className="text-muted-foreground">Manage when jobs run automatically</p>
        </div>
        <div className="flex items-center gap-4">
          {/* Current Time Display (UTC) */}
          <Card className="border-muted">
            <CardContent className="pt-3 pb-3 px-4">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <div className="text-sm">
                  <div className="font-mono font-semibold">
                    {currentTime.toLocaleTimeString('en-US', { 
                      hour12: false, 
                      hour: '2-digit', 
                      minute: '2-digit', 
                      second: '2-digit',
                      timeZone: 'UTC'
                    })}{' '}
                    <span className="text-xs font-normal text-muted-foreground">UTC</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {currentTime.toLocaleDateString('en-US', { 
                      weekday: 'short', 
                      year: 'numeric', 
                      month: 'short', 
                      day: 'numeric',
                      timeZone: 'UTC'
                    })}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
          {canCreate && (
            <Button onClick={handleCreate}>
              <Plus className="h-4 w-4 mr-2" />
              Create Schedule
            </Button>
          )}
        </div>
      </div>

      {/* Visual day view */}
      <ScheduleDayView
        schedules={filteredSchedules}
        getJobName={getScheduleJobName}
        viewDate={viewDate}
        onViewDateChange={setViewDate}
      />

      {/* Search */}
      <Card>
        <CardContent className="pt-6">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={t('pages.schedules.searchPlaceholder', { defaultValue: 'Search schedules...' })}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
        </CardContent>
      </Card>

      {/* Schedules Table */}
      <Card>
        <CardHeader>
          <CardTitle>Job Schedules</CardTitle>
          <CardDescription>{filteredSchedules.length} schedule(s) found</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : filteredSchedules.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              No schedules found. {canCreate && 'Create your first schedule to get started.'}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Job Name</TableHead>
                  <TableHead>Cron Expression</TableHead>
                  <TableHead>Avg run (success)</TableHead>
                  <TableHead>Enabled</TableHead>
                  <TableHead>Next Run (UTC)</TableHead>
                  <TableHead>Last Run</TableHead>
                  <TableHead>Last Result</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSchedules.map((schedule) => (
                  <TableRow key={schedule.job_schedule_id}>
                    <TableCell className="font-medium">{getScheduleJobName(schedule)}</TableCell>
                    <TableCell className="font-mono text-sm">{schedule.cron_expression}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {schedule.average_succeeded_duration_seconds != null
                        ? formatDuration(schedule.average_succeeded_duration_seconds)
                        : '—'}
                    </TableCell>
                    <TableCell>
                      <Badge variant={schedule.is_enabled ? 'default' : 'secondary'}>
                        {schedule.is_enabled ? 'Enabled' : 'Disabled'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm">
                      {formatUtcDateTime(schedule.next_run_at_utc)}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {formatUtcDateTime(schedule.last_run_at_utc)}
                    </TableCell>
                    <TableCell>{getStatusBadge(schedule.last_result)}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleTrigger(schedule.job_schedule_id)}
                          title="Trigger Now"
                        >
                          <Play className="h-4 w-4" />
                        </Button>
                        {canUpdate && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleEdit(schedule)}
                            title="Edit"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                        )}
                        {canDelete && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDelete(schedule)}
                            title="Delete"
                            className="text-destructive hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => window.location.href = `/admin/job-control/runs?job_schedule_id=${schedule.job_schedule_id}`}
                          title="View Runs"
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Create/Edit Modal */}
      <Dialog open={showCreateModal || showEditModal} onOpenChange={(open: boolean) => {
        if (!open) {
          setShowCreateModal(false)
          setShowEditModal(false)
          setEditingSchedule(null)
        }
      }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingSchedule ? 'Edit Schedule' : 'Create Schedule'}</DialogTitle>
            <DialogDescription>
              {editingSchedule ? 'Update schedule settings' : 'Create a new job schedule'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="job_definition_id">Job Definition *</Label>
              <Select
                value={formData.job_definition_id}
                onValueChange={(value) => setFormData({ ...formData, job_definition_id: value })}
                disabled={!!editingSchedule}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select a job" />
                </SelectTrigger>
                <SelectContent>
                  {jobs.map((job) => (
                    <SelectItem key={job.job_definition_id} value={job.job_definition_id}>
                      {job.name} ({job.job_type})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Label>Run at (date, time & repeat)</Label>
                <div className="flex items-center space-x-2">
                  <Switch
                    id="use_advanced_cron"
                    checked={useAdvancedCron}
                    onCheckedChange={setUseAdvancedCron}
                  />
                  <Label htmlFor="use_advanced_cron" className="text-xs font-normal text-muted-foreground">
                    Advanced: custom cron expression
                  </Label>
                </div>
              </div>
              {!useAdvancedCron ? (
                <ScheduleDateTimeRepeat
                  value={scheduleRecurrence}
                  onChange={setScheduleRecurrence}
                />
              ) : (
                <div className="space-y-2">
                  <Input
                    id="cron_expression"
                    value={formData.cron_expression}
                    onChange={(e) => setFormData({ ...formData, cron_expression: e.target.value })}
                    placeholder="e.g., 0 3 * * * (daily at 3 AM)"
                    className="font-mono"
                  />
                  <p className="text-xs text-muted-foreground">
                    Format: minute hour day month weekday (e.g., "0 2 * * *" = daily at 2 AM)
                  </p>
                </div>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="timezone">Timezone</Label>
              <Select
                value={formData.timezone}
                onValueChange={(value) => setFormData({ ...formData, timezone: value })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Europe/Amsterdam">Europe/Amsterdam</SelectItem>
                  <SelectItem value="UTC">UTC</SelectItem>
                  <SelectItem value="America/New_York">America/New_York</SelectItem>
                  <SelectItem value="Asia/Tokyo">Asia/Tokyo</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {/* Date Range Filters */}
            <div className="space-y-4 border-t pt-4">
              <div className="flex items-center space-x-2">
                <Switch
                  id="use_date_range"
                  checked={useDateRange}
                  onCheckedChange={(checked: boolean) => setUseDateRange(checked)}
                />
                <Label htmlFor="use_date_range" className="font-semibold">
                  Scope Data by Date Range (Incremental Sync)
                </Label>
              </div>
              {useDateRange && (
                <div className="space-y-3 pl-7 border-l-2 border-primary/20">
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-0.5 rounded-lg border border-border bg-muted p-0.5">
                      {(['fixed', 'rolling'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => {
                            const next = mode === 'rolling'
                            setIsRollingDate(next)
                            if (next) { setDateFrom('today-2w'); setDateTo('today+4w') }
                            else { setDateFrom(''); setDateTo('') }
                          }}
                          className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                            (mode === 'rolling') === isRollingDate
                              ? 'bg-primary text-primary-foreground shadow-sm'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {mode === 'fixed' ? 'Fixed dates' : 'Rolling window'}
                        </button>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {isRollingDate
                        ? 'Dates recalculated relative to today on each scheduled run.'
                        : 'Absolute dates — stay the same on every run.'}
                    </p>
                  </div>

                  {isRollingDate ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap gap-1.5">
                        {([
                          { label: '2w ago → today',     from: 'today-2w',  to: 'today' },
                          { label: '2w ago → 4w ahead',  from: 'today-2w',  to: 'today+4w' },
                          { label: '4w ago → 4w ahead',  from: 'today-4w',  to: 'today+4w' },
                          { label: 'Today → 4w ahead',   from: 'today',     to: 'today+4w' },
                          { label: 'Today → 8w ahead',   from: 'today',     to: 'today+8w' },
                          { label: '4w ago → today',      from: 'today-4w',  to: 'today' },
                        ]).map((preset) => {
                          const isActive = dateFrom === preset.from && dateTo === preset.to
                          return (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => { setDateFrom(preset.from); setDateTo(preset.to) }}
                              className={`px-2.5 py-1 text-xs rounded-md border transition-colors ${
                                isActive
                                  ? 'bg-primary text-primary-foreground border-primary'
                                  : 'bg-background text-foreground border-border hover:bg-muted'
                              }`}
                            >
                              {preset.label}
                            </button>
                          )
                        })}
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="date_from">From (relative)</Label>
                          <Input
                            id="date_from"
                            type="text"
                            value={dateFrom}
                            onChange={(e) => setDateFrom(e.target.value)}
                            placeholder="today-2w"
                            className="font-mono text-sm"
                          />
                          <p className="text-xs text-muted-foreground">
                            e.g. today, today-14d, today-2w
                          </p>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="date_to">To (relative)</Label>
                          <Input
                            id="date_to"
                            type="text"
                            value={dateTo}
                            onChange={(e) => setDateTo(e.target.value)}
                            placeholder="today+4w"
                            className="font-mono text-sm"
                          />
                          <p className="text-xs text-muted-foreground">
                            e.g. today, today+30d, today+4w
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <p className="text-sm text-muted-foreground">
                        Only pull data within the specified date range. Leave empty to pull all data.
                      </p>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="date_from">From Date (YYYY-MM-DD)</Label>
                          <Input
                            id="date_from"
                            type="date"
                            value={dateFrom}
                            onChange={(e) => setDateFrom(e.target.value)}
                            placeholder="2026-01-01"
                          />
                          <p className="text-xs text-muted-foreground">
                            Start date for data sync (inclusive)
                          </p>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="date_to">To Date (YYYY-MM-DD)</Label>
                          <Input
                            id="date_to"
                            type="date"
                            value={dateTo}
                            onChange={(e) => setDateTo(e.target.value)}
                            placeholder="2026-01-31"
                          />
                          <p className="text-xs text-muted-foreground">
                            End date for data sync (inclusive). Leave empty for &quot;today&quot;
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Advanced Payload (Collapsible) */}
            <div className="space-y-2 border-t pt-4">
              <div className="flex items-center space-x-2">
                <Switch
                  id="show_advanced"
                  checked={showAdvancedPayload}
                  onCheckedChange={(checked: boolean) => setShowAdvancedPayload(checked)}
                />
                <Label htmlFor="show_advanced">Advanced: Custom Payload (JSON)</Label>
              </div>
              {showAdvancedPayload && (
                <div className="space-y-2 pl-7 border-l-2 border-primary/20">
                  <Textarea
                    id="schedule_payload"
                    value={schedulePayload}
                    onChange={(e) => setSchedulePayload(e.target.value)}
                    placeholder='{"filters": {"office_id": 123}, "other": "value"}'
                    rows={6}
                    className="font-mono text-sm"
                  />
                  <p className="text-xs text-muted-foreground">
                    Additional payload fields (will be merged with date filters). 
                    Use this for custom filters like office_id, etc.
                  </p>
                </div>
              )}
            </div>
            <div className="flex items-center space-x-2">
              <Switch
                id="is_enabled"
                checked={formData.is_enabled}
                onCheckedChange={(checked: boolean) => setFormData({ ...formData, is_enabled: checked })}
              />
              <Label htmlFor="is_enabled">Enabled</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setShowCreateModal(false)
              setShowEditModal(false)
              setEditingSchedule(null)
            }}>
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              disabled={
                saving ||
                !formData.job_definition_id ||
                (useAdvancedCron ? !formData.cron_expression : !scheduleRecurrence.time)
              }
            >
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {editingSchedule ? 'Update' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

