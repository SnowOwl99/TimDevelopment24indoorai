'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { BuilderProvider, useBuilder } from './context/builder-context'
import { TopToolbar } from './components/top-toolbar'
import { BlockPalette } from './components/block-palette'
import { Canvas } from './components/canvas'
import { StyleInspector } from './components/style-inspector'
import { PreviewModal } from './components/preview-modal'
import { renderDocument } from './engine/renderer'
import { exportAsHtml, exportAsJson, downloadFile } from './engine/exporter'
import { brandsApi } from '@/lib/api/brands'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Blocks, Layers, BookMarked, Paintbrush, Variable, Image } from 'lucide-react'
import type { Brand, DesignTokens, ComponentPresets } from '@/lib/api/types'
import type { EmailDocument, EmailNode } from './types'
import { createDefaultDocument, generateNodeId } from './types'

export default function EmailBuilderPage() {
  return (
    <BuilderProvider>
      <BuilderShell />
    </BuilderProvider>
  )
}

function BuilderShell() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const { state, dispatch } = useBuilder()
  const [brands, setBrands] = useState<Brand[]>([])
  const [selectedBrandId, setSelectedBrandId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [showPreview, setShowPreview] = useState(false)
  const [leftTab, setLeftTab] = useState('blocks')
  const [rightTab, setRightTab] = useState('style')

  const templateId = searchParams.get('template')
  const templateSlug = searchParams.get('slug')

  useEffect(() => {
    brandsApi.list().then((res) => setBrands(res.brands)).catch(console.error)
  }, [])

  useEffect(() => {
    if (!templateId && !templateSlug) return
    const fetchTemplate = async () => {
      try {
        const { fetchFromGateway } = await import('@/lib/fetch-client')
        const endpoint = templateId
          ? `/api/admin/email-templates/${templateId}`
          : `/api/admin/email-templates/${templateSlug}`
        const tpl = await fetchFromGateway<{
          body_json?: string | null
          brand_pack_id?: string | null
          template_id: string
          slug: string
          display_name: string
        }>(endpoint)

        if (tpl.body_json) {
          try {
            const doc: EmailDocument = JSON.parse(tpl.body_json)
            dispatch({ type: 'SET_DOCUMENT', payload: doc })
          } catch {
            dispatch({ type: 'SET_DOCUMENT', payload: createDefaultDocument() })
          }
        }
        if (tpl.brand_pack_id) {
          setSelectedBrandId(tpl.brand_pack_id)
        }
      } catch (err) {
        console.error('Failed to load template:', err)
      }
    }
    fetchTemplate()
  }, [templateId, templateSlug, dispatch])

  const handleBrandChange = useCallback(async (brandId: string | null) => {
    setSelectedBrandId(brandId)
    if (!brandId) {
      dispatch({ type: 'SET_BRAND_PACK', payload: { pack: null, tokens: null, presets: null } })
      return
    }
    try {
      const pack = await brandsApi.getActivePack(brandId)
      const tokens: DesignTokens = JSON.parse(pack.tokens_json)
      const presets: ComponentPresets | null = pack.component_presets_json ? JSON.parse(pack.component_presets_json) : null
      dispatch({ type: 'SET_BRAND_PACK', payload: { pack, tokens, presets } })
    } catch (err) {
      console.error('Failed to load brand pack:', err)
      dispatch({ type: 'SET_BRAND_PACK', payload: { pack: null, tokens: null, presets: null } })
    }
  }, [dispatch])

  const handleSave = useCallback(async () => {
    if (!templateId) return
    setSaving(true)
    try {
      const { putToGateway } = await import('@/lib/fetch-client')
      const bodyJson = JSON.stringify(state.document)
      const bodyHtml = renderDocument(state.document, state.resolvedTokens)
      await putToGateway(`/api/admin/email-templates/${templateId}`, {
        body_json: bodyJson,
        body_html: bodyHtml,
        brand_pack_id: state.activeBrandPack?.brand_pack_id || null,
      })
      dispatch({ type: 'MARK_CLEAN' })
    } catch (err) {
      console.error('Save failed:', err)
    } finally {
      setSaving(false)
    }
  }, [templateId, state.document, state.resolvedTokens, state.activeBrandPack, dispatch])

  const handleExport = useCallback(() => {
    const html = exportAsHtml(state.document, state.resolvedTokens)
    downloadFile(html, `${state.document.metadata.name || 'template'}.html`, 'text/html')
  }, [state.document, state.resolvedTokens])

  return (
    <div className="h-screen flex flex-col">
      <TopToolbar
        onSave={handleSave}
        onPreview={() => setShowPreview(true)}
        onExport={handleExport}
        saving={saving}
        brands={brands}
        selectedBrandId={selectedBrandId}
        onBrandChange={handleBrandChange}
      />
      <div className="flex-1 flex overflow-hidden">
        {/* Left Sidebar */}
        <div className="w-56 border-r bg-background overflow-auto shrink-0">
          <Tabs value={leftTab} onValueChange={setLeftTab}>
            <TabsList className="w-full rounded-none border-b">
              <TabsTrigger value="blocks" className="text-xs flex-1"><Blocks className="h-3.5 w-3.5" /></TabsTrigger>
              <TabsTrigger value="layers" className="text-xs flex-1"><Layers className="h-3.5 w-3.5" /></TabsTrigger>
              <TabsTrigger value="saved" className="text-xs flex-1"><BookMarked className="h-3.5 w-3.5" /></TabsTrigger>
            </TabsList>
            <TabsContent value="blocks" className="p-2 mt-0">
              <BlockPalette />
            </TabsContent>
            <TabsContent value="layers" className="p-2 mt-0">
              <LayerTree />
            </TabsContent>
            <TabsContent value="saved" className="p-2 mt-0">
              <SavedSectionsPanel brandId={selectedBrandId} />
            </TabsContent>
          </Tabs>
        </div>

        {/* Canvas */}
        <Canvas />

        {/* Right Sidebar */}
        <div className="w-72 border-l bg-background overflow-auto shrink-0">
          <Tabs value={rightTab} onValueChange={setRightTab}>
            <TabsList className="w-full rounded-none border-b">
              <TabsTrigger value="style" className="text-xs flex-1"><Paintbrush className="h-3.5 w-3.5" /></TabsTrigger>
              <TabsTrigger value="vars" className="text-xs flex-1"><Variable className="h-3.5 w-3.5" /></TabsTrigger>
              <TabsTrigger value="assets" className="text-xs flex-1"><Image className="h-3.5 w-3.5" /></TabsTrigger>
            </TabsList>
            <TabsContent value="style" className="mt-0">
              <StyleInspector />
            </TabsContent>
            <TabsContent value="vars" className="p-3 mt-0">
              <VariablePanel />
            </TabsContent>
            <TabsContent value="assets" className="p-3 mt-0">
              <BrandAssetsPanel brandId={selectedBrandId} />
            </TabsContent>
          </Tabs>
        </div>
      </div>
      <PreviewModal open={showPreview} onClose={() => setShowPreview(false)} />
    </div>
  )
}

function LayerTree() {
  const { state, selectNode } = useBuilder()

  function renderLayer(nodes: EmailNode[], depth: number): React.ReactNode {
    return nodes.map((node) => (
      <div key={node.id} style={{ paddingLeft: `${depth * 12}px` }}>
        <button
          className={`w-full text-left text-xs py-1 px-2 rounded hover:bg-muted ${state.selectedNodeId === node.id ? 'bg-primary/10 text-primary font-medium' : ''}`}
          onClick={() => selectNode(node.id)}
        >
          {node.type}{node.preset ? ` (${node.preset})` : ''}
        </button>
        {node.children && renderLayer(node.children, depth + 1)}
      </div>
    ))
  }

  if (!state.document.body.length) return <div className="text-xs text-muted-foreground text-center py-4">No blocks yet</div>
  return <div className="space-y-0.5">{renderLayer(state.document.body, 0)}</div>
}

function VariablePanel() {
  const { state, dispatch } = useBuilder()
  const vars = state.document.variables

  return (
    <div className="space-y-3">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Template Variables</h4>
      {vars.map((v, i) => (
        <div key={i} className="space-y-1 border rounded p-2">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs">{`{{${v.name}}}`}</span>
            <button className="text-destructive text-xs" onClick={() => {
              const updated = vars.filter((_, idx) => idx !== i)
              dispatch({ type: 'SET_VARIABLES', payload: updated })
            }}>Remove</button>
          </div>
          <input
            className="w-full text-xs border rounded px-2 py-1"
            value={v.label}
            onChange={(e) => {
              const updated = [...vars]
              updated[i] = { ...updated[i], label: e.target.value }
              dispatch({ type: 'SET_VARIABLES', payload: updated })
            }}
            placeholder="Label"
          />
        </div>
      ))}
      <button
        className="text-xs text-primary underline"
        onClick={() => dispatch({ type: 'SET_VARIABLES', payload: [...vars, { name: `var_${vars.length + 1}`, label: '', defaultValue: '', type: 'text' }] })}
      >+ Add variable</button>
    </div>
  )
}

function SavedSectionsPanel({ brandId }: { brandId: string | null }) {
  const [sections, setSections] = useState<Array<{ section_id: string; name: string; body_json: string; category?: string }>>([])
  const [loading, setLoading] = useState(false)
  const { addNode } = useBuilder()

  useEffect(() => {
    setLoading(true)
    brandsApi.listSavedSections({ brand_id: brandId || undefined, limit: 50 })
      .then((res) => setSections(res.sections))
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [brandId])

  const handleInsert = (bodyJson: string) => {
    try {
      const nodes: EmailNode[] = JSON.parse(bodyJson)
      nodes.forEach((node) => addNode({ ...node, id: generateNodeId() }))
    } catch {
      console.error('Invalid saved section body_json')
    }
  }

  if (loading) return <div className="text-xs text-muted-foreground text-center py-4">Loading…</div>
  if (!sections.length) return <div className="text-xs text-muted-foreground text-center py-4">No saved sections yet</div>

  return (
    <div className="space-y-2">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Saved Sections</h4>
      {sections.map((s) => (
        <button key={s.section_id} className="w-full text-left p-2 border rounded text-xs hover:bg-muted/50 transition-colors" onClick={() => handleInsert(s.body_json)}>
          <div className="font-medium">{s.name}</div>
          {s.category && <div className="text-muted-foreground">{s.category}</div>}
        </button>
      ))}
    </div>
  )
}

function BrandAssetsPanel({ brandId }: { brandId: string | null }) {
  const [assets, setAssets] = useState<Array<{ asset_id: string; name: string; sas_url: string | null; content_type: string }>>([])
  const { updateNode, state } = useBuilder()

  useEffect(() => {
    if (!brandId) { setAssets([]); return }
    brandsApi.listAssets(brandId, { asset_type: 'image' }).then((res) => setAssets(res.assets)).catch(console.error)
  }, [brandId])

  if (!brandId) return <div className="text-xs text-muted-foreground text-center py-4">Select a brand to browse assets</div>
  if (!assets.length) return <div className="text-xs text-muted-foreground text-center py-4">No image assets for this brand</div>

  return (
    <div className="space-y-2">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Brand Images</h4>
      <div className="grid grid-cols-2 gap-2">
        {assets.map((a) => (
          <button
            key={a.asset_id}
            className="border rounded overflow-hidden hover:ring-2 hover:ring-primary/50 transition-all"
            onClick={() => {
              if (state.selectedNodeId) {
                updateNode(state.selectedNodeId, { props: { ...({} as Record<string, unknown>), src: a.sas_url || '' } })
              }
            }}
            title={`Insert ${a.name}`}
          >
            {a.sas_url && a.content_type?.startsWith('image/') ? (
              <img src={a.sas_url} alt={a.name} className="w-full aspect-square object-cover" />
            ) : (
              <div className="w-full aspect-square flex items-center justify-center bg-muted text-xs">{a.name}</div>
            )}
          </button>
        ))}
      </div>
    </div>
  )
}
