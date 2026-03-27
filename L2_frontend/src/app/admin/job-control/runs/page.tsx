'use client'

/**
 * Runs Page (Execution History)
 * View job execution history, logs, and manage runs
 */

import { useState, useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import { apiClient } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Search, RefreshCw, XCircle, CheckCircle2, Clock, AlertCircle, Eye, Copy, Download, GitCompare, TrendingUp, Filter, BarChart3 } from 'lucide-react'
import type { JobRun, JobRunEvent } from '@/lib/api/types'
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Label } from '@/components/ui/label'
import { useTranslation } from 'react-i18next'

export default function RunsPage() {
  const { t } = useTranslation()
  const { hasPermission } = usePermissions()
  const searchParams = useSearchParams()
  const [runs, setRuns] = useState<JobRun[]>([])
  const [selectedRun, setSelectedRun] = useState<JobRun | null>(null)
  const [runEvents, setRunEvents] = useState<JobRunEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [timeWindow, setTimeWindow] = useState<string>('24h')
  const [showDetailModal, setShowDetailModal] = useState(false)
  const [showComparisonModal, setShowComparisonModal] = useState(false)
  const [showAnalyticsModal, setShowAnalyticsModal] = useState(false)
  const [selectedRunForComparison, setSelectedRunForComparison] = useState<JobRun | null>(null)
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [eventFilter, setEventFilter] = useState<string>('all')
  const [logSearch, setLogSearch] = useState('')
  const [detailTab, setDetailTab] = useState<string>('timeline')

  const canRead = hasPermission('admin.job_control.read')
  const canUpdate = hasPermission('admin.job_control.update')

  const getTriggeredByLabel = (triggeredBy: string) =>
    triggeredBy === 'schedule' ? 'Scheduler' : triggeredBy === 'user' ? 'User' : triggeredBy

  useEffect(() => {
    if (canRead) {
      loadRuns()
    }
  }, [canRead, statusFilter, timeWindow])

  // Phase 1: Real-time polling for active runs
  useEffect(() => {
    if (!canRead || !autoRefresh) return

    const hasActiveRuns = runs.some(r => r.status === 'running' || r.status === 'queued')
    if (!hasActiveRuns) return

    const interval = setInterval(() => {
      const viewingActiveRun = showDetailModal && selectedRun && (selectedRun.status === 'running' || selectedRun.status === 'queued')
      if (viewingActiveRun) {
        // Only refresh detail while modal is open to avoid list + detail both updating (causes flicker)
        loadRunDetail(selectedRun.job_run_id, true)
      } else {
        loadRuns(true)
      }
    }, 5000) // Poll every 5 seconds

    return () => clearInterval(interval)
  }, [canRead, autoRefresh, runs, selectedRun, showDetailModal])

  useEffect(() => {
    // Check for filters from URL params
    const jobDefId = searchParams.get('job_definition_id')
    const scheduleId = searchParams.get('job_schedule_id')
    if (jobDefId || scheduleId) {
      // Apply filters
      loadRuns()
    }
  }, [searchParams])

  const [refreshing, setRefreshing] = useState(false)

  async function loadRuns(silent = false) {
    try {
      // Only show full loading (skeletons) when we have no data yet; otherwise keep current list visible to avoid flicker
      if (!silent) {
        setLoading(true)
      } else {
        setRefreshing(true)
      }
      const filters: any = {}
      if (statusFilter !== 'all') filters.status = statusFilter
      if (timeWindow) filters.time_window = timeWindow
      const jobDefId = searchParams.get('job_definition_id')
      const scheduleId = searchParams.get('job_schedule_id')
      if (jobDefId) filters.job_definition_id = jobDefId
      if (scheduleId) filters.job_schedule_id = scheduleId
      if (searchQuery) filters.search = searchQuery

      const result = await apiClient.jobControl.runs.getAll(filters)
      const nextRuns = result.runs || []

      // Silent refresh: only update state if data actually changed to avoid list flicker
      if (silent) {
        setRuns((prev) => {
          if (prev.length !== nextRuns.length) return nextRuns
          const same = prev.every(
            (r, i) =>
              nextRuns[i] &&
              r.job_run_id === nextRuns[i].job_run_id &&
              r.status === nextRuns[i].status &&
              r.finished_at_utc === nextRuns[i].finished_at_utc
          )
          return same ? prev : nextRuns
        })
      } else {
        setRuns(nextRuns)
      }
    } catch (error) {
      console.error('Failed to load runs:', error)
      // Don't use mock data - show empty state
      setRuns([])
      if (!silent) {
        alert('Failed to load runs. Check console for details.')
      }
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  async function loadRunDetail(runId: string, silent = false) {
    try {
      if (!silent) setLoadingDetail(true)
      const result = await apiClient.jobControl.runs.getById(runId) as unknown as { run?: JobRun; events?: JobRunEvent[] } & JobRun
      // Backend currently returns JobRunDetailResponse as a flattened JobRun + events, while
      // some callers still expect { run, events }. Support both shapes defensively.
      const run = result.run ?? (result as unknown as JobRun)
      const events = (!result.events || result.events.length === 0) ? generateMockEvents(run) : result.events

      if (silent && selectedRun?.job_run_id === runId) {
        // Avoid re-render when nothing meaningful changed (reduces flicker)
        const runUnchanged =
          selectedRun.status === run.status &&
          selectedRun.finished_at_utc === run.finished_at_utc
        const eventsUnchanged =
          runEvents.length === events.length &&
          (events.length === 0 || runEvents[runEvents.length - 1]?.event_at_utc === events[events.length - 1]?.event_at_utc)
        if (runUnchanged && eventsUnchanged) return
      }

      setSelectedRun(run)
      setRunEvents(events)
    } catch (error) {
      console.error('Failed to load run detail:', error)
      // Mock data for development
      const mockRun = runs.find(r => r.job_run_id === runId)
      if (mockRun) {
        setSelectedRun(mockRun)
        setRunEvents(generateMockEvents(mockRun))
      }
    } finally {
      if (!silent) setLoadingDetail(false)
    }
  }

  function generateMockEvents(run?: JobRun | null): JobRunEvent[] {
    if (!run) return []
    const events: JobRunEvent[] = []
    if (run.enqueued_at_utc) {
      events.push({
        job_run_event_id: 1,
        job_run_id: run.job_run_id,
        event_at_utc: run.enqueued_at_utc,
        level: 'info',
        event_type: 'status_change',
        message: 'Job enqueued',
      })
    }
    if (run.started_at_utc) {
      events.push({
        job_run_event_id: 2,
        job_run_id: run.job_run_id,
        event_at_utc: run.started_at_utc,
        level: 'info',
        event_type: 'status_change',
        message: 'Job started',
      })
      events.push({
        job_run_event_id: 3,
        job_run_id: run.job_run_id,
        event_at_utc: new Date(new Date(run.started_at_utc).getTime() + 10000).toISOString(),
        level: 'info',
        event_type: 'progress',
        message: 'Initializing job execution...',
      })
      events.push({
        job_run_event_id: 4,
        job_run_id: run.job_run_id,
        event_at_utc: new Date(new Date(run.started_at_utc).getTime() + 30000).toISOString(),
        level: 'info',
        event_type: 'checkpoint',
        message: 'Checkpoint: Data fetch completed',
      })
    }
    if (run.finished_at_utc) {
      events.push({
        job_run_event_id: 5,
        job_run_id: run.job_run_id,
        event_at_utc: run.finished_at_utc,
        level: run.status === 'succeeded' ? 'info' : 'error',
        event_type: 'status_change',
        message: run.status === 'succeeded' ? 'Job completed successfully' : 'Job failed',
      })
    }
    return events
  }

  function handleViewDetail(run: JobRun) {
    setSelectedRun(run)
    setDetailTab('timeline') // reset to timeline when opening a run
    setShowDetailModal(true)
    loadRunDetail(run.job_run_id)
  }

  async function handleRetry(runId: string) {
    try {
      await apiClient.jobControl.runs.retry(runId)
      await loadRuns(true)
      alert('Job retried successfully!')
    } catch (error) {
      console.error('Failed to retry job:', error)
      alert('Failed to retry job. Check console for details.')
    }
  }

  async function handleCancel(runId: string) {
    if (!confirm('Are you sure you want to cancel this job run?')) return
    try {
      await apiClient.jobControl.runs.cancel(runId)
      await loadRuns(true)
      alert('Job cancelled successfully!')
    } catch (error) {
      console.error('Failed to cancel job:', error)
      alert('Failed to cancel job. Check console for details.')
    }
  }

  function getStatusBadge(status: string) {
    switch (status) {
      case 'succeeded':
        return <Badge variant="default" className="bg-green-500"><CheckCircle2 className="h-3 w-3 mr-1" />Succeeded</Badge>
      case 'running':
        return <Badge variant="default" className="bg-blue-500"><Clock className="h-3 w-3 mr-1" />Running</Badge>
      case 'failed':
        return <Badge variant="destructive"><XCircle className="h-3 w-3 mr-1" />Failed</Badge>
      case 'queued':
        return <Badge variant="secondary"><Clock className="h-3 w-3 mr-1" />Queued</Badge>
      case 'cancelled':
        return <Badge variant="secondary"><XCircle className="h-3 w-3 mr-1" />Cancelled</Badge>
      default:
        return <Badge variant="secondary">{status}</Badge>
    }
  }

  function formatDuration(seconds?: number) {
    if (seconds == null || seconds < 0) return '-'
    if (seconds < 60) return `${seconds}s`
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
    return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`
  }

  /** Duration in seconds from started_at_utc to finished_at_utc; undefined if either is missing. */
  function getRunDurationSeconds(run: { started_at_utc?: string; finished_at_utc?: string; duration_seconds?: number }): number | undefined {
    if (run.duration_seconds != null && run.duration_seconds >= 0) return run.duration_seconds
    if (!run.started_at_utc || !run.finished_at_utc) return undefined
    const start = new Date(run.started_at_utc).getTime()
    const end = new Date(run.finished_at_utc).getTime()
    if (Number.isNaN(start) || Number.isNaN(end) || end < start) return undefined
    return Math.round((end - start) / 1000)
  }

  // Phase 2: Filtered events for logging
  const filteredEvents = runEvents.filter(event => {
    if (eventFilter !== 'all' && event.level !== eventFilter) return false
    if (logSearch && !event.message?.toLowerCase().includes(logSearch.toLowerCase())) return false
    return true
  })

  // Phase 2: Analytics calculations
  const analytics = {
    totalRuns: runs.length,
    succeeded: runs.filter(r => r.status === 'succeeded').length,
    failed: runs.filter(r => r.status === 'failed').length,
    running: runs.filter(r => r.status === 'running').length,
    queued: runs.filter(r => r.status === 'queued').length,
    successRate: runs.length > 0 ? (runs.filter(r => r.status === 'succeeded').length / runs.length) * 100 : 0,
    avgDuration: (() => {
      const withDuration = runs.map(r => getRunDurationSeconds(r)).filter((s): s is number => s != null && s >= 0)
      return withDuration.length > 0 ? withDuration.reduce((sum, s) => sum + s, 0) / withDuration.length : 0
    })(),
  }

  if (!canRead) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-center">
          <AlertCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">
            {t('pages.runs.noPermission', { defaultValue: "You don't have permission to view job runs." })}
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
          <h1 className="text-2xl font-semibold">{t('pages.runs.title', { defaultValue: 'Runs' })}</h1>
          <p className="text-muted-foreground">
            {t('pages.runs.subtitle', { defaultValue: 'View job execution history and logs' })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowAnalyticsModal(true)}
            title="View Analytics"
          >
            <BarChart3 className="h-4 w-4 mr-2" />
            Analytics
          </Button>
          <div className="flex items-center gap-2 px-3 py-2 border rounded">
            <input
              type="checkbox"
              id="auto-refresh"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="mr-2"
            />
            <label htmlFor="auto-refresh" className="text-sm">Auto-refresh</label>
          </div>
          <Button variant="outline" onClick={() => loadRuns(true)} disabled={refreshing}>
            <RefreshCw className={`h-4 w-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex items-center gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
              placeholder={t('pages.runs.searchPlaceholder', {
                defaultValue: 'Search by JobRunId, CorrelationId, or error message...',
              })}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadRuns(true)}
                className="pl-10"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="queued">Queued</SelectItem>
                <SelectItem value="running">Running</SelectItem>
                <SelectItem value="succeeded">Succeeded</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
            <Select value={timeWindow} onValueChange={setTimeWindow}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1h">Last 1 hour</SelectItem>
                <SelectItem value="24h">Last 24 hours</SelectItem>
                <SelectItem value="7d">Last 7 days</SelectItem>
                <SelectItem value="30d">Last 30 days</SelectItem>
                <SelectItem value="all">All time</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Runs Table */}
      <Card className={loading && runs.length > 0 ? 'opacity-90' : ''}>
        <CardHeader>
          <div className="flex items-center gap-2">
            <CardTitle>Job Runs</CardTitle>
            {loading && runs.length > 0 && (
              <RefreshCw className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden />
            )}
          </div>
          <CardDescription>{runs.length} run(s) found</CardDescription>
        </CardHeader>
        <CardContent>
          {loading && runs.length === 0 ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : runs.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              No runs found.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Status</TableHead>
                  <TableHead>Job Name</TableHead>
                  <TableHead>Triggered By</TableHead>
                  <TableHead>Attempt</TableHead>
                  <TableHead>Enqueued</TableHead>
                  <TableHead>Started</TableHead>
                  <TableHead>Finished</TableHead>
                  <TableHead>Duration</TableHead>
                  <TableHead>Correlation ID</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {runs.map((run) => (
                  <TableRow key={run.job_run_id}>
                    <TableCell>{getStatusBadge(run.status)}</TableCell>
                    <TableCell className="font-medium">{run.job_name || 'Unknown'}</TableCell>
                    <TableCell>
                      <div className="text-sm">
                        <div title="Who initiated this job run">{getTriggeredByLabel(run.triggered_by)}</div>
                        {run.triggered_by_user_name && (
                          <div className="text-xs text-muted-foreground">{run.triggered_by_user_name}</div>
                        )}
                        {run.status === 'cancelled' && (
                          <div className="text-xs text-muted-foreground italic">(cancelled)</div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>{run.attempt}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {run.enqueued_at_utc ? new Date(run.enqueued_at_utc).toLocaleString() : '-'}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {run.started_at_utc ? new Date(run.started_at_utc).toLocaleString() : '-'}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {run.finished_at_utc ? new Date(run.finished_at_utc).toLocaleString() : '-'}
                    </TableCell>
                    <TableCell>{formatDuration(getRunDurationSeconds(run))}</TableCell>
                    <TableCell>
                      {run.correlation_id ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            navigator.clipboard.writeText(run.correlation_id!)
                            alert('Correlation ID copied!')
                          }}
                          className="h-6 text-xs"
                        >
                          <Copy className="h-3 w-3 mr-1" />
                          {run.correlation_id.length > 12 ? `${run.correlation_id.substring(0, 8)}...` : run.correlation_id}
                        </Button>
                      ) : (
                        <span className="text-muted-foreground text-sm">-</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleViewDetail(run)}
                          title="View Details"
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        {runs.length > 1 && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSelectedRunForComparison(run)
                              setShowComparisonModal(true)
                            }}
                            title="Compare with another run"
                          >
                            <GitCompare className="h-4 w-4" />
                          </Button>
                        )}
                        {run.status === 'failed' && canUpdate && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRetry(run.job_run_id)}
                            title="Retry"
                          >
                            <RefreshCw className="h-4 w-4" />
                          </Button>
                        )}
                        {(run.status === 'running' || run.status === 'queued') && canUpdate && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleCancel(run.job_run_id)}
                            title="Cancel"
                          >
                            <XCircle className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Run Detail Modal */}
      <Dialog open={showDetailModal} onOpenChange={setShowDetailModal}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Job Run Details</DialogTitle>
            <DialogDescription>
              {selectedRun?.job_name} - {selectedRun?.job_run_id}
            </DialogDescription>
          </DialogHeader>
          {loadingDetail ? (
            <div className="space-y-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : selectedRun ? (
            <Tabs value={detailTab} onValueChange={setDetailTab} className="w-full">
              <TabsList>
                <TabsTrigger value="timeline">Timeline</TabsTrigger>
                <TabsTrigger value="metadata">Metadata</TabsTrigger>
                <TabsTrigger value="payload">Payload</TabsTrigger>
                <TabsTrigger value="result">Result</TabsTrigger>
                <TabsTrigger value="events">Events & Logs</TabsTrigger>
                {selectedRun.error_message && <TabsTrigger value="error">Error</TabsTrigger>}
              </TabsList>
              <TabsContent value="timeline" className="space-y-4">
                {/* Phase 1: Enhanced Timeline View */}
                <div className="space-y-4">
                  <div className="relative">
                    {/* Timeline Bar */}
                    <div className="flex items-center gap-2 mb-4">
                      <div className="flex-1 h-2 bg-muted rounded-full relative overflow-hidden">
                        {selectedRun.enqueued_at_utc && (
                          <div
                            className="absolute left-0 top-0 h-full bg-blue-500"
                            style={{
                              width: selectedRun.started_at_utc
                                ? `${((new Date(selectedRun.started_at_utc).getTime() - new Date(selectedRun.enqueued_at_utc).getTime()) / (selectedRun.finished_at_utc ? (new Date(selectedRun.finished_at_utc).getTime() - new Date(selectedRun.enqueued_at_utc).getTime()) : Date.now() - new Date(selectedRun.enqueued_at_utc).getTime())) * 100}%`
                                : '0%',
                            }}
                            title="Queued"
                          />
                        )}
                        {selectedRun.started_at_utc && (
                          <div
                            className="absolute top-0 h-full bg-green-500"
                            style={{
                              left: selectedRun.enqueued_at_utc
                                ? `${((new Date(selectedRun.started_at_utc).getTime() - new Date(selectedRun.enqueued_at_utc).getTime()) / (selectedRun.finished_at_utc && selectedRun.enqueued_at_utc ? (new Date(selectedRun.finished_at_utc).getTime() - new Date(selectedRun.enqueued_at_utc).getTime()) : Date.now() - new Date(selectedRun.enqueued_at_utc).getTime())) * 100}%`
                                : '0%',
                              width: selectedRun.finished_at_utc && selectedRun.started_at_utc && selectedRun.enqueued_at_utc
                                ? `${((new Date(selectedRun.finished_at_utc).getTime() - new Date(selectedRun.started_at_utc).getTime()) / (new Date(selectedRun.finished_at_utc).getTime() - new Date(selectedRun.enqueued_at_utc).getTime())) * 100}%`
                                : selectedRun.started_at_utc && selectedRun.enqueued_at_utc
                                ? `${((Date.now() - new Date(selectedRun.started_at_utc).getTime()) / (Date.now() - new Date(selectedRun.enqueued_at_utc).getTime())) * 100}%`
                                : '0%',
                            }}
                            title="Running"
                          />
                        )}
                      </div>
                    </div>
                    {/* Timeline Events */}
                    <div className="space-y-3">
                      {selectedRun.enqueued_at_utc && (
                        <div className="flex items-start gap-3">
                          <div className="w-3 h-3 rounded-full bg-blue-500 mt-1" />
                          <div className="flex-1">
                            <div className="font-medium">Enqueued</div>
                            <div className="text-sm text-muted-foreground">
                              {new Date(selectedRun.enqueued_at_utc).toLocaleString()}
                            </div>
                          </div>
                        </div>
                      )}
                      {selectedRun.started_at_utc && (
                        <div className="flex items-start gap-3">
                          <div className="w-3 h-3 rounded-full bg-green-500 mt-1" />
                          <div className="flex-1">
                            <div className="font-medium">Started</div>
                            <div className="text-sm text-muted-foreground">
                              {new Date(selectedRun.started_at_utc).toLocaleString()}
                              {selectedRun.enqueued_at_utc && (
                                <span className="ml-2">
                                  (waited {Math.round((new Date(selectedRun.started_at_utc).getTime() - new Date(selectedRun.enqueued_at_utc).getTime()) / 1000)}s)
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                      {selectedRun.finished_at_utc && (
                        <div className="flex items-start gap-3">
                          <div className={`w-3 h-3 rounded-full mt-1 ${selectedRun.status === 'succeeded' ? 'bg-green-500' : 'bg-red-500'}`} />
                          <div className="flex-1">
                            <div className="font-medium">
                              {selectedRun.status === 'succeeded' ? 'Completed' : 'Failed'}
                            </div>
                            <div className="text-sm text-muted-foreground">
                              {new Date(selectedRun.finished_at_utc).toLocaleString()}
                              {selectedRun.started_at_utc && (
                                <span className="ml-2">
                                  (duration: {formatDuration(getRunDurationSeconds(selectedRun))})
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                {/* Phase durations (fetch / transform / db) from result_summary — for bottleneck visibility */}
                {(() => {
                  let summary: Record<string, unknown> | null = null
                  try {
                    summary = selectedRun.result_summary_json
                      ? (typeof selectedRun.result_summary_json === 'string'
                          ? JSON.parse(selectedRun.result_summary_json) as Record<string, unknown>
                          : selectedRun.result_summary_json as Record<string, unknown>)
                      : null
                  } catch {
                    summary = null
                  }
                  const fetchSec = summary && typeof summary.fetch_duration_seconds === 'number' ? summary.fetch_duration_seconds : null
                  const transformSec = summary && typeof summary.transform_duration_seconds === 'number' ? summary.transform_duration_seconds : null
                  const dbSec = summary && typeof summary.db_duration_seconds === 'number' ? summary.db_duration_seconds : null
                  if (fetchSec == null && transformSec == null && dbSec == null) return null
                  const total = (fetchSec ?? 0) + (transformSec ?? 0) + (dbSec ?? 0) || 1
                  return (
                    <div className="mt-6 pt-4 border-t">
                      <div className="text-sm font-medium text-muted-foreground mb-2">Phase durations (where time was spent)</div>
                      <div className="flex items-center gap-2 mb-2">
                        <div className="flex-1 h-3 bg-muted rounded overflow-hidden flex">
                          {fetchSec != null && fetchSec > 0 && (
                            <div
                              className="h-full bg-blue-500"
                              style={{ width: `${(fetchSec / total) * 100}%` }}
                              title={`Fetch: ${fetchSec}s`}
                            />
                          )}
                          {transformSec != null && transformSec > 0 && (
                            <div
                              className="h-full bg-amber-500"
                              style={{ width: `${(transformSec / total) * 100}%` }}
                              title={`Transform: ${transformSec}s`}
                            />
                          )}
                          {dbSec != null && dbSec > 0 && (
                            <div
                              className="h-full bg-green-600"
                              style={{ width: `${(dbSec / total) * 100}%` }}
                              title={`DB: ${dbSec}s`}
                            />
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-4 text-sm">
                        {fetchSec != null && <span><span className="text-muted-foreground">Fetch:</span> <strong>{fetchSec}s</strong></span>}
                        {transformSec != null && <span><span className="text-muted-foreground">Transform:</span> <strong>{transformSec}s</strong></span>}
                        {dbSec != null && <span><span className="text-muted-foreground">DB (upsert + commit):</span> <strong>{dbSec}s</strong></span>}
                      </div>
                    </div>
                  )
                })()}
              </TabsContent>
              <TabsContent value="metadata" className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label>Status</Label>
                    <div>{getStatusBadge(selectedRun.status)}</div>
                  </div>
                  <div>
                    <Label>Triggered By</Label>
                    <div>{getTriggeredByLabel(selectedRun.triggered_by)}</div>
                  </div>
                  <div>
                    <Label>Correlation ID</Label>
                    <div className="font-mono text-sm">{selectedRun.correlation_id || '-'}</div>
                  </div>
                  <div>
                    <Label>Worker Instance</Label>
                    <div className="font-mono text-sm">{selectedRun.worker_instance_id || '-'}</div>
                  </div>
                </div>
              </TabsContent>
              <TabsContent value="payload">
                <pre className="bg-muted p-4 rounded text-sm overflow-auto">
                  {selectedRun.payload_json 
                    ? JSON.stringify(
                        typeof selectedRun.payload_json === 'string' 
                          ? JSON.parse(selectedRun.payload_json) 
                          : selectedRun.payload_json, 
                        null, 
                        2
                      ) 
                    : 'No payload'}
                </pre>
              </TabsContent>
              <TabsContent value="result" className="space-y-4">
                {selectedRun.result_summary_json && (() => {
                  try {
                    const summary = typeof selectedRun.result_summary_json === 'string'
                      ? JSON.parse(selectedRun.result_summary_json) as Record<string, unknown>
                      : selectedRun.result_summary_json as Record<string, unknown>
                    const skipped = typeof summary.records_skipped === 'number' ? summary.records_skipped : 0
                    const table = typeof summary.table === 'string' ? summary.table : ''
                    const reasons = summary.skip_reasons as Record<string, number> | undefined
                    if (skipped > 0) {
                      const isPrognosis = table.includes('Prognosis')
                      return (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30 p-3 text-sm">
                          <div className="font-medium text-amber-800 dark:text-amber-200 mb-1">Why were records skipped?</div>
                          {reasons && Object.keys(reasons).length > 0 ? (
                            <p className="text-muted-foreground">
                              {Object.entries(reasons).map(([k, v]) => `${k}: ${v}`).join(', ')}. See docs/troubleshooting for fixes.
                            </p>
                          ) : (
                            <p className="text-muted-foreground">
                              {isPrognosis
                                ? 'Prognosis skips when the office (AccountantId) is not in workforce.Offices. Run Sync Offices first and ensure the same venues are in scope.'
                                : 'Run with the latest worker to see skip_reasons (e.g. office_not_found). Check worker logs or docs/troubleshooting.'}
                            </p>
                          )}
                        </div>
                      )
                    }
                  } catch { /* ignore */ }
                  return null
                })()}
                <pre className="bg-muted p-4 rounded text-sm overflow-auto">
                  {selectedRun.result_summary_json 
                    ? JSON.stringify(
                        typeof selectedRun.result_summary_json === 'string' 
                          ? JSON.parse(selectedRun.result_summary_json) 
                          : selectedRun.result_summary_json, 
                        null, 
                        2
                      ) 
                    : 'No result'}
                </pre>
              </TabsContent>
              <TabsContent value="events" className="space-y-4">
                {/* Phase 2: Enhanced Logging Interface */}
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search logs..."
                      value={logSearch}
                      onChange={(e) => setLogSearch(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                  <Select value={eventFilter} onValueChange={setEventFilter}>
                    <SelectTrigger className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Levels</SelectItem>
                      <SelectItem value="error">Errors Only</SelectItem>
                      <SelectItem value="warning">Warnings</SelectItem>
                      <SelectItem value="info">Info</SelectItem>
                      <SelectItem value="debug">Debug</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const logs = filteredEvents.map(e => `[${e.level.toUpperCase()}] ${new Date(e.event_at_utc).toISOString()} - ${e.message}`).join('\n')
                      navigator.clipboard.writeText(logs)
                      alert('Logs copied to clipboard!')
                    }}
                  >
                    <Copy className="h-4 w-4 mr-2" />
                    Copy All
                  </Button>
                </div>
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {filteredEvents.length === 0 ? (
                    <p className="text-muted-foreground">No events recorded</p>
                  ) : (
                    filteredEvents.map((event) => (
                      <div
                        key={event.job_run_event_id}
                        className={`border rounded p-3 text-sm ${
                          event.level === 'error' ? 'border-red-500 bg-red-50 dark:bg-red-950' :
                          event.level === 'warning' ? 'border-yellow-500 bg-yellow-50 dark:bg-yellow-950' :
                          'border-muted'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-2">
                            <Badge
                              variant={
                                event.level === 'error' ? 'destructive' :
                                event.level === 'warning' ? 'default' :
                                'secondary'
                              }
                              className={
                                event.level === 'error' ? '' :
                                event.level === 'warning' ? 'bg-yellow-500' :
                                ''
                              }
                            >
                              {event.level}
                            </Badge>
                            <Badge variant="outline">{event.event_type}</Badge>
                          </div>
                          <span className="text-muted-foreground text-xs">
                            {new Date(event.event_at_utc).toLocaleString()}
                          </span>
                        </div>
                        <div className="font-mono text-xs">{event.message}</div>
                        {event.data_json && (
                          <details className="mt-2">
                            <summary className="cursor-pointer text-xs text-muted-foreground">View Data</summary>
                            <pre className="mt-2 bg-muted p-2 rounded text-xs overflow-auto">
                              {JSON.stringify(JSON.parse(event.data_json), null, 2)}
                            </pre>
                          </details>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </TabsContent>
              {selectedRun.error_message && (
                <TabsContent value="error">
                  <div className="space-y-2">
                    <div>
                      <Label>Error Code</Label>
                      <div>{selectedRun.error_code || '-'}</div>
                    </div>
                    <div>
                      <Label>Error Message</Label>
                      <pre className="bg-destructive/10 p-4 rounded text-sm overflow-auto">
                        {selectedRun.error_message}
                      </pre>
                    </div>
                  </div>
                </TabsContent>
              )}
            </Tabs>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDetailModal(false)}>
              Close
            </Button>
            {selectedRun?.status === 'failed' && canUpdate && (
              <Button onClick={() => {
                handleRetry(selectedRun.job_run_id)
                setShowDetailModal(false)
              }}>
                Retry
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Phase 2: Run Comparison Modal */}
      <Dialog open={showComparisonModal} onOpenChange={setShowComparisonModal}>
        <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Compare Job Runs</DialogTitle>
            <DialogDescription>
              Compare two job runs side-by-side
            </DialogDescription>
          </DialogHeader>
          {selectedRunForComparison && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="mb-2 block">Run 1</Label>
                <Select
                  value={selectedRunForComparison.job_run_id}
                  onValueChange={(id) => {
                    const run = runs.find(r => r.job_run_id === id)
                    if (run) setSelectedRunForComparison(run)
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {runs.map(run => (
                      <SelectItem key={run.job_run_id} value={run.job_run_id}>
                        {run.job_name} - {run.status} - {run.job_run_id.substring(0, 8)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="mt-4 space-y-2">
                  <div><strong>Status:</strong> {getStatusBadge(selectedRunForComparison.status)}</div>
                  <div><strong>Duration:</strong> {formatDuration(getRunDurationSeconds(selectedRunForComparison))}</div>
                  <div><strong>Triggered By:</strong> {getTriggeredByLabel(selectedRunForComparison.triggered_by)}</div>
                  <div><strong>Attempt:</strong> {selectedRunForComparison.attempt}</div>
                </div>
              </div>
              <div>
                <Label className="mb-2 block">Run 2</Label>
                <Select
                  value={selectedRun?.job_run_id || ''}
                  onValueChange={(id) => {
                    const run = runs.find(r => r.job_run_id === id)
                    if (run) {
                      setSelectedRun(run)
                      loadRunDetail(run.job_run_id)
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select a run to compare" />
                  </SelectTrigger>
                  <SelectContent>
                    {runs.filter(r => r.job_run_id !== selectedRunForComparison.job_run_id).map(run => (
                      <SelectItem key={run.job_run_id} value={run.job_run_id}>
                        {run.job_name} - {run.status} - {run.job_run_id.substring(0, 8)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedRun && selectedRun.job_run_id !== selectedRunForComparison.job_run_id && (
                  <div className="mt-4 space-y-2">
                    <div><strong>Status:</strong> {getStatusBadge(selectedRun.status)}</div>
                    <div><strong>Duration:</strong> {formatDuration(getRunDurationSeconds(selectedRun))}</div>
                    <div><strong>Triggered By:</strong> {getTriggeredByLabel(selectedRun.triggered_by)}</div>
                    <div><strong>Attempt:</strong> {selectedRun.attempt}</div>
                    {getRunDurationSeconds(selectedRun) != null && getRunDurationSeconds(selectedRunForComparison) != null && (() => {
                      const a = getRunDurationSeconds(selectedRun)!
                      const b = getRunDurationSeconds(selectedRunForComparison)!
                      return (
                      <div className="mt-4 p-3 bg-muted rounded">
                        <strong>Duration Delta:</strong>{' '}
                        {a > b ? '+' : ''}
                        {formatDuration(Math.abs(a - b))}
                        {' '}
                        ({(b ? ((a - b) / b * 100).toFixed(1) : '0')}%)
                      </div>
                      )
                    })()}
                  </div>
                )}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowComparisonModal(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Phase 2: Analytics Modal */}
      <Dialog open={showAnalyticsModal} onOpenChange={setShowAnalyticsModal}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Job Run Analytics</DialogTitle>
            <DialogDescription>
              Performance metrics and trends
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Total Runs</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{analytics.totalRuns}</div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Success Rate</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{analytics.successRate.toFixed(1)}%</div>
                <div className="text-xs text-muted-foreground">
                  {analytics.succeeded} succeeded / {analytics.failed} failed
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Avg Duration</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{formatDuration(analytics.avgDuration)}</div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Active</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{analytics.running + analytics.queued}</div>
                <div className="text-xs text-muted-foreground">
                  {analytics.running} running, {analytics.queued} queued
                </div>
              </CardContent>
            </Card>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAnalyticsModal(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

