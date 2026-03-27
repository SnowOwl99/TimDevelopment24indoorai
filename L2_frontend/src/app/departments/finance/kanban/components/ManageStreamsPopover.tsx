'use client'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Settings2, Plus, Trash2 } from 'lucide-react'

export interface ManageStreamsPopoverProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  streamsList: { id: string; label: string }[]
  newStreamLabel: string
  setNewStreamLabel: (v: string) => void
  addStream: () => void
  removeStream: (id: string) => void
}

export function ManageStreamsPopover({
  open,
  onOpenChange,
  streamsList,
  newStreamLabel,
  setNewStreamLabel,
  addStream,
  removeStream,
}: ManageStreamsPopoverProps) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-9 gap-1.5">
          <Settings2 className="h-4 w-4" />
          Manage streams
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-3" align="start">
        <div className="text-xs font-medium text-muted-foreground mb-2">Streams</div>
        <ul className="space-y-1 max-h-48 overflow-y-auto mb-3">
          {streamsList.map((s) => (
            <li
              key={s.id}
              className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-md hover:bg-muted/50 group"
            >
              <span className="text-sm truncate">{s.label}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 shrink-0 opacity-70 hover:opacity-100 text-destructive hover:text-destructive hover:bg-destructive/10"
                onClick={() => removeStream(s.id)}
                aria-label={`Remove stream ${s.label}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Input
            placeholder="New stream name"
            value={newStreamLabel}
            onChange={(e) => setNewStreamLabel(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addStream())}
            className="h-8 text-sm"
          />
          <Button type="button" size="sm" variant="secondary" className="h-8 shrink-0" onClick={addStream}>
            <Plus className="h-4 w-4" />
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
