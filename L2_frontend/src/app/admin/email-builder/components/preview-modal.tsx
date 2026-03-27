'use client'

import { useMemo } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Monitor, Smartphone } from 'lucide-react'
import { useBuilder } from '../context/builder-context'
import { renderDocument } from '../engine/renderer'

interface Props {
  open: boolean
  onClose: () => void
}

export function PreviewModal({ open, onClose }: Props) {
  const { state } = useBuilder()
  const html = useMemo(
    () => renderDocument(state.document, state.resolvedTokens),
    [state.document, state.resolvedTokens],
  )

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-4xl h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Email Preview</DialogTitle>
        </DialogHeader>
        <div className="flex items-center gap-2 pb-2">
          <Button variant={state.deviceMode === 'desktop' ? 'secondary' : 'ghost'} size="sm"><Monitor className="h-4 w-4 mr-1" /> Desktop</Button>
          <Button variant={state.deviceMode === 'mobile' ? 'secondary' : 'ghost'} size="sm"><Smartphone className="h-4 w-4 mr-1" /> Mobile</Button>
        </div>
        <div className="flex-1 overflow-auto bg-muted rounded">
          <iframe
            srcDoc={html}
            className={`mx-auto bg-white shadow border ${state.deviceMode === 'mobile' ? 'w-[375px]' : 'w-full'}`}
            style={{ height: '100%', minHeight: '500px' }}
            sandbox="allow-same-origin"
            title="Email preview"
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}
