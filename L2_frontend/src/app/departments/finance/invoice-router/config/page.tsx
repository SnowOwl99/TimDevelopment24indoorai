'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  apiClient,
  type EntityRoutingConfigItem,
  type SupplierPatternConfigItem,
} from '@/lib/api/client'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
import { Switch } from '@/components/ui/switch'
import { Loader2, Plus, Pencil, Trash2, Inbox, Send, RefreshCw } from 'lucide-react'

function parseAliases(patterns: string | null | undefined): string {
  if (!patterns) return ''
  try {
    const parsed = JSON.parse(patterns)
    if (Array.isArray(parsed)) return parsed.join(', ')
  } catch { /* malformed JSON -- fall back to empty */ }
  return ''
}

function serializeAliases(raw: string): string | undefined {
  if (!raw.trim()) return undefined
  const seen = new Set<string>()
  const deduped = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((s) => {
      const key = s.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  return deduped.length ? JSON.stringify(deduped) : undefined
}

export default function InvoiceRouterConfigPage() {
  const { t } = useTranslation()
  const [entities, setEntities] = useState<EntityRoutingConfigItem[]>([])
  const [patterns, setPatterns] = useState<SupplierPatternConfigItem[]>([])
  const [loading, setLoading] = useState(true)

  const [forwardEnabled, setForwardEnabled] = useState(false)
  const [forwardToggling, setForwardToggling] = useState(false)

  const [entityDialog, setEntityDialog] = useState<{ mode: 'create' | 'edit'; item?: EntityRoutingConfigItem } | null>(null)
  const [entityForm, setEntityForm] = useState({ entity_name: '', destination_email: '', country: '', aliases: '', vat_number: '', coc_number: '', address: '', is_active: true })
  const [entitySaving, setEntitySaving] = useState(false)

  const [patternDialog, setPatternDialog] = useState<{ mode: 'create' | 'edit'; item?: SupplierPatternConfigItem } | null>(null)
  const [patternForm, setPatternForm] = useState({ supplier_pattern: '', match_type: 'contains', override_entity_name: '', is_active: true })
  const [patternSaving, setPatternSaving] = useState(false)

  const [reprocessConfirmOpen, setReprocessConfirmOpen] = useState(false)
  const [reprocessing, setReprocessing] = useState(false)
  const [reprocessResult, setReprocessResult] = useState<{ ok: boolean; message: string } | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [e, p, settings] = await Promise.all([
        apiClient.invoiceRouter.listEntityConfigs(),
        apiClient.invoiceRouter.listSupplierPatterns(),
        apiClient.invoiceRouter.listSettings(),
      ])
      setEntities(e)
      setPatterns(p)
      const fwd = settings.find((s) => s.setting_key === 'forward_enabled')
      setForwardEnabled(fwd?.setting_value === 'true')
    } catch (err) {
      console.error('Failed to load invoice config:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadData() }, [loadData])

  async function toggleForwardEnabled(checked: boolean) {
    setForwardEnabled(checked)
    setForwardToggling(true)
    try {
      await apiClient.invoiceRouter.upsertSetting('forward_enabled', String(checked))
    } catch (err) {
      console.error('Failed to toggle forwarding:', err)
      setForwardEnabled(!checked)
    } finally {
      setForwardToggling(false)
    }
  }

  function openEntityCreate() {
    setEntityForm({ entity_name: '', destination_email: '', country: '', aliases: '', vat_number: '', coc_number: '', address: '', is_active: true })
    setEntityDialog({ mode: 'create' })
  }

  function openEntityEdit(item: EntityRoutingConfigItem) {
    setEntityForm({
      entity_name: item.entity_name,
      destination_email: item.destination_email,
      country: item.country ?? '',
      aliases: parseAliases(item.patterns),
      vat_number: item.vat_number ?? '',
      coc_number: item.coc_number ?? '',
      address: item.address ?? '',
      is_active: item.is_active,
    })
    setEntityDialog({ mode: 'edit', item })
  }

  async function toggleEntityActive(id: string, checked: boolean) {
    setEntities((prev) => prev.map((e) => e.entity_config_id === id ? { ...e, is_active: checked } : e))
    try {
      await apiClient.invoiceRouter.updateEntityConfig(id, { is_active: checked })
    } catch (err) {
      console.error('Failed to toggle entity active:', err)
      setEntities((prev) => prev.map((e) => e.entity_config_id === id ? { ...e, is_active: !checked } : e))
    }
  }

  async function saveEntity() {
    setEntitySaving(true)
    try {
      const payload = {
        entity_name: entityForm.entity_name,
        destination_email: entityForm.destination_email,
        country: entityForm.country || undefined,
        patterns: serializeAliases(entityForm.aliases),
        vat_number: entityForm.vat_number.trim() || undefined,
        coc_number: entityForm.coc_number.trim() || undefined,
        address: entityForm.address.trim() || undefined,
        is_active: entityForm.is_active,
      }
      if (entityDialog?.mode === 'create') {
        await apiClient.invoiceRouter.createEntityConfig(payload)
        const fresh = await apiClient.invoiceRouter.listEntityConfigs()
        setEntities(fresh)
      } else if (entityDialog?.item) {
        const id = entityDialog.item.entity_config_id
        await apiClient.invoiceRouter.updateEntityConfig(id, payload)
        setEntities((prev) => prev.map((e) =>
          e.entity_config_id === id
            ? {
                ...e,
                ...payload,
                country: payload.country ?? null,
                patterns: payload.patterns ?? null,
                vat_number: payload.vat_number ?? null,
                coc_number: payload.coc_number ?? null,
                address: payload.address ?? null,
              }
            : e
        ))
      }
      setEntityDialog(null)
    } catch (err) {
      console.error('Failed to save entity config:', err)
    } finally {
      setEntitySaving(false)
    }
  }

  async function deleteEntity(id: string) {
    const prev = entities
    setEntities((list) => list.filter((e) => e.entity_config_id !== id))
    try {
      await apiClient.invoiceRouter.deleteEntityConfig(id)
    } catch (err) {
      console.error('Failed to delete entity config:', err)
      setEntities(prev)
    }
  }

  function openPatternCreate() {
    setPatternForm({ supplier_pattern: '', match_type: 'contains', override_entity_name: '', is_active: true })
    setPatternDialog({ mode: 'create' })
  }

  function openPatternEdit(item: SupplierPatternConfigItem) {
    setPatternForm({ supplier_pattern: item.supplier_pattern, match_type: item.match_type, override_entity_name: item.override_entity_name, is_active: item.is_active })
    setPatternDialog({ mode: 'edit', item })
  }

  async function togglePatternActive(id: string, checked: boolean) {
    setPatterns((prev) => prev.map((p) => p.pattern_id === id ? { ...p, is_active: checked } : p))
    try {
      await apiClient.invoiceRouter.updateSupplierPattern(id, { is_active: checked })
    } catch (err) {
      console.error('Failed to toggle pattern active:', err)
      setPatterns((prev) => prev.map((p) => p.pattern_id === id ? { ...p, is_active: !checked } : p))
    }
  }

  async function savePattern() {
    setPatternSaving(true)
    try {
      if (patternDialog?.mode === 'create') {
        await apiClient.invoiceRouter.createSupplierPattern({
          supplier_pattern: patternForm.supplier_pattern,
          match_type: patternForm.match_type,
          override_entity_name: patternForm.override_entity_name,
          is_active: patternForm.is_active,
        })
        const fresh = await apiClient.invoiceRouter.listSupplierPatterns()
        setPatterns(fresh)
      } else if (patternDialog?.item) {
        const id = patternDialog.item.pattern_id
        const updates = {
          supplier_pattern: patternForm.supplier_pattern,
          match_type: patternForm.match_type,
          override_entity_name: patternForm.override_entity_name,
          is_active: patternForm.is_active,
        }
        await apiClient.invoiceRouter.updateSupplierPattern(id, updates)
        setPatterns((prev) => prev.map((p) =>
          p.pattern_id === id ? { ...p, ...updates } : p
        ))
      }
      setPatternDialog(null)
    } catch (err) {
      console.error('Failed to save supplier pattern:', err)
    } finally {
      setPatternSaving(false)
    }
  }

  async function deletePattern(id: string) {
    const prev = patterns
    setPatterns((list) => list.filter((p) => p.pattern_id !== id))
    try {
      await apiClient.invoiceRouter.deleteSupplierPattern(id)
    } catch (err) {
      console.error('Failed to delete supplier pattern:', err)
      setPatterns(prev)
    }
  }

  async function handleReprocess() {
    setReprocessing(true)
    setReprocessResult(null)
    try {
      const res = await apiClient.invoiceRouter.triggerReprocess()
      setReprocessResult({ ok: true, message: res.message || 'Reprocess job queued successfully.' })
    } catch (err) {
      console.error('Failed to trigger reprocess:', err)
      setReprocessResult({ ok: false, message: 'Failed to enqueue reprocess job.' })
    } finally {
      setReprocessing(false)
      setReprocessConfirmOpen(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Forwarding Settings */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
                <Send className="h-4 w-4 text-primary" />
              </div>
              <div>
                <CardTitle>{t('invoiceRouter.config.forwarding.title', 'Email Forwarding')}</CardTitle>
                <CardDescription>{t('invoiceRouter.config.forwarding.subtitle', 'Control automatic forwarding of classified invoices to their destination.')}</CardDescription>
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between rounded-lg border p-4">
            <div className="space-y-1">
              <Label className="text-sm font-medium">{t('invoiceRouter.config.forwarding.enableLabel', 'Auto-forward invoices')}</Label>
              <p className="text-xs text-muted-foreground max-w-md">
                {t('invoiceRouter.config.forwarding.enableDescription', 'When enabled, invoices classified with high confidence are automatically forwarded to the matched entity\'s email address. Each attachment is forwarded separately with a summary card.')}
              </p>
            </div>
            <Switch
              checked={forwardEnabled}
              onCheckedChange={toggleForwardEnabled}
              disabled={forwardToggling}
            />
          </div>
          {forwardEnabled && (
            <p className="mt-3 text-xs text-accent font-medium">
              {t('invoiceRouter.config.forwarding.activeNotice', 'Forwarding is active. Resolved invoices will be forwarded on the next pipeline run.')}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Reprocess Open Tickets */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
                <RefreshCw className="h-4 w-4 text-primary" />
              </div>
              <div>
                <CardTitle>{t('invoiceRouter.config.reprocess.title', 'Reprocess Open Tickets')}</CardTitle>
                <CardDescription>{t('invoiceRouter.config.reprocess.subtitle', 'Re-classify non-forwarded attachments on all open tickets with the latest routing config.')}</CardDescription>
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between rounded-lg border p-4">
            <div className="space-y-1">
              <p className="text-sm font-medium">{t('invoiceRouter.config.reprocess.description', 'Trigger a full reprocess')}</p>
              <p className="text-xs text-muted-foreground max-w-md">
                {t('invoiceRouter.config.reprocess.detail', 'Applies retroactive inline-image detection and resets non-forwarded attachments so they are re-classified and re-resolved. Already-forwarded attachments are never touched.')}
              </p>
            </div>
            <Button
              variant="outline"
              onClick={() => { setReprocessResult(null); setReprocessConfirmOpen(true) }}
              disabled={reprocessing}
            >
              {reprocessing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              <RefreshCw className="mr-2 h-4 w-4" />
              {t('invoiceRouter.config.reprocess.button', 'Reprocess')}
            </Button>
          </div>
          {reprocessResult && (
            <p className={`mt-3 text-xs font-medium ${reprocessResult.ok ? 'text-accent' : 'text-destructive'}`}>
              {reprocessResult.message}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Entity Routing Config */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>{t('invoiceRouter.config.entities.title', 'Entity Routing')}</CardTitle>
              <CardDescription>{t('invoiceRouter.config.entities.subtitle', 'Map entity names to destination email addresses.')}</CardDescription>
            </div>
            <Button size="sm" onClick={openEntityCreate}>
              <Plus className="h-4 w-4 mr-1" />
              {t('invoiceRouter.config.entities.add', 'Add Entity')}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {!entities.length ? (
            <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
              <Inbox className="h-10 w-10 mb-2" />
              <p>{t('invoiceRouter.config.entities.empty', 'No entity routing rules configured.')}</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('invoiceRouter.config.entities.columns.entityName', 'Entity Name')}</TableHead>
                  <TableHead>{t('invoiceRouter.config.entities.columns.email', 'Destination Email')}</TableHead>
                  <TableHead>{t('invoiceRouter.config.entities.columns.country', 'Country')}</TableHead>
                  <TableHead>{t('invoiceRouter.config.entities.columns.active', 'Active')}</TableHead>
                  <TableHead>{t('invoiceRouter.config.entities.columns.actions', 'Actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entities.map((e) => (
                  <TableRow key={e.entity_config_id} className={e.is_active ? '' : 'opacity-50'}>
                    <TableCell className="font-medium">{e.entity_name}</TableCell>
                    <TableCell className="text-sm">{e.destination_email}</TableCell>
                    <TableCell>{e.country ?? '—'}</TableCell>
                    <TableCell>
                      <Switch
                        checked={e.is_active}
                        onCheckedChange={(checked) => toggleEntityActive(e.entity_config_id, checked)}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button size="icon" variant="ghost" onClick={() => openEntityEdit(e)} title={t('invoiceRouter.config.edit', 'Edit')}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button size="icon" variant="ghost" onClick={() => deleteEntity(e.entity_config_id)} title={t('invoiceRouter.config.delete', 'Delete')}>
                          <Trash2 className="h-4 w-4 text-destructive" />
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

      {/* Supplier Pattern Config */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>{t('invoiceRouter.config.patterns.title', 'Supplier Patterns')}</CardTitle>
              <CardDescription>{t('invoiceRouter.config.patterns.subtitle', 'Override entity routing based on supplier name patterns.')}</CardDescription>
            </div>
            <Button size="sm" onClick={openPatternCreate}>
              <Plus className="h-4 w-4 mr-1" />
              {t('invoiceRouter.config.patterns.add', 'Add Pattern')}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {!patterns.length ? (
            <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
              <Inbox className="h-10 w-10 mb-2" />
              <p>{t('invoiceRouter.config.patterns.empty', 'No supplier patterns configured.')}</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('invoiceRouter.config.patterns.columns.pattern', 'Supplier Pattern')}</TableHead>
                  <TableHead>{t('invoiceRouter.config.patterns.columns.matchType', 'Match Type')}</TableHead>
                  <TableHead>{t('invoiceRouter.config.patterns.columns.overrideEntity', 'Override Entity')}</TableHead>
                  <TableHead>{t('invoiceRouter.config.patterns.columns.active', 'Active')}</TableHead>
                  <TableHead>{t('invoiceRouter.config.patterns.columns.actions', 'Actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {patterns.map((p) => (
                  <TableRow key={p.pattern_id} className={p.is_active ? '' : 'opacity-50'}>
                    <TableCell className="font-mono text-sm">{p.supplier_pattern}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{p.match_type}</Badge>
                    </TableCell>
                    <TableCell>{p.override_entity_name}</TableCell>
                    <TableCell>
                      <Switch
                        checked={p.is_active}
                        onCheckedChange={(checked) => togglePatternActive(p.pattern_id, checked)}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button size="icon" variant="ghost" onClick={() => openPatternEdit(p)} title={t('invoiceRouter.config.edit', 'Edit')}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button size="icon" variant="ghost" onClick={() => deletePattern(p.pattern_id)} title={t('invoiceRouter.config.delete', 'Delete')}>
                          <Trash2 className="h-4 w-4 text-destructive" />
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

      {/* Entity Dialog */}
      <Dialog open={!!entityDialog} onOpenChange={(open) => { if (!open) setEntityDialog(null) }}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {entityDialog?.mode === 'create'
                ? t('invoiceRouter.config.entities.add', 'Add Entity')
                : t('invoiceRouter.config.entities.editTitle', 'Edit Entity')}
            </DialogTitle>
            <DialogDescription>
              {entityDialog?.mode === 'create'
                ? t('invoiceRouter.config.entities.addDescription', 'Add a new entity to the invoice routing configuration.')
                : t('invoiceRouter.config.entities.editDescription', 'Update the routing settings for this entity.')}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-5 py-2">
            <div className="grid gap-2">
              <Label htmlFor="entity-name">{t('invoiceRouter.config.entities.columns.entityName', 'Entity Name')}</Label>
              <Input id="entity-name" value={entityForm.entity_name} onChange={(e) => setEntityForm((f) => ({ ...f, entity_name: e.target.value }))} placeholder="e.g. 24 Play Amsterdam B.V." />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="entity-email">{t('invoiceRouter.config.entities.columns.email', 'Destination Email')}</Label>
                <Input id="entity-email" type="email" value={entityForm.destination_email} onChange={(e) => setEntityForm((f) => ({ ...f, destination_email: e.target.value }))} placeholder="invoices.xyz@24indoor.com" />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="entity-country">{t('invoiceRouter.config.entities.columns.country', 'Country')}</Label>
                <Input id="entity-country" value={entityForm.country} onChange={(e) => setEntityForm((f) => ({ ...f, country: e.target.value }))} placeholder="e.g. NL" />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="entity-aliases">{t('invoiceRouter.config.entities.columns.aliases', 'Aliases')}</Label>
              <Input id="entity-aliases" value={entityForm.aliases} onChange={(e) => setEntityForm((f) => ({ ...f, aliases: e.target.value }))} placeholder="e.g. 24Jump, Jump Warmond" />
              <p className="text-xs text-muted-foreground">{t('invoiceRouter.config.entities.aliasesHint', 'Comma-separated alternative names used for entity matching.')}</p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="entity-vat">{t('invoiceRouter.config.entities.columns.vatNumber', 'VAT Number')}</Label>
                <Input id="entity-vat" value={entityForm.vat_number} onChange={(e) => setEntityForm((f) => ({ ...f, vat_number: e.target.value }))} placeholder="e.g. NL862012345B01" />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="entity-coc">{t('invoiceRouter.config.entities.columns.cocNumber', 'CoC / KvK Number')}</Label>
                <Input id="entity-coc" value={entityForm.coc_number} onChange={(e) => setEntityForm((f) => ({ ...f, coc_number: e.target.value }))} placeholder="e.g. 12345678" />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="entity-address">{t('invoiceRouter.config.entities.columns.address', 'Address')}</Label>
              <Input id="entity-address" value={entityForm.address} onChange={(e) => setEntityForm((f) => ({ ...f, address: e.target.value }))} placeholder="e.g. Warmonderweg 1, 2361 AB Warmond" />
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div className="space-y-0.5">
                <Label>{t('invoiceRouter.config.entities.columns.active', 'Active')}</Label>
                <p className="text-xs text-muted-foreground">
                  {t('invoiceRouter.config.entities.activeDescription', 'Inactive entities are excluded from automatic routing.')}
                </p>
              </div>
              <Switch checked={entityForm.is_active} onCheckedChange={(checked) => setEntityForm((f) => ({ ...f, is_active: checked }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEntityDialog(null)} disabled={entitySaving}>
              {t('invoiceRouter.config.cancel', 'Cancel')}
            </Button>
            <Button onClick={saveEntity} disabled={entitySaving || !entityForm.entity_name}>
              {entitySaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('invoiceRouter.config.save', 'Save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reprocess Confirm Dialog */}
      <Dialog open={reprocessConfirmOpen} onOpenChange={setReprocessConfirmOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('invoiceRouter.config.reprocess.confirmTitle', 'Reprocess Open Tickets?')}</DialogTitle>
            <DialogDescription>
              {t('invoiceRouter.config.reprocess.confirmDescription', 'This will re-classify all non-forwarded attachments on open tickets using the latest entity routing configuration. Already-forwarded attachments will not be affected. This may use AI tokens.')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReprocessConfirmOpen(false)} disabled={reprocessing}>
              {t('invoiceRouter.config.cancel', 'Cancel')}
            </Button>
            <Button onClick={handleReprocess} disabled={reprocessing}>
              {reprocessing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('invoiceRouter.config.reprocess.confirm', 'Confirm Reprocess')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Pattern Dialog */}
      <Dialog open={!!patternDialog} onOpenChange={(open) => { if (!open) setPatternDialog(null) }}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {patternDialog?.mode === 'create'
                ? t('invoiceRouter.config.patterns.add', 'Add Pattern')
                : t('invoiceRouter.config.patterns.editTitle', 'Edit Supplier Pattern')}
            </DialogTitle>
            <DialogDescription>
              {patternDialog?.mode === 'create'
                ? t('invoiceRouter.config.patterns.addDescription', 'Override entity routing when a supplier name matches this pattern.')
                : t('invoiceRouter.config.patterns.editDescription', 'Update the supplier pattern matching rule.')}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-5 py-2">
            <div className="grid gap-2">
              <Label htmlFor="pattern-supplier">{t('invoiceRouter.config.patterns.columns.pattern', 'Supplier Pattern')}</Label>
              <Input id="pattern-supplier" value={patternForm.supplier_pattern} onChange={(e) => setPatternForm((f) => ({ ...f, supplier_pattern: e.target.value }))} placeholder="e.g. Schoonmaak BV" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="pattern-match-type">{t('invoiceRouter.config.patterns.columns.matchType', 'Match Type')}</Label>
                <Select value={patternForm.match_type} onValueChange={(v) => setPatternForm((f) => ({ ...f, match_type: v }))}>
                  <SelectTrigger id="pattern-match-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="contains">Contains</SelectItem>
                    <SelectItem value="exact">Exact</SelectItem>
                    <SelectItem value="starts_with">Starts With</SelectItem>
                    <SelectItem value="regex">Regex</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="pattern-override">{t('invoiceRouter.config.patterns.columns.overrideEntity', 'Override Entity')}</Label>
                <Input id="pattern-override" value={patternForm.override_entity_name} onChange={(e) => setPatternForm((f) => ({ ...f, override_entity_name: e.target.value }))} placeholder="e.g. 24 Indoor Support B.V." />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div className="space-y-0.5">
                <Label>{t('invoiceRouter.config.patterns.columns.active', 'Active')}</Label>
                <p className="text-xs text-muted-foreground">
                  {t('invoiceRouter.config.patterns.activeDescription', 'Inactive patterns are ignored during routing.')}
                </p>
              </div>
              <Switch checked={patternForm.is_active} onCheckedChange={(checked) => setPatternForm((f) => ({ ...f, is_active: checked }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPatternDialog(null)} disabled={patternSaving}>
              {t('invoiceRouter.config.cancel', 'Cancel')}
            </Button>
            <Button onClick={savePattern} disabled={patternSaving || !patternForm.supplier_pattern || !patternForm.override_entity_name}>
              {patternSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('invoiceRouter.config.save', 'Save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
