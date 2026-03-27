'use client'

import { useState } from 'react'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { usePermissions } from '@/hooks/usePermissions'
import { apiClient } from '@/lib/api/client'
import {
  CheckCircle2,
  Circle,
  Loader2,
  FileText,
  Download,
  Send,
  RotateCw,
  UserPlus,
  XCircle,
  ThumbsUp,
  AlertCircle,
  CalendarDays,
  Mail,
  Briefcase,
  Clock,
  MapPin,
} from 'lucide-react'
import type { HREmployeeRequest } from '@/lib/api/types'
import {
  REQUEST_TYPE_LABELS,
  statusBadgeClass,
  LOKET_STATUS_PIPELINE,
  LOKET_STATUS_LABELS,
  TERMINATION_TYPE_LABELS,
  CHANGE_TYPE_LABELS,
  EMPLOYMENT_TYPE_LABELS,
} from '../constants'

interface RequestDetailPanelProps {
  request: HREmployeeRequest | null
  onClose: () => void
  onRefresh: () => void
}

export function RequestDetailPanel({ request, onClose, onRefresh }: RequestDetailPanelProps) {
  const { hasPermission } = usePermissions()
  const canWrite = hasPermission('hr-employee-management.write')

  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [showRejectForm, setShowRejectForm] = useState(false)

  if (!request) return null

  const employeeName = `${request.employee_first_name} ${request.employee_last_name}`
  const currentPipelineIndex = request.loket_status
    ? LOKET_STATUS_PIPELINE.indexOf(request.loket_status as typeof LOKET_STATUS_PIPELINE[number])
    : -1

  const runAction = async (key: string, fn: () => Promise<unknown>) => {
    setActionLoading(key)
    setActionError(null)
    try {
      await fn()
      onRefresh()
    } catch (e) {
      setActionError(e instanceof Error ? e.message : `Action "${key}" failed`)
    } finally {
      setActionLoading(null)
    }
  }

  const handleApprove = () =>
    runAction('approve', () => apiClient.hr.approveRequest(request.request_id))

  const handleReject = () =>
    runAction('reject', async () => {
      await apiClient.hr.rejectRequest(request.request_id, rejectReason)
      setRejectReason('')
      setShowRejectForm(false)
    })

  const handleGenerateContract = () =>
    runAction('generate', () => apiClient.hr.generateContract(request.request_id))

  const handlePreviewContract = async () => {
    setActionLoading('preview')
    setActionError(null)
    try {
      const blob = await apiClient.hr.getContractPreview(request.request_id)
      const url = URL.createObjectURL(blob)
      window.open(url, '_blank')
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Preview failed')
    } finally {
      setActionLoading(null)
    }
  }

  const handleSendContract = () =>
    runAction('send', () => apiClient.hr.sendContract(request.request_id))

  const handleCheckSignature = () =>
    runAction('signature', () => apiClient.hr.getSignatureStatus(request.request_id))

  const handleConvert = () =>
    runAction('convert', () => apiClient.hr.convertToEmployee(request.request_id))

  const isActioning = (key: string) => actionLoading === key
  const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('nl-NL', { day: '2-digit', month: 'short', year: 'numeric' })
  const fmtDateTime = (iso: string) => new Date(iso).toLocaleString('nl-NL', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

  return (
    <Sheet open={!!request} onOpenChange={(open) => { if (!open) { onClose(); setActionError(null); setShowRejectForm(false) } }}>
      <SheetContent side="right" className="w-full sm:max-w-2xl overflow-y-auto" onClose={onClose}>
        <SheetHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary font-semibold text-sm shrink-0">
              {request.employee_first_name?.[0]}{request.employee_last_name?.[0]}
            </div>
            <div className="min-w-0 flex-1">
              <SheetTitle className="text-xl">{employeeName}</SheetTitle>
              <SheetDescription className="flex items-center gap-2 mt-0.5">
                <MapPin className="h-3 w-3 shrink-0" />
                {request.venue_name ?? request.venue_id}
              </SheetDescription>
            </div>
            <Badge variant="outline" className="shrink-0 text-xs">
              {REQUEST_TYPE_LABELS[request.request_type]}
            </Badge>
          </div>
        </SheetHeader>

        <div className="space-y-5 mt-6">
          {/* Status Overview */}
          <div className="flex flex-wrap gap-2">
            <Badge className={statusBadgeClass(request.status)}>
              {request.status.replace(/_/g, ' ')}
            </Badge>
            {request.loket_status && (
              <Badge variant="outline" className="text-xs">
                {LOKET_STATUS_LABELS[request.loket_status] ?? request.loket_status}
              </Badge>
            )}
          </div>

          {/* Onboarding Pipeline */}
          <div>
            <h4 className="text-sm font-medium mb-3 text-muted-foreground">Onboarding Pipeline</h4>
            <div className="flex flex-wrap gap-1.5">
              {LOKET_STATUS_PIPELINE.map((status, idx) => {
                const isCurrent = status === request.loket_status
                const isCompleted = currentPipelineIndex >= 0 && idx < currentPipelineIndex

                return (
                  <div
                    key={status}
                    className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      isCurrent
                        ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 ring-1 ring-blue-400/30'
                        : isCompleted
                        ? 'bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400'
                        : 'bg-muted/50 text-muted-foreground/50'
                    }`}
                  >
                    {isCompleted ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : isCurrent ? (
                      <div className="h-2 w-2 rounded-full bg-blue-500 animate-pulse" />
                    ) : (
                      <Circle className="h-3 w-3" />
                    )}
                    {LOKET_STATUS_LABELS[status] ?? status}
                  </div>
                )
              })}
            </div>
          </div>

          <Separator />

          {/* Details Grid */}
          <div>
            <h4 className="text-sm font-medium mb-3 text-muted-foreground">Employee Details</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {request.employee_email && (
                <DetailItem icon={<Mail className="h-3.5 w-3.5" />} label="Email" value={request.employee_email} />
              )}
              {request.birth_date && (
                <DetailItem icon={<CalendarDays className="h-3.5 w-3.5" />} label="Birth Date" value={fmtDate(request.birth_date)} />
              )}
              {request.employment_type && (
                <DetailItem icon={<Briefcase className="h-3.5 w-3.5" />} label="Employment" value={EMPLOYMENT_TYPE_LABELS[request.employment_type] ?? request.employment_type} />
              )}
              {request.start_date && (
                <DetailItem icon={<CalendarDays className="h-3.5 w-3.5" />} label="Start Date" value={fmtDate(request.start_date)} />
              )}
              {request.end_date && (
                <DetailItem icon={<CalendarDays className="h-3.5 w-3.5" />} label="End Date" value={fmtDate(request.end_date)} />
              )}
              {request.hours_per_week != null && (
                <DetailItem icon={<Clock className="h-3.5 w-3.5" />} label="Hours/Week" value={String(request.hours_per_week)} />
              )}
            </div>

            {request.request_type === 'change' && request.change_type && (
              <div className="mt-3 p-3 rounded-lg bg-muted/50 space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Change Details</p>
                <p className="text-sm">{CHANGE_TYPE_LABELS[request.change_type] ?? request.change_type}</p>
                <div className="flex gap-4 text-sm">
                  <span className="text-muted-foreground">Old: <span className="text-foreground">{request.change_old_value ?? '—'}</span></span>
                  <span className="text-muted-foreground">New: <span className="text-foreground font-medium">{request.change_new_value ?? '—'}</span></span>
                </div>
              </div>
            )}

            {request.request_type === 'ending' && request.termination_type && (
              <div className="mt-3 p-3 rounded-lg bg-muted/50">
                <p className="text-xs font-medium text-muted-foreground">Termination</p>
                <p className="text-sm">{TERMINATION_TYPE_LABELS[request.termination_type] ?? request.termination_type}</p>
              </div>
            )}

            {request.rejection_reason && (
              <div className="mt-3 p-3 rounded-lg bg-destructive/10 border border-destructive/20">
                <p className="text-xs font-medium text-destructive">Rejection Reason</p>
                <p className="text-sm text-destructive">{request.rejection_reason}</p>
              </div>
            )}
          </div>

          <Separator />

          {/* Actions */}
          {canWrite && (
            <div>
              <h4 className="text-sm font-medium mb-3 text-muted-foreground">Actions</h4>
              <div className="space-y-3">
                {request.status === 'pending_approval' && (
                  <>
                    <div className="flex gap-2">
                      <Button onClick={handleApprove} disabled={!!actionLoading} className="flex-1">
                        {isActioning('approve') ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <ThumbsUp className="h-4 w-4 mr-2" />}
                        Approve Request
                      </Button>
                      <Button
                        variant="destructive"
                        onClick={() => setShowRejectForm(!showRejectForm)}
                        disabled={!!actionLoading}
                        className="flex-1"
                      >
                        <XCircle className="h-4 w-4 mr-2" />
                        Reject
                      </Button>
                    </div>
                    {showRejectForm && (
                      <div className="space-y-2 p-4 border rounded-lg bg-muted/30">
                        <Label htmlFor="reject-reason">Reason for rejection</Label>
                        <Input
                          id="reject-reason"
                          placeholder="Explain why this request is rejected..."
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          autoFocus
                        />
                        <div className="flex justify-end">
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={handleReject}
                            disabled={!rejectReason.trim() || !!actionLoading}
                          >
                            {isActioning('reject') && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                            Confirm Rejection
                          </Button>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {request.status === 'approved' && !request.loket_status && (
                  <Button variant="outline" onClick={handleGenerateContract} disabled={!!actionLoading} className="w-full">
                    {isActioning('generate') ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <FileText className="h-4 w-4 mr-2" />}
                    Generate Contract
                  </Button>
                )}

                {request.loket_status === 'contract_aangemaakt' && (
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="outline" onClick={handlePreviewContract} disabled={!!actionLoading}>
                      {isActioning('preview') ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Download className="h-4 w-4 mr-2" />}
                      Preview Contract
                    </Button>
                    <Button onClick={handleSendContract} disabled={!!actionLoading}>
                      {isActioning('send') ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Send className="h-4 w-4 mr-2" />}
                      Send Contract
                    </Button>
                  </div>
                )}

                {request.loket_status &&
                  ['contract_verstuurd', 'bij_werknemer', 'bij_werkgever'].includes(request.loket_status) && (
                    <Button variant="outline" onClick={handleCheckSignature} disabled={!!actionLoading} className="w-full">
                      {isActioning('signature') ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <RotateCw className="h-4 w-4 mr-2" />}
                      Check Signature Status
                    </Button>
                  )}

                {request.loket_status === 'ondertekend' && (
                  <Button onClick={handleConvert} disabled={!!actionLoading} className="w-full">
                    {isActioning('convert') ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <UserPlus className="h-4 w-4 mr-2" />}
                    Convert to Employee
                  </Button>
                )}

                {!actionLoading && request.status === 'completed' && (
                  <p className="text-sm text-muted-foreground text-center py-2">
                    This request has been completed. No further actions available.
                  </p>
                )}

                {actionError && (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
                    <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                    {actionError}
                  </div>
                )}
              </div>
            </div>
          )}

          <Separator />

          {/* Timeline */}
          <div>
            <h4 className="text-sm font-medium mb-3 text-muted-foreground">Timeline</h4>
            <div className="space-y-2">
              <TimelineItem label="Created" date={request.created_at} />
              {request.approved_at && <TimelineItem label="Approved" date={request.approved_at} />}
              {request.rejected_at && <TimelineItem label="Rejected" date={request.rejected_at} variant="destructive" />}
              {request.onboarding_form_submitted_at && <TimelineItem label="Form Submitted" date={request.onboarding_form_submitted_at} />}
              {request.completed_at && <TimelineItem label="Completed" date={request.completed_at} variant="success" />}
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}

function DetailItem({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-lg border px-3 py-2">
      <span className="text-muted-foreground shrink-0">{icon}</span>
      <div className="min-w-0">
        <p className="text-[11px] text-muted-foreground leading-tight">{label}</p>
        <p className="text-sm font-medium truncate">{value}</p>
      </div>
    </div>
  )
}

function TimelineItem({ label, date, variant }: { label: string; date: string; variant?: 'destructive' | 'success' }) {
  const fmtDateTime = (iso: string) => new Date(iso).toLocaleString('nl-NL', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  return (
    <div className="flex items-center justify-between text-sm">
      <span className={
        variant === 'destructive' ? 'text-destructive font-medium' :
        variant === 'success' ? 'text-green-600 dark:text-green-400 font-medium' :
        'text-muted-foreground'
      }>
        {label}
      </span>
      <span className="text-foreground tabular-nums">{fmtDateTime(date)}</span>
    </div>
  )
}
