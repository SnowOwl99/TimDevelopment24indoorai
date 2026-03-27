'use client'

/**
 * Jobs Page (Job Definitions)
 * View and manage job definitions
 */

import { useState, useEffect } from 'react'
import { apiClient } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Search, Plus, Edit, Copy, Play, Eye, Loader2, X, CheckCircle2, XCircle, Clock, AlertCircle, Info, ChevronDown, ChevronUp } from 'lucide-react'
import type { JobDefinition, JobDefinitionCreateRequest, JobDefinitionUpdateRequest, JobRunTriggerRequest } from '@/lib/api/types'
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
import { useTranslation } from 'react-i18next'

export default function JobsPage() {
  const { t } = useTranslation()
  const { hasPermission } = usePermissions()
  const [jobs, setJobs] = useState<JobDefinition[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [showRunModal, setShowRunModal] = useState(false)
  const [editingJob, setEditingJob] = useState<JobDefinition | null>(null)
  const [runningJob, setRunningJob] = useState<JobDefinition | null>(null)
  const [saving, setSaving] = useState(false)
  const [formData, setFormData] = useState<JobDefinitionCreateRequest>({
    name: '',
    job_type: '',
    description: '',
    is_enabled: true,
    default_queue_name: 'jobs-default',
    default_priority: 0,
    timeout_seconds: 3600,
    max_attempts: 3,
    schema_version: 1,
    job_group: '',
  })
  const [groupFilter, setGroupFilter] = useState<string>('all')
  const [runPayload, setRunPayload] = useState('{}')
  const [runPriority, setRunPriority] = useState<number | undefined>(undefined)
  const [runIdempotencyKey, setRunIdempotencyKey] = useState('')
  const [runScheduledFor, setRunScheduledFor] = useState('')
  const [runStartDate, setRunStartDate] = useState('')
  const [runEndDate, setRunEndDate] = useState('')
  const [runState, setRunState] = useState<string>('') // planning only: '' | '0' | '1' | '2'
  const [runDryRun, setRunDryRun] = useState(false)
  const [payloadError, setPayloadError] = useState<string | null>(null)
  const [showWorkforceInfo, setShowWorkforceInfo] = useState(true)
  const [showSpendcloudInfo, setShowSpendcloudInfo] = useState(true)
  const [showExactInfo, setShowExactInfo] = useState(true)

  const canRead = hasPermission('admin.job_control.read')
  const canCreate = hasPermission('admin.job_control.create')
  const canUpdate = hasPermission('admin.job_control.update')
  const canDelete = hasPermission('admin.job_control.delete')

  useEffect(() => {
    if (canRead) {
      loadJobs()
    }
  }, [canRead])

  async function loadJobs() {
    try {
      setLoading(true)
      const result = await apiClient.jobControl.jobs.getAll({ limit: 1000 })
      setJobs(result.jobs || [])
      if (!result.jobs || result.jobs.length === 0) {
        console.warn('No job definitions found. Run docs/setup/create-workforce-job-definitions.sql to create them.')
      }
    } catch (error) {
      console.error('Failed to load jobs:', error)
      // Don't use mock data - show error instead
      setJobs([])
      alert('Failed to load jobs. Check console for details. Make sure job definitions exist in the database.')
    } finally {
      setLoading(false)
    }
  }

  const inferGroup = (job: JobDefinition): string | null => {
    if (job.job_group) return job.job_group
    if (job.job_type?.startsWith('workforce.')) return 'workforce'
    if (job.job_type?.startsWith('spendcloud.')) return 'spendcloud'
    if (job.job_type?.startsWith('exact.')) return 'exact'
    if (job.job_type?.startsWith('facilities.')) return 'facilities'
    if (job.job_type?.startsWith('invoices.')) return 'invoices'
    return null
  }

  const jobGroups = Array.from(new Set(jobs.map(j => inferGroup(j)).filter(Boolean))) as string[]

  const filteredJobs = jobs.filter((job) => {
    const matchesSearch = job.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         job.job_type.toLowerCase().includes(searchQuery.toLowerCase())
    const group = inferGroup(job)
    const matchesGroup = groupFilter === 'all' ||
                        groupFilter === group ||
                        (!group && groupFilter === 'ungrouped')
    return matchesSearch && matchesGroup
  })
  
  // Only show group-specific tips when that group is selected
  const showWorkforceInfoCard = groupFilter === 'workforce'
  const showSpendcloudInfoCard = groupFilter === 'spendcloud'
  const showExactInfoCard = groupFilter === 'exact'

  function handleCreate() {
    setEditingJob(null)
    setFormData({
      name: '',
      job_type: '',
      description: '',
      is_enabled: true,
      default_queue_name: 'jobs-default',
      default_priority: 0,
      timeout_seconds: 3600,
      max_attempts: 3,
      schema_version: 1,
      job_group: '',
    })
    setShowCreateModal(true)
  }

  function handleEdit(job: JobDefinition) {
    setEditingJob(job)
    setFormData({
      name: job.name,
      job_type: job.job_type,
      description: job.description || '',
      is_enabled: job.is_enabled,
      default_queue_name: job.default_queue_name,
      default_priority: job.default_priority,
      timeout_seconds: job.timeout_seconds,
      max_attempts: job.max_attempts,
      schema_version: job.schema_version,
      job_group: job.job_group || '',
    })
    setShowEditModal(true)
  }

  function handleRunNow(job: JobDefinition) {
    setRunningJob(job)
    setRunPayload('{}')
    setRunPriority(undefined)
    setRunIdempotencyKey('')
    setRunScheduledFor('')
    setRunDryRun(false)
    setPayloadError(null)
    setShowRunModal(true)
  }

  function validatePayload(payload: string): boolean {
    try {
      if (payload.trim() === '') {
        setPayloadError(null)
        return true
      }
      JSON.parse(payload)
      setPayloadError(null)
      return true
    } catch (e) {
      setPayloadError('Invalid JSON: ' + (e instanceof Error ? e.message : 'Unknown error'))
      return false
    }
  }

  async function handleSave() {
    try {
      setSaving(true)
      if (editingJob) {
        await apiClient.jobControl.jobs.update(editingJob.job_definition_id, formData)
      } else {
        await apiClient.jobControl.jobs.create(formData)
      }
      await loadJobs()
      setShowCreateModal(false)
      setShowEditModal(false)
      setEditingJob(null)
    } catch (error) {
      console.error('Failed to save job:', error)
      alert('Failed to save job. Check console for details.')
    } finally {
      setSaving(false)
    }
  }

  async function handleRun() {
    if (!runningJob) return
    if (!validatePayload(runPayload)) return
    if (saving) return // Prevent duplicate calls

    try {
      setSaving(true)
      const payload: JobRunTriggerRequest = {}
      let payloadJson: Record<string, unknown> = {}
      if (runPayload && runPayload.trim() !== '' && runPayload !== '{}') {
        try {
          payloadJson = JSON.parse(runPayload) as Record<string, unknown>
        } catch (e) {
          setPayloadError('Invalid JSON format')
          setSaving(false)
          return
        }
      }
      // Optional date range and state (per Nostradamus BI interface: start, end, state for planning)
      if (runStartDate) payloadJson.date_from = runStartDate
      if (runEndDate) payloadJson.date_to = runEndDate
      if (runningJob?.job_type === 'workforce.sync.planning' && runState !== '') payloadJson.state = parseInt(runState, 10)
      if (runningJob?.job_type === 'invoices.router.zoho-sync') payloadJson.dry_run = runDryRun
      payload.payload_json = payloadJson
      if (runPriority !== undefined) {
        payload.priority = runPriority
      }
      // Generate idempotency key if not provided (prevents duplicates)
      if (runIdempotencyKey.trim()) {
        payload.idempotency_key = runIdempotencyKey.trim()
      } else {
        // Auto-generate idempotency key to prevent duplicate runs
        payload.idempotency_key = `${runningJob.job_definition_id}-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`
      }
      if (runScheduledFor.trim()) {
        // Phase 1: Future scheduled run (will be implemented in backend)
        payload.scheduled_for_utc = new Date(runScheduledFor).toISOString()
      }
      await apiClient.jobControl.jobs.runNow(runningJob.job_definition_id, payload)
      setShowRunModal(false)
      setRunningJob(null)
      setRunPayload('{}')
      setRunPriority(undefined)
      setRunIdempotencyKey('')
      setRunScheduledFor('')
      setRunStartDate('')
      setRunEndDate('')
      setRunState('')
      setRunDryRun(false)
      alert('Job triggered successfully!')
    } catch (error) {
      console.error('Failed to trigger job:', error)
      alert('Failed to trigger job. Check console for details.')
    } finally {
      setSaving(false)
    }
  }

  function getStatusBadge(status?: string) {
    switch (status) {
      case 'succeeded':
        return <Badge variant="default" className="bg-green-500"><CheckCircle2 className="h-3 w-3 mr-1" />Succeeded</Badge>
      case 'running':
        return <Badge variant="default" className="bg-blue-500"><Clock className="h-3 w-3 mr-1" />Running</Badge>
      case 'failed':
        return <Badge variant="destructive"><XCircle className="h-3 w-3 mr-1" />Failed</Badge>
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
            {t('pages.jobs.noPermission', { defaultValue: "You don't have permission to view jobs." })}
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
          <h1 className="text-2xl font-semibold">{t('pages.jobs.title', { defaultValue: 'Jobs' })}</h1>
          <p className="text-muted-foreground">
            {t('pages.jobs.subtitle', { defaultValue: 'Manage job definitions and templates' })}
          </p>
        </div>
        {canCreate && (
          <Button onClick={handleCreate}>
            <Plus className="h-4 w-4 mr-2" />
            {t('pages.jobs.create', { defaultValue: 'Create Job' })}
          </Button>
        )}
      </div>

      {/* Search and Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex items-center gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder={t('pages.jobs.searchPlaceholder', { defaultValue: 'Search jobs by name or type...' })}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
            {jobGroups.length > 0 && (
              <Select value={groupFilter} onValueChange={setGroupFilter}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="Filter by group" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Groups</SelectItem>
                  <SelectItem value="ungrouped">Ungrouped</SelectItem>
                  {jobGroups.sort().map(group => (
                    <SelectItem key={group} value={group}>
                      {group.charAt(0).toUpperCase() + group.slice(1)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Workforce Sync Info */}
      {showWorkforceInfoCard && (
        <Card className="border-blue-200 bg-blue-50/50 dark:bg-blue-950/20 dark:border-blue-900">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Info className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <CardTitle className="text-base">Workforce Sync Dependencies</CardTitle>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowWorkforceInfo(!showWorkforceInfo)}
                className="h-8 w-8 p-0"
              >
                {showWorkforceInfo ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </Button>
            </div>
          </CardHeader>
          {showWorkforceInfo && (
            <CardContent className="pt-0 space-y-3">
              <p className="text-sm text-muted-foreground">
                Workforce sync jobs have dependencies. Run them in the correct order to avoid "Office or Employee not found" warnings.
              </p>
              <div className="space-y-2">
                <div className="text-sm">
                  <strong className="text-foreground">1. Organizational Structure (run in order):</strong>
                  <ul className="list-disc list-inside ml-2 mt-1 space-y-0.5 text-muted-foreground">
                    <li><code className="text-xs">workforce.sync.offices</code> - Must run first (no dependencies)</li>
                    <li><code className="text-xs">workforce.sync.departments</code> - Requires offices</li>
                    <li><code className="text-xs">workforce.sync.teams</code> - Requires offices and departments</li>
                    <li><code className="text-xs">workforce.sync.functions</code> - Requires offices</li>
                  </ul>
                </div>
                <div className="text-sm">
                  <strong className="text-foreground">2. Employee Master Data:</strong>
                  <ul className="list-disc list-inside ml-2 mt-1 space-y-0.5 text-muted-foreground">
                    <li><code className="text-xs">workforce.sync.employees</code> - Requires offices (department/team/function optional)</li>
                    <li><code className="text-xs">workforce.sync.contracts</code> - Requires employees (syncs Nostradamus contracts to workforce.Contracts)</li>
                  </ul>
                </div>
                <div className="text-sm">
                  <strong className="text-foreground">3. Time-based Data (can run in parallel after employees):</strong>
                  <ul className="list-disc list-inside ml-2 mt-1 space-y-0.5 text-muted-foreground">
                    <li><code className="text-xs">workforce.sync.hours</code> - Requires offices and employees</li>
                    <li><code className="text-xs">workforce.sync.planning</code> - Requires offices and employees</li>
                    <li><code className="text-xs">workforce.sync.sickness</code> - Requires offices and employees</li>
                    <li><code className="text-xs">workforce.sync.leave</code> - Requires offices and employees</li>
                  </ul>
                </div>
              </div>
              <div className="pt-2 border-t">
                <p className="text-xs text-muted-foreground">
                  <strong>Tip:</strong> If you see "Office or Employee not found" warnings, check the job run logs for detailed diagnostic information. 
                  The warnings will tell you exactly what's missing and what to do.
                </p>
              </div>
            </CardContent>
          )}
        </Card>
      )}

      {/* SpendCloud Sync Info */}
      {showSpendcloudInfoCard && (
        <Card className="border-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/20 dark:border-emerald-900">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Info className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                <CardTitle className="text-base">SpendCloud Sync Order</CardTitle>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowSpendcloudInfo(!showSpendcloudInfo)}
                className="h-8 w-8 p-0"
              >
                {showSpendcloudInfo ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </Button>
            </div>
          </CardHeader>
          {showSpendcloudInfo && (
            <CardContent className="pt-0 space-y-3">
              <p className="text-sm text-muted-foreground">
                SpendCloud jobs can run in any order for correctness (no DB FKs), but running reference data first ensures the UI and reconciliation have administrations/relations ready. Recommended order:
              </p>
              <div className="space-y-2">
                <div className="text-sm">
                  <strong className="text-foreground">1. Reference data (run first):</strong>
                  <ul className="list-disc list-inside ml-2 mt-1 space-y-0.5 text-muted-foreground">
                    <li><code className="text-xs">spendcloud.sync.administrations</code> — Venue entities (~80 rows). Needed for venue mapping and reconciliation.</li>
                    <li><code className="text-xs">spendcloud.sync.invoice-statuses</code> — Status lookup (~15 rows)</li>
                    <li><code className="text-xs">spendcloud.sync.relations</code> — Creditors/vendors (~7K rows)</li>
                  </ul>
                </div>
                <div className="text-sm">
                  <strong className="text-foreground">2. Transactional data (after reference):</strong>
                  <ul className="list-disc list-inside ml-2 mt-1 space-y-0.5 text-muted-foreground">
                    <li><code className="text-xs">spendcloud.sync.invoices</code> — Invoice headers (~53K rows)</li>
                    <li><code className="text-xs">spendcloud.sync.invoice-lines</code> — Line items (~150K rows). Run after invoices for consistency.</li>
                  </ul>
                </div>
              </div>
              <div className="pt-2 border-t">
                <p className="text-xs text-muted-foreground">
                  <strong>Tip:</strong> Scheduled runs already use this order (administrations 02:00 UTC, then invoice-statuses, relations, invoices, invoice-lines). For manual runs, trigger reference jobs first if you need full data for mapping or reconciliation.
                </p>
              </div>
            </CardContent>
          )}
        </Card>
      )}

      {/* Exact Online Sync Info */}
      {showExactInfoCard && (
        <Card className="border-violet-200 bg-violet-50/50 dark:bg-violet-950/20 dark:border-violet-900">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Info className="h-5 w-5 text-violet-600 dark:text-violet-400" />
                <CardTitle className="text-base">Exact Online Sync (Job Group: exact)</CardTitle>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowExactInfo(!showExactInfo)}
                className="h-8 w-8 p-0"
              >
                {showExactInfo ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </Button>
            </div>
          </CardHeader>
          {showExactInfo && (
            <CardContent className="pt-0 space-y-3">
              <p className="text-sm text-muted-foreground">
                Exact Online jobs are grouped under <strong>exact</strong>. Running order is determined by schedule times (see Schedules page for when each job runs).
              </p>
              <div className="space-y-2">
                <div className="text-sm">
                  <strong className="text-foreground">Running order (by schedule):</strong>
                  <ul className="list-disc list-inside ml-2 mt-1 space-y-0.5 text-muted-foreground">
                    <li>03:00 <code className="text-xs">exact.sync.divisions</code></li>
                    <li>03:05–03:25 Step 2: financial_periods, journals, gl_accounts, vat_codes, payment_conditions</li>
                    <li>03:30–04:15 Step 3: cost_centers, cost_units, accounts, bank_accounts</li>
                    <li>05:00–05:45 Step 4: transaction_lines, payments, receivables</li>
                    <li>06:00–06:30 Step 5–6: purchase_invoices, sales_invoices, reporting_balance, aging_payables, aging_receivables</li>
                  </ul>
                </div>
              </div>
              <div className="pt-2 border-t">
                <p className="text-xs text-muted-foreground">
                  <strong>Tip:</strong> View the Schedules tab to see exact run times and the day view for execution order on a given day.
                </p>
              </div>
            </CardContent>
          )}
        </Card>
      )}

      {/* Jobs Table */}
      <Card>
        <CardHeader>
          <CardTitle>Job Definitions</CardTitle>
          <CardDescription>{filteredJobs.length} job(s) found</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : filteredJobs.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              No jobs found. {canCreate && 'Create your first job to get started.'}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Job Type</TableHead>
                  <TableHead>Enabled</TableHead>
                  <TableHead>Queue</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Timeout</TableHead>
                  <TableHead>Max Attempts</TableHead>
                  <TableHead>Last Run</TableHead>
                  <TableHead>Last Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredJobs.map((job) => (
                  <TableRow key={job.job_definition_id}>
                    <TableCell className="font-medium">{job.name}</TableCell>
                    <TableCell className="font-mono text-sm">{job.job_type}</TableCell>
                    <TableCell>
                      <Badge variant={job.is_enabled ? 'default' : 'secondary'}>
                        {job.is_enabled ? 'Enabled' : 'Disabled'}
                      </Badge>
                    </TableCell>
                    <TableCell>{job.default_queue_name}</TableCell>
                    <TableCell>{job.default_priority}</TableCell>
                    <TableCell>{job.timeout_seconds}s</TableCell>
                    <TableCell>{job.max_attempts}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {job.last_run_at ? new Date(job.last_run_at).toLocaleString() : '-'}
                    </TableCell>
                    <TableCell>{getStatusBadge(job.last_status)}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRunNow(job)}
                          title="Run Now"
                        >
                          <Play className="h-4 w-4" />
                        </Button>
                        {canUpdate && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleEdit(job)}
                            title="Edit"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => window.location.href = `/admin/job-control/runs?job_definition_id=${job.job_definition_id}`}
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
          setEditingJob(null)
        }
      }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingJob ? 'Edit Job Definition' : 'Create Job Definition'}</DialogTitle>
            <DialogDescription>
              {editingJob ? 'Update job definition settings' : 'Create a new job definition template'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="name">Name *</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g., Nostradamus Sync - Employees"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="job_type">Job Type *</Label>
              <Input
                id="job_type"
                value={formData.job_type}
                onChange={(e) => setFormData({ ...formData, job_type: e.target.value })}
                placeholder="e.g., nostradamus.sync.employees"
                disabled={!!editingJob}
                className="font-mono"
              />
              {editingJob && (
                <p className="text-xs text-muted-foreground">Job type cannot be changed after creation</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Optional description of what this job does"
                rows={3}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="default_queue_name">Default Queue</Label>
                <Input
                  id="default_queue_name"
                  value={formData.default_queue_name}
                  onChange={(e) => setFormData({ ...formData, default_queue_name: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="default_priority">Default Priority</Label>
                <Input
                  id="default_priority"
                  type="number"
                  value={formData.default_priority}
                  onChange={(e) => setFormData({ ...formData, default_priority: parseInt(e.target.value) || 0 })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="timeout_seconds">Timeout (seconds)</Label>
                <Input
                  id="timeout_seconds"
                  type="number"
                  value={formData.timeout_seconds}
                  onChange={(e) => setFormData({ ...formData, timeout_seconds: parseInt(e.target.value) || 3600 })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="max_attempts">Max Attempts</Label>
                <Input
                  id="max_attempts"
                  type="number"
                  value={formData.max_attempts}
                  onChange={(e) => setFormData({ ...formData, max_attempts: parseInt(e.target.value) || 3 })}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="schema_version">Schema Version</Label>
              <Input
                id="schema_version"
                type="number"
                value={formData.schema_version}
                onChange={(e) => setFormData({ ...formData, schema_version: parseInt(e.target.value) || 1 })}
              />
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
              setEditingJob(null)
            }}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={saving || !formData.name || !formData.job_type}>
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {editingJob ? 'Update' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Phase 1: Enhanced Run Now Modal */}
      <Dialog open={showRunModal} onOpenChange={setShowRunModal}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Run Job: {runningJob?.name}</DialogTitle>
            <DialogDescription>
              Trigger job execution with custom parameters
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="run_payload">Payload Override (JSON)</Label>
              <Textarea
                id="run_payload"
                value={runPayload}
                onChange={(e) => {
                  setRunPayload(e.target.value)
                  validatePayload(e.target.value)
                }}
                placeholder='{"key": "value"}'
                rows={10}
                className={`font-mono text-sm ${payloadError ? 'border-red-500' : ''}`}
              />
              {payloadError && (
                <p className="text-sm text-red-500">{payloadError}</p>
              )}
              <p className="text-xs text-muted-foreground">
                Leave empty or use <code>{'{}'}</code> to use default payload
              </p>
            </div>
            {runningJob?.job_type === 'invoices.router.zoho-sync' && (
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div className="space-y-0.5">
                  <Label htmlFor="run_dry_run" className="text-sm font-medium">Dry Run (safe mode)</Label>
                  <p className="text-xs text-muted-foreground">
                    Off = live run (forwarding, routing active). On = safe mode (no forwarding, decisions stay &quot;pending&quot;).
                  </p>
                </div>
                <Switch
                  id="run_dry_run"
                  checked={runDryRun}
                  onCheckedChange={setRunDryRun}
                />
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="run_priority">Priority Override</Label>
                <Input
                  id="run_priority"
                  type="number"
                  value={runPriority || ''}
                  onChange={(e) => setRunPriority(e.target.value ? parseInt(e.target.value) : undefined)}
                  placeholder="Leave empty for default"
                />
                <p className="text-xs text-muted-foreground">
                  Higher number = higher priority (default: {runningJob?.default_priority || 0})
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="run_idempotency">Idempotency Key (optional)</Label>
                <Input
                  id="run_idempotency"
                  type="text"
                  value={runIdempotencyKey}
                  onChange={(e) => setRunIdempotencyKey(e.target.value)}
                  placeholder="Prevent duplicate runs"
                />
                <p className="text-xs text-muted-foreground">
                  Same key = same run won't execute twice
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="run_start_date">Start date (optional)</Label>
                <Input
                  id="run_start_date"
                  type="date"
                  value={runStartDate}
                  onChange={(e) => setRunStartDate(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  BI interface: e.g. planning sync range. Defaults in job if empty.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="run_end_date">End date (optional)</Label>
                <Input
                  id="run_end_date"
                  type="date"
                  value={runEndDate}
                  onChange={(e) => setRunEndDate(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Leave empty to use job default (e.g. today for planning).
                </p>
              </div>
            </div>
            {runningJob?.job_type === 'workforce.sync.planning' && (
              <div className="space-y-2">
                <Label htmlFor="run_state">Planning: publication state (optional)</Label>
                <Select value={runState || 'default'} onValueChange={(v) => setRunState(v === 'default' ? '' : v)}>
                  <SelectTrigger id="run_state">
                    <SelectValue placeholder="Default (published only)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="default">Default (published only)</SelectItem>
                    <SelectItem value="0">Unpublished only</SelectItem>
                    <SelectItem value="1">Published only</SelectItem>
                    <SelectItem value="2">Both</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Filter week rosters by publication status (Nostradamus BI interface).
                </p>
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="run_scheduled">Schedule for Future (optional)</Label>
              <Input
                id="run_scheduled"
                type="datetime-local"
                value={runScheduledFor}
                onChange={(e) => setRunScheduledFor(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Leave empty to run immediately. Future scheduling will be implemented in Phase 3.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setShowRunModal(false)
              setRunPayload('{}')
              setRunPriority(undefined)
              setRunIdempotencyKey('')
              setRunScheduledFor('')
              setRunStartDate('')
              setRunEndDate('')
              setRunState('')
              setRunDryRun(false)
              setPayloadError(null)
            }}>
              Cancel
            </Button>
            <Button onClick={handleRun} disabled={saving || !!payloadError}>
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {runScheduledFor ? 'Schedule Run' : 'Run Now'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

