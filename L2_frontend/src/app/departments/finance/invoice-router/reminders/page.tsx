'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AgGridReact } from 'ag-grid-react'
import type { ColDef, ValueFormatterParams, RowClickedEvent } from 'ag-grid-community'
import '@/lib/ag-grid-setup'
import 'ag-grid-community/styles/ag-grid.css'
import 'ag-grid-community/styles/ag-theme-quartz.css'
import {
  apiClient,
  type ReminderByInvoiceItem,
  type ReminderItem,
  type ReminderExactDetailResponse,
  type ReconcileByInvoiceItem,
  type RemindersSummary,
} from '@/lib/api/client'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'
import {
  Loader2,
  Plus,
  Pencil,
  Trash2,
  AlertTriangle,
  FileText,
  Euro,
  X,
  Download,
} from 'lucide-react'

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

const STATUS_COLORS: Record<string, string> = {
  open: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  acknowledged: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300',
  disputed: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
  closed: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400',
}

const TYPE_COLORS: Record<string, string> = {
  reminder: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300',
  statement: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300',
}

const SOURCE_COLORS: Record<string, string> = {
  pipeline: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-300',
  manual: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
}

function formatEur(amount: number | null): string {
  if (amount == null) return '—'
  return new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(amount)
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleDateString('nl-NL', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch {
    return iso
  }
}

/** Unique formatted dates from received_dates (avoids "12 mrt 2026, 12 mrt 2026" when multiple reminders same day). */
function uniqueReceivedDatesDisplay(dates: string[] | null | undefined): string {
  if (!dates?.length) return ''
  const seen = new Set<string>()
  const out: string[] = []
  for (const d of dates) {
    const formatted = formatDate(d)
    if (formatted && formatted !== '—' && !seen.has(formatted)) {
      seen.add(formatted)
      out.push(formatted)
    }
  }
  return out.join(', ')
}

const IMAGE_EXTENSIONS = /\.(jpg|jpeg|png|gif|webp|bmp|svg)$/i

// ── Summary Cards ───────────────────────────────────────────────────────────

function ReminderSummaryCards({
  summary,
  loading,
}: {
  summary: RemindersSummary
  loading: boolean
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <Card>
        <CardContent className="pt-4 pb-3 flex items-center gap-3">
          <FileText className="h-8 w-8 text-blue-500" />
          <div>
            <p className="text-sm text-muted-foreground">Open</p>
            <p className="text-2xl font-bold">
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : summary.open_count}
            </p>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-4 pb-3 flex items-center gap-3">
          <AlertTriangle className="h-8 w-8 text-red-500" />
          <div>
            <p className="text-sm text-muted-foreground">Disputed</p>
            <p className="text-2xl font-bold">
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : summary.disputed_count}
            </p>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-4 pb-3 flex items-center gap-3">
          <Euro className="h-8 w-8 text-amber-500" />
          <div>
            <p className="text-sm text-muted-foreground">Total Outstanding</p>
            <p className="text-2xl font-bold">
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : formatEur(summary.total_outstanding)}
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

// ── Line Items Panel (for drawer) ───────────────────────────────────────────

function ReminderLineItemsPanel({
  reminder,
  onLineItemAdded,
  onLineItemDeleted,
}: {
  reminder: ReminderItem
  onLineItemAdded: () => void
  onLineItemDeleted: () => void
}) {
  const [adding, setAdding] = useState(false)
  const [saving, setSaving] = useState(false)
  const [newLine, setNewLine] = useState({ invoice_number: '', amount: '', due_date: '', description: '' })

  const handleAddLine = async () => {
    setSaving(true)
    try {
      await apiClient.invoiceRouter.addReminderLineItem(reminder.reminder_id, {
        invoice_number: newLine.invoice_number || undefined,
        amount: newLine.amount ? parseFloat(newLine.amount) : undefined,
        due_date: newLine.due_date || undefined,
        description: newLine.description || undefined,
      })
      setNewLine({ invoice_number: '', amount: '', due_date: '', description: '' })
      setAdding(false)
      onLineItemAdded()
    } catch (e) {
      console.error('Failed to add line item:', e)
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteLine = async (lineItemId: string) => {
    try {
      await apiClient.invoiceRouter.deleteReminderLineItem(lineItemId)
      onLineItemDeleted()
    } catch (e) {
      console.error('Failed to delete line item:', e)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Line Items</h4>
        <Button variant="outline" size="sm" onClick={() => setAdding(!adding)}>
          <Plus className="h-3 w-3 mr-1" />
          Add Line
        </Button>
      </div>

      {reminder.line_items.length === 0 && !adding && (
        <p className="text-sm text-muted-foreground italic">No line items.</p>
      )}

      {reminder.line_items.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Invoice #</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Due Date</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Description</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {reminder.line_items.map((li) => (
              <TableRow key={li.line_item_id}>
                <TableCell className="font-mono text-sm">{li.invoice_number ?? '—'}</TableCell>
                <TableCell className="text-right font-mono text-sm">{formatEur(li.amount)}</TableCell>
                <TableCell>{formatDate(li.due_date)}</TableCell>
                <TableCell>
                  <Badge className={SOURCE_COLORS[li.source] ?? ''} variant="secondary">
                    {li.source}
                  </Badge>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground max-w-[200px] truncate">{li.description ?? ''}</TableCell>
                <TableCell>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleDeleteLine(li.line_item_id)}>
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {adding && (
        <div className="grid grid-cols-2 gap-2 p-3 border rounded-md bg-background">
          <Input placeholder="Invoice number" value={newLine.invoice_number} onChange={(e) => setNewLine({ ...newLine, invoice_number: e.target.value })} />
          <Input placeholder="Amount" type="number" step="0.01" value={newLine.amount} onChange={(e) => setNewLine({ ...newLine, amount: e.target.value })} />
          <Input placeholder="Due date" type="date" value={newLine.due_date} onChange={(e) => setNewLine({ ...newLine, due_date: e.target.value })} />
          <Input placeholder="Description" value={newLine.description} onChange={(e) => setNewLine({ ...newLine, description: e.target.value })} />
          <div className="col-span-2 flex gap-2 justify-end">
            <Button variant="outline" size="sm" onClick={() => setAdding(false)} disabled={saving}>Cancel</Button>
            <Button size="sm" onClick={handleAddLine} disabled={saving}>
              {saving && <Loader2 className="h-3 w-3 mr-1 animate-spin" />}
              Save
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Add / Edit Dialog ───────────────────────────────────────────────────────

interface ReminderDialogProps {
  open: boolean
  onClose: () => void
  onSaved: () => void
  existing?: ReminderItem | null
}

function ReminderDialog({ open, onClose, onSaved, existing }: ReminderDialogProps) {
  const isEdit = !!existing
  const [saving, setSaving] = useState(false)

  const [form, setForm] = useState({
    document_type: 'reminder',
    received_date: '',
    creditor: '',
    intended_entity: '',
    total_amount: '',
    currency: 'EUR',
    due_date: '',
    notes: '',
    status: 'open',
  })
  const [lineItems, setLineItems] = useState<Array<{ invoice_number: string; amount: string; due_date: string; description: string }>>([])

  useEffect(() => {
    if (open) {
      if (existing) {
        setForm({
          document_type: existing.document_type,
          received_date: existing.received_date?.slice(0, 10) ?? '',
          creditor: existing.creditor ?? '',
          intended_entity: existing.intended_entity ?? '',
          total_amount: existing.total_amount != null ? String(existing.total_amount) : '',
          currency: existing.currency || 'EUR',
          due_date: existing.due_date?.slice(0, 10) ?? '',
          notes: existing.notes ?? '',
          status: existing.status,
        })
        setLineItems([])
      } else {
        setForm({
          document_type: 'reminder',
          received_date: '',
          creditor: '',
          intended_entity: '',
          total_amount: '',
          currency: 'EUR',
          due_date: '',
          notes: '',
          status: 'open',
        })
        setLineItems([{ invoice_number: '', amount: '', due_date: '', description: '' }])
      }
    }
  }, [open, existing])

  const handleSave = async () => {
    setSaving(true)
    try {
      if (isEdit) {
        await apiClient.invoiceRouter.updateReminder(existing!.reminder_id, {
          creditor: form.creditor || undefined,
          intended_entity: form.intended_entity || undefined,
          total_amount: form.total_amount ? parseFloat(form.total_amount) : undefined,
          currency: form.currency || undefined,
          due_date: form.due_date || undefined,
          notes: form.notes || undefined,
          status: form.status as 'open' | 'acknowledged' | 'disputed' | 'closed',
          received_date: form.received_date || undefined,
        })
      } else {
        await apiClient.invoiceRouter.createReminder({
          document_type: form.document_type,
          received_date: form.received_date || undefined,
          creditor: form.creditor || undefined,
          intended_entity: form.intended_entity || undefined,
          total_amount: form.total_amount ? parseFloat(form.total_amount) : undefined,
          currency: form.currency || undefined,
          due_date: form.due_date || undefined,
          notes: form.notes || undefined,
          line_items: lineItems
            .filter((li) => li.invoice_number || li.amount || li.description)
            .map((li) => ({
              invoice_number: li.invoice_number || undefined,
              amount: li.amount ? parseFloat(li.amount) : undefined,
              due_date: li.due_date || undefined,
              description: li.description || undefined,
            })),
        })
      }
      onSaved()
      onClose()
    } catch (e) {
      console.error('Failed to save reminder:', e)
    } finally {
      setSaving(false)
    }
  }

  const addLineRow = () => setLineItems([...lineItems, { invoice_number: '', amount: '', due_date: '', description: '' }])
  const removeLineRow = (idx: number) => setLineItems(lineItems.filter((_, i) => i !== idx))
  const updateLineRow = (idx: number, field: string, value: string) =>
    setLineItems(lineItems.map((li, i) => (i === idx ? { ...li, [field]: value } : li)))

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit Reminder' : 'Add Reminder'}</DialogTitle>
          <DialogDescription>
            {isEdit ? 'Update reminder details and status.' : 'Manually add a reminder or statement of account.'}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Document Type</Label>
            <Select value={form.document_type} onValueChange={(v) => setForm({ ...form, document_type: v })} disabled={isEdit}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="reminder">Reminder</SelectItem>
                <SelectItem value="statement">Statement</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {isEdit && (
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="open">Open</SelectItem>
                  <SelectItem value="acknowledged">Acknowledged</SelectItem>
                  <SelectItem value="disputed">Disputed</SelectItem>
                  <SelectItem value="closed">Closed</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label>Received Date</Label>
            <Input type="date" value={form.received_date} onChange={(e) => setForm({ ...form, received_date: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>Creditor</Label>
            <Input value={form.creditor} onChange={(e) => setForm({ ...form, creditor: e.target.value })} placeholder="Supplier name" />
          </div>
          <div className="space-y-1.5">
            <Label>Intended Venue</Label>
            <Input value={form.intended_entity} onChange={(e) => setForm({ ...form, intended_entity: e.target.value })} placeholder="Venue / entity" />
          </div>
          <div className="space-y-1.5">
            <Label>Due Date</Label>
            <Input type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>Total Amount</Label>
            <Input type="number" step="0.01" value={form.total_amount} onChange={(e) => setForm({ ...form, total_amount: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>Currency</Label>
            <Input value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} maxLength={10} />
          </div>
          <div className="col-span-2 space-y-1.5">
            <Label>Notes</Label>
            <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} />
          </div>
        </div>

        {!isEdit && (
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-semibold">Invoice Lines</Label>
              <Button variant="outline" size="sm" onClick={addLineRow} type="button">
                <Plus className="h-3 w-3 mr-1" />
                Add Line
              </Button>
            </div>
            {lineItems.map((li, idx) => (
              <div key={idx} className="grid grid-cols-5 gap-2 items-end">
                <Input placeholder="Invoice #" value={li.invoice_number} onChange={(e) => updateLineRow(idx, 'invoice_number', e.target.value)} />
                <Input placeholder="Amount" type="number" step="0.01" value={li.amount} onChange={(e) => updateLineRow(idx, 'amount', e.target.value)} />
                <Input placeholder="Due date" type="date" value={li.due_date} onChange={(e) => updateLineRow(idx, 'due_date', e.target.value)} />
                <Input placeholder="Description" value={li.description} onChange={(e) => updateLineRow(idx, 'description', e.target.value)} />
                <Button variant="ghost" size="icon" onClick={() => removeLineRow(idx)} type="button" disabled={lineItems.length <= 1}>
                  <Trash2 className="h-3.5 w-3.5 text-destructive" />
                </Button>
              </div>
            ))}
          </div>
        )}

        {isEdit && existing && (
          <div className="text-xs text-muted-foreground pt-1 space-y-0.5">
            <p>Source: <Badge className={SOURCE_COLORS[existing.source] ?? ''} variant="secondary">{existing.source}</Badge></p>
            {existing.has_user_edits && <p className="text-amber-600">Contains manual corrections</p>}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
            {isEdit ? 'Update' : 'Create'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ── Delete Confirmation Dialog ──────────────────────────────────────────────

function DeleteConfirmDialog({
  open,
  onClose,
  onConfirm,
  creditor,
}: {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  creditor: string | null
}) {
  const [deleting, setDeleting] = useState(false)

  const handleConfirm = async () => {
    setDeleting(true)
    await onConfirm()
    setDeleting(false)
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete Reminder</DialogTitle>
          <DialogDescription>
            Are you sure you want to delete the reminder{creditor ? ` from "${creditor}"` : ''}?
            It will be soft-deleted and no longer appear in the default view.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={deleting}>Cancel</Button>
          <Button variant="destructive" onClick={handleConfirm} disabled={deleting}>
            {deleting && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ── Flattened row: one row per invoice/line‐item ────────────────────────────

interface FlatRow {
  /** Unique key for the grid row */
  row_id: string
  /** Parent reminder fields */
  reminder_id: string
  received_date: string | null
  ticket_created_time: string | null
  creditor: string | null
  intended_entity: string | null
  document_type: string
  due_date: string | null
  status: string
  source: string
  ticket_subject: string | null
  attachment_id: string | null
  /** Line item fields */
  invoice_number: string | null
  line_amount: number | null
  /** Aggregated by-invoice */
  reminder_count: number | null
  received_dates_display: string | null
  /** SpendCloud reconcile */
  sc_status: string | null
  sc_found: boolean | null
  sc_admin_resolved: boolean | null
  /** Exact Online status (received | paid) */
  exact_status: string | null
}

// ── Main Page ───────────────────────────────────────────────────────────────

export default function RemindersPage() {
  const isDark = useIsDark()
  const gridRef = useRef<AgGridReact>(null)

  const [reminders, setReminders] = useState<ReminderItem[]>([])
  const [total, setTotal] = useState(0)
  const [summary, setSummary] = useState<RemindersSummary>({
    open_count: 0, acknowledged_count: 0, disputed_count: 0, closed_count: 0, total_outstanding: 0,
  })
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [docTypeFilter, setDocTypeFilter] = useState<string>('all')

  // Drawer state
  const [drawerRow, setDrawerRow] = useState<ReminderItem | null>(null)
  const [docUrl, setDocUrl] = useState<string | null>(null)
  const [exactDetail, setExactDetail] = useState<ReminderExactDetailResponse | null>(null)

  // Dialogs
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingReminder, setEditingReminder] = useState<ReminderItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ReminderItem | null>(null)

  // By-invoice aggregation and reconcile: both run on page open via useQuery (same pattern)
  const [byInvoiceData, setByInvoiceData] = useState<ReminderByInvoiceItem[]>([])
  const reconcileQuery = useQuery({
    queryKey: ['invoice-router', 'reconcile-spendcloud'],
    queryFn: () => apiClient.invoiceRouter.reconcileRemindersWithSpendcloud(),
    staleTime: 60_000,
  })
  const reconcileResult = reconcileQuery.data ?? null
  const reconcileLoading = reconcileQuery.isFetching

  const exactReconcileQuery = useQuery({
    queryKey: ['invoice-router', 'reconcile-exact'],
    queryFn: () => apiClient.invoiceRouter.reconcileRemindersWithExact(undefined, false),
    staleTime: 60_000,
  })
  const exactReconcileLoading = exactReconcileQuery.isFetching

  const fetchReconcile = useCallback(() => {
    reconcileQuery.refetch()
  }, [reconcileQuery])
  const fetchReconcileExact = useCallback(() => {
    exactReconcileQuery.refetch()
  }, [exactReconcileQuery])

  const fetchReminders = useCallback(async () => {
    setLoading(true)
    try {
      const resp = await apiClient.invoiceRouter.listReminders({
        status: statusFilter === 'all' ? undefined : statusFilter,
        document_type: docTypeFilter === 'all' ? undefined : docTypeFilter,
        limit: 200,
        offset: 0,
      })
      setReminders(resp.items)
      setTotal(resp.total)
      setSummary(resp.summary)
    } catch (e) {
      console.error('Failed to fetch reminders:', e)
    } finally {
      setLoading(false)
    }
  }, [statusFilter, docTypeFilter])

  const fetchByInvoice = useCallback(async () => {
    try {
      const resp = await apiClient.invoiceRouter.getRemindersByInvoice({
        status: statusFilter === 'all' ? undefined : statusFilter,
        limit: 500,
        offset: 0,
      })
      setByInvoiceData(resp.items ?? [])
    } catch (e) {
      console.error('Failed to fetch reminders by invoice:', e)
      setByInvoiceData([])
    }
  }, [statusFilter])

  useEffect(() => { fetchReminders() }, [fetchReminders])
  useEffect(() => { fetchByInvoice() }, [fetchByInvoice])

  // After Exact reconcile completes, refresh reminders so grid shows updated exact_status
  useEffect(() => {
    if (exactReconcileQuery.status === 'success' && exactReconcileQuery.data != null) {
      fetchReminders()
      fetchByInvoice()
    }
  }, [exactReconcileQuery.status, exactReconcileQuery.dataUpdatedAt, fetchReminders, fetchByInvoice])

  const flatRows = useMemo<FlatRow[]>(() => {
    // Primary source: byInvoiceData (guaranteed to have invoice-level data).
    // For each (invoice_number, intended_entity, creditor) group, find the
    // most recent parent reminder to carry status/source/subject/etc.
    if (byInvoiceData.length > 0) {
      return byInvoiceData.map((byInv, idx) => {
        const invNum = (byInv.invoice_number ?? '').trim()
        const intended = (byInv.intended_entity ?? '').trim()
        const cred = (byInv.creditor ?? '').trim()

        // Find most recent parent reminder that matches this group
        const parent = reminders.find((r) => {
          if ((r.intended_entity ?? '').trim() !== intended) return false
          if ((r.creditor ?? '').trim() !== cred) return false
          return r.line_items?.some(
            (li) => (li.invoice_number ?? '').trim() === invNum
          ) ?? false
        }) ?? reminders.find((r) =>
          (r.intended_entity ?? '').trim() === intended
          && (r.creditor ?? '').trim() === cred
        )

        // Find matching line item for amount
        let lineAmount: number | null = null
        if (parent?.line_items) {
          const li = parent.line_items.find(
            (l) => (l.invoice_number ?? '').trim() === invNum
          )
          if (li) lineAmount = li.amount ?? null
        }
        if (lineAmount == null && byInv.total_amount) {
          lineAmount = byInv.total_amount
        }

        // SpendCloud reconcile
        const rec = reconcileResult?.by_invoice?.find(
          (b) => (b.invoice_number ?? '').trim() === invNum
            && (b.intended_entity ?? '').trim() === intended
            && (b.creditor ?? '').trim() === cred
        )

        return {
          row_id: `byinv_${idx}_${invNum}_${intended}`,
          reminder_id: parent?.reminder_id ?? '',
          received_date: parent?.received_date ?? null,
          ticket_created_time: parent?.ticket_created_time ?? null,
          creditor: byInv.creditor,
          intended_entity: byInv.intended_entity,
          document_type: parent?.document_type ?? 'reminder',
          due_date: parent?.due_date ?? null,
          status: parent?.status ?? 'open',
          source: parent?.source ?? '',
          ticket_subject: parent?.ticket_subject ?? null,
          attachment_id: parent?.attachment_id ?? null,
          invoice_number: byInv.invoice_number,
          line_amount: lineAmount,
          reminder_count: byInv.reminder_count,
          received_dates_display: uniqueReceivedDatesDisplay(byInv.received_dates),
          sc_status: rec ? (rec.spendcloud_found ? (rec.spendcloud_status ?? 'Found') : 'Not found') : null,
          sc_found: rec?.spendcloud_found ?? null,
          sc_admin_resolved: rec?.administration_resolved ?? null,
          exact_status: parent?.exact_status ?? null,
        }
      })
    }

    // Fallback: if byInvoiceData hasn't loaded yet, flatten from reminders
    const rows: FlatRow[] = []
    for (const r of reminders) {
      const items = r.line_items?.length ? r.line_items : [null]
      for (const li of items) {
        rows.push({
          row_id: li ? `${r.reminder_id}_${li.line_item_id}` : r.reminder_id,
          reminder_id: r.reminder_id,
          received_date: r.received_date,
          ticket_created_time: r.ticket_created_time,
          creditor: r.creditor,
          intended_entity: r.intended_entity,
          document_type: r.document_type,
          due_date: li?.due_date ?? r.due_date,
          status: r.status,
          source: r.source,
          ticket_subject: r.ticket_subject,
          attachment_id: r.attachment_id,
          invoice_number: li?.invoice_number ?? null,
          line_amount: li?.amount ?? null,
          reminder_count: null,
          received_dates_display: null,
          sc_status: null,
          sc_found: null,
          sc_admin_resolved: null,
          exact_status: r.exact_status ?? null,
        })
      }
    }
    return rows
  }, [reminders, byInvoiceData, reconcileResult])

  const fetchSingleReminder = useCallback(async (id: string) => {
    try {
      const item = await apiClient.invoiceRouter.getReminder(id)
      setReminders((prev) => prev.map((r) => (r.reminder_id === id ? item : r)))
      setDrawerRow((prev) => (prev?.reminder_id === id ? item : prev))
      try {
        const detail = await apiClient.invoiceRouter.getReminderExactDetail(id)
        setExactDetail(detail)
      } catch {
        setExactDetail(null)
      }
    } catch (e) {
      console.error('Failed to refresh reminder:', e)
    }
  }, [])

  const handleRowClick = useCallback((event: RowClickedEvent) => {
    const flat = event.data as FlatRow
    if (!flat?.reminder_id) return
    const parent = reminders.find((r) => r.reminder_id === flat.reminder_id)
    if (!parent) return
    setDrawerRow(parent)
    setExactDetail(null)
    if (parent.attachment_id) {
      setDocUrl(apiClient.invoiceRouter.getAttachmentContentUrl(parent.attachment_id))
    } else {
      setDocUrl(null)
    }
    fetchSingleReminder(parent.reminder_id)
  }, [reminders, fetchSingleReminder])

  const closeDrawer = useCallback(() => {
    setDrawerRow(null)
    setDocUrl(null)
    setExactDetail(null)
  }, [])

  useEffect(() => {
    if (drawerRow) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => { document.body.style.overflow = '' }
  }, [drawerRow])

  const handleEdit = (r: ReminderItem) => {
    setEditingReminder(r)
    setDialogOpen(true)
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    try {
      await apiClient.invoiceRouter.deleteReminder(deleteTarget.reminder_id)
      closeDrawer()
      fetchReminders()
    } catch (e) {
      console.error('Failed to delete reminder:', e)
    }
  }

  const handleAdd = () => {
    setEditingReminder(null)
    setDialogOpen(true)
  }

  const setFilter = 'agSetColumnFilter' as const

  function statusBadgeRenderer(styles: Record<string, string>) {
    return (params: { value: string | null }) => {
      if (!params.value) return <span className="text-muted-foreground">—</span>
      const cls = styles[params.value] ?? ''
      return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{params.value.replace(/_/g, ' ')}</span>
    }
  }

  const columnDefs = useMemo<ColDef[]>(() => [
    { headerName: 'Invoice #', field: 'invoice_number', width: 140, valueFormatter: (p: ValueFormatterParams) => p.value || '—' },
    {
      headerName: 'Amount', field: 'line_amount', width: 120, filter: 'agNumberColumnFilter',
      cellStyle: { textAlign: 'right' },
      valueFormatter: (p: ValueFormatterParams) => formatEur(p.value as number | null),
    },
    { headerName: 'Creditor', field: 'creditor', flex: 1.5, minWidth: 160, valueFormatter: (p: ValueFormatterParams) => p.value || '—' },
    { headerName: 'Intended Venue', field: 'intended_entity', flex: 2, minWidth: 180, filter: setFilter, valueFormatter: (p: ValueFormatterParams) => p.value || '—' },
    {
      headerName: 'Received',
      field: 'received_date',
      width: 130,
      valueFormatter: (p: ValueFormatterParams) => {
        const row = p.data as FlatRow
        return formatDate(row?.received_date ?? row?.ticket_created_time)
      },
      sort: 'desc',
    },
    { headerName: 'Due Date', field: 'due_date', width: 120, valueFormatter: (p: ValueFormatterParams) => formatDate(p.value as string) },
    {
      headerName: '# Received', field: 'reminder_count', width: 110, filter: 'agNumberColumnFilter',
      cellStyle: { textAlign: 'center' },
      valueFormatter: (p: ValueFormatterParams) => p.value != null ? `${p.value}×` : '—',
    },
    {
      headerName: 'Reminder dates', field: 'received_dates_display', width: 160,
      valueFormatter: (p: ValueFormatterParams) => p.value || '—',
      tooltipValueGetter: (p) => p.value ?? '—',
    },
    {
      headerName: 'SpendCloud', field: 'sc_status', width: 130, filter: setFilter,
      cellRenderer: (params: { data: FlatRow }) => {
        const row = params.data as FlatRow
        if (row.sc_status == null) return <span className="text-muted-foreground">—</span>
        const found = row.sc_found === true
        return (
          <Badge variant={found ? 'default' : 'secondary'} className="text-xs">
            {row.sc_status}
          </Badge>
        )
      },
    },
    {
      headerName: 'Exact',
      field: 'exact_status',
      columnId: 'exact_status',
      width: 100,
      minWidth: 90,
      filter: setFilter,
      valueGetter: (p) => (p.data as FlatRow)?.exact_status ?? null,
      cellRenderer: (params: { data: FlatRow }) => {
        const row = params.data as FlatRow
        const value = row?.exact_status
        if (value == null || value === '') return <span className="text-muted-foreground">—</span>
        return (
          <Badge variant={value === 'paid' ? 'default' : 'secondary'} className="text-xs">
            {value === 'paid' ? 'Paid' : 'Received'}
          </Badge>
        )
      },
    },
    {
      headerName: 'Type', field: 'document_type', width: 100, filter: setFilter,
      cellRenderer: statusBadgeRenderer(TYPE_COLORS),
    },
    {
      headerName: 'Status', field: 'status', width: 110, filter: setFilter,
      cellRenderer: statusBadgeRenderer(STATUS_COLORS),
    },
    {
      headerName: 'Source', field: 'source', width: 90, filter: setFilter,
      cellRenderer: statusBadgeRenderer(SOURCE_COLORS),
    },
    {
      headerName: 'Subject', field: 'ticket_subject', flex: 1, minWidth: 140,
      valueFormatter: (p: ValueFormatterParams) => p.value || '—',
    },
  ], [])

  const defaultColDef = useMemo<ColDef>(() => ({
    sortable: true,
    filter: true,
    floatingFilter: true,
    resizable: true,
    suppressHeaderMenuButton: false,
  }), [])

  const isImage = drawerRow?.attachment_file_name && IMAGE_EXTENSIONS.test(drawerRow.attachment_file_name)

  return (
    <div className="flex flex-col h-full gap-3">
      <ReminderSummaryCards summary={summary} loading={loading} />

      {/* Filter Bar + Add */}
      <div className="flex flex-wrap items-center gap-3">
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v)}>
          <SelectTrigger className="w-[160px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="open">Open</SelectItem>
            <SelectItem value="acknowledged">Acknowledged</SelectItem>
            <SelectItem value="disputed">Disputed</SelectItem>
            <SelectItem value="closed">Closed</SelectItem>
          </SelectContent>
        </Select>

        <Select value={docTypeFilter} onValueChange={(v) => setDocTypeFilter(v)}>
          <SelectTrigger className="w-[160px]">
            <SelectValue placeholder="Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            <SelectItem value="reminder">Reminder</SelectItem>
            <SelectItem value="statement">Statement</SelectItem>
          </SelectContent>
        </Select>

        <div className="flex items-center gap-2 ml-auto">
          {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          {reconcileResult === null && !reconcileLoading && (
            <span className="text-sm text-muted-foreground">Click Reconcile to check SpendCloud matches</span>
          )}
          {reconcileResult != null && reconcileQuery.dataUpdatedAt != null && (
            <span className="text-sm text-muted-foreground">
              Last reconciled: {(() => {
                const mins = Math.round((Date.now() - reconcileQuery.dataUpdatedAt!) / 60_000)
                return mins < 1 ? 'just now' : `${mins} min ago`
              })()}
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={reconcileLoading}
            onClick={fetchReconcile}
          >
            {reconcileLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
            Reconcile with SpendCloud
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={exactReconcileLoading}
            onClick={fetchReconcileExact}
          >
            {exactReconcileLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
            Reconcile with Exact
          </Button>
          <Badge variant="secondary">{total} reminder{total !== 1 ? 's' : ''} · {flatRows.length} invoice{flatRows.length !== 1 ? 's' : ''}</Badge>
          <Button variant="outline" size="sm" onClick={() => {
            gridRef.current?.api?.setFilterModel(null)
            gridRef.current?.api?.onFilterChanged()
          }}>Reset filters</Button>
          <Button onClick={handleAdd}>
            <Plus className="h-4 w-4 mr-1" />
            Add Reminder
          </Button>
        </div>
      </div>

      {/* AG Grid */}
      <div className={cn('w-full staff-mix-ag-grid', isDark ? 'ag-theme-quartz-dark' : 'ag-theme-quartz')}
           style={{ height: 'calc(100vh - 320px)' }}>
        <AgGridReact
          ref={gridRef}
          rowData={flatRows}
          columnDefs={columnDefs}
          defaultColDef={defaultColDef}
          getRowId={(params) => (params.data as FlatRow).row_id}
          onRowClicked={handleRowClick}
          theme="legacy"
          animateRows
          suppressRowClickSelection
          pagination
          paginationPageSize={50}
          paginationPageSizeSelector={[25, 50, 100, 200]}
          overlayNoRowsTemplate="No reminders found"
        />
      </div>

      {/* ── Right-hand Drawer ────────────────────────────────────────── */}
      {drawerRow && (
        <div className="fixed inset-0 z-[10000] flex justify-end">
          <div className="fixed inset-0 bg-black/50" onClick={closeDrawer} />
          <div className="relative z-50 flex h-full w-full max-w-4xl flex-col bg-background shadow-xl border-l rounded-l-lg overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3 border-b bg-muted/30">
              <div className="flex items-center gap-3 min-w-0">
                <FileText className="h-5 w-5 text-primary shrink-0" />
                <div className="min-w-0">
                  <h3 className="font-semibold truncate">{drawerRow.creditor ?? 'Unknown Creditor'}</h3>
                  <span className="text-xs text-muted-foreground flex items-center gap-1.5">
                    {drawerRow.zoho_ticket_id ? `Ticket ${drawerRow.zoho_ticket_id}` : 'Manual entry'}
                    {' · '}
                    <Badge className={TYPE_COLORS[drawerRow.document_type] ?? ''} variant="secondary">{drawerRow.document_type}</Badge>
                    {' · '}
                    <Badge className={STATUS_COLORS[drawerRow.status] ?? ''} variant="secondary">{drawerRow.status}</Badge>
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => handleEdit(drawerRow)}>
                  <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                </Button>
                <Button variant="outline" size="sm" className="text-destructive" onClick={() => setDeleteTarget(drawerRow)}>
                  <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete
                </Button>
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

            {/* Detail panels */}
            <div className="flex-1 overflow-y-auto">
              {/* Ticket & Reminder Details */}
              <div className="grid grid-cols-2 gap-3 px-5 py-3 border-b text-sm bg-muted/10">
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Ticket Details</div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Zoho Ticket ID</span><span className="font-mono">{drawerRow.zoho_ticket_id ?? '—'}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Subject</span><span className="font-medium truncate ml-2 max-w-[220px]" title={drawerRow.ticket_subject ?? ''}>{drawerRow.ticket_subject ?? '—'}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Received</span><span>{formatDate(drawerRow.received_date ?? drawerRow.ticket_created_time)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Attachment</span><span className="font-medium truncate ml-2 max-w-[220px]" title={drawerRow.attachment_file_name ?? ''}>{drawerRow.attachment_file_name ?? '—'}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Source</span>
                    <Badge className={SOURCE_COLORS[drawerRow.source] ?? ''} variant="secondary">{drawerRow.source}</Badge>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Reminder Details</div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Creditor</span><span className="font-medium truncate ml-2 max-w-[220px]">{drawerRow.creditor ?? '—'}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Intended Venue</span><span className="font-medium truncate ml-2 max-w-[220px]">{drawerRow.intended_entity ?? '—'}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Total Amount</span><span className="font-mono font-medium">{formatEur(drawerRow.total_amount)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Due Date</span><span>{formatDate(drawerRow.due_date)}</span></div>
                  {drawerRow.has_user_edits && (
                    <div className="flex justify-between"><span className="text-amber-600 text-xs">Contains manual corrections</span></div>
                  )}
                </div>
              </div>

              {/* Per-invoice summary: reminder count, SpendCloud status, Exact status + TL lines */}
              {(drawerRow.line_items?.length ?? 0) > 0 && (
                <div className="px-5 py-3 border-b bg-muted/10">
                  <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Per-invoice summary</div>
                  <div className="space-y-2 text-sm">
                    {drawerRow.line_items?.map((li, idx) => {
                      const invNum = (li.invoice_number ?? '').trim() || '—'
                      const intended = (drawerRow.intended_entity ?? '').trim() || null
                      const cred = (drawerRow.creditor ?? '').trim() || null
                      const byInv = byInvoiceData.find(
                        (b) => (b.invoice_number ?? '').trim() === (li.invoice_number ?? '').trim()
                          && (b.intended_entity ?? '').trim() === (intended ?? '')
                          && (b.creditor ?? '').trim() === (cred ?? '')
                      )
                      const rec = reconcileResult?.by_invoice?.find(
                        (b) => (b.invoice_number ?? '').trim() === (li.invoice_number ?? '').trim()
                          && (b.intended_entity ?? '').trim() === (intended ?? '')
                          && (b.creditor ?? '').trim() === (cred ?? '')
                      )
                      const exactLine = exactDetail?.line_items?.find(
                        (e) => (e.invoice_number ?? '').trim() === (li.invoice_number ?? '').trim()
                      )
                      return (
                        <div key={li.line_item_id ?? idx} className="rounded border p-2 bg-background space-y-1.5">
                          <div className="flex items-center flex-wrap gap-2">
                            <span className="font-medium">Invoice {invNum}</span>
                            {li.amount != null && (
                              <span className="text-muted-foreground font-mono">Our amount: {formatEur(li.amount)}</span>
                            )}
                          </div>
                          {byInv && (
                            <div className="text-muted-foreground">
                              <span>{byInv.reminder_count} reminder{byInv.reminder_count !== 1 ? 's' : ''} received</span>
                              {byInv.received_dates?.length > 0 && (
                                <span> on {uniqueReceivedDatesDisplay(byInv.received_dates)}</span>
                              )}
                            </div>
                          )}
                          {rec && (
                            <div className="flex items-center gap-2 flex-wrap">
                              <Badge variant={rec.spendcloud_found ? 'default' : 'secondary'}>
                                SpendCloud: {rec.spendcloud_found ? (rec.spendcloud_status ?? 'Found') : 'Not found'}
                              </Badge>
                              {!rec.administration_resolved && (
                                <span className="text-xs text-amber-600">Venue not mapped to SpendCloud</span>
                              )}
                            </div>
                          )}
                          {exactLine && (
                            <div className="pt-1 border-t border-border/50">
                              <div className="flex items-center gap-2 flex-wrap mb-1">
                                {exactLine.exact_status == null ? (
                                  <Badge variant="outline" className="text-muted-foreground">
                                    Exact: Not in Exact
                                  </Badge>
                                ) : (
                                  <Badge variant={exactLine.exact_status === 'paid' ? 'default' : 'secondary'}>
                                    Exact: {exactLine.exact_status === 'paid' ? 'Paid' : 'Received'}
                                  </Badge>
                                )}
                                {!exactDetail?.division_resolved && (
                                  <span className="text-xs text-amber-600">Venue not mapped to Exact division</span>
                                )}
                              </div>
                              {exactLine.exact_lines.length > 0 ? (
                                <ul className="list-disc list-inside text-muted-foreground space-y-0.5">
                                  {exactLine.exact_lines.map((tl, ti) => (
                                    <li key={ti}>
                                      <span className={tl.exact_line_status === 'paid' ? 'text-green-700 dark:text-green-400' : ''}>
                                        {tl.exact_line_status === 'paid' ? 'Paid' : 'Received'}
                                      </span>
                                      {' — '}
                                      {tl.amount_dc != null && <span className="font-mono">{formatEur(tl.amount_dc)}</span>}
                                      {tl.account_name && <span> · {tl.account_name}</span>}
                                      {(tl.payment_reference || tl.your_ref || tl.entry_number != null) && (
                                        <span> · Ref: {tl.payment_reference || tl.your_ref || String(tl.entry_number)}</span>
                                      )}
                                      {li.amount != null && tl.amount_dc != null && (
                                        <span className="text-xs ml-1">
                                          {Math.abs((li.amount ?? 0) - tl.amount_dc) < 0.02 ? '✓ matches our amount' : ` (our ${formatEur(li.amount)})`}
                                        </span>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <span className="text-muted-foreground text-xs">No matching TransactionLine in Exact</span>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Notes */}
              {drawerRow.notes && (
                <div className="px-5 py-3 border-b">
                  <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">Notes</div>
                  <p className="text-sm whitespace-pre-wrap">{drawerRow.notes}</p>
                </div>
              )}

              {/* Line Items */}
              <div className="px-5 py-3 border-b">
                <ReminderLineItemsPanel
                  reminder={drawerRow}
                  onLineItemAdded={() => fetchSingleReminder(drawerRow.reminder_id)}
                  onLineItemDeleted={() => fetchSingleReminder(drawerRow.reminder_id)}
                />
              </div>

              {/* Document viewer */}
              {docUrl && (
                <div className="p-4 min-h-[300px]" style={{ height: '50vh' }}>
                  <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Document Preview</div>
                  {isImage ? (
                    <div className="flex items-center justify-center h-full bg-black/60 rounded">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={docUrl} alt={drawerRow.attachment_file_name ?? 'attachment'} className="max-h-full max-w-full object-contain rounded" />
                    </div>
                  ) : (
                    <iframe src={docUrl} className="h-full w-full rounded border bg-background" title="Document preview" />
                  )}
                </div>
              )}

              {!docUrl && (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <FileText className="h-12 w-12 mb-3" />
                  <p>{drawerRow.source === 'manual' ? 'Manual entry — no document attached' : 'No document preview available'}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dialogs */}
      <ReminderDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onSaved={() => { fetchReminders(); if (drawerRow) fetchSingleReminder(drawerRow.reminder_id) }}
        existing={editingReminder}
      />
      <DeleteConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        creditor={deleteTarget?.creditor ?? null}
      />
    </div>
  )
}
