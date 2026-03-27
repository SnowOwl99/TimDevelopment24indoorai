'use client'

/**
 * Admin > Email Templates
 * Sidebar list + main editor + right drawer (addresses, variable definitions, preview & test)
 */

import { useState, useEffect, useMemo } from 'react'
import { apiClient } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import Link from 'next/link'
import {
  Plus,
  Edit,
  Send,
  Eye,
  Loader2,
  AlertCircle,
  Mail,
  Variable,
  ChevronRight,
  X,
  Pencil,
} from 'lucide-react'
import type { EmailTemplate, EmailTemplateCreateRequest, EmailTemplateUpdateRequest } from '@/lib/api/types'

const DRAWER_WIDTH = 320
const SIDEBAR_WIDTH = 260

/** Parse variables_schema JSON into list of { name, description } */
function parseVariableSchema(json: string): { name: string; description: string }[] {
  try {
    const o = JSON.parse(json || '{}')
    if (typeof o !== 'object' || o === null) return []
    return Object.entries(o).map(([name, v]) => {
      const desc = typeof v === 'object' && v !== null && 'description' in (v as object)
        ? String((v as { description?: string }).description ?? '')
        : typeof v === 'string' ? v : ''
      return { name, description: desc }
    })
  } catch {
    return []
  }
}

/** Serialize variable list back to JSON */
function serializeVariableSchema(items: { name: string; description: string }[]): string {
  const o: Record<string, { description: string }> = {}
  items.forEach(({ name, description }) => {
    const k = name.trim()
    if (k) o[k] = { description: description.trim() }
  })
  return JSON.stringify(o, null, 0)
}

/** Extract {{variable}} names from text */
function extractVariablesFromText(text: string): string[] {
  const names = new Set<string>()
  const re = /\{\{(\w+)\}\}/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) names.add(m[1])
  return Array.from(names)
}

export default function EmailTemplatesPage() {
  const { hasPermission } = usePermissions()
  const [templates, setTemplates] = useState<EmailTemplate[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [editing, setEditing] = useState<EmailTemplate | null>(null)
  const [saving, setSaving] = useState(false)
  const [formData, setFormData] = useState<Partial<EmailTemplateCreateRequest>>({
    slug: '',
    display_name: '',
    category: 'system',
    from_address: 'no-reply@24indoor.com',
    subject_template: '',
    body_html: '',
    variables_schema: '{}',
    locale: 'nl',
  })
  const [testTo, setTestTo] = useState('')
  const [previewData, setPreviewData] = useState<{ subject: string; body_html: string } | null>(null)
  const [versions, setVersions] = useState<{ version: number; created_at: string }[]>([])
  const [replyTo, setReplyTo] = useState('')
  const [cc, setCc] = useState('')
  const [bcc, setBcc] = useState('')

  const canRead = hasPermission('admin.email.read')
  const canWrite = hasPermission('admin.email.write')

  const isEditorOpen = showCreate || !!editing

  const variableItems = useMemo(
    () => parseVariableSchema(formData.variables_schema || '{}'),
    [formData.variables_schema],
  )
  const suggestedVars = useMemo(() => {
    const fromSubject = extractVariablesFromText(formData.subject_template || '')
    const fromBody = extractVariablesFromText(formData.body_html || '')
    return Array.from(new Set([...fromSubject, ...fromBody]))
  }, [formData.subject_template, formData.body_html])

  useEffect(() => {
    if (canRead) loadTemplates()
  }, [canRead])

  async function loadTemplates() {
    try {
      setLoading(true)
      const result = await apiClient.emailTemplates.getAll({ limit: 100 })
      setTemplates(result.templates || [])
    } catch (error) {
      console.error('Failed to load templates:', error)
      setTemplates([])
    } finally {
      setLoading(false)
    }
  }

  function openEdit(tpl: EmailTemplate) {
    setEditing(tpl)
    setShowCreate(false)
    setFormData({
      display_name: tpl.display_name,
      category: tpl.category,
      from_address: tpl.from_address,
      subject_template: tpl.subject_template,
      body_html: tpl.body_html,
      variables_schema: tpl.variables_schema || '{}',
    })
    setPreviewData(null)
    setTestTo('')
    setReplyTo('')
    setCc('')
    setBcc('')
    apiClient.emailTemplates.getVersions(tpl.template_id).then((v) =>
      setVersions(v.map((x) => ({ version: x.version, created_at: x.created_at })))
    ).catch(() => setVersions([]))
  }

  function openCreate() {
    setEditing(null)
    setShowCreate(true)
    setFormData({
      slug: '',
      display_name: '',
      category: 'system',
      from_address: 'no-reply@24indoor.com',
      subject_template: '',
      body_html: '',
      variables_schema: '{}',
      locale: 'nl',
    })
    setPreviewData(null)
    setVersions([])
    setTestTo('')
    setReplyTo('')
    setCc('')
    setBcc('')
  }

  function closeEditor() {
    setShowCreate(false)
    setEditing(null)
  }

  function updateVariableItems(items: { name: string; description: string }[]) {
    setFormData({ ...formData, variables_schema: serializeVariableSchema(items) })
  }

  function addVariable(name: string) {
    const next = [...variableItems]
    if (next.some((i) => i.name === name)) return
    next.push({ name, description: '' })
    updateVariableItems(next)
  }

  function removeVariable(name: string) {
    updateVariableItems(variableItems.filter((i) => i.name !== name))
  }

  function updateVariableDesc(name: string, description: string) {
    updateVariableItems(
      variableItems.map((i) => (i.name === name ? { ...i, description } : i)),
    )
  }

  async function handleSave() {
    try {
      setSaving(true)
      if (editing) {
        const data: EmailTemplateUpdateRequest = {
          display_name: formData.display_name,
          category: formData.category,
          from_address: formData.from_address,
          subject_template: formData.subject_template,
          body_html: formData.body_html,
          variables_schema: formData.variables_schema,
        }
        await apiClient.emailTemplates.update(editing.template_id, data)
      } else if (showCreate && formData.slug) {
        const data: EmailTemplateCreateRequest = {
          slug: formData.slug,
          display_name: formData.display_name!,
          category: formData.category!,
          from_address: formData.from_address!,
          subject_template: formData.subject_template!,
          body_html: formData.body_html!,
          variables_schema: formData.variables_schema,
          locale: formData.locale!,
        }
        await apiClient.emailTemplates.create(data)
      }
      await loadTemplates()
      closeEditor()
    } catch (error) {
      console.error('Save failed:', error)
      alert('Failed to save. Check console for details.')
    } finally {
      setSaving(false)
    }
  }

  async function handlePreview() {
    if (!editing?.slug) return
    try {
      const res = await apiClient.emailTemplates.preview(editing.slug, {
        variables: {},
        locale: editing.locale || 'nl',
      })
      setPreviewData({ subject: res.subject, body_html: res.body_html })
    } catch (error) {
      console.error('Preview failed:', error)
      alert('Preview failed. Check console for details.')
    }
  }

  async function handleTestSend() {
    const tpl = editing
    if (!tpl?.slug || !testTo.trim()) {
      alert('Enter a recipient email address (To) for the test send.')
      return
    }
    try {
      setSaving(true)
      await apiClient.emailTemplates.testSend(tpl.slug, {
        to: testTo.trim(),
        variables: {},
        locale: tpl.locale || 'nl',
      })
      alert('Test email queued successfully.')
    } catch (error) {
      console.error('Test send failed:', error)
      alert('Test send failed. Check console for details.')
    } finally {
      setSaving(false)
    }
  }

  if (!canRead) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-center">
          <AlertCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">You don&apos;t have permission to view email templates.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)] min-h-[500px]">
      <div className="flex items-center justify-between shrink-0 pb-4">
        <div>
          <h1 className="text-2xl font-semibold">Email Templates</h1>
          <p className="text-muted-foreground text-sm">Manage email templates and versions</p>
        </div>
        {canWrite && (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4 mr-2" />
            Create Template
          </Button>
        )}
      </div>

      <div className="flex flex-1 min-h-0 gap-0 border rounded-lg bg-card overflow-hidden">
        {/* Left: template list sidebar */}
        <aside
          className="shrink-0 flex flex-col border-r bg-muted/30"
          style={{ width: SIDEBAR_WIDTH }}
        >
          <div className="p-2 border-b">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Templates ({templates.length})
            </span>
          </div>
          <div className="flex-1 overflow-y-auto p-2">
            {loading ? (
              <div className="space-y-2">
                {[1, 2, 3, 4, 5].map((i) => (
                  <Skeleton key={i} className="h-10 w-full rounded-md" />
                ))}
              </div>
            ) : templates.length === 0 ? (
              <p className="text-sm text-muted-foreground p-4">No templates yet.</p>
            ) : (
              <ul className="space-y-0.5">
                {templates.map((t) => (
                  <li key={t.template_id}>
                    <button
                      type="button"
                      onClick={() => canWrite && openEdit(t)}
                      className={`w-full flex items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors ${
                        editing?.template_id === t.template_id
                          ? 'bg-primary text-primary-foreground'
                          : 'hover:bg-muted'
                      }`}
                    >
                      <Mail className="h-4 w-4 shrink-0 opacity-70" />
                      <span className="truncate flex-1 font-medium">{t.display_name}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 opacity-70" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        {/* Center: editor */}
        <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
          {!isEditorOpen ? (
            <div className="flex-1 flex items-center justify-center text-muted-foreground">
              <div className="text-center">
                <Mail className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p>Select a template to edit or create a new one.</p>
              </div>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {!editing && (
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Slug *</Label>
                    <Input
                      value={formData.slug || ''}
                      onChange={(e) => setFormData({ ...formData, slug: e.target.value })}
                      placeholder="invoice-reminder"
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Locale</Label>
                    <Select value={formData.locale || 'nl'} onValueChange={(v) => setFormData({ ...formData, locale: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="nl">nl</SelectItem>
                        <SelectItem value="en">en</SelectItem>
                        <SelectItem value="de">de</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}
              <div className="space-y-2">
                <Label>Display name *</Label>
                <Input
                  value={formData.display_name || ''}
                  onChange={(e) => setFormData({ ...formData, display_name: e.target.value })}
                  placeholder="Invoice Reminder"
                />
              </div>
              <div className="space-y-2">
                <Label>Category</Label>
                <Select value={formData.category || 'system'} onValueChange={(v) => setFormData({ ...formData, category: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="hr">hr</SelectItem>
                    <SelectItem value="finance">finance</SelectItem>
                    <SelectItem value="ops">ops</SelectItem>
                    <SelectItem value="system">system</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Subject *</Label>
                <Input
                  value={formData.subject_template || ''}
                  onChange={(e) => setFormData({ ...formData, subject_template: e.target.value })}
                  placeholder="Reminder: {{invoice_number}}"
                />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label>Body HTML *</Label>
                  {editing && canWrite && (
                    <Button variant="outline" size="sm" asChild className="shrink-0">
                      <Link href={`/admin/email-builder?template=${editing.template_id}`}>
                        <Pencil className="h-3.5 w-3.5 mr-1" />
                        Open in Email Builder
                      </Link>
                    </Button>
                  )}
                </div>
                <Textarea
                  value={formData.body_html || ''}
                  onChange={(e) => setFormData({ ...formData, body_html: e.target.value })}
                  placeholder="<p>Hello {{recipient_name}},</p>..."
                  rows={14}
                  className="font-mono text-sm resize-y"
                />
              </div>
              {editing && versions.length > 0 && (
                <div className="space-y-2">
                  <Label>Version history</Label>
                  <div className="max-h-20 overflow-y-auto border rounded-md p-2 text-xs text-muted-foreground">
                    {versions.map((v) => (
                      <div key={v.version}>v{v.version} — {new Date(v.created_at).toLocaleString()}</div>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex items-center gap-2 pt-2">
                <Button variant="outline" onClick={closeEditor}>
                  Cancel
                </Button>
                <Button
                  onClick={handleSave}
                  disabled={
                    saving ||
                    !formData.display_name ||
                    !formData.subject_template ||
                    !formData.body_html ||
                    (!editing && !formData.slug)
                  }
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                  {editing ? 'Update' : 'Create'}
                </Button>
              </div>
            </div>
          )}
        </main>

        {/* Right: drawer — addresses, variable definitions, preview & test */}
        {isEditorOpen && (
          <aside
            className="shrink-0 flex flex-col border-l bg-muted/20 overflow-hidden"
            style={{ width: DRAWER_WIDTH }}
          >
            <div className="p-3 border-b space-y-1">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <Mail className="h-4 w-4" />
                Addresses & variables
              </h3>
              <p className="text-xs text-muted-foreground">
                From, To (test), and variable definitions for this template.
              </p>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-6">
              {/* Addresses */}
              <section className="space-y-3">
                <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Addresses
                </h4>
                <div className="space-y-2">
                  <Label className="text-xs">From *</Label>
                  <Input
                    value={formData.from_address || ''}
                    onChange={(e) => setFormData({ ...formData, from_address: e.target.value })}
                    placeholder="no-reply@24indoor.com"
                    className="h-8 text-sm"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">To (test send)</Label>
                  <Input
                    value={testTo}
                    onChange={(e) => setTestTo(e.target.value)}
                    placeholder="email@example.com"
                    className="h-8 text-sm"
                  />
                  <p className="text-[10px] text-muted-foreground">
                    Recipient for &quot;Send Test&quot;. When using rules, To comes from the rule.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Reply-To (optional)</Label>
                  <Input
                    value={replyTo}
                    onChange={(e) => setReplyTo(e.target.value)}
                    placeholder="reply@example.com"
                    className="h-8 text-sm"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Cc (optional)</Label>
                  <Input
                    value={cc}
                    onChange={(e) => setCc(e.target.value)}
                    placeholder="cc@example.com"
                    className="h-8 text-sm"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Bcc (optional)</Label>
                  <Input
                    value={bcc}
                    onChange={(e) => setBcc(e.target.value)}
                    placeholder="bcc@example.com"
                    className="h-8 text-sm"
                  />
                </div>
              </section>

              {/* Variable definitions */}
              <section className="space-y-3">
                <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                  <Variable className="h-3.5 w-3.5" />
                  Variable definitions
                </h4>
                <p className="text-[10px] text-muted-foreground">
                  Use <code className="bg-muted px-1 rounded">{'{{name}}'}</code> in subject and body. Add a description for each variable.
                </p>
                <ul className="space-y-2">
                  {variableItems.map((item) => (
                    <li key={item.name} className="flex items-center gap-2 rounded border p-2 bg-background">
                      <div className="flex-1 min-w-0">
                        <span className="font-mono text-xs font-medium">{'{{' + item.name + '}}'}</span>
                        <Input
                          placeholder="Description (optional)"
                          value={item.description}
                          onChange={(e) => updateVariableDesc(item.name, e.target.value)}
                          className="mt-1 h-7 text-xs"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 shrink-0"
                        onClick={() => removeVariable(item.name)}
                      >
                        <X className="h-3 w-3" />
                      </Button>
                    </li>
                  ))}
                </ul>
                {suggestedVars.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-[10px] text-muted-foreground">Used in subject/body:</span>
                    <div className="flex flex-wrap gap-1">
                      {suggestedVars.map((name) => (
                        <Badge
                          key={name}
                          variant={variableItems.some((i) => i.name === name) ? 'secondary' : 'outline'}
                          className="cursor-pointer text-xs"
                          onClick={() => addVariable(name)}
                        >
                          {variableItems.some((i) => i.name === name) ? name : `+ ${name}`}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* Preview & Test */}
              <section className="space-y-3">
                <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Preview & test
                </h4>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={handlePreview}
                  disabled={!editing}
                >
                  <Eye className="h-4 w-4 mr-2" />
                  Preview
                </Button>
                {previewData && (
                  <div className="rounded border p-2 text-xs space-y-1 bg-background">
                    <p className="font-medium truncate">{previewData.subject}</p>
                    <div
                      className="text-muted-foreground line-clamp-3"
                      dangerouslySetInnerHTML={{ __html: previewData.body_html.substring(0, 150) + '...' }}
                    />
                  </div>
                )}
                <div className="space-y-2">
                  <Label className="text-xs">Send test to</Label>
                  <Input
                    value={testTo}
                    onChange={(e) => setTestTo(e.target.value)}
                    placeholder="email@example.com"
                    className="h-8 text-sm"
                  />
                  <Button
                    variant="default"
                    size="sm"
                    className="w-full"
                    onClick={handleTestSend}
                    disabled={saving || !testTo.trim() || !editing}
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Send className="h-4 w-4 mr-2" />}
                    Send test
                  </Button>
                </div>
              </section>
            </div>
          </aside>
        )}
      </div>
    </div>
  )
}
