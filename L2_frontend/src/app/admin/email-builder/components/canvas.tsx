'use client'

import { useCallback } from 'react'
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useBuilder } from '../context/builder-context'
import { BlockWrapper } from './block-wrapper'
import { resolveStyles } from '../engine/token-resolver'
import type { EmailNode } from '../types'

function RenderNode({ node, depth }: { node: EmailNode; depth: number }) {
  const { state } = useBuilder()
  const resolved = resolveStyles(node.styles || {}, state.resolvedTokens)

  if (depth > 10) return null

  const inner = () => {
    switch (node.type) {
      case 'text':
        return <div dangerouslySetInnerHTML={{ __html: String(node.props.content || '<p>Enter text</p>') }} />
      case 'heading': {
        const Tag = (node.props.level as 'h1' | 'h2' | 'h3') || 'h2'
        return <Tag style={{ margin: 0, ...resolved }}>{String(node.props.text || 'Heading')}</Tag>
      }
      case 'image':
        return node.props.src ? (
          <img src={String(node.props.src)} alt={String(node.props.alt || '')} style={{ maxWidth: '100%', display: 'block' }} />
        ) : (
          <div className="flex items-center justify-center bg-muted h-32 rounded text-muted-foreground text-sm">Drop image here</div>
        )
      case 'button':
        return (
          <div style={{ textAlign: (resolved.textAlign || 'center') as 'center' | 'left' | 'right' }}>
            <span style={{ display: 'inline-block', ...resolved, cursor: 'pointer' }}>{String(node.props.text || 'Click here')}</span>
          </div>
        )
      case 'divider':
        return <hr style={{ border: 'none', borderTop: resolved.borderTop || '1px solid #ccc' }} />
      case 'spacer':
        return <div style={{ height: resolved.height || '20px' }} />
      case 'columns':
        return (
          <div style={{ display: 'flex', gap: '8px' }}>
            {(node.children || []).map((child) => (
              <div key={child.id} style={{ flex: 1, minWidth: 0 }}>
                {(child.children || []).map((c) => <RenderNode key={c.id} node={c} depth={depth + 2} />)}
              </div>
            ))}
          </div>
        )
      case 'section':
        return (
          <div style={resolved}>
            {(node.children || []).map((c) => <RenderNode key={c.id} node={c} depth={depth + 1} />)}
            {!node.children?.length && <div className="text-center text-xs text-muted-foreground py-4">Drop blocks here</div>}
          </div>
        )
      case 'footer':
        return <div dangerouslySetInnerHTML={{ __html: String(node.props.content || '<p>Footer</p>') }} />
      case 'social':
        return (
          <div style={{ textAlign: 'center' }}>
            {((node.props.links as Array<{ platform: string }>) || []).map((l, i) => (
              <span key={i} className="mx-1 text-sm">{l.platform}</span>
            ))}
          </div>
        )
      case 'preheader':
        return <div className="text-xs italic text-muted-foreground">[Preheader: {String(node.props.text || 'hidden')}]</div>
      case 'raw-html':
        return <div dangerouslySetInnerHTML={{ __html: String(node.props.html || '<em>Raw HTML</em>') }} />
      case 'variable-block':
        return <span className="font-mono text-sm bg-muted px-2 py-1 rounded">{`{{${String(node.props.variableName || 'var')}}}`}</span>
      case 'video':
        return <div className="flex items-center justify-center bg-muted h-32 rounded text-muted-foreground text-sm">Video: {String(node.props.videoUrl || 'URL')}</div>
      case 'menu':
        return (
          <div style={{ textAlign: 'center' }}>
            {((node.props.items as Array<{ label: string }>) || []).map((item, i) => (
              <span key={i} className="mx-2 text-sm underline">{item.label}</span>
            ))}
          </div>
        )
      default:
        return <div className="text-xs text-muted-foreground">[{node.type}]</div>
    }
  }

  return (
    <BlockWrapper nodeId={node.id} type={node.type}>
      <div style={resolved}>{inner()}</div>
    </BlockWrapper>
  )
}

function SortableNode({ node, depth }: { node: EmailNode; depth: number }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: node.id })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <RenderNode node={node} depth={depth} />
    </div>
  )
}

export function Canvas() {
  const { state, dispatch } = useBuilder()
  const { document: doc, deviceMode } = state

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
  )

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const fromIndex = doc.body.findIndex((n) => n.id === active.id)
    const toIndex = doc.body.findIndex((n) => n.id === over.id)
    if (fromIndex === -1 || toIndex === -1) return
    dispatch({ type: 'MOVE_NODE', payload: { nodeId: String(active.id), index: toIndex } })
  }, [doc.body, dispatch])

  return (
    <div className="flex-1 overflow-auto bg-muted/30 p-8">
      <div className={`mx-auto bg-white shadow-sm border rounded ${deviceMode === 'mobile' ? 'max-w-[375px]' : 'max-w-[600px]'}`} style={{ minHeight: '400px' }}>
        {doc.body.length === 0 ? (
          <div className="flex items-center justify-center h-96 text-muted-foreground">
            <p>Add blocks from the left panel to start building</p>
          </div>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={doc.body.map((n) => n.id)} strategy={verticalListSortingStrategy}>
              <div className="p-0">
                {doc.body.map((node) => <SortableNode key={node.id} node={node} depth={0} />)}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </div>
    </div>
  )
}
