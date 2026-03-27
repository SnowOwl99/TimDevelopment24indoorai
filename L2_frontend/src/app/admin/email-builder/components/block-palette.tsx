'use client'

import { getAllBlockDefinitions, getBlocksByCategory } from '../blocks/registry'
import { useBuilder } from '../context/builder-context'
import { generateNodeId } from '../types'
import type { EmailNode } from '../types'
import { BLOCK_CATEGORIES } from '../constants'
import { Button } from '@/components/ui/button'
import { Type, Heading, Image, MousePointer, Minus, ArrowUpDown, Columns, Square, Play, Share2, Menu as MenuIcon, Code, FileCode, GitBranch, Repeat, EyeOff, AlignVerticalSpaceAround } from 'lucide-react'

const ICON_MAP: Record<string, React.ElementType> = {
  Type, Heading, Image, MousePointer, Minus, ArrowUpDown, Columns, Square, Play, Share2,
  Menu: MenuIcon, Code, FileCode, GitBranch, Repeat, EyeOff, AlignBottom: AlignVerticalSpaceAround,
}

export function BlockPalette() {
  const { addNode } = useBuilder()

  const handleAddBlock = (type: string) => {
    const def = getAllBlockDefinitions().find((b) => b.type === type)
    if (!def) return
    const node: EmailNode = {
      id: generateNodeId(),
      type: def.type,
      props: { ...def.defaultProps },
      styles: { ...def.defaultStyles },
      children: def.canHaveChildren ? (def.type === 'columns' ? [
        { id: generateNodeId(), type: 'section', props: {}, styles: { padding: '8px' }, children: [] },
        { id: generateNodeId(), type: 'section', props: {}, styles: { padding: '8px' }, children: [] },
      ] : []) : undefined,
    }
    addNode(node)
  }

  return (
    <div className="space-y-4">
      {BLOCK_CATEGORIES.map(({ id, label }) => {
        const blocks = getBlocksByCategory(id)
        if (!blocks.length) return null
        return (
          <div key={id}>
            <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">{label}</h4>
            <div className="grid grid-cols-2 gap-1">
              {blocks.map((block) => {
                const Icon = ICON_MAP[block.icon] || Type
                return (
                  <Button key={block.type} variant="ghost" size="sm" className="h-auto flex-col gap-1 py-2 px-1 text-xs justify-start" onClick={() => handleAddBlock(block.type)}>
                    <Icon className="h-4 w-4" />
                    {block.label}
                  </Button>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
