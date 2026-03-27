'use client'

import { useState, useEffect, useCallback } from 'react'
import { brandsApi } from '@/lib/api/brands'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Check, Plus, Loader2, Upload } from 'lucide-react'
import type { BrandPack, DesignTokens, ComponentPresets, BrandConfig } from '@/lib/api/types'

interface Props {
  brandId: string
  canWrite: boolean
  tab: 'tokens' | 'presets' | 'config'
}

export function BrandPackEditor({ brandId, canWrite, tab }: Props) {
  const [packs, setPacks] = useState<BrandPack[]>([])
  const [activePack, setActivePack] = useState<BrandPack | null>(null)
  const [draftPack, setDraftPack] = useState<BrandPack | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [tokens, setTokens] = useState<DesignTokens | null>(null)
  const [presets, setPresets] = useState<ComponentPresets | null>(null)
  const [config, setConfig] = useState<BrandConfig | null>(null)

  const loadPacks = useCallback(async () => {
    try {
      setLoading(true)
      const res = await brandsApi.listPacks(brandId)
      setPacks(res.packs)
      const published = res.packs.find((p) => p.status === 'published')
      const draft = res.packs.find((p) => p.status === 'draft')
      setActivePack(published || null)
      setDraftPack(draft || null)
      const current = draft || published
      if (current) {
        try { setTokens(JSON.parse(current.tokens_json)) } catch { setTokens(null) }
        try { setPresets(current.component_presets_json ? JSON.parse(current.component_presets_json) : null) } catch { setPresets(null) }
        try { setConfig(current.config_json ? JSON.parse(current.config_json) : null) } catch { setConfig(null) }
      }
    } catch (err) {
      console.error('Failed to load packs:', err)
    } finally {
      setLoading(false)
    }
  }, [brandId])

  useEffect(() => { loadPacks() }, [loadPacks])

  const handleCreateDraft = async () => {
    try {
      setSaving(true)
      await brandsApi.createPack(brandId, {
        tokens_json: activePack?.tokens_json || JSON.stringify({ colors: {}, typography: {}, spacing: {}, radii: {}, borders: {} }),
        component_presets_json: activePack?.component_presets_json,
        config_json: activePack?.config_json,
        clone_from_latest: true,
      })
      await loadPacks()
    } catch (err) {
      console.error('Failed to create draft:', err)
    } finally {
      setSaving(false)
    }
  }

  const handleSaveDraft = async () => {
    if (!draftPack) return
    try {
      setSaving(true)
      await brandsApi.updatePack(draftPack.brand_pack_id, {
        tokens_json: JSON.stringify(tokens),
        component_presets_json: presets ? JSON.stringify(presets) : undefined,
        config_json: config ? JSON.stringify(config) : undefined,
      })
      await loadPacks()
    } catch (err) {
      console.error('Failed to save draft:', err)
    } finally {
      setSaving(false)
    }
  }

  const handlePublish = async () => {
    if (!draftPack) return
    try {
      setPublishing(true)
      await brandsApi.publishPack(draftPack.brand_pack_id)
      await loadPacks()
    } catch (err) {
      console.error('Failed to publish:', err)
    } finally {
      setPublishing(false)
    }
  }

  if (loading) return <Skeleton className="h-96" />

  const editingPack = draftPack || activePack

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {activePack && <Badge variant="default">Published v{activePack.version}</Badge>}
          {draftPack && <Badge variant="outline">Draft v{draftPack.version}</Badge>}
          {!editingPack && <span className="text-muted-foreground">No brand pack yet</span>}
        </div>
        {canWrite && (
          <div className="flex items-center gap-2">
            {!draftPack && (
              <Button size="sm" variant="outline" onClick={handleCreateDraft} disabled={saving}>
                <Plus className="h-4 w-4 mr-1" /> New Draft
              </Button>
            )}
            {draftPack && (
              <>
                <Button size="sm" variant="outline" onClick={handleSaveDraft} disabled={saving}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null} Save Draft
                </Button>
                <Button size="sm" onClick={handlePublish} disabled={publishing}>
                  {publishing ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Upload className="h-4 w-4 mr-1" />} Publish
                </Button>
              </>
            )}
          </div>
        )}
      </div>
      {!editingPack ? (
        <Card><CardContent className="py-12 text-center text-muted-foreground">Create a brand pack to define design tokens, component presets, and brand config.</CardContent></Card>
      ) : tab === 'tokens' ? (
        <TokensEditor tokens={tokens} onChange={setTokens} readOnly={!canWrite || !draftPack} />
      ) : tab === 'presets' ? (
        <PresetsEditor presets={presets} onChange={setPresets} readOnly={!canWrite || !draftPack} />
      ) : (
        <ConfigEditor config={config} onChange={setConfig} readOnly={!canWrite || !draftPack} />
      )}
    </div>
  )
}

function TokensEditor({ tokens, onChange, readOnly }: { tokens: DesignTokens | null; onChange: (t: DesignTokens) => void; readOnly: boolean }) {
  if (!tokens) return <Card><CardContent className="py-8 text-center text-muted-foreground">No tokens defined</CardContent></Card>
  const updateColor = (key: string, value: string) => {
    onChange({ ...tokens, colors: { ...tokens.colors, [key]: value } })
  }
  const updateTypography = (key: string, field: string, value: string) => {
    onChange({ ...tokens, typography: { ...tokens.typography, [key]: { ...tokens.typography[key], [field]: value } } })
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-base">Colors</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
            {Object.entries(tokens.colors || {}).map(([key, value]) => (
              <div key={key} className="space-y-1">
                <Label className="text-xs capitalize">{key.replace(/([A-Z])/g, ' $1')}</Label>
                <div className="flex items-center gap-2">
                  <input type="color" value={value} onChange={(e) => updateColor(key, e.target.value)} disabled={readOnly} className="h-8 w-8 rounded border cursor-pointer" />
                  <Input value={value} onChange={(e) => updateColor(key, e.target.value)} disabled={readOnly} className="h-8 text-xs font-mono" />
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Typography</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Object.entries(tokens.typography || {}).map(([key, value]) => (
              <div key={key} className="space-y-2">
                <Label className="capitalize">{key}</Label>
                <Input value={value.fontFamily} onChange={(e) => updateTypography(key, 'fontFamily', e.target.value)} disabled={readOnly} placeholder="Font family" className="text-sm" />
                <Input value={value.fontWeight} onChange={(e) => updateTypography(key, 'fontWeight', e.target.value)} disabled={readOnly} placeholder="Font weight" className="text-sm" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Spacing</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
            {Object.entries(tokens.spacing || {}).map(([key, value]) => (
              <div key={key} className="space-y-1">
                <Label className="text-xs">{key}</Label>
                <Input value={value} onChange={(e) => onChange({ ...tokens, spacing: { ...tokens.spacing, [key]: e.target.value } })} disabled={readOnly} className="h-8 text-xs" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function PresetsEditor({ presets, onChange, readOnly }: { presets: ComponentPresets | null; onChange: (p: ComponentPresets) => void; readOnly: boolean }) {
  if (!presets) return <Card><CardContent className="py-8 text-center text-muted-foreground">No component presets defined</CardContent></Card>

  return (
    <div className="space-y-4">
      {Object.entries(presets).map(([blockType, variants]) => (
        <Card key={blockType}>
          <CardHeader><CardTitle className="text-base capitalize">{blockType}</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Object.entries(variants).map(([variantName, styles]) => (
                <div key={variantName} className="border rounded-lg p-3 space-y-2">
                  <Label className="font-medium capitalize">{variantName}</Label>
                  {Object.entries(styles).map(([prop, val]) => (
                    <div key={prop} className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground w-32 truncate">{prop}</span>
                      <Input value={val} onChange={(e) => {
                        const updated = { ...presets, [blockType]: { ...variants, [variantName]: { ...styles, [prop]: e.target.value } } }
                        onChange(updated)
                      }} disabled={readOnly} className="h-7 text-xs font-mono" />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

function ConfigEditor({ config, onChange, readOnly }: { config: BrandConfig | null; onChange: (c: BrandConfig) => void; readOnly: boolean }) {
  if (!config) return <Card><CardContent className="py-8 text-center text-muted-foreground">No config defined</CardContent></Card>
  const updateSender = (field: string, value: string) => {
    onChange({ ...config, sender: { ...config.sender, [field]: value } })
  }
  const updateLegal = (field: string, value: string) => {
    onChange({ ...config, legal: { ...config.legal, [field]: value } })
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle className="text-base">Sender Defaults</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label className="text-xs">Default From Address</Label>
            <Input value={config.sender?.defaultFromAddress || ''} onChange={(e) => updateSender('defaultFromAddress', e.target.value)} disabled={readOnly} />
          </div>
          <div>
            <Label className="text-xs">Default From Name</Label>
            <Input value={config.sender?.defaultFromName || ''} onChange={(e) => updateSender('defaultFromName', e.target.value)} disabled={readOnly} />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Legal / Footer</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label className="text-xs">Company Name</Label>
            <Input value={config.legal?.companyName || ''} onChange={(e) => updateLegal('companyName', e.target.value)} disabled={readOnly} />
          </div>
          <div>
            <Label className="text-xs">Address</Label>
            <Input value={config.legal?.address || ''} onChange={(e) => updateLegal('address', e.target.value)} disabled={readOnly} />
          </div>
          <div>
            <Label className="text-xs">Privacy URL</Label>
            <Input value={config.legal?.privacyUrl || ''} onChange={(e) => updateLegal('privacyUrl', e.target.value)} disabled={readOnly} />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Social Links</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {Object.entries(config.social || {}).map(([platform, url]) => (
            <div key={platform}>
              <Label className="text-xs capitalize">{platform}</Label>
              <Input value={url || ''} onChange={(e) => onChange({ ...config, social: { ...config.social, [platform]: e.target.value } })} disabled={readOnly} />
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
