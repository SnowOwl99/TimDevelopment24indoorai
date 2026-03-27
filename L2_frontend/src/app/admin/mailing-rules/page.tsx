'use client'

/**
 * Admin > Mailing Rules
 * List, create, edit, toggle, preview
 */

import { useState, useEffect } from 'react'
import { apiClient } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Plus, Edit, Trash2, Eye, Loader2, AlertCircle } from 'lucide-react'
import type { MailingRule, MailingRuleCreateRequest, MailingRuleUpdateRequest, EmailTemplate, RecipientConfig } from '@/lib/api/types'

export default function MailingRulesPage() {
  const { hasPermission } = usePermissions()
  const [rules, setRules] = useState<MailingRule[]>([])
  const [templates, setTemplates] = useState<EmailTemplate[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [editing, setEditing] = useState<MailingRule | null>(null)
  const [saving, setSaving] = useState(false)
  const [formData, setFormData] = useState<Partial<MailingRuleCreateRequest>>({
    rule_name: '',
    description: '',
    template_id: undefined,
    inline_subject: '',
    inline_body_html: '',
    from_address: '',
    trigger_type: 'event',
    event_type: '',
    recipients_config: [],
    cc_recipients_config: [],
    scope: 'all',
  })
  const [previewData, setPreviewData] = useState<{ subject: string; body_html: string; resolved_to: string[] } | null>(null)

  const canRead = hasPermission('admin.mailing.read')
  const canWrite = hasPermission('admin.mailing.write')

  useEffect(() => {
    if (canRead) {
      loadRules()
      loadTemplates()
    }
  }, [canRead])

  async function loadRules() {
    try {
      setLoading(true)
      const result = await apiClient.mailingRules.getAll()
      setRules(result.rules || [])
    } catch (error) {
      console.error('Failed to load rules:', error)
      setRules([])
    } finally {
      setLoading(false)
    }
  }

  async function loadTemplates() {
    try {
      const result = await apiClient.emailTemplates.getAll({ limit: 100 })
      setTemplates(result.templates || [])
    } catch (error) {
      console.error('Failed to load templates:', error)
      setTemplates([])
    }
  }

  function openEdit(rule: MailingRule) {
    setEditing(rule)
    let recipients: RecipientConfig[] = []
    let cc: RecipientConfig[] = []
    try {
      recipients = rule.recipients_config ? JSON.parse(rule.recipients_config) : []
      cc = rule.cc_recipients_config ? JSON.parse(rule.cc_recipients_config) : []
    } catch {
      /* ignore */
    }
    setFormData({
      rule_name: rule.rule_name,
      description: rule.description || undefined,
      template_id: rule.template_id || undefined,
      inline_subject: rule.inline_subject || undefined,
      inline_body_html: rule.inline_body_html || undefined,
      from_address: rule.from_address || undefined,
      trigger_type: rule.trigger_type as 'event' | 'scheduled',
      event_type: rule.event_type || undefined,
      recipients_config: recipients,
      cc_recipients_config: cc,
      scope: rule.scope,
    })
    setPreviewData(null)
    setShowCreate(false)
  }

  function openCreate() {
    setEditing(null)
    setFormData({
      rule_name: '',
      description: '',
      template_id: undefined,
      inline_subject: '',
      inline_body_html: '',
      from_address: '',
      trigger_type: 'event',
      event_type: '',
      recipients_config: [],
      cc_recipients_config: [],
      scope: 'all',
    })
    setPreviewData(null)
    setShowCreate(true)
  }

  async function handleSave() {
    try {
      setSaving(true)
      const rc = formData.recipients_config || []
      const cc = formData.cc_recipients_config || []
      if (editing) {
        const data: MailingRuleUpdateRequest = {
          rule_name: formData.rule_name,
          description: formData.description,
          template_id: formData.template_id,
          inline_subject: formData.inline_subject,
          inline_body_html: formData.inline_body_html,
          from_address: formData.from_address,
          recipients_config: rc.length ? rc : undefined,
          cc_recipients_config: cc.length ? cc : undefined,
          trigger_type: formData.trigger_type,
          event_type: formData.event_type,
          scope: formData.scope,
        }
        await apiClient.mailingRules.update(editing.mailing_rule_id, data)
      } else {
        const data: MailingRuleCreateRequest = {
          rule_name: formData.rule_name!,
          description: formData.description,
          template_id: formData.template_id,
          inline_subject: formData.inline_subject,
          inline_body_html: formData.inline_body_html,
          from_address: formData.from_address,
          recipients_config: rc,
          cc_recipients_config: cc.length ? cc : undefined,
          trigger_type: formData.trigger_type!,
          event_type: formData.event_type,
          scope: formData.scope,
        }
        await apiClient.mailingRules.create(data)
      }
      await loadRules()
      setShowCreate(false)
      setEditing(null)
    } catch (error) {
      console.error('Save failed:', error)
      alert('Failed to save. Check console for details.')
    } finally {
      setSaving(false)
    }
  }

  async function handleToggle(rule: MailingRule) {
    if (!canWrite) return
    try {
      setSaving(true)
      await apiClient.mailingRules.toggle(rule.mailing_rule_id)
      await loadRules()
    } catch (error) {
      console.error('Toggle failed:', error)
      alert('Failed to toggle. Check console for details.')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(rule: MailingRule) {
    if (!canWrite || !window.confirm(`Delete rule "${rule.rule_name}"?`)) return
    try {
      setSaving(true)
      await apiClient.mailingRules.delete(rule.mailing_rule_id)
      await loadRules()
      setEditing(null)
    } catch (error) {
      console.error('Delete failed:', error)
      alert('Failed to delete. Check console for details.')
    } finally {
      setSaving(false)
    }
  }

  async function handlePreview() {
    if (!editing) return
    try {
      const res = await apiClient.mailingRules.preview(editing.mailing_rule_id, { sample_context: {} })
      setPreviewData({ subject: res.subject, body_html: res.body_html, resolved_to: res.resolved_to })
    } catch (error) {
      console.error('Preview failed:', error)
      alert('Preview failed. Check console for details.')
    }
  }

  const templateName = (id: string | null | undefined) =>
    templates.find((t) => t.template_id === id)?.display_name || id || '-'

  const isEditorOpen = showCreate || !!editing

  if (!canRead) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-center">
          <AlertCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">You don&apos;t have permission to view mailing rules.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Mailing Rules</h1>
          <p className="text-muted-foreground">Configure when and how emails are sent</p>
        </div>
        {canWrite && (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4 mr-2" />
            Create Rule
          </Button>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Rules</CardTitle>
          <CardDescription>{rules.length} rule(s)</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : rules.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              No rules found. {canWrite && 'Create your first rule.'}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Trigger</TableHead>
                  <TableHead>Event Type</TableHead>
                  <TableHead>Template</TableHead>
                  <TableHead>Active</TableHead>
                  <TableHead>Last Run</TableHead>
                  <TableHead>Next Run</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rules.map((r) => (
                  <TableRow key={r.mailing_rule_id}>
                    <TableCell className="font-medium">{r.rule_name}</TableCell>
                    <TableCell>
                      <Badge variant={r.trigger_type === 'event' ? 'default' : 'secondary'}>
                        {r.trigger_type}
                      </Badge>
                    </TableCell>
                    <TableCell>{r.event_type || '-'}</TableCell>
                    <TableCell className="text-sm">{templateName(r.template_id)}</TableCell>
                    <TableCell>
                      <Switch
                        checked={r.is_active}
                        onCheckedChange={() => handleToggle(r)}
                        disabled={!canWrite || saving}
                      />
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {r.last_run_at ? new Date(r.last_run_at).toLocaleString() : '-'}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {r.next_run_at ? new Date(r.next_run_at).toLocaleString() : '-'}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(r)}>
                          <Edit className="h-4 w-4" />
                        </Button>
                        {canWrite && (
                          <Button variant="ghost" size="sm" onClick={() => handleDelete(r)} disabled={saving}>
                            <Trash2 className="h-4 w-4" />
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

      <Dialog open={isEditorOpen} onOpenChange={(open) => !open && (setShowCreate(false), setEditing(null))}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Rule' : 'Create Rule'}</DialogTitle>
            <DialogDescription>
              {editing ? 'Update mailing rule configuration' : 'Create a new mailing rule'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Name *</Label>
              <Input
                value={formData.rule_name || ''}
                onChange={(e) => setFormData({ ...formData, rule_name: e.target.value })}
                placeholder="Invoice reminder - weekly"
              />
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea
                value={formData.description || ''}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <Label>Template</Label>
              <Select
                value={formData.template_id ?? 'inline'}
                onValueChange={(v) => setFormData({ ...formData, template_id: v === 'inline' ? undefined : v })}
              >
                <SelectTrigger><SelectValue placeholder="Select template" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="inline">Custom inline</SelectItem>
                  {templates.map((t) => (
                    <SelectItem key={t.template_id} value={t.template_id}>
                      {t.display_name} ({t.slug})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {!formData.template_id && (
              <>
                <div className="space-y-2">
                  <Label>Inline Subject</Label>
                  <Input
                    value={formData.inline_subject || ''}
                    onChange={(e) => setFormData({ ...formData, inline_subject: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Inline Body HTML</Label>
                  <Textarea
                    value={formData.inline_body_html || ''}
                    onChange={(e) => setFormData({ ...formData, inline_body_html: e.target.value })}
                    rows={4}
                    className="font-mono text-sm"
                  />
                </div>
              </>
            )}
            <div className="space-y-2">
              <Label>From Address</Label>
              <Input
                value={formData.from_address || ''}
                onChange={(e) => setFormData({ ...formData, from_address: e.target.value })}
                placeholder="no-reply@24indoor.com"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Trigger Type</Label>
                <Select
                  value={formData.trigger_type || 'event'}
                  onValueChange={(v) => setFormData({ ...formData, trigger_type: v as 'event' | 'scheduled' })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="event">event</SelectItem>
                    <SelectItem value="scheduled">scheduled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {formData.trigger_type === 'event' && (
                <div className="space-y-2">
                  <Label>Event Type</Label>
                  <Input
                    value={formData.event_type || ''}
                    onChange={(e) => setFormData({ ...formData, event_type: e.target.value })}
                    placeholder="invoice.reminder"
                  />
                </div>
              )}
            </div>
            {editing && (
              <div className="space-y-2">
                <Label>Preview</Label>
                <Button variant="outline" size="sm" onClick={handlePreview}>
                  <Eye className="h-4 w-4 mr-2" />
                  Preview
                </Button>
                {previewData && (
                  <div className="border rounded p-3 text-sm space-y-2">
                    <p><strong>Subject:</strong> {previewData.subject}</p>
                    <p><strong>To:</strong> {previewData.resolved_to.join(', ') || '-'}</p>
                  </div>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            {editing && canWrite && (
              <Button variant="destructive" onClick={() => editing && handleDelete(editing)} disabled={saving} className="mr-auto">
                Delete
              </Button>
            )}
            <Button variant="outline" onClick={() => { setShowCreate(false); setEditing(null); }}>Cancel</Button>
            <Button onClick={handleSave} disabled={saving || !formData.rule_name}>
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {editing ? 'Update' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
