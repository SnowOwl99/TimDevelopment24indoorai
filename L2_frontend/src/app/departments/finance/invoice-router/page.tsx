'use client'

import { useCallback, useEffect, useState } from 'react'
import * as XLSX from 'xlsx'
import { useTranslation } from 'react-i18next'
import {
  apiClient,
  type InvoiceQueueItem,
  type InvoiceQueueResponse,
  type InvoiceHealthResponse,
  type EntityRoutingConfigItem,
  type FailedAttachmentsResponse,
  type FailedAttachmentItem,
} from '@/lib/api/client'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { Loader2, Inbox, Activity, FileText, Clock, X, Download, ExternalLink, AlertCircle } from 'lucide-react'

const STATUS_COLORS: Record<string, string> = {
  manual_review: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  pending: 'bg-slate-100 text-slate-800 dark:bg-slate-900/30 dark:text-slate-300',
  ready_to_route: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  routed: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
  skipped: 'bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-300',
  failed: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
}

const STATUS_LABELS: Record<string, string> = {
  manual_review: 'Pending Review',
  pending: 'Pending',
  ready_to_route: 'Ready to Route',
  routed: 'Routed',
  skipped: 'Skipped',
  failed: 'Failed',
}

const REASON_LABELS: Record<string, string> = {
  auto_matched: 'Auto-matched',
  supplier_override: 'Supplier Override',
  low_confidence: 'Low Confidence',
  no_entity_match: 'No Entity Match',
  not_invoice: 'Not an Invoice',
  multiple_matches: 'Multiple Matches',
  manual_override: 'Manual Override',
  retry: 'Retry',
  error: 'Error',
  content_filter: 'Content Filtered',
  exhausted_retries: 'Rate Limited',
  ticket_closed_externally: 'Ticket Closed Externally',
  upload_failed: 'Upload Failed',
  attachment_not_found: 'Attachment Not Found (Zoho)',
  di_extraction_failed: 'Extraction Failed',
  di_throttled: 'DI Throttled',
  dismissed: 'Dismissed',
}

const DOC_TYPE_STYLES: Record<string, string> = {
  invoice: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
  credit_note: 'bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300',
  receipt: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-300',
  statement: 'bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300',
  reminder: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300',
  other: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  unknown: 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400',
}

const IMAGE_EXTENSIONS = /\.(jpg|jpeg|png|gif|webp|bmp|svg)$/i
const SPREADSHEET_EXTENSIONS = /\.(xlsx|xls|csv)$/i
const XML_EXTENSIONS = /\.(xml)$/i

type SheetData = { name: string; headers: string[]; rows: string[][] }

function DocumentViewer({ url, fileName }: { url: string | null; fileName: string }) {
  const [sheets, setSheets] = useState<SheetData[] | null>(null)
  const [xmlContent, setXmlContent] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeSheet, setActiveSheet] = useState(0)

  const isImage = IMAGE_EXTENSIONS.test(fileName)
  const isSpreadsheet = SPREADSHEET_EXTENSIONS.test(fileName)
  const isXml = XML_EXTENSIONS.test(fileName)

  useEffect(() => {
    if (!url) return
    if (!isSpreadsheet && !isXml) return

    let cancelled = false
    setLoading(true)
    setError(null)
    setSheets(null)
    setXmlContent(null)
    setActiveSheet(0)

    ;(async () => {
      try {
        const resp = await fetch(url, { credentials: 'include' })
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`)

        if (isXml) {
          const text = await resp.text()
          if (!cancelled) setXmlContent(text)
        } else {
          const buf = await resp.arrayBuffer()
          const wb = XLSX.read(buf, { type: 'array' })
          const parsed: SheetData[] = wb.SheetNames.map((name) => {
            const ws = wb.Sheets[name]
            const json = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, defval: '' })
            const headers = json.length > 0 ? json[0].map(String) : []
            const rows = json.slice(1).map((r) => r.map(String))
            return { name, headers, rows }
          })
          if (!cancelled) setSheets(parsed)
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load file')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => { cancelled = true }
  }, [url, isSpreadsheet, isXml])

  if (!url) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
        <FileText className="h-12 w-12 mb-3" />
        <p>No document preview available</p>
      </div>
    )
  }

  if (isImage) {
    return (
      <div className="flex items-center justify-center h-full">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={fileName} className="max-h-full max-w-full object-contain rounded" />
      </div>
    )
  }

  if (isSpreadsheet) {
    if (loading) {
      return (
        <div className="flex items-center justify-center h-full">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      )
    }
    if (error) {
      return (
        <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
          <AlertCircle className="h-12 w-12 mb-3 text-red-400" />
          <p>Failed to parse spreadsheet: {error}</p>
        </div>
      )
    }
    if (!sheets || sheets.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
          <FileText className="h-12 w-12 mb-3" />
          <p>Spreadsheet is empty</p>
        </div>
      )
    }
    const sheet = sheets[activeSheet]
    return (
      <div className="flex flex-col h-full">
        {sheets.length > 1 && (
          <div className="flex gap-1 px-1 pt-1 pb-2 shrink-0 flex-wrap">
            {sheets.map((s, i) => (
              <button
                key={s.name}
                onClick={() => setActiveSheet(i)}
                className={`px-3 py-1 text-xs rounded-md transition-colors ${
                  i === activeSheet
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted/50 text-muted-foreground hover:bg-muted'
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>
        )}
        <div className="flex-1 overflow-auto rounded border bg-background">
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 z-10">
              <tr>
                {sheet.headers.map((h, i) => (
                  <th key={i} className="bg-muted px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap">
                    {h || <span className="text-muted-foreground italic">—</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map((row, ri) => (
                <tr key={ri} className="hover:bg-muted/30">
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-3 py-1.5 border-b border-r whitespace-nowrap max-w-[300px] truncate" title={cell}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="text-xs text-muted-foreground px-1 pt-1 shrink-0">
          {sheet.rows.length} rows &middot; {sheet.headers.length} columns
        </div>
      </div>
    )
  }

  if (isXml) {
    if (loading) {
      return (
        <div className="flex items-center justify-center h-full">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      )
    }
    if (error) {
      return (
        <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
          <AlertCircle className="h-12 w-12 mb-3 text-red-400" />
          <p>Failed to load XML: {error}</p>
        </div>
      )
    }
    return (
      <div className="h-full overflow-auto rounded border bg-background">
        <pre className="p-4 text-xs font-mono whitespace-pre-wrap break-all">{xmlContent}</pre>
      </div>
    )
  }

  return <iframe src={url} className="h-full w-full rounded border bg-background" title="Document preview" />
}

function confidenceBadge(confidence: number | null) {
  if (confidence == null) return <span className="text-muted-foreground">—</span>
  const pct = Math.round(confidence * 100)
  const color = pct >= 80 ? 'text-green-600' : pct >= 50 ? 'text-amber-600' : 'text-red-600'
  return <span className={`font-mono text-sm ${color}`}>{pct}%</span>
}

function reasonBadge(reasonCode: string, reasonDetail: string | null) {
  const label = REASON_LABELS[reasonCode] ?? reasonCode.replace(/_/g, ' ')
  const needsAttention = ['low_confidence', 'no_entity_match', 'multiple_matches', 'error', 'content_filter'].includes(reasonCode)

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${
            needsAttention
              ? 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400'
              : 'bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
          }`}>
            {needsAttention && <AlertCircle className="h-3 w-3" />}
            {label}
          </span>
        </TooltipTrigger>
        {reasonDetail && (
          <TooltipContent side="top" className="max-w-sm">
            <p className="text-xs">{reasonDetail}</p>
          </TooltipContent>
        )}
      </Tooltip>
    </TooltipProvider>
  )
}

export default function InvoiceRouterQueuePage() {
  const { t } = useTranslation()
  const [health, setHealth] = useState<InvoiceHealthResponse | null>(null)
  const [queue, setQueue] = useState<InvoiceQueueResponse | null>(null)
  const [failedAtts, setFailedAtts] = useState<FailedAttachmentsResponse | null>(null)
  const [entities, setEntities] = useState<EntityRoutingConfigItem[]>([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState<string>('all')

  // Drawer state (replaces both view + resolve dialogs)
  const [drawerItem, setDrawerItem] = useState<InvoiceQueueItem | null>(null)
  const [docUrl, setDocUrl] = useState<string | null>(null)
  const [docLoading, setDocLoading] = useState(false)
  const [resolveForm, setResolveForm] = useState({ action_type: 'approved', override_entity_name: '', override_email: '', notes: '' })
  const [resolving, setResolving] = useState(false)

  // Failed attachment viewer drawer
  const [failedDrawerItem, setFailedDrawerItem] = useState<FailedAttachmentItem | null>(null)
  const [failedDocUrl, setFailedDocUrl] = useState<string | null>(null)
  const [dismissing, setDismissing] = useState(false)

  // Add supplier pattern state
  const [showPatternForm, setShowPatternForm] = useState(false)
  const [patternForm, setPatternForm] = useState({ supplier_pattern: '', match_type: 'contains', override_entity_name: '' })
  const [creatingPattern, setCreatingPattern] = useState(false)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [h, q, f, e] = await Promise.all([
        apiClient.invoiceRouter.getHealth(),
        apiClient.invoiceRouter.getQueue({
          route_status: statusFilter !== 'all' ? statusFilter : undefined,
          limit: 50,
        }),
        apiClient.invoiceRouter.getFailedAttachments(),
        apiClient.invoiceRouter.listEntityConfigs(),
      ])
      setHealth(h)
      setQueue(q)
      setFailedAtts(f)
      setEntities(e)
    } catch (err) {
      console.error('Failed to load invoice router data:', err)
    } finally {
      setLoading(false)
    }
  }, [statusFilter])

  useEffect(() => { loadData() }, [loadData])

  // Lock body scroll when any drawer is open
  useEffect(() => {
    if (drawerItem || failedDrawerItem) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => { document.body.style.overflow = '' }
  }, [drawerItem, failedDrawerItem])

  function openDrawer(item: InvoiceQueueItem) {
    const matchedEntity = entities.find(e => e.entity_name === item.likely_entity || e.entity_name === item.matched_entity_name)
    setDrawerItem(item)
    setShowPatternForm(false)
    const defaultAction = item.route_status === 'ready_to_route' ? 'skipped' : 'approved'
    setResolveForm({
      action_type: defaultAction,
      override_entity_name: matchedEntity?.entity_name ?? item.likely_entity ?? '',
      override_email: matchedEntity?.destination_email ?? item.destination_email ?? '',
      notes: '',
    })
    setDocLoading(false)
    setDocUrl(apiClient.invoiceRouter.getAttachmentContentUrl(item.attachment_id))
  }

  function closeDrawer() {
    setDrawerItem(null)
    setDocUrl(null)
  }

  function openFailedDrawer(item: FailedAttachmentItem) {
    setFailedDrawerItem(item)
    setFailedDocUrl(apiClient.invoiceRouter.getAttachmentContentUrl(item.attachment_id))
  }

  function closeFailedDrawer() {
    setFailedDrawerItem(null)
    setFailedDocUrl(null)
  }

  async function handleDismissAttachment() {
    if (!failedDrawerItem) return
    setDismissing(true)
    try {
      await apiClient.invoiceRouter.dismissFailedAttachment(failedDrawerItem.attachment_id)
      closeFailedDrawer()
      await loadData()
    } catch (err) {
      console.error('Failed to dismiss attachment:', err)
    } finally {
      setDismissing(false)
    }
  }

  async function handleResolve() {
    if (!drawerItem) return
    setResolving(true)
    try {
      await apiClient.invoiceRouter.resolveQueueItem(drawerItem.decision_id, {
        action_type: resolveForm.action_type,
        override_entity_name: resolveForm.override_entity_name || undefined,
        override_email: resolveForm.override_email || undefined,
        notes: resolveForm.notes || undefined,
      })
      closeDrawer()
      await loadData()
    } catch (err) {
      console.error('Failed to resolve queue item:', err)
    } finally {
      setResolving(false)
    }
  }

  async function handleCreatePattern() {
    setCreatingPattern(true)
    try {
      await apiClient.invoiceRouter.createSupplierPattern({
        supplier_pattern: patternForm.supplier_pattern,
        match_type: patternForm.match_type,
        override_entity_name: patternForm.override_entity_name,
      })
      setShowPatternForm(false)
      setPatternForm({ supplier_pattern: '', match_type: 'contains', override_entity_name: '' })
    } catch (err) {
      console.error('Failed to create supplier pattern:', err)
    } finally {
      setCreatingPattern(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  const canResolve = drawerItem?.route_status === 'manual_review' || drawerItem?.route_status === 'ready_to_route'

  return (
    <div className="flex flex-col gap-6">
      {/* Health cards */}
      {health && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-2 text-muted-foreground text-sm mb-1">
                <FileText className="h-4 w-4" />
                {t('invoiceRouter.health.openTickets', 'Open Tickets')}
              </div>
              <div className="text-2xl font-bold">
                {Object.entries(health.tickets_by_status)
                  .filter(([s]) => s !== 'closed')
                  .reduce((sum, [, n]) => sum + (n as number), 0)}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-2 text-muted-foreground text-sm mb-1">
                <Activity className="h-4 w-4" />
                {t('invoiceRouter.health.pendingReview', 'Pending Review')}
              </div>
              <div className="text-2xl font-bold text-amber-600">{health.pending_review_count}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-2 text-muted-foreground text-sm mb-1">
                <AlertCircle className="h-4 w-4" />
                {t('invoiceRouter.health.failedAttachments', 'Failed Attachments')}
              </div>
              <div className={`text-2xl font-bold ${(failedAtts?.total ?? 0) > 0 ? 'text-red-600' : ''}`}>
                {failedAtts?.total ?? 0}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-2 text-muted-foreground text-sm mb-1">
                <Clock className="h-4 w-4" />
                {t('invoiceRouter.health.lastSync', 'Last Sync')}
              </div>
              <div className="text-sm font-medium">
                {health.latest_sync_at ? new Date(health.latest_sync_at).toLocaleString() : '—'}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Queue table */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>{t('invoiceRouter.queue.title', 'Review Queue')}</CardTitle>
              <CardDescription>{t('invoiceRouter.queue.subtitle', 'Invoices requiring manual review or routing decisions. Click a row to view and resolve.')}</CardDescription>
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder={t('invoiceRouter.queue.filterStatus', 'Filter by status')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="manual_review">Pending Review</SelectItem>
                <SelectItem value="pending">Pending (Dry Run)</SelectItem>
                <SelectItem value="ready_to_route">Ready to Route</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {!queue?.items.length ? (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
              <Inbox className="h-12 w-12 mb-3" />
              <p>{t('invoiceRouter.queue.empty', 'No items in the queue.')}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[200px]">File</TableHead>
                    <TableHead>Ticket</TableHead>
                    <TableHead>Supplier</TableHead>
                    <TableHead>Entity</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Confidence</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Created</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {queue.items.map((item) => (
                    <TableRow
                      key={item.decision_id}
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() => openDrawer(item)}
                    >
                      <TableCell className="max-w-[200px] truncate font-medium" title={item.original_file_name}>
                        {item.original_file_name}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{item.zoho_ticket_id}</TableCell>
                      <TableCell className="max-w-[150px] truncate" title={item.supplier_name ?? undefined}>
                        {item.supplier_name ?? '—'}
                      </TableCell>
                      <TableCell>{item.likely_entity ?? item.matched_entity_name ?? '—'}</TableCell>
                      <TableCell>
                        {item.document_type ? (
                          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${DOC_TYPE_STYLES[item.document_type] ?? DOC_TYPE_STYLES.other}`}>
                            {item.document_type.replace(/_/g, ' ')}
                          </span>
                        ) : '—'}
                      </TableCell>
                      <TableCell>{confidenceBadge(item.confidence)}</TableCell>
                      <TableCell>{reasonBadge(item.reason_code, item.reason_detail)}</TableCell>
                      <TableCell>
                        <Badge variant="secondary" className={STATUS_COLORS[item.route_status] ?? ''}>
                          {STATUS_LABELS[item.route_status] ?? item.route_status.replace(/_/g, ' ')}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                        {new Date(item.created_at).toLocaleDateString()}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {queue && queue.total > queue.limit && (
            <div className="text-sm text-muted-foreground mt-3">
              Showing {queue.items.length} of {queue.total}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Failed Attachments */}
      {failedAtts && failedAtts.total > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <AlertCircle className="h-5 w-5 text-red-500" />
                  Failed Attachments
                </CardTitle>
                <CardDescription>
                  Attachments that failed during processing (upload, extraction, or classification).
                  {failedAtts.items.some(a => a.retry_eligible) && ' Retry-eligible items will be retried on the next pipeline run.'}
                </CardDescription>
              </div>
              <Badge variant="destructive" className="text-sm">{failedAtts.total}</Badge>
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[200px]">File</TableHead>
                    <TableHead>Ticket</TableHead>
                    <TableHead>Subject</TableHead>
                    <TableHead>Sender</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Retryable</TableHead>
                    <TableHead>Failed At</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {failedAtts.items.map((item) => (
                    <TableRow
                      key={item.attachment_id}
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() => openFailedDrawer(item)}
                    >
                      <TableCell className="max-w-[200px] truncate font-medium" title={item.original_file_name}>
                        {item.original_file_name}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{item.zoho_ticket_id}</TableCell>
                      <TableCell className="max-w-[200px] truncate" title={item.subject ?? undefined}>
                        {item.subject ?? '—'}
                      </TableCell>
                      <TableCell className="max-w-[150px] truncate text-xs" title={item.sender_email ?? undefined}>
                        {item.sender_email ?? '—'}
                      </TableCell>
                      <TableCell>
                        <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${
                          item.retry_eligible
                            ? 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400'
                            : 'bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400'
                        }`}>
                          {REASON_LABELS[item.failure_reason_code ?? ''] ?? (item.failure_reason_code ?? 'unknown').replace(/_/g, ' ')}
                        </span>
                      </TableCell>
                      <TableCell>
                        {item.retry_eligible ? (
                          <Badge variant="outline" className="text-amber-600 border-amber-300">Yes</Badge>
                        ) : (
                          <Badge variant="outline" className="text-red-600 border-red-300">No</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                        {item.failed_at ? new Date(item.failed_at).toLocaleString() : '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Right-hand drawer: failed attachment viewer */}
      {failedDrawerItem && (
        <div className="fixed inset-0 z-[10000] flex justify-end">
          <div className="fixed inset-0 bg-black/50" onClick={closeFailedDrawer} />
          <div className="relative z-50 flex h-full w-full max-w-5xl flex-col bg-background shadow-xl border-l rounded-l-lg overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3 border-b bg-muted/30 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <FileText className="h-5 w-5 text-red-500 shrink-0" />
                <div className="min-w-0">
                  <h3 className="font-semibold truncate">{failedDrawerItem.original_file_name}</h3>
                  <p className="text-xs text-muted-foreground">
                    Ticket {failedDrawerItem.zoho_ticket_id} &middot; {failedDrawerItem.sender_email ?? 'Unknown sender'}
                    {failedDrawerItem.subject && <> &middot; {failedDrawerItem.subject}</>}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {failedDocUrl && (
                  <Button variant="outline" size="sm" asChild>
                    <a href={failedDocUrl} target="_blank" rel="noopener noreferrer">
                      <Download className="h-4 w-4 mr-1" /> Download
                    </a>
                  </Button>
                )}
                <Button variant="ghost" size="icon" onClick={closeFailedDrawer}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {/* Body: 2-column layout - document left, info right */}
            <div className="flex flex-1 min-h-0">
              <div className="flex-1 overflow-auto bg-black/60 p-4">
                <DocumentViewer url={failedDocUrl} fileName={failedDrawerItem.original_file_name} />
              </div>

              {/* Info sidebar */}
              <div className="w-[380px] shrink-0 border-l flex flex-col overflow-y-auto">
                <div className="p-4 border-b space-y-2">
                  <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Failure Details</div>
                  <div className="space-y-1.5 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Reason</span>
                      <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${
                        failedDrawerItem.retry_eligible
                          ? 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400'
                          : 'bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400'
                      }`}>
                        {REASON_LABELS[failedDrawerItem.failure_reason_code ?? ''] ?? (failedDrawerItem.failure_reason_code ?? 'unknown').replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Retryable</span>
                      {failedDrawerItem.retry_eligible ? (
                        <Badge variant="outline" className="text-amber-600 border-amber-300">Yes</Badge>
                      ) : (
                        <Badge variant="outline" className="text-red-600 border-red-300">No</Badge>
                      )}
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Failed At</span>
                      <span className="text-xs">{failedDrawerItem.failed_at ? new Date(failedDrawerItem.failed_at).toLocaleString() : '—'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Created</span>
                      <span className="text-xs">{new Date(failedDrawerItem.created_at).toLocaleString()}</span>
                    </div>
                  </div>
                </div>
                <div className="p-4 border-b space-y-2">
                  <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Ticket Info</div>
                  <div className="space-y-1.5 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Zoho Ticket</span>
                      <span className="font-mono text-xs">{failedDrawerItem.zoho_ticket_id}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Subject</span>
                      <span className="truncate ml-2 max-w-[200px]">{failedDrawerItem.subject ?? '—'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Sender</span>
                      <span className="truncate ml-2 max-w-[200px] text-xs">{failedDrawerItem.sender_email ?? '—'}</span>
                    </div>
                  </div>
                </div>

                {failedDrawerItem.retry_eligible && (
                  <div className="p-4 space-y-3">
                    <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Actions</div>
                    <p className="text-xs text-muted-foreground">
                      This attachment is scheduled for retry. If it doesn&apos;t need reprocessing (e.g. a logo or irrelevant image), you can dismiss it.
                    </p>
                    <Button
                      variant="outline"
                      className="w-full gap-2 text-red-600 border-red-300 hover:bg-red-50 dark:hover:bg-red-900/20"
                      onClick={handleDismissAttachment}
                      disabled={dismissing}
                    >
                      {dismissing && <Loader2 className="h-4 w-4 animate-spin" />}
                      <X className="h-4 w-4" />
                      Dismiss — Don&apos;t Retry
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Right-hand drawer: document viewer + resolve actions */}
      {drawerItem && (
        <div className="fixed inset-0 z-[10000] flex justify-end">
          <div className="fixed inset-0 bg-black/50" onClick={closeDrawer} />
          <div className="relative z-50 flex h-full w-full max-w-5xl flex-col bg-background shadow-xl border-l rounded-l-lg overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3 border-b bg-muted/30 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <FileText className="h-5 w-5 text-primary shrink-0" />
                <div className="min-w-0">
                  <h3 className="font-semibold truncate">{drawerItem.original_file_name}</h3>
                  <p className="text-xs text-muted-foreground">
                    Ticket {drawerItem.zoho_ticket_id} &middot; {drawerItem.sender_email ?? 'Unknown sender'}
                    {drawerItem.subject && <> &middot; {drawerItem.subject}</>}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {docUrl && (
                  <Button variant="outline" size="sm" asChild>
                    <a href={docUrl} target="_blank" rel="noopener noreferrer">
                      <Download className="h-4 w-4 mr-1" /> Download
                    </a>
                  </Button>
                )}
                <Button variant="ghost" size="icon" onClick={closeDrawer}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {/* Body: 2-column layout - document left, actions right */}
            <div className="flex flex-1 min-h-0">
              <div className="flex-1 overflow-auto bg-black/60 p-4">
                {docLoading ? (
                  <div className="flex items-center justify-center h-full">
                    <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  <DocumentViewer url={docUrl} fileName={drawerItem.original_file_name} />
                )}
              </div>

              {/* Actions sidebar */}
              <div className="w-[380px] shrink-0 border-l flex flex-col overflow-y-auto">
                {/* Classification details */}
                <div className="p-4 border-b space-y-2">
                  <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Classification</div>
                  <div className="space-y-1.5 text-sm">
                    <div className="flex justify-between"><span className="text-muted-foreground">Document Type</span>
                      {drawerItem.document_type ? (
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${DOC_TYPE_STYLES[drawerItem.document_type] ?? DOC_TYPE_STYLES.other}`}>
                          {drawerItem.document_type.replace(/_/g, ' ')}
                        </span>
                      ) : <span>—</span>}
                    </div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Confidence</span>{confidenceBadge(drawerItem.confidence)}</div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Supplier</span><span className="font-medium truncate ml-2 max-w-[180px]">{drawerItem.supplier_name ?? '—'}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">AI Entity</span><span className="font-medium truncate ml-2 max-w-[180px]">{drawerItem.likely_entity ?? '—'}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Reason</span>{reasonBadge(drawerItem.reason_code, drawerItem.reason_detail)}</div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Status</span>
                      <Badge variant="secondary" className={STATUS_COLORS[drawerItem.route_status] ?? ''}>
                        {STATUS_LABELS[drawerItem.route_status] ?? drawerItem.route_status.replace(/_/g, ' ')}
                      </Badge>
                    </div>
                  </div>
                </div>

                {/* Resolve form (only for manual_review items) */}
                {canResolve && (
                  <div className="p-4 border-b space-y-3">
                    <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Resolve</div>
                    <div>
                      <Label className="text-xs">Action</Label>
                      <Select value={resolveForm.action_type} onValueChange={(v) => setResolveForm((f) => ({ ...f, action_type: v }))}>
                        <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {drawerItem.route_status === 'manual_review' && (
                            <SelectItem value="approved">Approve & Route</SelectItem>
                          )}
                          <SelectItem value="rerouted">Reroute to Different Entity</SelectItem>
                          <SelectItem value="skipped">Skip / Not an Invoice</SelectItem>
                          {drawerItem.route_status === 'manual_review' && (
                            <SelectItem value="retried">Retry Classification</SelectItem>
                          )}
                        </SelectContent>
                      </Select>
                    </div>

                    {(resolveForm.action_type === 'approved' || resolveForm.action_type === 'rerouted') && (
                      <>
                        <div>
                          <Label className="text-xs">Target Entity</Label>
                          <Select
                            value={resolveForm.override_entity_name}
                            onValueChange={(v) => {
                              const entity = entities.find(e => e.entity_name === v)
                              setResolveForm((f) => ({
                                ...f,
                                override_entity_name: v,
                                override_email: entity?.destination_email ?? f.override_email,
                              }))
                            }}
                          >
                            <SelectTrigger className="mt-1"><SelectValue placeholder="Select entity..." /></SelectTrigger>
                            <SelectContent>
                              {entities.filter(e => e.is_active).map((e) => (
                                <SelectItem key={e.entity_config_id} value={e.entity_name}>
                                  {e.entity_name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label className="text-xs">Destination Email</Label>
                          <Input
                            type="email"
                            className="mt-1"
                            value={resolveForm.override_email}
                            onChange={(e) => setResolveForm((f) => ({ ...f, override_email: e.target.value }))}
                            placeholder="auto-filled from entity config"
                          />
                        </div>
                      </>
                    )}
                    <div>
                      <Label className="text-xs">Notes</Label>
                      <Textarea
                        className="mt-1"
                        value={resolveForm.notes}
                        onChange={(e) => setResolveForm((f) => ({ ...f, notes: e.target.value }))}
                        rows={2}
                        placeholder="Optional reason..."
                      />
                    </div>
                    <Button className="w-full" onClick={handleResolve} disabled={resolving}>
                      {resolving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      Submit
                    </Button>
                  </div>
                )}

                {/* Quick add supplier pattern */}
                {canResolve && drawerItem.supplier_name && (
                  <div className="p-4 space-y-3">
                    {!showPatternForm ? (
                      <Button
                        variant="outline"
                        className="w-full gap-2"
                        onClick={() => {
                          setPatternForm({
                            supplier_pattern: drawerItem.supplier_name ?? '',
                            match_type: 'contains',
                            override_entity_name: resolveForm.override_entity_name || drawerItem.likely_entity || '',
                          })
                          setShowPatternForm(true)
                        }}
                      >
                        <ExternalLink className="h-4 w-4" />
                        Add Supplier Pattern
                      </Button>
                    ) : (
                      <>
                        <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">New Supplier Pattern</div>
                        <p className="text-xs text-muted-foreground">
                          Auto-route future invoices from this supplier.
                        </p>
                        <div>
                          <Label className="text-xs">Supplier Pattern</Label>
                          <Input
                            className="mt-1"
                            value={patternForm.supplier_pattern}
                            onChange={(e) => setPatternForm((f) => ({ ...f, supplier_pattern: e.target.value }))}
                          />
                        </div>
                        <div>
                          <Label className="text-xs">Match Type</Label>
                          <Select value={patternForm.match_type} onValueChange={(v) => setPatternForm((f) => ({ ...f, match_type: v }))}>
                            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="contains">Contains</SelectItem>
                              <SelectItem value="exact">Exact Match</SelectItem>
                              <SelectItem value="starts_with">Starts With</SelectItem>
                              <SelectItem value="regex">Regex</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label className="text-xs">Route to Entity</Label>
                          <Select
                            value={patternForm.override_entity_name}
                            onValueChange={(v) => setPatternForm((f) => ({ ...f, override_entity_name: v }))}
                          >
                            <SelectTrigger className="mt-1"><SelectValue placeholder="Select entity..." /></SelectTrigger>
                            <SelectContent>
                              {entities.filter(e => e.is_active).map((e) => (
                                <SelectItem key={e.entity_config_id} value={e.entity_name}>
                                  {e.entity_name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="flex gap-2">
                          <Button variant="outline" className="flex-1" onClick={() => setShowPatternForm(false)} disabled={creatingPattern}>
                            Cancel
                          </Button>
                          <Button
                            className="flex-1"
                            onClick={handleCreatePattern}
                            disabled={creatingPattern || !patternForm.supplier_pattern || !patternForm.override_entity_name}
                          >
                            {creatingPattern && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Create
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
