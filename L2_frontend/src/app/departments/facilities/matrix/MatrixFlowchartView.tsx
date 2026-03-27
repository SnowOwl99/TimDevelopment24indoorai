'use client'

/**
 * Flowchart view: Category → SubCategory → Requirement → DropdownAnswers (each with outcome details).
 * Read and edit matrix state as a flow. Selecting a node shows details; edits update state.
 */

import { useCallback, useMemo, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useEdgesState,
  Controls,
  Background,
  Panel,
  Position,
  Handle,
  type Node,
  type Edge,
  type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { MatrixFlowState, DropdownAnswer } from './types'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { ImpactLevel, InternExtern, MaterialenOpVoorraad } from './types'
import { Trash2 } from 'lucide-react'

const NODE_WIDTH = 180
const NODE_HEIGHT = 56
const COL_GAP = 200
const ROW_GAP = 80

type AnswerNodeData = {
  label: string
  payload: DropdownAnswer
  reqId: string
}

type AnswerFlowNode = Node<AnswerNodeData, 'answer'>

/** Answer node: label + fold-out "Outcome" when selected (click to expand) */
function AnswerNode({ data, selected }: NodeProps<AnswerFlowNode>) {
  const { t } = useTranslation()
  const a = data.payload
  const stockLabel = a.materialenOpVoorraad === 'Ja' ? 'Yes' : a.materialenOpVoorraad === 'Nee' ? 'No' : ''
  const lines = [
    a.impactLevel && `Impact: ${t(`facilities.matrix.impact.${a.impactLevel}`)}`,
    a.internExtern && `Internal/External: ${a.internExtern}`,
    a.supplier && `Supplier: ${a.supplier}`,
    stockLabel && `Materials in stock: ${stockLabel}`,
    a.materialenOpVoorraad !== 'Ja' && a.levertijdMaterialen && `Lead time: ${a.levertijdMaterialen}`,
  ].filter(Boolean)
  return (
    <div
      className={`rounded border bg-card text-card-foreground shadow-sm min-w-[160px] overflow-hidden ${
        selected
          ? 'border-slate-500 ring-2 ring-slate-300/60 dark:border-border dark:ring-primary/30'
          : 'border-slate-400/90 dark:border-border'
      }`}
    >
      <Handle type="target" position={Position.Left} className="!w-2 !h-2 !border-2" />
      <Handle type="source" position={Position.Right} className="!w-2 !h-2 !border-2" />
      <div className="px-3 py-2 text-sm font-medium">{data.label || '(answer)'}</div>
      {selected && (
        <div className="border-t border-border bg-muted/30 px-3 py-2 text-xs space-y-0.5">
          <div className="font-medium text-muted-foreground mb-1">Outcome</div>
          {lines.length ? lines.map((line, i) => <div key={i}>{line}</div>) : <div className="italic text-muted-foreground">—</div>}
        </div>
      )}
    </div>
  )
}

const nodeTypes = { answer: AnswerNode }

function buildFlowFromState(state: MatrixFlowState): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = []
  const edges: Edge[] = []
  const layerX = [0, COL_GAP, COL_GAP * 2, COL_GAP * 3]
  let currentY = 0

  state.categories.forEach((cat) => {
    const catId = `cat-${cat.id}`
    nodes.push({
      id: catId,
      type: 'input',
      position: { x: layerX[0], y: currentY },
      data: { label: cat.name },
      sourcePosition: Position.Right,
    })
    const subs = state.subCategories.filter((s) => s.categoryId === cat.id)
    let subY = currentY
    subs.forEach((sub) => {
      const subId = `sub-${sub.id}`
      nodes.push({
        id: subId,
        position: { x: layerX[1], y: subY },
        data: { label: sub.name },
        sourcePosition: Position.Right,
        targetPosition: Position.Left,
      })
      edges.push({ id: `e-${catId}-${subId}`, source: catId, target: subId })
      const requirements = state.requirements
        .filter((r) => r.subCategoryId === sub.id)
        .sort((a, b) => a.questionText.localeCompare(b.questionText))
      if (requirements.length === 0) {
        subY += NODE_HEIGHT + 24
      } else {
        requirements.forEach((req) => {
          const reqId = `req-${req.id}`
          nodes.push({
            id: reqId,
            position: { x: layerX[2], y: subY },
            data: { label: req.questionText || '(question)' },
            sourcePosition: Position.Right,
            targetPosition: Position.Left,
          })
          edges.push({ id: `e-${subId}-${reqId}`, source: subId, target: reqId })
          const answers = state.dropdownAnswers.filter((a) => a.requirementId === req.id)
          answers.forEach((ans, ai) => {
            const ansId = `ans-${ans.id}`
            nodes.push({
              id: ansId,
              type: 'answer',
              position: {
                x: layerX[3],
                y: subY + ai * (NODE_HEIGHT + 20),
              },
              data: {
                label: ans.label || '(answer)',
                payload: ans,
                reqId: req.id,
              },
              sourcePosition: Position.Right,
              targetPosition: Position.Left,
            })
            edges.push({ id: `e-${reqId}-${ansId}`, source: reqId, target: ansId })
          })
          subY += Math.max(1, answers.length) * (NODE_HEIGHT + 20) + 24
        })
      }
    })
    currentY = subY + ROW_GAP
  })

  return { nodes, edges }
}

const IMPACT_OPTIONS: ImpactLevel[] = ['laag', 'midden', 'hoog', 'critical']
const INTERN_EXTERN_OPTIONS: InternExtern[] = ['Intern TD', 'Extern Expert']
const MATERIALEN_OPTIONS: MaterialenOpVoorraad[] = ['Ja', 'Nee']

interface MatrixFlowchartViewProps {
  state: MatrixFlowState
  onStateChange: (state: MatrixFlowState) => void
}

function FlowchartInner({ state, onStateChange }: MatrixFlowchartViewProps) {
  const { t } = useTranslation()
  const { nodes: initialNodes, edges: initialEdges } = useMemo(
    () => buildFlowFromState(state),
    [state]
  )
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges)

  useEffect(() => {
    const { nodes: nextNodes, edges: nextEdges } = buildFlowFromState(state)
    setNodes(nextNodes)
    setEdges(nextEdges)
  }, [state, setNodes, setEdges])

  const selectedNodeId = nodes.find((n) => n.selected)?.id ?? null
  const selectedNode = nodes.find((n) => n.id === selectedNodeId)
  const selectedData = selectedNode?.data as { payload?: unknown; reqId?: string } | undefined
  const selectedAnswer = selectedData?.payload as import('./types').DropdownAnswer | undefined

  const updateState = useCallback(
    (updater: (prev: MatrixFlowState) => MatrixFlowState) => {
      onStateChange(updater(state))
    },
    [state, onStateChange]
  )

  const updateAnswer = useCallback(
    (answerId: string, patch: Partial<import('./types').DropdownAnswer>) => {
      updateState((prev) => ({
        ...prev,
        dropdownAnswers: prev.dropdownAnswers.map((a) =>
          a.id === answerId ? { ...a, ...patch } : a
        ),
      }))
    },
    [updateState]
  )

  const removeAnswer = useCallback(
    (answerId: string) => {
      if (!window.confirm('Delete answer?')) return
      updateState((prev) => ({
        ...prev,
        dropdownAnswers: prev.dropdownAnswers.filter((a) => a.id !== answerId),
      }))
    },
    [updateState]
  )

  return (
    <div className="flex gap-4 flex-1 min-h-[400px]">
      <div className="facilities-matrix-flow flex-1 min-w-0 min-h-0 rounded-lg border bg-muted/20">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          nodesDraggable
          nodesConnectable={false}
          elementsSelectable
          proOptions={{ hideAttribution: true }}
        >
          <Background />
          <Controls />
          <Panel position="top-left" className="text-xs text-muted-foreground bg-background/90 px-2 py-1 rounded">
            Drag nodes to rearrange · click an answer to view Outcome
          </Panel>
        </ReactFlow>
      </div>
      {selectedAnswer && (
        <Card className="w-80 shrink-0 overflow-auto">
          <CardHeader className="py-3">
            <CardTitle className="text-sm">Edit answer</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div>
              <label className="text-xs text-muted-foreground block">Answer</label>
              <Input
                value={selectedAnswer.label}
                onChange={(e) => updateAnswer(selectedAnswer.id, { label: e.target.value })}
                className="h-8"
              />
            </div>
            <div>
              <label className="text-xs text-muted-foreground block">Pop-up tip</label>
              <Input
                value={selectedAnswer.popUpTip}
                onChange={(e) => updateAnswer(selectedAnswer.id, { popUpTip: e.target.value })}
                className="h-8"
              />
            </div>
            <div>
              <label className="text-xs text-muted-foreground block">Impact</label>
              <Select
                value={selectedAnswer.impactLevel || undefined}
                onValueChange={(v) => updateAnswer(selectedAnswer.id, { impactLevel: v as ImpactLevel })}
              >
                <SelectTrigger className="h-8">
                  <SelectValue placeholder="—" />
                </SelectTrigger>
                <SelectContent>
                  {IMPACT_OPTIONS.map((o) => (
                    <SelectItem key={o} value={o}>{t(`facilities.matrix.impact.${o}`)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground block">Internal / External</label>
              <Select
                value={selectedAnswer.internExtern || undefined}
                onValueChange={(v) => updateAnswer(selectedAnswer.id, { internExtern: v as InternExtern })}
              >
                <SelectTrigger className="h-8">
                  <SelectValue placeholder="—" />
                </SelectTrigger>
                <SelectContent>
                  {INTERN_EXTERN_OPTIONS.map((o) => (
                    <SelectItem key={o} value={o}>{o}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground block">Supplier</label>
              <Input
                value={selectedAnswer.supplier}
                onChange={(e) => updateAnswer(selectedAnswer.id, { supplier: e.target.value })}
                className="h-8"
              />
            </div>
            <div>
              <label className="text-xs text-muted-foreground block">Materials in stock</label>
              <Select
                value={selectedAnswer.materialenOpVoorraad || undefined}
                onValueChange={(v) =>
                  updateAnswer(selectedAnswer.id, { materialenOpVoorraad: v as MaterialenOpVoorraad })
                }
              >
                <SelectTrigger className="h-8">
                  <SelectValue placeholder="—" />
                </SelectTrigger>
                <SelectContent>
                  {MATERIALEN_OPTIONS.map((o) => (
                    <SelectItem key={o} value={o}>{o === 'Ja' ? 'Yes' : 'No'}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {selectedAnswer.materialenOpVoorraad !== 'Ja' && (
              <div>
                <label className="text-xs text-muted-foreground block">Material lead time</label>
                <Input
                  value={selectedAnswer.levertijdMaterialen}
                  onChange={(e) =>
                    updateAnswer(selectedAnswer.id, { levertijdMaterialen: e.target.value })
                  }
                  className="h-8"
                />
              </div>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full text-destructive"
              onClick={() => removeAnswer(selectedAnswer.id)}
            >
              <Trash2 className="h-4 w-4 mr-2" />
              Delete answer
            </Button>
          </CardContent>
        </Card>
      )}
      {selectedNode && !selectedAnswer && (
        <Card className="w-80 shrink-0">
          <CardHeader className="py-3">
            <CardTitle className="text-sm">Selected</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {selectedNode.id.startsWith('cat-') && (
              <p>Category: edit in table view.</p>
            )}
            {selectedNode.id.startsWith('sub-') && (
              <p>Subcategory: edit in table view.</p>
            )}
            {selectedNode.id.startsWith('req-') && (
              <p>Requirement (question): edit in table view.</p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}

export function MatrixFlowchartView(props: MatrixFlowchartViewProps) {
  return (
    <ReactFlowProvider>
      <FlowchartInner {...props} />
    </ReactFlowProvider>
  )
}
