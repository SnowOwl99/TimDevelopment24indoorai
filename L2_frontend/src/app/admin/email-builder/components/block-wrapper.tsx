'use client'

import type { ReactNode } from 'react'
import { useBuilder } from '../context/builder-context'
import { Button } from '@/components/ui/button'
import { Trash2, GripVertical, Copy } from 'lucide-react'
import { generateNodeId } from '../types'

interface Props {
  nodeId: string
  type: string
  children: ReactNode
}

export function BlockWrapper({ nodeId, type, children }: Props) {
  const { state, selectNode, deleteNode, dispatch } = useBuilder()
  const isSelected = state.selectedNodeId === nodeId
  const isHovered = state.hoveredNodeId === nodeId

  return (
    <div
      className={`relative group transition-all ${isSelected ? 'ring-2 ring-primary' : isHovered ? 'ring-1 ring-primary/30' : ''}`}
      onClick={(e) => { e.stopPropagation(); selectNode(nodeId) }}
      onMouseEnter={() => dispatch({ type: 'HOVER_NODE', payload: nodeId })}
      onMouseLeave={() => dispatch({ type: 'HOVER_NODE', payload: null })}
    >
      {(isSelected || isHovered) && (
        <div className="absolute -top-6 left-0 z-10 flex items-center gap-0.5 bg-primary text-primary-foreground rounded-t px-1.5 py-0.5 text-[10px] font-medium">
          <GripVertical className="h-3 w-3 cursor-grab" />
          <span>{type}</span>
        </div>
      )}
      {children}
      {isSelected && (
        <div className="absolute -top-6 right-0 z-10 flex items-center gap-0.5">
          <Button variant="ghost" size="icon" className="h-5 w-5 bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={(e) => { e.stopPropagation(); deleteNode(nodeId) }}>
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      )}
    </div>
  )
}
