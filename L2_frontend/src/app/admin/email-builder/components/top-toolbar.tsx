'use client'

import { useBuilder } from '../context/builder-context'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Undo2, Redo2, Monitor, Smartphone, Eye, Download, Save } from 'lucide-react'

interface Props {
  onSave: () => void
  onPreview: () => void
  onExport: () => void
  saving: boolean
  brands: Array<{ brand_id: string; name: string }>
  selectedBrandId: string | null
  onBrandChange: (brandId: string | null) => void
}

export function TopToolbar({ onSave, onPreview, onExport, saving, brands, selectedBrandId, onBrandChange }: Props) {
  const { state, undo, redo, canUndo, canRedo, dispatch } = useBuilder()

  return (
    <div className="h-12 border-b bg-background flex items-center px-3 gap-2 shrink-0">
      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={undo} disabled={!canUndo} title="Undo">
        <Undo2 className="h-4 w-4" />
      </Button>
      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={redo} disabled={!canRedo} title="Redo">
        <Redo2 className="h-4 w-4" />
      </Button>

      <div className="w-px h-6 bg-border mx-1" />

      <Button variant={state.deviceMode === 'desktop' ? 'secondary' : 'ghost'} size="icon" className="h-8 w-8" onClick={() => dispatch({ type: 'SET_DEVICE_MODE', payload: 'desktop' })} title="Desktop">
        <Monitor className="h-4 w-4" />
      </Button>
      <Button variant={state.deviceMode === 'mobile' ? 'secondary' : 'ghost'} size="icon" className="h-8 w-8" onClick={() => dispatch({ type: 'SET_DEVICE_MODE', payload: 'mobile' })} title="Mobile">
        <Smartphone className="h-4 w-4" />
      </Button>

      <div className="w-px h-6 bg-border mx-1" />

      <Select value={selectedBrandId || 'none'} onValueChange={(v) => onBrandChange(v === 'none' ? null : v)}>
        <SelectTrigger className="h-8 w-44 text-xs"><SelectValue placeholder="No brand" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="none">No brand pack</SelectItem>
          {brands.map((b) => <SelectItem key={b.brand_id} value={b.brand_id}>{b.name}</SelectItem>)}
        </SelectContent>
      </Select>

      <div className="flex-1" />

      <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={onPreview}>
        <Eye className="h-3.5 w-3.5 mr-1" /> Preview
      </Button>
      <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={onExport}>
        <Download className="h-3.5 w-3.5 mr-1" /> Export
      </Button>
      <Button size="sm" className="h-8 text-xs" onClick={onSave} disabled={saving || !state.isDirty}>
        <Save className="h-3.5 w-3.5 mr-1" /> {saving ? 'Saving…' : 'Save'}
      </Button>
    </div>
  )
}
