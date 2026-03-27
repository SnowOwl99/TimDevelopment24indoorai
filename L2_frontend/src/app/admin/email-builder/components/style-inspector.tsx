'use client'

import { useBuilder } from '../context/builder-context'
import { getBlockDefinition } from '../blocks/registry'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { isTokenReference } from '../engine/token-resolver'
import type { EmailNode } from '../types'

function findNode(nodes: EmailNode[], id: string): EmailNode | null {
  for (const n of nodes) {
    if (n.id === id) return n
    if (n.children) {
      const found = findNode(n.children, id)
      if (found) return found
    }
  }
  return null
}

export function StyleInspector() {
  const { state, updateNode } = useBuilder()
  const { selectedNodeId, document: doc, componentPresets } = state

  if (!selectedNodeId) {
    return <div className="p-4 text-sm text-muted-foreground">Select a block to edit its properties</div>
  }

  const node = findNode(doc.body, selectedNodeId)
  if (!node) return <div className="p-4 text-sm text-muted-foreground">Block not found</div>

  const def = getBlockDefinition(node.type)
  const blockPresets = def?.availablePresets && componentPresets
    ? Object.entries(componentPresets[node.type] || {}).filter(([key]) => def.availablePresets!.includes(key))
    : []

  const updateProp = (key: string, value: unknown) => {
    updateNode(node.id, { props: { ...node.props, [key]: value } })
  }

  const updateStyle = (key: string, value: string) => {
    updateNode(node.id, { styles: { ...node.styles, [key]: value } })
  }

  const applyPreset = (presetName: string) => {
    if (!componentPresets?.[node.type]?.[presetName]) return
    const presetStyles = componentPresets[node.type][presetName]
    updateNode(node.id, { styles: { ...node.styles, ...presetStyles }, preset: presetName })
  }

  return (
    <div className="p-3 space-y-4 overflow-auto">
      <div>
        <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">{def?.label || node.type}</h4>
      </div>

      {blockPresets.length > 0 && (
        <div>
          <Label className="text-xs">Preset</Label>
          <Select value={node.preset || 'none'} onValueChange={(v) => v === 'none' ? updateNode(node.id, { preset: undefined }) : applyPreset(v)}>
            <SelectTrigger className="h-8"><SelectValue placeholder="Choose a preset" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Custom</SelectItem>
              {blockPresets.map(([key]) => <SelectItem key={key} value={key}>{key}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="space-y-2">
        <h5 className="text-xs font-medium">Properties</h5>
        {node.type === 'text' && (
          <div>
            <Label className="text-xs">Content</Label>
            <Textarea value={String(node.props.content || '')} onChange={(e) => updateProp('content', e.target.value)} rows={4} className="text-xs" />
          </div>
        )}
        {node.type === 'heading' && (
          <>
            <div>
              <Label className="text-xs">Text</Label>
              <Input value={String(node.props.text || '')} onChange={(e) => updateProp('text', e.target.value)} className="h-8" />
            </div>
            <div>
              <Label className="text-xs">Level</Label>
              <Select value={String(node.props.level || 'h2')} onValueChange={(v) => updateProp('level', v)}>
                <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="h1">H1</SelectItem>
                  <SelectItem value="h2">H2</SelectItem>
                  <SelectItem value="h3">H3</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </>
        )}
        {node.type === 'button' && (
          <>
            <div>
              <Label className="text-xs">Text</Label>
              <Input value={String(node.props.text || '')} onChange={(e) => updateProp('text', e.target.value)} className="h-8" />
            </div>
            <div>
              <Label className="text-xs">URL</Label>
              <Input value={String(node.props.href || '')} onChange={(e) => updateProp('href', e.target.value)} className="h-8" placeholder="https://..." />
            </div>
          </>
        )}
        {node.type === 'image' && (
          <>
            <div>
              <Label className="text-xs">Image URL</Label>
              <Input value={String(node.props.src || '')} onChange={(e) => updateProp('src', e.target.value)} className="h-8" placeholder="https://..." />
            </div>
            <div>
              <Label className="text-xs">Alt Text</Label>
              <Input value={String(node.props.alt || '')} onChange={(e) => updateProp('alt', e.target.value)} className="h-8" />
            </div>
          </>
        )}
        {node.type === 'footer' && (
          <div>
            <Label className="text-xs">Footer HTML</Label>
            <Textarea value={String(node.props.content || '')} onChange={(e) => updateProp('content', e.target.value)} rows={4} className="text-xs font-mono" />
          </div>
        )}
        {node.type === 'variable-block' && (
          <div>
            <Label className="text-xs">Variable Name</Label>
            <Input value={String(node.props.variableName || '')} onChange={(e) => updateProp('variableName', e.target.value)} className="h-8 font-mono" />
          </div>
        )}
        {node.type === 'raw-html' && (
          <div>
            <Label className="text-xs">HTML</Label>
            <Textarea value={String(node.props.html || '')} onChange={(e) => updateProp('html', e.target.value)} rows={6} className="text-xs font-mono" />
          </div>
        )}
        {node.type === 'preheader' && (
          <div>
            <Label className="text-xs">Preheader Text</Label>
            <Input value={String(node.props.text || '')} onChange={(e) => updateProp('text', e.target.value)} className="h-8" />
          </div>
        )}
      </div>

      <div className="space-y-2">
        <h5 className="text-xs font-medium">Styles</h5>
        {Object.entries(node.styles || {}).map(([key, value]) => (
          <div key={key}>
            <Label className="text-xs">{key}</Label>
            <div className="flex items-center gap-1">
              {key.toLowerCase().includes('color') && !isTokenReference(value) && (
                <input type="color" value={value} onChange={(e) => updateStyle(key, e.target.value)} className="h-7 w-7 rounded border cursor-pointer" />
              )}
              <Input value={value} onChange={(e) => updateStyle(key, e.target.value)} className="h-7 text-xs font-mono" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
