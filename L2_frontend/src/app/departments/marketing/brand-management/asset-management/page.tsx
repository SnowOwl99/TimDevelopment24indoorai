'use client'

/**
 * Marketing > Brand Management > Brand asset management
 *
 * Visual-first brand asset hub for marketing teams.
 * Left sidebar with asset categories (always visible), main workspace
 * with grid, slide-over detail panel, drag-and-drop upload, and
 * editable colour palette / typography from the active brand pack.
 *
 * Asset types: logo, image_bank, font, graphic_element, colour_palette,
 *   video, social_media, event (with custom event title).
 *
 * Gated by marketing.brands.read.
 */

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { brandsApi } from '@/lib/api/brands'
import { usePermissions } from '@/hooks/usePermissions'
import Link from 'next/link'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  ArrowLeft, Upload, Search, Image, FileType, Video, Star,
  Loader2, Trash2, Download, X, Copy, Check, Palette,
  Type, Shapes, Camera, Film, Package, FolderOpen,
  Info, Eye, Calendar, User, Plus, Save, Sparkles,
  Instagram, PartyPopper, Pencil, Rocket, History, Archive,
} from 'lucide-react'
import type { Brand, BrandAsset, BrandPack, DesignTokens } from '@/lib/api/types'

// ── Constants ────────────────────────────────────────────────────────

const ASSET_CATEGORIES = [
  { key: 'all',              label: 'All assets',         icon: FolderOpen },
  { key: 'logo',             label: 'Logos',              icon: Star },
  { key: 'image_bank',       label: 'Image bank',         icon: Camera },
  { key: 'font',             label: 'Fonts',              icon: Type },
  { key: 'graphic_element',  label: 'Graphical elements', icon: Shapes },
  { key: 'colour_palette',    label: 'Colour palette',     icon: Palette },
  { key: 'video',            label: 'Videos',             icon: Film },
  { key: 'social_media',     label: 'Social media',       icon: Instagram },
  { key: 'event',            label: 'Special events',     icon: PartyPopper },
] as const

type CategoryKey = typeof ASSET_CATEGORIES[number]['key']

const UPLOAD_ASSET_TYPES = [
  { value: 'logo',             label: 'Logo' },
  { value: 'image_bank',       label: 'Image bank' },
  { value: 'font',             label: 'Font' },
  { value: 'graphic_element',  label: 'Graphical element' },
  { value: 'colour_palette',    label: 'Colour palette' },
  { value: 'video',            label: 'Video' },
  { value: 'social_media',     label: 'Social media example' },
  { value: 'event',            label: 'Special event' },
] as const

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function getAssetIcon(type: string, size = 'h-8 w-8') {
  const cls = `${size} text-muted-foreground/60`
  switch (type) {
    case 'video':            return <Film className={cls} />
    case 'font':             return <Type className={cls} />
    case 'logo':             return <Star className={cls} />
    case 'graphic_element':  return <Shapes className={cls} />
    case 'colour_palette':   return <Palette className={cls} />
    case 'social_media':     return <Instagram className={cls} />
    case 'event':            return <PartyPopper className={cls} />
    case 'image_bank':       return <Camera className={cls} />
    default:                 return <Image className={cls} />
  }
}

const TYPE_LABEL: Record<string, string> = Object.fromEntries(
  UPLOAD_ASSET_TYPES.map(({ value, label }) => [value, label]),
)

// ── Colour swatch display ────────────────────────────────────────────

function ColourSwatch({ name, hex }: { name: string; hex: string }) {
  const [copied, setCopied] = useState<string | null>(null)
  const copyVal = (label: string, value: string) => {
    navigator.clipboard.writeText(value)
    setCopied(label)
    setTimeout(() => setCopied(null), 1500)
  }
  const r = parseInt(hex.slice(1, 3), 16) || 0
  const g = parseInt(hex.slice(3, 5), 16) || 0
  const b = parseInt(hex.slice(5, 7), 16) || 0
  const rgb = `${r}, ${g}, ${b}`
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255

  return (
    <div className="group rounded-xl overflow-hidden border shadow-sm hover:shadow-md transition-shadow">
      <div className={cn('h-24 flex items-end p-3', lum > 0.55 ? 'text-gray-900' : 'text-white')} style={{ backgroundColor: hex }}>
        <span className="text-sm font-semibold drop-shadow-sm">{name}</span>
      </div>
      <div className="p-3 space-y-1.5 bg-card">
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground font-mono">{hex.toUpperCase()}</span>
          <button onClick={() => copyVal('hex', hex)} className="text-muted-foreground hover:text-foreground transition-colors">
            {copied === 'hex' ? <Check className="h-3 w-3 text-green-500" /> : <Copy className="h-3 w-3" />}
          </button>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground font-mono">RGB {rgb}</span>
          <button onClick={() => copyVal('rgb', rgb)} className="text-muted-foreground hover:text-foreground transition-colors">
            {copied === 'rgb' ? <Check className="h-3 w-3 text-green-500" /> : <Copy className="h-3 w-3" />}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Editable colour palette ──────────────────────────────────────────

function ColourPaletteEditor({
  colors,
  onChange,
  onSave,
  saving,
  readOnly,
}: {
  colors: Record<string, string>
  onChange: (c: Record<string, string>) => void
  onSave: () => void
  saving: boolean
  readOnly: boolean
}) {
  const [newName, setNewName] = useState('')
  const [newHex, setNewHex] = useState('#3b82f6')

  const updateColour = (key: string, hex: string) => {
    onChange({ ...colors, [key]: hex })
  }
  const removeColour = (key: string) => {
    const next = { ...colors }
    delete next[key]
    onChange(next)
  }
  const addColour = () => {
    const name = newName.trim()
    if (!name || colors[name]) return
    onChange({ ...colors, [name]: newHex })
    setNewName('')
    setNewHex('#3b82f6')
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Palette className="h-5 w-5 text-muted-foreground" />
          <h2 className="text-lg font-semibold">Colour palette</h2>
        </div>
        {!readOnly && (
          <Button size="sm" variant="outline" onClick={onSave} disabled={saving}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Save className="h-3.5 w-3.5 mr-1.5" />}
            Save colours
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
        {Object.entries(colors).map(([name, hex]) => (
          <div key={name} className="group rounded-xl overflow-hidden border shadow-sm hover:shadow-md transition-shadow relative">
            <div className={cn('h-20 flex items-end p-2.5', (parseInt(hex.slice(1, 3), 16) * 0.299 + parseInt(hex.slice(3, 5), 16) * 0.587 + parseInt(hex.slice(5, 7), 16) * 0.114) / 255 > 0.55 ? 'text-gray-900' : 'text-white')} style={{ backgroundColor: hex }}>
              <span className="text-xs font-semibold drop-shadow-sm">{name}</span>
            </div>
            <div className="p-2.5 bg-card space-y-1">
              {readOnly ? (
                <span className="text-xs font-mono text-muted-foreground">{hex.toUpperCase()}</span>
              ) : (
                <div className="flex items-center gap-1.5">
                  <input type="color" value={hex} onChange={(e) => updateColour(name, e.target.value)} className="h-6 w-6 rounded border cursor-pointer shrink-0" />
                  <Input value={hex} onChange={(e) => updateColour(name, e.target.value)} className="h-6 text-[10px] font-mono px-1.5" />
                </div>
              )}
            </div>
            {!readOnly && (
              <button
                onClick={() => removeColour(name)}
                className="absolute top-1 right-1 h-5 w-5 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        ))}

        {/* Add new colour card */}
        {!readOnly && (
          <div className="rounded-xl border-2 border-dashed border-muted-foreground/25 hover:border-primary/40 transition-colors p-3 flex flex-col items-center justify-center gap-2">
            <div className="flex items-center gap-1.5 w-full">
              <input type="color" value={newHex} onChange={(e) => setNewHex(e.target.value)} className="h-6 w-6 rounded border cursor-pointer shrink-0" />
              <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Colour name" className="h-6 text-xs px-1.5" onKeyDown={(e) => e.key === 'Enter' && addColour()} />
            </div>
            <Button size="sm" variant="ghost" className="w-full h-7 text-xs" onClick={addColour} disabled={!newName.trim()}>
              <Plus className="h-3 w-3 mr-1" /> Add colour
            </Button>
          </div>
        )}
      </div>
    </section>
  )
}

// ── Editable typography ──────────────────────────────────────────────

function TypographyEditor({
  typography,
  onChange,
  onSave,
  saving,
  readOnly,
}: {
  typography: Record<string, { fontFamily: string; fontWeight: string }>
  onChange: (t: Record<string, { fontFamily: string; fontWeight: string }>) => void
  onSave: () => void
  saving: boolean
  readOnly: boolean
}) {
  const [newName, setNewName] = useState('')

  const update = (key: string, field: 'fontFamily' | 'fontWeight', value: string) => {
    onChange({ ...typography, [key]: { ...typography[key], [field]: value } })
  }
  const remove = (key: string) => {
    const next = { ...typography }
    delete next[key]
    onChange(next)
  }
  const add = () => {
    const name = newName.trim()
    if (!name || typography[name]) return
    onChange({ ...typography, [name]: { fontFamily: '', fontWeight: '400' } })
    setNewName('')
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Type className="h-5 w-5 text-muted-foreground" />
          <h2 className="text-lg font-semibold">Typography</h2>
        </div>
        {!readOnly && (
          <Button size="sm" variant="outline" onClick={onSave} disabled={saving}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Save className="h-3.5 w-3.5 mr-1.5" />}
            Save fonts
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Object.entries(typography).map(([name, val]) => (
          <Card key={name} className="relative group">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm capitalize">{name}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="text-3xl font-light truncate" style={{ fontFamily: val.fontFamily || 'inherit' }}>
                Aa Bb Cc 123
              </div>
              {readOnly ? (
                <div className="text-xs text-muted-foreground">
                  {val.fontFamily} &middot; Weight: {val.fontWeight}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-[10px]">Font family</Label>
                    <Input value={val.fontFamily} onChange={(e) => update(name, 'fontFamily', e.target.value)} className="h-7 text-xs" placeholder="e.g. Montserrat" />
                  </div>
                  <div>
                    <Label className="text-[10px]">Weight</Label>
                    <Input value={val.fontWeight} onChange={(e) => update(name, 'fontWeight', e.target.value)} className="h-7 text-xs" placeholder="e.g. 400, bold" />
                  </div>
                </div>
              )}
            </CardContent>
            {!readOnly && (
              <button
                onClick={() => remove(name)}
                className="absolute top-2 right-2 h-5 w-5 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </Card>
        ))}

        {/* Add new font card */}
        {!readOnly && (
          <Card className="border-2 border-dashed border-muted-foreground/25 hover:border-primary/40 transition-colors flex flex-col items-center justify-center p-4 gap-2">
            <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Font name (e.g. heading)" className="h-7 text-xs w-full" onKeyDown={(e) => e.key === 'Enter' && add()} />
            <Button size="sm" variant="ghost" className="w-full h-7 text-xs" onClick={add} disabled={!newName.trim()}>
              <Plus className="h-3 w-3 mr-1" /> Add font
            </Button>
          </Card>
        )}
      </div>
    </section>
  )
}

// ── Brand pack manager ───────────────────────────────────────────────

function BrandPackManager({
  allPacks, packId, packStatus, canWrite, publishing, savingTokens,
  onCreateDraft, onPublish,
}: {
  allPacks: BrandPack[]
  packId: string | null
  packStatus: string | null
  canWrite: boolean
  publishing: boolean
  savingTokens: boolean
  onCreateDraft: () => void
  onPublish: () => void
}) {
  const [viewingPack, setViewingPack] = useState<BrandPack | null>(null)

  const published = allPacks.find((p) => p.status === 'published')
  const draft = allPacks.find((p) => p.status === 'draft')
  const archived = allPacks.filter((p) => p.status === 'archived').sort((a, b) => b.version - a.version)
  const hasPack = allPacks.length > 0

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Package className="h-4 w-4" /> Brand pack
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!hasPack ? (
            <div className="text-center py-4">
              <Sparkles className="h-8 w-8 mx-auto text-muted-foreground/40 mb-2" />
              <p className="text-sm text-muted-foreground mb-3">
                No brand pack yet. Create one to define colours, typography, and other brand tokens.
              </p>
              {canWrite && (
                <Button size="sm" onClick={onCreateDraft} disabled={savingTokens}>
                  {savingTokens ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Plus className="h-3.5 w-3.5 mr-1.5" />}
                  Create first draft
                </Button>
              )}
            </div>
          ) : (
            <>
              {/* Current versions */}
              <div className="flex items-center gap-3 flex-wrap">
                {published && (
                  <div className="flex items-center gap-2">
                    <Badge className="bg-green-600">Published v{published.version}</Badge>
                    {published.published_at && (
                      <span className="text-xs text-muted-foreground">since {formatDate(published.published_at)}</span>
                    )}
                    <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => setViewingPack(published)}>
                      <Eye className="h-3 w-3 mr-1" /> View
                    </Button>
                  </div>
                )}
                {draft && (
                  <div className="flex items-center gap-2">
                    <Badge variant="outline"><Pencil className="h-3 w-3 mr-1" /> Draft v{draft.version}</Badge>
                    <span className="text-xs text-muted-foreground">created {formatDate(draft.created_at)}</span>
                    <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => setViewingPack(draft)}>
                      <Eye className="h-3 w-3 mr-1" /> View
                    </Button>
                  </div>
                )}
              </div>

              {/* Actions */}
              {canWrite && (
                <div className="flex items-center gap-2 flex-wrap">
                  {!draft && (
                    <Button size="sm" variant="outline" onClick={onCreateDraft} disabled={savingTokens}>
                      {savingTokens ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Plus className="h-3.5 w-3.5 mr-1.5" />}
                      New draft
                    </Button>
                  )}
                  {draft && (
                    <Button size="sm" onClick={onPublish} disabled={publishing}>
                      {publishing ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Rocket className="h-3.5 w-3.5 mr-1.5" />}
                      Publish v{draft.version}
                    </Button>
                  )}
                </div>
              )}

              {/* Draft editing hint */}
              {draft && packStatus === 'draft' && (
                <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <Pencil className="h-3 w-3 shrink-0" />
                  You&apos;re editing the draft. Changes to colours and fonts are saved to this draft. Click &quot;Publish&quot; to make it live.
                </p>
              )}

              {/* Version history */}
              {archived.length > 0 && (
                <div className="pt-2 border-t">
                  <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5 mb-2">
                    <History className="h-3 w-3" /> Version history
                  </p>
                  <div className="space-y-1.5">
                    {archived.slice(0, 8).map((p) => (
                      <div key={p.brand_pack_id} className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Archive className="h-3 w-3 shrink-0" />
                        <span className="font-medium">v{p.version}</span>
                        {p.published_at && <span className="text-muted-foreground/60">{formatDate(p.published_at)}</span>}
                        <button onClick={() => setViewingPack(p)} className="ml-auto text-primary hover:underline text-[11px]">
                          View
                        </button>
                      </div>
                    ))}
                    {archived.length > 8 && (
                      <p className="text-[10px] text-muted-foreground/50">+{archived.length - 8} older versions</p>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Pack history viewer slide-over */}
      {viewingPack && (
        <>
          <div className="fixed inset-0 bg-black/20 z-40" onClick={() => setViewingPack(null)} />
          <PackHistoryPanel pack={viewingPack} onClose={() => setViewingPack(null)} />
        </>
      )}
    </>
  )
}

// ── Pack history viewer panel ────────────────────────────────────────

function PackHistoryPanel({ pack, onClose }: { pack: BrandPack; onClose: () => void }) {
  let tokens: DesignTokens | null = null
  try { tokens = JSON.parse(pack.tokens_json) } catch { /* invalid */ }

  const statusLabel = pack.status === 'published' ? 'Published' : pack.status === 'draft' ? 'Draft' : 'Archived'
  const statusColour = pack.status === 'published' ? 'bg-green-600' : pack.status === 'draft' ? 'bg-blue-500' : 'bg-muted-foreground'

  return (
    <div className="fixed inset-y-0 right-0 w-full max-w-lg bg-card border-l shadow-2xl z-50 flex flex-col animate-in slide-in-from-right-full duration-200">
      <div className="flex items-center justify-between p-4 border-b">
        <div>
          <h3 className="font-semibold text-lg">Brand pack v{pack.version}</h3>
          <div className="flex items-center gap-2 mt-0.5">
            <Badge className={statusColour}>{statusLabel}</Badge>
            {pack.published_at && <span className="text-xs text-muted-foreground">Published {formatDate(pack.published_at)}</span>}
            <span className="text-xs text-muted-foreground">Created {formatDate(pack.created_at)}</span>
          </div>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {!tokens ? (
          <p className="text-sm text-muted-foreground text-center py-8">Unable to parse this pack&apos;s tokens.</p>
        ) : (
          <>
            {/* Colours */}
            {tokens.colors && Object.keys(tokens.colors).length > 0 && (
              <section>
                <h4 className="text-sm font-semibold flex items-center gap-2 mb-3">
                  <Palette className="h-4 w-4 text-muted-foreground" /> Colours ({Object.keys(tokens.colors).length})
                </h4>
                <div className="grid grid-cols-3 gap-2">
                  {Object.entries(tokens.colors).map(([name, hex]) => {
                    const r = parseInt(hex.slice(1, 3), 16) || 0
                    const g = parseInt(hex.slice(3, 5), 16) || 0
                    const b = parseInt(hex.slice(5, 7), 16) || 0
                    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
                    return (
                      <div key={name} className="rounded-lg overflow-hidden border">
                        <div className={cn('h-12 flex items-end p-2', lum > 0.55 ? 'text-gray-900' : 'text-white')} style={{ backgroundColor: hex }}>
                          <span className="text-[10px] font-semibold drop-shadow-sm">{name}</span>
                        </div>
                        <div className="px-2 py-1.5 bg-card">
                          <span className="text-[10px] font-mono text-muted-foreground">{hex.toUpperCase()}</span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            )}

            {/* Typography */}
            {tokens.typography && Object.keys(tokens.typography).length > 0 && (
              <section>
                <h4 className="text-sm font-semibold flex items-center gap-2 mb-3">
                  <Type className="h-4 w-4 text-muted-foreground" /> Typography ({Object.keys(tokens.typography).length})
                </h4>
                <div className="space-y-3">
                  {Object.entries(tokens.typography).map(([name, val]) => (
                    <div key={name} className="border rounded-lg p-3">
                      <p className="text-xs font-medium capitalize text-muted-foreground mb-1">{name}</p>
                      <p className="text-2xl font-light truncate" style={{ fontFamily: val.fontFamily || 'inherit' }}>
                        Aa Bb Cc 123
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {val.fontFamily || '—'} &middot; Weight: {val.fontWeight || '—'}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Spacing */}
            {tokens.spacing && Object.keys(tokens.spacing).length > 0 && (
              <section>
                <h4 className="text-sm font-semibold mb-2">Spacing</h4>
                <div className="grid grid-cols-4 gap-2">
                  {Object.entries(tokens.spacing).map(([name, val]) => (
                    <div key={name} className="text-center border rounded-lg p-2">
                      <p className="text-[10px] text-muted-foreground">{name}</p>
                      <p className="text-xs font-mono">{val}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Radii */}
            {tokens.radii && Object.keys(tokens.radii).length > 0 && (
              <section>
                <h4 className="text-sm font-semibold mb-2">Border radii</h4>
                <div className="grid grid-cols-4 gap-2">
                  {Object.entries(tokens.radii).map(([name, val]) => (
                    <div key={name} className="text-center border rounded-lg p-2">
                      <div className="h-8 w-8 mx-auto border-2 border-foreground/30" style={{ borderRadius: val }} />
                      <p className="text-[10px] text-muted-foreground mt-1">{name}</p>
                      <p className="text-[10px] font-mono">{val}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Empty state */}
            {(!tokens.colors || Object.keys(tokens.colors).length === 0) &&
             (!tokens.typography || Object.keys(tokens.typography).length === 0) &&
             (!tokens.spacing || Object.keys(tokens.spacing).length === 0) && (
              <p className="text-sm text-muted-foreground text-center py-8">This pack has no design tokens defined.</p>
            )}
          </>
        )}
      </div>

      <div className="p-4 border-t">
        <Button variant="outline" className="w-full" onClick={onClose}>Close</Button>
      </div>
    </div>
  )
}

// ── Asset detail panel ───────────────────────────────────────────────

function AssetDetailPanel({
  asset, onClose, onDelete, canWrite,
}: {
  asset: BrandAsset; onClose: () => void; onDelete: (id: string) => void; canWrite: boolean
}) {
  const isImage = asset.content_type?.startsWith('image/')
  const isVideo = asset.content_type?.startsWith('video/')

  return (
    <div className="fixed inset-y-0 right-0 w-full max-w-md bg-card border-l shadow-2xl z-50 flex flex-col animate-in slide-in-from-right-full duration-200">
      <div className="flex items-center justify-between p-4 border-b">
        <h3 className="font-semibold text-lg truncate pr-4">{asset.name}</h3>
        <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="bg-muted/50 flex items-center justify-center min-h-[240px]">
          {isImage && asset.sas_url ? (
            <img src={asset.sas_url} alt={asset.alt_text || asset.name} className="max-h-[320px] max-w-full object-contain" />
          ) : isVideo && asset.sas_url ? (
            <video src={asset.sas_url} controls className="max-h-[320px] max-w-full" />
          ) : (
            <div className="py-16">{getAssetIcon(asset.asset_type)}</div>
          )}
        </div>

        <div className="p-5 space-y-5">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="outline">{TYPE_LABEL[asset.asset_type] ?? asset.asset_type.replace('_', ' ')}</Badge>
            {asset.category && <Badge variant="secondary">{asset.category}</Badge>}
            <Badge variant={asset.approval_status === 'approved' ? 'default' : 'outline'} className={asset.approval_status === 'approved' ? 'bg-green-600' : ''}>
              {asset.approval_status}
            </Badge>
          </div>

          {asset.description && (
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">Description</p>
              <p className="text-sm">{asset.description}</p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 text-sm">
            {asset.size_bytes != null && (
              <div className="flex items-center gap-2 text-muted-foreground"><Info className="h-3.5 w-3.5 shrink-0" /><span>{formatBytes(asset.size_bytes)}</span></div>
            )}
            {asset.width && asset.height && (
              <div className="flex items-center gap-2 text-muted-foreground"><Eye className="h-3.5 w-3.5 shrink-0" /><span>{asset.width} × {asset.height}</span></div>
            )}
            <div className="flex items-center gap-2 text-muted-foreground"><Calendar className="h-3.5 w-3.5 shrink-0" /><span>{formatDate(asset.created_at)}</span></div>
            {asset.created_by && (
              <div className="flex items-center gap-2 text-muted-foreground"><User className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{asset.created_by}</span></div>
            )}
            {asset.content_type && (
              <div className="flex items-center gap-2 text-muted-foreground col-span-2"><FileType className="h-3.5 w-3.5 shrink-0" /><span className="font-mono text-xs">{asset.content_type}</span></div>
            )}
          </div>

          {(asset.ops_tags || asset.social_tags) && (
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1.5">Tags</p>
              <div className="flex flex-wrap gap-1.5">
                {asset.ops_tags?.split(',').map((t) => t.trim()).filter(Boolean).map((t) => (
                  <Badge key={t} variant="outline" className="text-xs">{t}</Badge>
                ))}
                {asset.social_tags?.split(',').map((t) => t.trim()).filter(Boolean).map((t) => (
                  <Badge key={t} variant="secondary" className="text-xs">{t}</Badge>
                ))}
              </div>
            </div>
          )}

          {asset.alt_text && (
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">Alt text</p>
              <p className="text-sm italic text-muted-foreground">{asset.alt_text}</p>
            </div>
          )}
        </div>
      </div>

      <div className="p-4 border-t flex items-center gap-2">
        {asset.sas_url && (
          <Button asChild className="flex-1">
            <a href={asset.sas_url} download={asset.name} target="_blank" rel="noopener noreferrer">
              <Download className="h-4 w-4 mr-1.5" /> Download
            </a>
          </Button>
        )}
        {canWrite && (
          <Button variant="destructive" size="icon" onClick={() => { onDelete(asset.asset_id); onClose() }}>
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  )
}

// ── Upload modal ─────────────────────────────────────────────────────

interface UploadForm {
  name: string
  asset_type: string
  category: string
  description: string
  alt_text: string
  tags: string
  event_title: string
}

const EMPTY_UPLOAD: UploadForm = {
  name: '', asset_type: 'image_bank', category: '', description: '', alt_text: '', tags: '', event_title: '',
}

function UploadModal({ open, onOpenChange, brandId, onUploaded }: {
  open: boolean; onOpenChange: (v: boolean) => void; brandId: string; onUploaded: () => void
}) {
  const [form, setForm] = useState<UploadForm>(EMPTY_UPLOAD)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const handleFile = (f: File | null) => {
    setFile(f)
    if (f) {
      if (!form.name) setForm((p) => ({ ...p, name: f.name.replace(/\.[^.]+$/, '') }))
      if (f.type.startsWith('image/')) {
        const url = URL.createObjectURL(f)
        setPreview(url)
        return () => URL.revokeObjectURL(url)
      }
    }
    setPreview(null)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    const f = e.dataTransfer.files?.[0]
    if (f) handleFile(f)
  }

  const handleUpload = async () => {
    if (!file || !form.name || !form.asset_type) return
    setUploading(true)
    try {
      const category = form.asset_type === 'event' && form.event_title
        ? form.event_title
        : form.category || undefined
      await brandsApi.uploadAsset(brandId, file, {
        asset_type: form.asset_type,
        name: form.name,
        category,
        description: form.description || undefined,
        alt_text: form.alt_text || undefined,
      })
      onOpenChange(false)
      setFile(null)
      setPreview(null)
      setForm(EMPTY_UPLOAD)
      onUploaded()
    } catch (err) {
      console.error('Upload failed:', err)
    } finally {
      setUploading(false)
    }
  }

  const reset = () => { setFile(null); setPreview(null); setForm(EMPTY_UPLOAD) }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) reset(); onOpenChange(v) }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Upload asset</DialogTitle>
          <DialogDescription>Drag and drop or click to select. Supports images, videos, fonts, SVG, and PDFs.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Drop zone */}
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileRef.current?.click()}
            className={cn(
              'border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors',
              dragOver ? 'border-primary bg-primary/5' : 'border-muted-foreground/25 hover:border-primary/50',
            )}
          >
            <input ref={fileRef} type="file" className="hidden" onChange={(e) => handleFile(e.target.files?.[0] || null)} />
            {preview ? (
              <img src={preview} alt="Preview" className="mx-auto max-h-32 rounded-lg object-contain" />
            ) : file ? (
              <div className="flex flex-col items-center gap-2">
                {getAssetIcon(form.asset_type)}
                <p className="text-sm font-medium">{file.name}</p>
                <p className="text-xs text-muted-foreground">{formatBytes(file.size)}</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2 py-4">
                <Upload className="h-8 w-8 text-muted-foreground/50" />
                <p className="text-sm text-muted-foreground">Drop a file here or click to browse</p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <Label>Name</Label>
              <Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="e.g. Primary Logo" />
            </div>
            <div>
              <Label>Type</Label>
              <Select value={form.asset_type} onValueChange={(v) => setForm((p) => ({ ...p, asset_type: v, event_title: v !== 'event' ? '' : p.event_title }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {UPLOAD_ASSET_TYPES.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {form.asset_type === 'event' ? (
              <div>
                <Label>Event title</Label>
                <Input value={form.event_title} onChange={(e) => setForm((p) => ({ ...p, event_title: e.target.value }))} placeholder="e.g. Halloween 2025" />
              </div>
            ) : (
              <div>
                <Label>Category</Label>
                <Input value={form.category} onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))} placeholder="e.g. primary, campaign" />
              </div>
            )}

            <div className="col-span-2">
              <Label>Description / usage guidelines</Label>
              <Input value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} placeholder="When and how to use this asset…" />
            </div>
            <div>
              <Label>Alt text</Label>
              <Input value={form.alt_text} onChange={(e) => setForm((p) => ({ ...p, alt_text: e.target.value }))} placeholder="Accessibility description" />
            </div>
            <div>
              <Label>Tags</Label>
              <Input value={form.tags} onChange={(e) => setForm((p) => ({ ...p, tags: e.target.value }))} placeholder="logo, kids, birthday" />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => { reset(); onOpenChange(false) }}>Cancel</Button>
          <Button onClick={handleUpload} disabled={uploading || !file || !form.name}>
            {uploading ? <><Loader2 className="h-4 w-4 animate-spin mr-1.5" /> Uploading…</> : <><Upload className="h-4 w-4 mr-1.5" /> Upload</>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ── Asset grid ───────────────────────────────────────────────────────

function AssetGrid({ assets, onSelect, onDelete, canWrite }: {
  assets: BrandAsset[]; onSelect: (a: BrandAsset) => void; onDelete: (id: string) => void; canWrite: boolean
}) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-5">
      {assets.map((asset) => (
        <div key={asset.asset_id} onClick={() => onSelect(asset)} className="group relative rounded-2xl border border-border/60 overflow-hidden bg-card cursor-pointer shadow-sm hover:shadow-xl hover:-translate-y-2 hover:border-rose-500/40 transition-all duration-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ring-offset-background">
          {asset.content_type?.startsWith('image/') && asset.sas_url ? (
            <div className="aspect-square bg-muted/20 overflow-hidden">
              <img src={asset.sas_url} alt={asset.alt_text || asset.name} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" />
            </div>
          ) : (
            <div className="aspect-square bg-muted/10 flex flex-col items-center justify-center gap-3 transition-transform duration-500 group-hover:scale-110">
              {getAssetIcon(asset.asset_type, 'h-10 w-10')}
              <span className="text-[10px] font-bold tracking-widest uppercase opacity-60 bg-background/80 px-2 py-1 rounded-full shadow-sm">{TYPE_LABEL[asset.asset_type] ?? asset.asset_type.replace('_', ' ')}</span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/0 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />
          <div className="p-4 space-y-2 bg-card relative z-10 border-t border-border/40">
            <p className="text-sm font-bold truncate group-hover:text-rose-500 transition-colors">{asset.name}</p>
            <div className="flex items-center gap-2 flex-wrap">
              {asset.category && <Badge variant="secondary" className="text-[10px] px-1.5 py-0 font-medium">{asset.category}</Badge>}
              {asset.size_bytes != null && <span className="text-[10px] text-muted-foreground font-medium">{formatBytes(asset.size_bytes)}</span>}
            </div>
          </div>
          <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-300 z-20">
            {asset.sas_url && (
              <Button variant="secondary" size="icon" className="h-8 w-8 rounded-full shadow-md bg-background/90 hover:bg-background" onClick={(e) => { e.stopPropagation(); window.open(asset.sas_url!, '_blank') }}>
                <Download className="h-4 w-4" />
              </Button>
            )}
            {canWrite && (
              <Button variant="destructive" size="icon" className="h-8 w-8 rounded-full shadow-md" onClick={(e) => { e.stopPropagation(); onDelete(asset.asset_id) }}>
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

// ── Main page ────────────────────────────────────────────────────────

export default function BrandAssetManagementPage() {
  const { hasPermission } = usePermissions()
  const canRead = hasPermission('marketing.brands.read')
  const canWrite = hasPermission('marketing.brands.write')

  const [brands, setBrands] = useState<Brand[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedBrand, setSelectedBrand] = useState<Brand | null>(null)
  const [assets, setAssets] = useState<BrandAsset[]>([])
  const [assetsLoading, setAssetsLoading] = useState(false)
  const [activeCategory, setActiveCategory] = useState<CategoryKey>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [showUpload, setShowUpload] = useState(false)
  const [selectedAsset, setSelectedAsset] = useState<BrandAsset | null>(null)

  // Brand pack state (for colour + typography editing + pack management)
  const [tokens, setTokens] = useState<DesignTokens | null>(null)
  const [allPacks, setAllPacks] = useState<BrandPack[]>([])
  const [packId, setPackId] = useState<string | null>(null)
  const [packStatus, setPackStatus] = useState<string | null>(null)
  const [savingTokens, setSavingTokens] = useState(false)
  const [publishing, setPublishing] = useState(false)

  const loadBrands = useCallback(async () => {
    try {
      setLoading(true)
      const res = await brandsApi.list()
      setBrands(res.brands)
    } catch (err) {
      console.error('Failed to load brands:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadBrands() }, [loadBrands])

  const loadAssets = useCallback(async () => {
    if (!selectedBrand) return
    try {
      setAssetsLoading(true)
      const res = await brandsApi.listAssets(selectedBrand.brand_id)
      setAssets(res.assets)
    } catch (err) {
      console.error('Failed to load assets:', err)
    } finally {
      setAssetsLoading(false)
    }
  }, [selectedBrand])

  const loadPack = useCallback(async () => {
    if (!selectedBrand) return
    try {
      const packs = await brandsApi.listPacks(selectedBrand.brand_id)
      setAllPacks(packs.packs)
      const draft = packs.packs.find((p) => p.status === 'draft')
      const published = packs.packs.find((p) => p.status === 'published')
      const current = draft ?? published
      if (current) {
        setPackId(current.brand_pack_id)
        setPackStatus(current.status)
        try { setTokens(JSON.parse(current.tokens_json)) } catch { setTokens(null) }
      } else {
        setPackId(null)
        setPackStatus(null)
        setTokens(null)
      }
    } catch {
      setTokens(null)
      setPackId(null)
      setPackStatus(null)
      setAllPacks([])
    }
  }, [selectedBrand])

  useEffect(() => {
    if (selectedBrand) { loadAssets(); loadPack() }
    else { setAssets([]); setTokens(null); setPackId(null); setAllPacks([]) }
  }, [selectedBrand, loadAssets, loadPack])

  const saveTokens = useCallback(async () => {
    if (!packId || !tokens) return
    setSavingTokens(true)
    try {
      if (packStatus === 'draft') {
        await brandsApi.updatePack(packId, { tokens_json: JSON.stringify(tokens) })
      } else if (selectedBrand) {
        const newPack = await brandsApi.createPack(selectedBrand.brand_id, {
          tokens_json: JSON.stringify(tokens),
          clone_from_latest: true,
        })
        setPackId(newPack.brand_pack_id)
        setPackStatus('draft')
      }
    } catch (err) {
      console.error('Failed to save tokens:', err)
    } finally {
      setSavingTokens(false)
    }
  }, [packId, packStatus, tokens, selectedBrand])

  const handlePublishPack = useCallback(async () => {
    if (!packId || packStatus !== 'draft') return
    setPublishing(true)
    try {
      await brandsApi.publishPack(packId)
      await loadPack()
    } catch (err) {
      console.error('Failed to publish pack:', err)
    } finally {
      setPublishing(false)
    }
  }, [packId, packStatus, loadPack])

  const handleCreateDraft = useCallback(async () => {
    if (!selectedBrand) return
    setSavingTokens(true)
    try {
      const published = allPacks.find((p) => p.status === 'published')
      const newPack = await brandsApi.createPack(selectedBrand.brand_id, {
        tokens_json: published?.tokens_json ?? JSON.stringify({ colors: {}, typography: {}, spacing: {}, radii: {}, borders: {} }),
        clone_from_latest: true,
      })
      setPackId(newPack.brand_pack_id)
      setPackStatus('draft')
      try { setTokens(JSON.parse(newPack.tokens_json)) } catch { /* keep existing */ }
      await loadPack()
    } catch (err) {
      console.error('Failed to create draft:', err)
    } finally {
      setSavingTokens(false)
    }
  }, [selectedBrand, allPacks, loadPack])

  const filteredAssets = useMemo(() => {
    let result = assets
    if (activeCategory !== 'all') {
      result = result.filter((a) => a.asset_type === activeCategory)
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      result = result.filter((a) =>
        a.name.toLowerCase().includes(q) ||
        a.description?.toLowerCase().includes(q) ||
        a.asset_type.toLowerCase().includes(q) ||
        a.category?.toLowerCase().includes(q) ||
        a.ops_tags?.toLowerCase().includes(q) ||
        a.social_tags?.toLowerCase().includes(q) ||
        a.alt_text?.toLowerCase().includes(q)
      )
    }
    return result
  }, [assets, activeCategory, searchQuery])

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: assets.length }
    for (const a of assets) counts[a.asset_type] = (counts[a.asset_type] ?? 0) + 1
    return counts
  }, [assets])

  // Unique event titles for the sidebar sub-items
  const eventTitles = useMemo(() => {
    const titles = new Set<string>()
    for (const a of assets) {
      if (a.asset_type === 'event' && a.category) titles.add(a.category)
    }
    return Array.from(titles).sort()
  }, [assets])

  const handleDelete = async (assetId: string) => {
    if (!confirm('Delete this asset permanently?')) return
    try {
      await brandsApi.deleteAsset(assetId)
      setAssets((prev) => prev.filter((a) => a.asset_id !== assetId))
    } catch (err) {
      console.error('Delete failed:', err)
    }
  }

  const handleBrandChange = (brandId: string) => {
    const brand = brands.find((b) => b.brand_id === brandId) ?? null
    setSelectedBrand(brand)
    setActiveCategory('all')
    setSearchQuery('')
    setSelectedAsset(null)
  }

  const showColourEditor = (activeCategory === 'all' || activeCategory === 'colour_palette') && !searchQuery
  const showTypographyEditor = (activeCategory === 'all' || activeCategory === 'font') && !searchQuery
  const showOverviewHeading = activeCategory === 'all' && !searchQuery

  if (!canRead) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">Brand asset management</h1>
        <p className="text-muted-foreground">You don&apos;t have access. Request <code className="text-xs bg-muted px-1 rounded">marketing.brands.read</code> from your administrator.</p>
        <Button variant="outline" asChild><Link href="/departments/marketing/brand-management">Back to Brand Management</Link></Button>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="flex gap-4">
          <Skeleton className="h-[600px] w-52" />
          <div className="flex-1 grid grid-cols-3 gap-4">
            {Array.from({ length: 9 }).map((_, i) => <Skeleton key={i} className="aspect-square rounded-xl" />)}
          </div>
        </div>
      </div>
    )
  }

  return (
    <TooltipProvider delayDuration={300}>
      <div className="space-y-4">
        {/* Top bar */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-rose-500/10 via-card to-background p-8 md:p-12 border border-rose-500/20 mb-8 shadow-xl">
          <div className="absolute top-0 right-0 w-full h-full bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-[0.03] pointer-events-none mix-blend-overlay" />
          <div className="absolute -top-32 -right-32 h-72 w-72 rounded-full bg-rose-500/20 blur-[80px] pointer-events-none animate-pulse" style={{ animationDuration: '6s' }} />
          <div className="absolute -bottom-32 -left-32 h-72 w-72 rounded-full bg-orange-500/20 blur-[80px] pointer-events-none animate-pulse" style={{ animationDuration: '8s' }} />
          
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-8">
            <div className="flex items-start md:items-center gap-6">
              <Button variant="ghost" size="icon" className="h-14 w-14 shrink-0 rounded-full bg-background/90 backdrop-blur-md border border-border/50 hover:bg-background shadow-md mt-1 md:mt-0 group" asChild>
                <Link href="/departments/marketing/brand-management"><ArrowLeft className="h-6 w-6 transition-transform group-hover:-translate-x-1" /></Link>
              </Button>
              <div className="flex-1 min-w-0">
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-rose-500/10 text-rose-600 text-xs font-bold tracking-widest uppercase mb-4 border border-rose-500/20 shadow-sm">
                  <Star className="h-3.5 w-3.5" /> Management
                </div>
                <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight text-foreground drop-shadow-sm">
                  Brand <span className="text-transparent bg-clip-text bg-gradient-to-r from-rose-500 to-orange-500">Assets</span>
                </h1>
                <p className="mt-4 text-muted-foreground text-lg max-w-2xl leading-relaxed">Central library for all brand materials — logos, photos, videos, fonts, and guidelines.</p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-center gap-4 w-full md:w-auto">
              <Select value={selectedBrand?.brand_id ?? ''} onValueChange={handleBrandChange}>
                <SelectTrigger className="w-full sm:w-72 h-14 rounded-full bg-background/90 backdrop-blur-md border-border/60 shadow-md font-semibold text-base focus:ring-2 focus:ring-rose-500/40">
                  <SelectValue placeholder="Select a brand…" />
                </SelectTrigger>
                <SelectContent>
                  {brands.filter((b) => b.is_active).map((b) => (
                    <SelectItem key={b.brand_id} value={b.brand_id} className="font-medium">{b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        {/* Search + upload */}
        {selectedBrand && (
          <div className="flex items-center gap-4 flex-wrap mb-8 bg-card/80 backdrop-blur-md p-4 rounded-3xl border border-border/50 shadow-md transition-all hover:shadow-lg">
            <div className="relative flex-1 min-w-[200px] group">
              <Search className="absolute left-5 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground transition-colors group-focus-within:text-rose-500" />
              <Input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search assets, tags, descriptions…" className="pl-13 h-12 border-none bg-transparent shadow-none focus-visible:ring-0 text-base font-medium" />
            </div>
            <div className="h-8 w-px bg-border/60 mx-2 hidden sm:block" />
            <div className="flex items-center gap-4 ml-auto px-2">
              <span className="text-sm font-semibold text-muted-foreground hidden sm:inline-flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-xs">{filteredAssets.length}</span>
                asset{filteredAssets.length !== 1 ? 's' : ''}
              </span>
              {canWrite && (
                <Button className="h-12 px-8 rounded-full shadow-lg bg-gradient-to-r from-rose-500 to-orange-500 hover:from-rose-600 hover:to-orange-600 text-white font-bold transition-all hover:-translate-y-0.5 hover:shadow-xl border-none" onClick={() => setShowUpload(true)}>
                  <Upload className="h-4 w-4 mr-2" /> Upload asset
                </Button>
              )}
            </div>
          </div>
        )}

        {/* No brand selected */}
        {!selectedBrand && (
          <Card>
            <CardContent className="py-16 text-center">
              <Package className="h-12 w-12 mx-auto text-muted-foreground/40 mb-4" />
              <h2 className="text-lg font-semibold mb-1">Select a brand to get started</h2>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">Choose a brand from the dropdown above to browse, upload, and manage its visual assets.</p>
              {brands.length === 0 && (
                <p className="text-sm text-amber-600 dark:text-amber-400 mt-4">
                  No brands exist yet. Create one in <Link href="/departments/marketing/brand-management/brand-mapping" className="underline">Brand mapping</Link>.
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {/* Main workspace */}
        {selectedBrand && (
          <div className="flex gap-4 items-start">
            {/* Left sidebar — always shows all categories */}
            <nav className="w-52 shrink-0 space-y-0.5 sticky top-4">
              {ASSET_CATEGORIES.map(({ key, label, icon: Icon }) => {
                const count = categoryCounts[key] ?? 0
                return (
                  <button
                    key={key}
                    onClick={() => setActiveCategory(key)}
                    className={cn(
                      'w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-all text-left group',
                      activeCategory === key
                        ? 'bg-gradient-to-r from-rose-500 to-orange-500 text-white shadow-md hover:shadow-lg'
                        : count > 0
                          ? 'text-foreground/80 hover:bg-muted/60 hover:text-foreground'
                          : 'text-muted-foreground/40 hover:bg-muted/30',
                    )}
                  >
                    <Icon className={cn("h-4 w-4 shrink-0 transition-transform duration-300", activeCategory === key ? "text-white" : "group-hover:scale-110")} />
                    <span className="flex-1 truncate">{label}</span>
                    {count > 0 && (
                      <span className={cn('text-xs tabular-nums px-2 py-0.5 rounded-full', activeCategory === key ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground')}>
                        {count}
                      </span>
                    )}
                  </button>
                )
              })}

              {/* Event sub-items */}
              {eventTitles.length > 0 && (
                <div className="pl-7 space-y-1 pt-1">
                  {eventTitles.map((title) => (
                    <button
                      key={title}
                      onClick={() => { setActiveCategory('event'); setSearchQuery(title) }}
                      className="w-full text-left text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 px-3 py-1.5 rounded-lg transition-colors truncate"
                    >
                      {title}
                    </button>
                  ))}
                </div>
              )}

              {/* Sidebar colour preview */}
              {tokens?.colors && Object.keys(tokens.colors).length > 0 && (
                <div className="pt-4 mt-4 border-t">
                  <p className="px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Brand colours</p>
                  <div className="space-y-1 px-1">
                    {Object.entries(tokens.colors).slice(0, 6).map(([name, hex]) => (
                      <Tooltip key={name}>
                        <TooltipTrigger asChild>
                          <button
                            className="w-full flex items-center gap-2 px-2 py-1 rounded-md hover:bg-accent text-left"
                            onClick={() => navigator.clipboard.writeText(hex)}
                          >
                            <div className="h-4 w-4 rounded-full border shrink-0" style={{ backgroundColor: hex }} />
                            <span className="text-xs truncate flex-1">{name}</span>
                            <span className="text-[10px] font-mono text-muted-foreground">{hex}</span>
                          </button>
                        </TooltipTrigger>
                        <TooltipContent>Click to copy {hex}</TooltipContent>
                      </Tooltip>
                    ))}
                    {Object.keys(tokens.colors).length > 6 && (
                      <p className="text-[10px] text-muted-foreground/50 px-2">+{Object.keys(tokens.colors).length - 6} more</p>
                    )}
                  </div>
                </div>
              )}

              {/* Sidebar typography preview */}
              {tokens?.typography && Object.keys(tokens.typography).length > 0 && (
                <div className="pt-3 mt-3 border-t">
                  <p className="px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Fonts</p>
                  <div className="space-y-1 px-2">
                    {Object.entries(tokens.typography).slice(0, 4).map(([name, val]) => (
                      <div key={name} className="text-xs">
                        <span className="text-muted-foreground">{name}:</span>{' '}
                        <span className="font-medium">{val.fontFamily || '—'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </nav>

            {/* Main content */}
            <div className="flex-1 min-w-0 space-y-8">
              {assetsLoading ? (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {Array.from({ length: 12 }).map((_, i) => <Skeleton key={i} className="aspect-square rounded-xl" />)}
                </div>
              ) : (
                <>
                  {/* Colour palette editor — overview + colour palette category */}
                  {showColourEditor && tokens && (
                    <ColourPaletteEditor
                      colors={tokens.colors ?? {}}
                      onChange={(colors) => setTokens({ ...tokens, colors })}
                      onSave={saveTokens}
                      saving={savingTokens}
                      readOnly={!canWrite}
                    />
                  )}

                  {/* Typography editor — overview + fonts category */}
                  {showTypographyEditor && tokens && (
                    <TypographyEditor
                      typography={tokens.typography ?? {}}
                      onChange={(typography) => setTokens({ ...tokens, typography })}
                      onSave={saveTokens}
                      saving={savingTokens}
                      readOnly={!canWrite}
                    />
                  )}

                  {/* Brand pack manager — shown in overview */}
                  {showOverviewHeading && (
                    <BrandPackManager
                      allPacks={allPacks}
                      packId={packId}
                      packStatus={packStatus}
                      canWrite={canWrite}
                      publishing={publishing}
                      savingTokens={savingTokens}
                      onCreateDraft={handleCreateDraft}
                      onPublish={handlePublishPack}
                    />
                  )}

                  {/* Assets */}
                  {filteredAssets.length === 0 && !showOverviewHeading ? (
                    <Card>
                      <CardContent className="py-16 text-center">
                        <Image className="h-10 w-10 mx-auto text-muted-foreground/40 mb-3" />
                        <p className="text-muted-foreground">
                          {assets.length === 0
                            ? 'No assets uploaded yet. Click "Upload asset" to add the first one.'
                            : 'No assets match your current filter or search.'}
                        </p>
                      </CardContent>
                    </Card>
                  ) : filteredAssets.length > 0 ? (
                    <section>
                      {showOverviewHeading && (
                        <div className="flex items-center gap-2 mb-4">
                          <FolderOpen className="h-5 w-5 text-muted-foreground" />
                          <h2 className="text-lg font-semibold">All assets</h2>
                          <span className="text-sm text-muted-foreground">({filteredAssets.length})</span>
                        </div>
                      )}
                      <AssetGrid assets={filteredAssets} onSelect={setSelectedAsset} onDelete={handleDelete} canWrite={canWrite} />
                    </section>
                  ) : null}
                </>
              )}
            </div>
          </div>
        )}

        {/* Detail slide-over */}
        {selectedAsset && (
          <>
            <div className="fixed inset-0 bg-black/20 z-40" onClick={() => setSelectedAsset(null)} />
            <AssetDetailPanel asset={selectedAsset} onClose={() => setSelectedAsset(null)} onDelete={handleDelete} canWrite={canWrite} />
          </>
        )}

        {/* Upload modal */}
        {selectedBrand && <UploadModal open={showUpload} onOpenChange={setShowUpload} brandId={selectedBrand.brand_id} onUploaded={loadAssets} />}
      </div>
    </TooltipProvider>
  )
}
