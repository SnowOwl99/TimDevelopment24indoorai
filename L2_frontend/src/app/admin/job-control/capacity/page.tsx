'use client'

/**
 * Capacity Page
 * Monitor and manage job execution capacity
 */

import { useState, useEffect } from 'react'
import { apiClient } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { RefreshCw, AlertCircle, Gauge, Users, Clock, TrendingDown } from 'lucide-react'
import type { JobCapacity, WorkerCapacityResponse } from '@/lib/api/types'
import { Skeleton } from '@/components/ui/skeleton'
import { useTranslation } from 'react-i18next'

export default function CapacityPage() {
  const { t } = useTranslation()
  const { hasPermission } = usePermissions()
  const [capacity, setCapacity] = useState<JobCapacity | null>(null)
  const [workers, setWorkers] = useState<WorkerCapacityResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [workersLoading, setWorkersLoading] = useState(true)

  const canRead = hasPermission('admin.job_control.read')

  useEffect(() => {
    if (canRead) {
      loadCapacity()
      loadWorkers()
      // Auto-refresh every 2 minutes (reduced from 30 seconds to reduce API calls)
      const interval = setInterval(() => {
        loadCapacity()
        loadWorkers()
      }, 120000)
      return () => clearInterval(interval)
    }
  }, [canRead])

  async function loadCapacity() {
    try {
      setLoading(true)
      const result = await apiClient.jobControl.capacity.get()
      setCapacity(result)
    } catch (error) {
      console.error('Failed to load capacity:', error)
      // Don't set mock data - let the UI show empty/error state
      setCapacity(null)
    } finally {
      setLoading(false)
    }
  }

  async function loadWorkers() {
    try {
      setWorkersLoading(true)
      const result = await apiClient.jobControl.capacity.getWorkers()
      setWorkers(result)
    } catch (error) {
      console.error('Failed to load workers:', error)
      setWorkers(null)
    } finally {
      setWorkersLoading(false)
    }
  }

  function formatAge(seconds: number) {
    if (seconds < 60) return `${seconds}s`
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m`
    return `${Math.floor(seconds / 3600)}h`
  }

  function formatDuration(seconds: number) {
    if (!Number.isFinite(seconds) || seconds <= 0) return '0m'
    const totalMinutes = Math.floor(seconds / 60)
    const hours = Math.floor(totalMinutes / 60)
    const minutes = totalMinutes % 60
    if (hours <= 0) return `${minutes}m`
    return `${hours}h ${minutes}m`
  }

  function getFailureRate24hDisplay(cap: JobCapacity) {
    const failed = cap.failed_runs_24h ?? 0
    const total = cap.total_runs_24h ?? 0
    if (total > 0) {
      return ((failed / total) * 100).toFixed(1) + '%'
    }
    return cap.job_failure_rate_24h ? `${cap.job_failure_rate_24h.toFixed(1)}%` : '0%'
  }

  function getFailureSubtitle(cap: JobCapacity) {
    const failed = cap.failed_runs_24h ?? 0
    const total = cap.total_runs_24h ?? 0
    if (total > 0) {
      return `${failed} out of ${total} jobs failed in the last 24h`
    }
    if ((cap.job_failure_rate_24h ?? 0) > 0) {
      return 'Failure percentage available, run counts unavailable in current API response'
    }
    return 'No jobs executed in the last 24h'
  }

  // "Active workers" means workers currently executing jobs (busy),
  // not just workers that are online via heartbeat.
  const activeWorkers = workers?.summary?.busy_workers ?? workers?.summary?.total_running_jobs ?? 0

  if (!canRead) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-center">
          <AlertCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">
            {t('pages.capacity.noPermission', { defaultValue: "You don't have permission to view capacity." })}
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
          <h1 className="text-2xl font-semibold">{t('pages.capacity.title', { defaultValue: 'Capacity' })}</h1>
          <p className="text-muted-foreground">
            {t('pages.capacity.subtitle', { defaultValue: 'Monitor and manage job execution capacity' })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => { loadCapacity(); loadWorkers(); }}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
        </div>
      </div>

      {/* System Health Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Queue Depth</CardTitle>
            <Gauge className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-16" />
            ) : capacity ? (
              <>
                <div className="text-2xl font-bold">{capacity.queue_depth || 0}</div>
                <p className="text-xs text-muted-foreground">Jobs waiting in queue</p>
              </>
            ) : (
              <>
                <div className="text-2xl font-bold text-muted-foreground">-</div>
                <p className="text-xs text-muted-foreground">Unable to load</p>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Workers</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {workersLoading ? (
              <Skeleton className="h-8 w-16" />
            ) : workers ? (
              <>
                <div className="text-2xl font-bold">{activeWorkers}</div>
                <p className="text-xs text-muted-foreground">
                  Workers currently busy (running jobs now)
                </p>
              </>
            ) : (
              <>
                <div className="text-2xl font-bold text-muted-foreground">-</div>
                <p className="text-xs text-muted-foreground">Unable to load</p>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Failure Rate (24h)</CardTitle>
            <TrendingDown className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-16" />
            ) : capacity ? (
              <>
                <div className="text-2xl font-bold">
                  {getFailureRate24hDisplay(capacity)}
                </div>
                <p className="text-xs text-muted-foreground">
                  {getFailureSubtitle(capacity)}
                </p>
              </>
            ) : (
              <>
                <div className="text-2xl font-bold text-muted-foreground">-</div>
                <p className="text-xs text-muted-foreground">Unable to load</p>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Oldest Queued Job</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-16" />
            ) : capacity ? (
              <>
                <div className="text-2xl font-bold">
                  {capacity.oldest_queued_job_age_seconds
                    ? formatAge(capacity.oldest_queued_job_age_seconds)
                    : '-'}
                </div>
                <p className="text-xs text-muted-foreground">Age of oldest queued job</p>
              </>
            ) : (
              <>
                <div className="text-2xl font-bold text-muted-foreground">-</div>
                <p className="text-xs text-muted-foreground">Unable to load</p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Queue Breakdown */}
      <Card>
        <CardHeader>
          <CardTitle>Queue Breakdown</CardTitle>
          <CardDescription>
            Per-queue load and probe status for multi-queue worker topologies.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : capacity?.queue_metrics && capacity.queue_metrics.length > 0 ? (
            <div className="space-y-2">
              {capacity.queue_metrics.map((queue) => (
                <div key={queue.queue_name} className="rounded-md border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-medium">{queue.queue_name}</div>
                    {queue.probe_status === 'ok' ? (
                      <Badge
                        variant="outline"
                        className="border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                      >
                        OK
                      </Badge>
                    ) : (
                      <Badge variant="destructive">Probe error</Badge>
                    )}
                  </div>
                  <div className="mt-1 text-sm text-muted-foreground">
                    Active: {queue.active_message_count} | Dead-letter: {queue.dead_letter_count} | Oldest: {formatAge(queue.oldest_queued_job_age_seconds || 0)}
                  </div>
                  {queue.note && (
                    <p className="mt-1 text-xs text-muted-foreground">{queue.note}</p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No queue metrics available</p>
          )}
        </CardContent>
      </Card>

      {/* Worker Capacity */}
      <Card>
        <CardHeader>
          <CardTitle>Worker Capacity</CardTitle>
          <CardDescription>
            Per-worker load metrics and task distribution
          </CardDescription>
        </CardHeader>
        <CardContent>
          {workersLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : workers ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div>
                  <div className="text-sm text-muted-foreground">Total Workers</div>
                  <div className="text-2xl font-bold">{workers.summary.total_workers}</div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Available</div>
                  <div className="text-2xl font-bold text-green-600">{workers.summary.available_workers}</div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Busy</div>
                  <div className="text-2xl font-bold text-orange-600">{workers.summary.busy_workers}</div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Running Jobs</div>
                  <div className="text-2xl font-bold">{workers.summary.total_running_jobs}</div>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <div className="text-sm text-muted-foreground">Total Time Under Load (24h)</div>
                  <div className="text-xl font-semibold">
                    {formatAge(Math.max(0, workers.summary.total_time_under_load_seconds_24h ?? 0))}
                  </div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Average Load Total (24h)</div>
                  <div className="text-xl font-semibold">
                    {(workers.summary.average_load_total_percent_24h ?? 0).toFixed(1)}%
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-md border p-3">
                  <div className="text-xs text-muted-foreground">Jobs processed (24h)</div>
                  <div className="text-xl font-semibold">{workers.summary.total_jobs_24h}</div>
                </div>
                <div className="rounded-md border p-3">
                  <div className="text-xs text-muted-foreground">Jobs processed (all time)</div>
                  <div className="text-xl font-semibold">{workers.summary.total_jobs_all_time}</div>
                </div>
                <div className="rounded-md border p-3">
                  <div className="text-xs text-muted-foreground">Average load (24h)</div>
                  <div className="text-xl font-semibold">
                    {workers.workers.length > 0
                      ? `${(
                          workers.workers.reduce((acc, worker) => acc + worker.load_total_percent_24h, 0) /
                          workers.workers.length
                        ).toFixed(1)}%`
                      : '0.0%'}
                  </div>
                </div>
              </div>
              
              {workers.summary.task_family_counts && Object.keys(workers.summary.task_family_counts).length > 0 && (
                <div>
                  <div className="text-sm font-medium mb-2">Task Family Distribution</div>
                  <div className="flex gap-2 flex-wrap">
                    {Object.entries(workers.summary.task_family_counts).map(([family, count]) => (
                      <Badge key={family} variant="outline">
                        {family}: {count}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="text-sm font-medium mb-2">Workers</div>
                <div className="space-y-2">
                  {workers.workers.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No workers found</p>
                  ) : (
                    workers.workers.map((worker) => (
                      <div
                        key={worker.worker_instance_id}
                        className="border rounded-lg p-3 flex items-center justify-between"
                      >
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{worker.worker_instance_id}</span>
                            {worker.busy ? (
                              <Badge variant="destructive">Busy</Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                              >
                                Available
                              </Badge>
                            )}
                          </div>
                          <div className="text-sm text-muted-foreground mt-1">
                            Running: {worker.current_running_jobs} | 
                            24h: {worker.total_jobs_24h} jobs | 
                            Load: {worker.load_total_percent_24h.toFixed(1)}% |
                            Time under load: {formatDuration(worker.time_under_load_seconds_24h)}
                            {worker.running_task_types.length > 0 && (
                              <> | Tasks: {worker.running_task_types.join(', ')}</>
                            )}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Unable to load worker metrics</p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

