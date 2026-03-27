'use client'

import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { AgGridReact } from 'ag-grid-react'
import type { ColDef, ValueFormatterParams, RowClickedEvent } from 'ag-grid-community'
import '@/lib/ag-grid-setup'
import 'ag-grid-community/styles/ag-grid.css'
import 'ag-grid-community/styles/ag-theme-quartz.css'
import { useTranslation } from 'react-i18next'
import { Loader2, X, FileText, Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import {
  apiClient,
  type InvoiceExplorerRow,
} from '@/lib/api/client'

function useIsDark() {
  const [dark, setDark] = useState(false)
  useEffect(() => {
    const check = () => setDark(document.documentElement.classList.contains('dark'))
    check()
    const obs = new MutationObserver(check)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => obs.disconnect()
  }, [])
  return dark
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  try { return new Date(value).toLocaleDateString('nl-NL', { year: 'numeric', month: 'short', day: 'numeric' }) }
  catch { return value }
}

function formatBytes(bytes: number | null): string {
  if (bytes == null) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const TICKET_STATUS_STYLES: Record<string, string> = {
  discovered: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  ingested: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
  extracted: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300',
  classified: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300',
  routed: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300',
  closed: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300',
  skipped: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  failed: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300',
}

const ROUTE_STATUS_STYLES: Record<string, string> = {
  manual_review: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  pending: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300',
  ready_to_route: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  routed: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
  skipped: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300',
  failed: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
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

export default function InvoiceExplorerPage() {
  const { t } = useTranslation()
  const isDark = useIsDark()
  const gridRef = useRef<AgGridReact>(null)

  const [rows, setRows] = useState<InvoiceExplorerRow[]>([])
  const [loading, setLoading] = useState(true)

  // Drawer state
  const [drawerRow, setDrawerRow] = useState<InvoiceExplorerRow | null>(null)
  const [docUrl, setDocUrl] = useState<string | null>(null)
  const [docLoading, setDocLoading] = useState(false)

  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      const res = await apiClient.invoiceRouter.getExplorer()
      setRows(res.rows)
    } catch (err) {
      console.error('Failed to load explorer data:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchData() }, [fetchData])

  const handleRowClick = useCallback((event: RowClickedEvent) => {
    const row = event.data as InvoiceExplorerRow
    if (!row?.attachment_id) return
    setDrawerRow(row)
    setDocLoading(false)
    setDocUrl(apiClient.invoiceRouter.getAttachmentContentUrl(row.attachment_id))
  }, [])

  const closeDrawer = useCallback(() => {
    setDrawerRow(null)
    setDocUrl(null)
  }, [])

  useEffect(() => {
    if (drawerRow) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => { document.body.style.overflow = '' }
  }, [drawerRow])

  function statusBadgeRenderer(styles: Record<string, string>) {
    return (params: { value: string | null }) => {
      if (!params.value) return <span className="text-muted-foreground">—</span>
      const cls = styles[params.value] ?? ''
      return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{params.value.replace(/_/g, ' ')}</span>
    }
  }

  const setFilter = 'agSetColumnFilter' as const

  const columnDefs = useMemo<ColDef[]>(() => [
    { headerName: 'Zoho ID', field: 'zoho_ticket_id', width: 110, pinned: 'left' },
    { headerName: 'Subject', field: 'subject', flex: 2, minWidth: 180 },
    { headerName: 'Sender', field: 'sender_email', width: 180, filter: setFilter, valueFormatter: (p: ValueFormatterParams) => p.value || '—' },
    { headerName: 'Ticket Status', field: 'ticket_status', width: 130, filter: setFilter, cellRenderer: statusBadgeRenderer(TICKET_STATUS_STYLES) },
    { headerName: 'File', field: 'original_file_name', flex: 1.5, minWidth: 160, valueFormatter: (p: ValueFormatterParams) => p.value || '—' },
    { headerName: 'Type', field: 'content_type', width: 120, filter: setFilter, valueFormatter: (p: ValueFormatterParams) => { const v = p.value as string; return v ? v.replace('application/', '').replace('image/', '') : '—' } },
    { headerName: 'Size', field: 'file_size_bytes', width: 90, valueFormatter: (p: ValueFormatterParams) => formatBytes(p.value as number | null), filter: 'agNumberColumnFilter' },
    { headerName: 'Att. Status', field: 'attachment_status', width: 120, filter: setFilter, cellRenderer: statusBadgeRenderer(TICKET_STATUS_STYLES) },
    { headerName: 'Failure', field: 'failure_reason_code', width: 130, filter: setFilter, valueFormatter: (p: ValueFormatterParams) => p.value || '—' },
    {
      headerName: 'Doc Type', field: 'document_type', width: 120, filter: setFilter,
      cellRenderer: (params: { value: string | null }) => {
        if (!params.value) return <span className="text-muted-foreground">—</span>
        const cls = DOC_TYPE_STYLES[params.value] ?? DOC_TYPE_STYLES.other
        return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{params.value.replace(/_/g, ' ')}</span>
      },
    },
    {
      headerName: 'Confidence', field: 'confidence', width: 110, filter: 'agNumberColumnFilter',
      cellRenderer: (params: { value: number | null }) => {
        if (params.value == null) return <span className="text-muted-foreground">—</span>
        const pct = Math.round(params.value * 100)
        const color = pct >= 80 ? 'text-green-600' : pct >= 50 ? 'text-amber-600' : 'text-red-600'
        return <span className={`font-mono text-sm ${color}`}>{pct}%</span>
      },
    },
    { headerName: 'Supplier', field: 'supplier_name', width: 180, filter: setFilter },
    { headerName: 'Invoice #', field: 'invoice_number', width: 140 },
    { headerName: 'AI Entity', field: 'likely_entity', width: 200, filter: setFilter },
    { headerName: 'Route Status', field: 'route_status', width: 140, filter: setFilter, cellRenderer: statusBadgeRenderer(ROUTE_STATUS_STYLES) },
    { headerName: 'Reason', field: 'reason_code', width: 140, filter: setFilter, valueFormatter: (p: ValueFormatterParams) => p.value ? (p.value as string).replace(/_/g, ' ') : '—' },
    { headerName: 'Matched Entity', field: 'matched_entity_name', width: 200, filter: setFilter },
    { headerName: 'Dest. Email', field: 'destination_email', width: 200, filter: setFilter },
    { headerName: 'Final', field: 'is_final', width: 80, filter: setFilter, valueFormatter: (p: ValueFormatterParams) => p.value === true ? 'Yes' : p.value === false ? 'No' : '—' },
    { headerName: 'Forwarded', field: 'forwarded_at', width: 130, valueFormatter: (p: ValueFormatterParams) => formatDate(p.value as string) },
    { headerName: 'Ticket Created', field: 'ticket_created_at', width: 130, valueFormatter: (p: ValueFormatterParams) => formatDate(p.value as string), sort: 'desc' },
    { headerName: 'Decision Created', field: 'decision_created_at', width: 140, valueFormatter: (p: ValueFormatterParams) => formatDate(p.value as string) },
  ], [])

  const defaultColDef = useMemo<ColDef>(() => ({
    sortable: true,
    filter: true,
    floatingFilter: true,
    resizable: true,
    suppressHeaderMenuButton: false,
  }), [])

  const isImage = drawerRow?.original_file_name && IMAGE_EXTENSIONS.test(drawerRow.original_file_name)

  return (
    <div className="flex flex-col h-full gap-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Ticket Explorer</h2>
          <p className="text-sm text-muted-foreground">All tickets, attachments, analyses, and routing decisions. Click a row to view the document.</p>
        </div>
        <div className="flex items-center gap-2">
          {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          <Badge variant="secondary">{rows.length} rows</Badge>
          <Button variant="outline" size="sm" onClick={() => {
            gridRef.current?.api?.setFilterModel(null)
            gridRef.current?.api?.onFilterChanged()
          }}>Reset filters</Button>
        </div>
      </div>

      <div className={cn('w-full staff-mix-ag-grid', isDark ? 'ag-theme-quartz-dark' : 'ag-theme-quartz')}
           style={{ height: 'calc(100vh - 220px)' }}>
        <AgGridReact
          ref={gridRef}
          rowData={rows}
          columnDefs={columnDefs}
          defaultColDef={defaultColDef}
          getRowId={(params) => {
            const d = params.data as InvoiceExplorerRow
            return `${d.ticket_id}-${d.attachment_id ?? 'none'}-${d.decision_id ?? 'none'}`
          }}
          onRowClicked={handleRowClick}
          theme="legacy"
          animateRows
          suppressRowClickSelection
          pagination
          paginationPageSize={100}
          paginationPageSizeSelector={[50, 100, 250, 500]}
          overlayNoRowsTemplate="No invoice data found"
        />
      </div>

      {/* Right-hand document drawer */}
      {drawerRow && (
        <div className="fixed inset-0 z-[10000] flex justify-end">
          <div className="fixed inset-0 bg-black/50" onClick={closeDrawer} />
          <div className="relative z-50 flex h-full w-full max-w-4xl flex-col bg-background shadow-xl border-l rounded-l-lg overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3 border-b bg-muted/30">
              <div className="flex items-center gap-3 min-w-0">
                <FileText className="h-5 w-5 text-primary shrink-0" />
                <div className="min-w-0">
                  <h3 className="font-semibold truncate">{drawerRow.original_file_name ?? 'No attachment'}</h3>
                  <p className="text-xs text-muted-foreground">
                    Ticket {drawerRow.zoho_ticket_id} &middot; {drawerRow.sender_email ?? 'Unknown sender'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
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

            {/* Detail cards */}
            <div className="grid grid-cols-2 gap-3 px-5 py-3 border-b text-sm bg-muted/10">
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Classification</div>
                <div className="flex justify-between"><span className="text-muted-foreground">Document Type</span>
                  {drawerRow.document_type ? (
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${DOC_TYPE_STYLES[drawerRow.document_type] ?? DOC_TYPE_STYLES.other}`}>
                      {drawerRow.document_type.replace(/_/g, ' ')}
                    </span>
                  ) : <span>—</span>}
                </div>
                <div className="flex justify-between"><span className="text-muted-foreground">Confidence</span><span className="font-mono">{drawerRow.confidence != null ? `${Math.round(drawerRow.confidence * 100)}%` : '—'}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Supplier</span><span className="font-medium truncate ml-2 max-w-[180px]">{drawerRow.supplier_name ?? '—'}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Invoice #</span><span className="font-medium">{drawerRow.invoice_number ?? '—'}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">AI Entity</span><span className="font-medium truncate ml-2 max-w-[180px]">{drawerRow.likely_entity ?? '—'}</span></div>
              </div>
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Routing Decision</div>
                <div className="flex justify-between"><span className="text-muted-foreground">Route Status</span>
                  <Badge variant="secondary" className={ROUTE_STATUS_STYLES[drawerRow.route_status ?? ''] ?? ''}>
                    {drawerRow.route_status?.replace(/_/g, ' ') ?? '—'}
                  </Badge>
                </div>
                <div className="flex justify-between"><span className="text-muted-foreground">Reason</span><span className="font-medium">{drawerRow.reason_code?.replace(/_/g, ' ') ?? '—'}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Matched Entity</span><span className="font-medium truncate ml-2 max-w-[180px]">{drawerRow.matched_entity_name ?? '—'}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Dest. Email</span><span className="font-medium truncate ml-2 max-w-[180px]">{drawerRow.destination_email ?? '—'}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Final</span><span>{drawerRow.is_final ? 'Yes' : 'No'}</span></div>
                {drawerRow.reason_detail && (
                  <div className="mt-1 text-xs text-muted-foreground bg-muted/50 rounded p-2">{drawerRow.reason_detail}</div>
                )}
              </div>
            </div>

            {/* Document viewer */}
            <div className="flex-1 overflow-auto bg-black/60 p-4">
              {docLoading ? (
                <div className="flex items-center justify-center h-full">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : docUrl ? (
                isImage ? (
                  <div className="flex items-center justify-center h-full">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={docUrl} alt={drawerRow.original_file_name ?? 'attachment'} className="max-h-full max-w-full object-contain rounded" />
                  </div>
                ) : (
                  <iframe src={docUrl} className="h-full w-full rounded border bg-background" title="Document preview" />
                )
              ) : (
                <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
                  <FileText className="h-12 w-12 mb-3" />
                  <p>No document preview available</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
