'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { apiClient } from '@/lib/api/client'
import { Pencil, Check, X, Plus, Trash2, Download, RefreshCw, AlertTriangle } from 'lucide-react'

interface ContractDetailDrawerProps {
  contract: any
  open: boolean
  onClose: () => void
  onContractUpdated: () => void
}

// ─── Inline Edit Hook ────────────────────────────────────────────────────────

function useInlineEdit(onSave: (field: string, value: string) => Promise<void>) {
  const [editingField, setEditingField] = useState<string | null>(null)
  const [editValue, setEditValue] = useState<string>('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const startEdit = useCallback((field: string, currentValue: string) => {
    setEditingField(field)
    setEditValue(currentValue ?? '')
    setError(null)
  }, [])

  const cancelEdit = useCallback(() => {
    setEditingField(null)
    setEditValue('')
    setError(null)
  }, [])

  const saveEdit = useCallback(async () => {
    if (!editingField) return
    setSaving(true)
    setError(null)
    try {
      await onSave(editingField, editValue)
      setEditingField(null)
      setEditValue('')
    } catch (err: any) {
      setError(err?.message ?? 'Save failed')
    } finally {
      setSaving(false)
    }
  }, [editingField, editValue, onSave])

  return { editingField, editValue, setEditValue, saving, error, startEdit, cancelEdit, saveEdit }
}

// ─── Status Badge ────────────────────────────────────────────────────────────

function StatusBadge({ value, type }: { value: string; type: 'status' | 'extraction' }) {
  const colorMap: Record<string, string> = {
    active: 'bg-green-100 text-green-800 border-green-200',
    expired: 'bg-red-100 text-red-800 border-red-200',
    draft: 'bg-gray-100 text-gray-800 border-gray-200',
    terminated: 'bg-red-100 text-red-800 border-red-200',
    completed: 'bg-green-100 text-green-800 border-green-200',
    pending: 'bg-yellow-100 text-yellow-800 border-yellow-200',
    failed: 'bg-red-100 text-red-800 border-red-200',
    processing: 'bg-blue-100 text-blue-800 border-blue-200',
  }
  const color = colorMap[value?.toLowerCase()] ?? 'bg-gray-100 text-gray-800 border-gray-200'
  return (
    <Badge variant="outline" className={cn(color, 'text-xs')}>
      {type === 'extraction' ? `Extraction: ${value ?? 'N/A'}` : value ?? 'N/A'}
    </Badge>
  )
}

// ─── Editable Field ──────────────────────────────────────────────────────────

function EditableField({
  label,
  field,
  value,
  type = 'text',
  options,
  editing,
  editValue,
  onEditValueChange,
  onStartEdit,
  onSave,
  onCancel,
  saving,
  warnUnknown,
}: {
  label: string
  field: string
  value: string
  type?: 'text' | 'date' | 'number' | 'textarea' | 'select'
  options?: { value: string; label: string }[]
  editing: boolean
  editValue: string
  onEditValueChange: (v: string) => void
  onStartEdit: () => void
  onSave: () => void
  onCancel: () => void
  saving: boolean
  warnUnknown?: boolean
}) {
  const showWarning = warnUnknown && (!value || value === 'unknown')

  if (editing) {
    return (
      <div className="space-y-1.5">
        <Label className="text-xs font-medium text-muted-foreground">{label}</Label>
        <div className="flex items-start gap-2">
          {type === 'textarea' ? (
            <Textarea
              value={editValue}
              onChange={(e) => onEditValueChange(e.target.value)}
              className="min-h-[80px] flex-1"
            />
          ) : type === 'select' && options ? (
            <Select value={editValue} onValueChange={onEditValueChange}>
              <SelectTrigger className="flex-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {options.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Input
              type={type}
              value={editValue}
              onChange={(e) => onEditValueChange(e.target.value)}
              className="flex-1"
            />
          )}
          <Button size="sm" variant="ghost" onClick={onSave} disabled={saving}>
            <Check className="h-4 w-4" />
          </Button>
          <Button size="sm" variant="ghost" onClick={onCancel} disabled={saving}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium text-muted-foreground">{label}</Label>
      <div className="flex items-center gap-2 min-h-[36px]">
        <span className={cn('text-sm flex-1', showWarning && 'text-yellow-600')}>
          {value || '—'}
        </span>
        {showWarning && <AlertTriangle className="h-4 w-4 text-yellow-500 shrink-0" />}
        <Button size="sm" variant="ghost" className="h-7 w-7 p-0 shrink-0" onClick={onStartEdit}>
          <Pencil className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  )
}

// ─── Overview Tab ────────────────────────────────────────────────────────────

function OverviewTab({ contract, onContractUpdated }: { contract: any; onContractUpdated: () => void }) {
  const contractId = contract.contract_id
  const isExtractionFailed = contract.extraction_status === 'failed'

  const handleSave = useCallback(async (field: string, value: string) => {
    await apiClient.contracts.update(contractId, { [field]: value || null })
    onContractUpdated()
  }, [contractId, onContractUpdated])

  const { editingField, editValue, setEditValue, saving, error, startEdit, cancelEdit, saveEdit } = useInlineEdit(handleSave)

  const [editingTitle, setEditingTitle] = useState(false)
  const [titleValue, setTitleValue] = useState(contract.title ?? '')
  const [titleSaving, setTitleSaving] = useState(false)

  const saveTitle = useCallback(async () => {
    setTitleSaving(true)
    try {
      await apiClient.contracts.update(contractId, { title: titleValue })
      onContractUpdated()
      setEditingTitle(false)
    } catch {
      // keep editing open on failure
    } finally {
      setTitleSaving(false)
    }
  }, [contractId, titleValue, onContractUpdated])

  const fields: Array<{
    field: string; label: string; value: string
    type?: 'text' | 'date' | 'number' | 'textarea' | 'select'
    options?: { value: string; label: string }[]
    warn?: boolean
  }> = [
    { field: 'signed_date', label: 'Signed Date', value: contract.signed_date ?? '', type: 'date', warn: isExtractionFailed },
    { field: 'effective_date', label: 'Effective Date', value: contract.effective_date ?? '', type: 'date', warn: isExtractionFailed },
    { field: 'expiration_date', label: 'Expiration Date', value: contract.expiration_date ?? '', type: 'date', warn: isExtractionFailed },
    {
      field: 'renewal_type', label: 'Renewal Type', value: contract.renewal_type ?? '', type: 'select',
      options: [
        { value: 'silent', label: 'Silent' },
        { value: 'manual', label: 'Manual' },
        { value: 'none', label: 'None' },
        { value: 'unknown', label: 'Unknown' },
      ],
      warn: isExtractionFailed,
    },
    { field: 'cancellation_notice_days', label: 'Cancellation Notice Days', value: String(contract.cancellation_notice_days ?? ''), type: 'number', warn: isExtractionFailed },
    { field: 'cancellation_terms', label: 'Cancellation Terms', value: contract.cancellation_terms ?? '', type: 'textarea', warn: isExtractionFailed },
    { field: 'tags', label: 'Tags', value: Array.isArray(contract.tags) ? contract.tags.join(', ') : (contract.tags ?? ''), type: 'text' },
    { field: 'description', label: 'Description', value: contract.description ?? '', type: 'textarea' },
  ]

  const responsibleFields: typeof fields = [
    { field: 'responsible_name', label: 'Name', value: contract.responsible_name ?? '' },
    { field: 'responsible_role', label: 'Role', value: contract.responsible_role ?? '' },
    { field: 'responsible_company', label: 'Company', value: contract.responsible_company ?? '' },
    { field: 'responsible_email', label: 'Email', value: contract.responsible_email ?? '' },
    { field: 'responsible_phone', label: 'Phone', value: contract.responsible_phone ?? '' },
  ]

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 flex-wrap">
        {editingTitle ? (
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <Input
              value={titleValue}
              onChange={(e) => setTitleValue(e.target.value)}
              className="text-lg font-semibold flex-1"
            />
            <Button size="sm" variant="ghost" onClick={saveTitle} disabled={titleSaving}>
              <Check className="h-4 w-4" />
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditingTitle(false)} disabled={titleSaving}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-lg font-semibold truncate">{contract.title || 'Untitled Contract'}</h3>
            <Button size="sm" variant="ghost" className="h-7 w-7 p-0 shrink-0" onClick={() => { setTitleValue(contract.title ?? ''); setEditingTitle(true) }}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
        <div className="flex gap-2 ml-auto">
          <StatusBadge value={contract.status} type="status" />
          <StatusBadge value={contract.extraction_status} type="extraction" />
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
        {fields.map((f) => (
          <EditableField
            key={f.field}
            label={f.label}
            field={f.field}
            value={f.value}
            type={f.type}
            options={f.options}
            editing={editingField === f.field}
            editValue={editValue}
            onEditValueChange={setEditValue}
            onStartEdit={() => startEdit(f.field, f.value)}
            onSave={saveEdit}
            onCancel={cancelEdit}
            saving={saving}
            warnUnknown={f.warn}
          />
        ))}
      </div>

      {contract.contract_summary && (
        <div className="space-y-1.5">
          <Label className="text-xs font-medium text-muted-foreground">AI Summary</Label>
          <p className="text-sm bg-muted/30 rounded-md p-3 leading-relaxed">{contract.contract_summary}</p>
        </div>
      )}

      <div className="space-y-3">
        <h4 className="text-sm font-semibold border-b pb-1">Verantwoordelijke (Contract Owner)</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
          {responsibleFields.map((f) => (
            <EditableField
              key={f.field}
              label={f.label}
              field={f.field}
              value={f.value}
              type={f.type}
              editing={editingField === f.field}
              editValue={editValue}
              onEditValueChange={setEditValue}
              onStartEdit={() => startEdit(f.field, f.value)}
              onSave={saveEdit}
              onCancel={cancelEdit}
              saving={saving}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

// ─── Parties Tab ─────────────────────────────────────────────────────────────

function PartiesTab({ contract, onContractUpdated }: { contract: any; onContractUpdated: () => void }) {
  const { t } = useTranslation()
  const contractId = contract.contract_id
  const parties: any[] = contract.parties ?? []

  const [editingParty, setEditingParty] = useState<{ partyId: string; field: string } | null>(null)
  const [editValue, setEditValue] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showAddForm, setShowAddForm] = useState(false)
  const [newParty, setNewParty] = useState({ party_name: '', party_role: '', party_side: 'counterparty', representative_name: '', email: '', phone: '' })

  const grouped = {
    our_entity: parties.filter((p) => p.party_side === 'our_entity'),
    counterparty: parties.filter((p) => p.party_side === 'counterparty'),
    other: parties.filter((p) => p.party_side !== 'our_entity' && p.party_side !== 'counterparty'),
  }

  const startPartyEdit = (partyId: string, field: string, value: string) => {
    setEditingParty({ partyId, field })
    setEditValue(value ?? '')
    setError(null)
  }

  const cancelPartyEdit = () => {
    setEditingParty(null)
    setEditValue('')
    setError(null)
  }

  const savePartyEdit = async () => {
    if (!editingParty) return
    setSaving(true)
    setError(null)
    try {
      await apiClient.contracts.updateParty(contractId, editingParty.partyId, { [editingParty.field]: editValue || null })
      onContractUpdated()
      setEditingParty(null)
      setEditValue('')
    } catch (err: any) {
      setError(err?.message ?? 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  const handleRemoveParty = async (partyId: string, partyName: string) => {
    if (!window.confirm(`Remove party "${partyName}"?`)) return
    try {
      await apiClient.contracts.removeParty(contractId, partyId)
      onContractUpdated()
    } catch (err: any) {
      setError(err?.message ?? 'Remove failed')
    }
  }

  const handleAddParty = async () => {
    setSaving(true)
    setError(null)
    try {
      await apiClient.contracts.addParty(contractId, newParty)
      onContractUpdated()
      setShowAddForm(false)
      setNewParty({ party_name: '', party_role: '', party_side: 'counterparty', representative_name: '', email: '', phone: '' })
    } catch (err: any) {
      setError(err?.message ?? 'Add failed')
    } finally {
      setSaving(false)
    }
  }

  const partyFields = [
    { field: 'party_name', label: 'Name' },
    { field: 'party_role', label: 'Role' },
    { field: 'party_side', label: 'Side' },
    { field: 'representative_name', label: 'Representative' },
    { field: 'email', label: 'Email' },
    { field: 'phone', label: 'Phone' },
  ]

  const renderPartyGroup = (title: string, items: any[]) => {
    if (items.length === 0) return null
    return (
      <div className="space-y-3">
        <h4 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">{title}</h4>
        {items.map((party) => (
          <Card key={party.party_id}>
            <CardContent className="p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-medium">{party.party_name || 'Unnamed Party'}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive hover:text-destructive"
                  onClick={() => handleRemoveParty(party.party_id, party.party_name)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                {partyFields.map((pf) => {
                  const isEditing = editingParty?.partyId === party.party_id && editingParty?.field === pf.field
                  if (isEditing) {
                    return (
                      <div key={pf.field} className="space-y-1">
                        <Label className="text-xs text-muted-foreground">{pf.label}</Label>
                        <div className="flex items-center gap-1">
                          <Input value={editValue} onChange={(e) => setEditValue(e.target.value)} className="h-8 text-sm flex-1" />
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={savePartyEdit} disabled={saving}>
                            <Check className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={cancelPartyEdit} disabled={saving}>
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    )
                  }
                  return (
                    <div key={pf.field} className="space-y-1">
                      <Label className="text-xs text-muted-foreground">{pf.label}</Label>
                      <div className="flex items-center gap-1 min-h-[28px]">
                        <span className="text-sm flex-1">{party[pf.field] || '—'}</span>
                        <Button size="sm" variant="ghost" className="h-6 w-6 p-0 shrink-0" onClick={() => startPartyEdit(party.party_id, pf.field, party[pf.field])}>
                          <Pencil className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {error && <p className="text-sm text-destructive">{error}</p>}

      {renderPartyGroup('Our Entity', grouped.our_entity)}
      {renderPartyGroup('Counterparty', grouped.counterparty)}
      {renderPartyGroup('Other', grouped.other)}

      {parties.length === 0 && !showAddForm && (
        <p className="text-sm text-muted-foreground">No parties added yet.</p>
      )}

      {showAddForm ? (
        <Card>
          <CardContent className="p-4 space-y-3">
            <h4 className="font-medium text-sm">Add Party</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Name</Label>
                <Input value={newParty.party_name} onChange={(e) => setNewParty((p) => ({ ...p, party_name: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Role</Label>
                <Input value={newParty.party_role} onChange={(e) => setNewParty((p) => ({ ...p, party_role: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Side</Label>
                <Select value={newParty.party_side} onValueChange={(v) => setNewParty((p) => ({ ...p, party_side: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="our_entity">Our Entity</SelectItem>
                    <SelectItem value="counterparty">Counterparty</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Representative</Label>
                <Input value={newParty.representative_name} onChange={(e) => setNewParty((p) => ({ ...p, representative_name: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Email</Label>
                <Input type="email" value={newParty.email} onChange={(e) => setNewParty((p) => ({ ...p, email: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Phone</Label>
                <Input value={newParty.phone} onChange={(e) => setNewParty((p) => ({ ...p, phone: e.target.value }))} />
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <Button size="sm" onClick={handleAddParty} disabled={saving || !newParty.party_name}>
                {saving ? 'Saving...' : 'Save'}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setShowAddForm(false)} disabled={saving}>Cancel</Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Button variant="outline" size="sm" onClick={() => setShowAddForm(true)}>
          <Plus className="h-4 w-4 mr-1" /> Add Party
        </Button>
      )}
    </div>
  )
}

// ─── Document Tab ────────────────────────────────────────────────────────────

function DocumentTab({ contract, onContractUpdated }: { contract: any; onContractUpdated: () => void }) {
  const contractId = contract.contract_id
  const [downloading, setDownloading] = useState(false)
  const [reExtracting, setReExtracting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pdfUrl, setPdfUrl] = useState<string | null>(null)
  const [pdfLoading, setPdfLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setPdfLoading(true)
    setPdfUrl(null)
    apiClient.contracts.getViewUrl(contractId)
      .then((res) => { if (!cancelled) setPdfUrl(res.url) })
      .catch(() => { if (!cancelled) setError('Could not load PDF preview') })
      .finally(() => { if (!cancelled) setPdfLoading(false) })
    return () => { cancelled = true }
  }, [contractId])

  const handleDownload = async () => {
    setDownloading(true)
    setError(null)
    try {
      const result = await apiClient.contracts.getDownloadUrl(contractId)
      window.open(result.url, '_blank')
    } catch (err: any) {
      setError(err?.message ?? 'Download failed')
    } finally {
      setDownloading(false)
    }
  }

  const handleReExtract = async () => {
    setReExtracting(true)
    setError(null)
    try {
      await apiClient.contracts.reExtract(contractId)
      onContractUpdated()
    } catch (err: any) {
      setError(err?.message ?? 'Re-extraction failed')
    } finally {
      setReExtracting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-muted/10 overflow-hidden" style={{ height: 'calc(100vh - 320px)', minHeight: 400 }}>
        {pdfLoading ? (
          <div className="flex items-center justify-center h-full">
            <RefreshCw className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : pdfUrl ? (
          <iframe
            src={pdfUrl}
            className="w-full h-full border-0"
            title="Contract PDF"
          />
        ) : (
          <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
            PDF preview unavailable
          </div>
        )}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex items-center justify-between pt-2">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={handleDownload} disabled={downloading}>
            <Download className="h-4 w-4 mr-1" />
            {downloading ? 'Downloading...' : 'Download PDF'}
          </Button>
          <Button variant="outline" size="sm" onClick={handleReExtract} disabled={reExtracting}>
            <RefreshCw className={cn('h-4 w-4 mr-1', reExtracting && 'animate-spin')} />
            {reExtracting ? 'Extracting...' : 'Re-extract'}
          </Button>
        </div>
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <StatusBadge value={contract.extraction_status} type="extraction" />
          {contract.extraction_model && <span>{contract.extraction_model}</span>}
          {contract.extraction_model_version && <span>{contract.extraction_model_version}</span>}
        </div>
      </div>
    </div>
  )
}

// ─── Notes Tab ───────────────────────────────────────────────────────────────

function NotesTab({ contract, onContractUpdated }: { contract: any; onContractUpdated: () => void }) {
  const contractId = contract.contract_id
  const notes: any[] = [...(contract.notes ?? [])].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  )

  const [newNote, setNewNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async () => {
    if (!newNote.trim()) return
    setSubmitting(true)
    setError(null)
    try {
      await apiClient.contracts.addNote(contractId, newNote.trim())
      setNewNote('')
      onContractUpdated()
    } catch (err: any) {
      setError(err?.message ?? 'Failed to add note')
    } finally {
      setSubmitting(false)
    }
  }

  const formatTimestamp = (ts: string) => {
    try {
      return new Date(ts).toLocaleString()
    } catch {
      return ts
    }
  }

  return (
    <div className="space-y-4">
      {notes.length === 0 && <p className="text-sm text-muted-foreground">No notes yet.</p>}

      <div className="space-y-3 max-h-[400px] overflow-y-auto pr-1">
        {notes.map((note) => (
          <div key={note.note_id} className="rounded-lg border p-3 space-y-1">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{note.author_display_name || note.author_user_id || 'Unknown'}</span>
              <span>&middot;</span>
              <span>{formatTimestamp(note.created_at)}</span>
              {note.edited_at && (
                <>
                  <span>&middot;</span>
                  <span className="italic">Edited</span>
                </>
              )}
            </div>
            <p className="text-sm whitespace-pre-wrap">{note.body}</p>
          </div>
        ))}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="space-y-2 pt-2 border-t">
        <Textarea
          placeholder="Add a note..."
          value={newNote}
          onChange={(e) => setNewNote(e.target.value)}
          className="min-h-[80px]"
        />
        <div className="flex justify-end">
          <Button size="sm" onClick={handleSubmit} disabled={submitting || !newNote.trim()}>
            {submitting ? 'Submitting...' : 'Submit'}
          </Button>
        </div>
      </div>
    </div>
  )
}

// ─── Audit Log Tab ───────────────────────────────────────────────────────────

function AuditLogTab({ contractId }: { contractId: string }) {
  const [entries, setEntries] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    apiClient.contracts.getAuditLog(contractId)
      .then((data) => {
        if (!cancelled) setEntries(Array.isArray(data) ? data : [])
      })
      .catch((err: any) => {
        if (!cancelled) setError(err?.message ?? 'Failed to load audit log')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [contractId])

  const formatTimestamp = (ts: string) => {
    try {
      return new Date(ts).toLocaleString()
    } catch {
      return ts
    }
  }

  const actionColor = (action: string) => {
    const map: Record<string, string> = {
      create: 'bg-green-100 text-green-800',
      update: 'bg-blue-100 text-blue-800',
      delete: 'bg-red-100 text-red-800',
      extract: 'bg-purple-100 text-purple-800',
    }
    return map[action?.toLowerCase()] ?? 'bg-gray-100 text-gray-800'
  }

  if (loading) return <p className="text-sm text-muted-foreground">Loading audit log...</p>
  if (error) return <p className="text-sm text-destructive">{error}</p>
  if (entries.length === 0) return <p className="text-sm text-muted-foreground">No audit entries found.</p>

  return (
    <div className="relative pl-6 space-y-4 max-h-[500px] overflow-y-auto pr-1">
      <div className="absolute left-2 top-2 bottom-2 w-0.5 bg-border" />

      {entries.map((entry, idx) => (
        <div key={entry.audit_log_id ?? idx} className="relative">
          <div className="absolute -left-[18px] top-3 h-2.5 w-2.5 rounded-full border-2 border-primary bg-background" />
          <Card>
            <CardContent className="p-3 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="outline" className={cn('text-xs', actionColor(entry.action))}>
                  {entry.action}
                </Badge>
                {entry.changed_field && (
                  <span className="text-xs text-muted-foreground font-mono">{entry.changed_field}</span>
                )}
              </div>
              {(entry.old_value !== undefined || entry.new_value !== undefined) && (
                <div className="text-xs space-x-1">
                  <span className="text-muted-foreground line-through">{entry.old_value ?? '(empty)'}</span>
                  <span className="text-muted-foreground">&rarr;</span>
                  <span className="font-medium">{entry.new_value ?? '(empty)'}</span>
                </div>
              )}
              <div className="flex items-center gap-2 text-xs text-muted-foreground pt-1">
                <span>{entry.performed_by_display_name || entry.performed_by || 'System'}</span>
                <span>&middot;</span>
                <span>{formatTimestamp(entry.created_at ?? entry.timestamp)}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      ))}
    </div>
  )
}

// ─── Main Drawer Component ───────────────────────────────────────────────────

export default function ContractDetailDrawer({ contract, open, onClose, onContractUpdated }: ContractDetailDrawerProps) {
  const { t } = useTranslation()
  const [activeTab, setActiveTab] = useState('overview')
  const [deleting, setDeleting] = useState(false)

  const handleDelete = async () => {
    if (!window.confirm('Are you sure you want to delete this contract? This action cannot be undone.')) return
    setDeleting(true)
    try {
      await apiClient.contracts.remove(contract.contract_id)
      onContractUpdated()
      onClose()
    } catch {
      setDeleting(false)
    }
  }

  if (!contract) return null

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose() }} contentPosition="right">
      <DialogContent className="h-screen w-[700px] max-w-[90vw] rounded-none rounded-l-xl flex flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle className="pr-8">{contract.title || 'Contract Details'}</DialogTitle>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col min-h-0">
          <TabsList className="border-b pb-2">
            <TabsTrigger value="overview">{t('contracts.tabs.overview', 'Overview')}</TabsTrigger>
            <TabsTrigger value="parties">{t('contracts.tabs.parties', 'Parties')}</TabsTrigger>
            <TabsTrigger value="document">{t('contracts.tabs.document', 'Document')}</TabsTrigger>
            <TabsTrigger value="notes">{t('contracts.tabs.notes', 'Notes')}</TabsTrigger>
            <TabsTrigger value="audit">{t('contracts.tabs.audit', 'Audit Log')}</TabsTrigger>
          </TabsList>

          <div className="flex-1 overflow-y-auto py-4">
            <TabsContent value="overview">
              <OverviewTab contract={contract} onContractUpdated={onContractUpdated} />
            </TabsContent>

            <TabsContent value="parties">
              <PartiesTab contract={contract} onContractUpdated={onContractUpdated} />
            </TabsContent>

            <TabsContent value="document">
              <DocumentTab contract={contract} onContractUpdated={onContractUpdated} />
            </TabsContent>

            <TabsContent value="notes">
              <NotesTab contract={contract} onContractUpdated={onContractUpdated} />
            </TabsContent>

            <TabsContent value="audit">
              <AuditLogTab contractId={contract.contract_id} />
            </TabsContent>
          </div>
        </Tabs>

        <div className="flex items-center justify-between border-t pt-4 mt-2">
          <Button
            variant="destructive"
            size="sm"
            onClick={handleDelete}
            disabled={deleting}
          >
            <Trash2 className="h-4 w-4 mr-1" />
            {deleting ? 'Deleting...' : 'Delete Contract'}
          </Button>
          <Button variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
