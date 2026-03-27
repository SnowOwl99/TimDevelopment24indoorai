'use client'

import { createContext, useContext, useReducer, useCallback, type ReactNode } from 'react'
import type { EmailDocument, EmailNode, VariableDefinition } from '../types'
import { createDefaultDocument, generateNodeId } from '../types'
import type { BrandPack, DesignTokens, ComponentPresets } from '@/lib/api/types'

interface BuilderState {
  document: EmailDocument
  selectedNodeId: string | null
  hoveredNodeId: string | null
  activeBrandPack: BrandPack | null
  resolvedTokens: DesignTokens | null
  componentPresets: ComponentPresets | null
  isDirty: boolean
  deviceMode: 'desktop' | 'mobile'
  history: EmailDocument[]
  historyIndex: number
}

type BuilderAction =
  | { type: 'SET_DOCUMENT'; payload: EmailDocument }
  | { type: 'ADD_NODE'; payload: { node: EmailNode; parentId?: string; index?: number } }
  | { type: 'UPDATE_NODE'; payload: { nodeId: string; updates: Partial<EmailNode> } }
  | { type: 'DELETE_NODE'; payload: string }
  | { type: 'MOVE_NODE'; payload: { nodeId: string; targetParentId?: string; index: number } }
  | { type: 'SELECT_NODE'; payload: string | null }
  | { type: 'HOVER_NODE'; payload: string | null }
  | { type: 'SET_BRAND_PACK'; payload: { pack: BrandPack | null; tokens: DesignTokens | null; presets: ComponentPresets | null } }
  | { type: 'SET_DEVICE_MODE'; payload: 'desktop' | 'mobile' }
  | { type: 'UPDATE_SETTINGS'; payload: Partial<EmailDocument['settings']> }
  | { type: 'UPDATE_METADATA'; payload: Partial<EmailDocument['metadata']> }
  | { type: 'SET_VARIABLES'; payload: VariableDefinition[] }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'MARK_CLEAN' }

function findAndUpdateNode(nodes: EmailNode[], nodeId: string, updater: (node: EmailNode) => EmailNode | null): EmailNode[] {
  return nodes.reduce<EmailNode[]>((acc, node) => {
    if (node.id === nodeId) {
      const updated = updater(node)
      if (updated) acc.push(updated)
      return acc
    }
    const updatedChildren = node.children ? findAndUpdateNode(node.children, nodeId, updater) : node.children
    acc.push({ ...node, children: updatedChildren })
    return acc
  }, [])
}

function insertNode(nodes: EmailNode[], newNode: EmailNode, parentId: string | undefined, index: number): EmailNode[] {
  if (!parentId) {
    const result = [...nodes]
    result.splice(Math.min(index, result.length), 0, newNode)
    return result
  }
  return nodes.map((node) => {
    if (node.id === parentId) {
      const children = [...(node.children || [])]
      children.splice(Math.min(index, children.length), 0, newNode)
      return { ...node, children }
    }
    return node.children ? { ...node, children: insertNode(node.children, newNode, parentId, index) } : node
  })
}

function pushHistory(state: BuilderState): BuilderState {
  const history = state.history.slice(0, state.historyIndex + 1)
  history.push(JSON.parse(JSON.stringify(state.document)))
  if (history.length > 50) history.shift()
  return { ...state, history, historyIndex: history.length - 1 }
}

function reducer(state: BuilderState, action: BuilderAction): BuilderState {
  switch (action.type) {
    case 'SET_DOCUMENT':
      return { ...state, document: action.payload, isDirty: false, history: [JSON.parse(JSON.stringify(action.payload))], historyIndex: 0 }
    case 'ADD_NODE': {
      const s = pushHistory(state)
      return { ...s, document: { ...s.document, body: insertNode(s.document.body, action.payload.node, action.payload.parentId, action.payload.index ?? s.document.body.length) }, isDirty: true, selectedNodeId: action.payload.node.id }
    }
    case 'UPDATE_NODE': {
      const s = pushHistory(state)
      return { ...s, document: { ...s.document, body: findAndUpdateNode(s.document.body, action.payload.nodeId, (n) => ({ ...n, ...action.payload.updates })) }, isDirty: true }
    }
    case 'DELETE_NODE': {
      const s = pushHistory(state)
      return { ...s, document: { ...s.document, body: findAndUpdateNode(s.document.body, action.payload, () => null) }, isDirty: true, selectedNodeId: state.selectedNodeId === action.payload ? null : state.selectedNodeId }
    }
    case 'MOVE_NODE': {
      const s = pushHistory(state)
      let movedNode: EmailNode | null = null
      const bodyWithout = findAndUpdateNode(s.document.body, action.payload.nodeId, (n) => { movedNode = n; return null })
      if (!movedNode) return state
      return { ...s, document: { ...s.document, body: insertNode(bodyWithout, movedNode, action.payload.targetParentId, action.payload.index) }, isDirty: true }
    }
    case 'SELECT_NODE':
      return { ...state, selectedNodeId: action.payload }
    case 'HOVER_NODE':
      return { ...state, hoveredNodeId: action.payload }
    case 'SET_BRAND_PACK':
      return { ...state, activeBrandPack: action.payload.pack, resolvedTokens: action.payload.tokens, componentPresets: action.payload.presets }
    case 'SET_DEVICE_MODE':
      return { ...state, deviceMode: action.payload }
    case 'UPDATE_SETTINGS': {
      const s = pushHistory(state)
      return { ...s, document: { ...s.document, settings: { ...s.document.settings, ...action.payload } }, isDirty: true }
    }
    case 'UPDATE_METADATA':
      return { ...state, document: { ...state.document, metadata: { ...state.document.metadata, ...action.payload } }, isDirty: true }
    case 'SET_VARIABLES': {
      const s = pushHistory(state)
      return { ...s, document: { ...s.document, variables: action.payload }, isDirty: true }
    }
    case 'UNDO':
      if (state.historyIndex <= 0) return state
      return { ...state, document: JSON.parse(JSON.stringify(state.history[state.historyIndex - 1])), historyIndex: state.historyIndex - 1, isDirty: true }
    case 'REDO':
      if (state.historyIndex >= state.history.length - 1) return state
      return { ...state, document: JSON.parse(JSON.stringify(state.history[state.historyIndex + 1])), historyIndex: state.historyIndex + 1, isDirty: true }
    case 'MARK_CLEAN':
      return { ...state, isDirty: false }
    default:
      return state
  }
}

interface BuilderContextType {
  state: BuilderState
  dispatch: React.Dispatch<BuilderAction>
  addNode: (node: EmailNode, parentId?: string, index?: number) => void
  updateNode: (nodeId: string, updates: Partial<EmailNode>) => void
  deleteNode: (nodeId: string) => void
  selectNode: (nodeId: string | null) => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
}

const BuilderContext = createContext<BuilderContextType | null>(null)

const initialState: BuilderState = {
  document: createDefaultDocument(),
  selectedNodeId: null,
  hoveredNodeId: null,
  activeBrandPack: null,
  resolvedTokens: null,
  componentPresets: null,
  isDirty: false,
  deviceMode: 'desktop',
  history: [createDefaultDocument()],
  historyIndex: 0,
}

export function BuilderProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState)

  const addNode = useCallback((node: EmailNode, parentId?: string, index?: number) => {
    dispatch({ type: 'ADD_NODE', payload: { node, parentId, index } })
  }, [])

  const updateNode = useCallback((nodeId: string, updates: Partial<EmailNode>) => {
    dispatch({ type: 'UPDATE_NODE', payload: { nodeId, updates } })
  }, [])

  const deleteNode = useCallback((nodeId: string) => {
    dispatch({ type: 'DELETE_NODE', payload: nodeId })
  }, [])

  const selectNode = useCallback((nodeId: string | null) => {
    dispatch({ type: 'SELECT_NODE', payload: nodeId })
  }, [])

  const undo = useCallback(() => dispatch({ type: 'UNDO' }), [])
  const redo = useCallback(() => dispatch({ type: 'REDO' }), [])

  return (
    <BuilderContext.Provider value={{
      state, dispatch, addNode, updateNode, deleteNode, selectNode, undo, redo,
      canUndo: state.historyIndex > 0,
      canRedo: state.historyIndex < state.history.length - 1,
    }}>
      {children}
    </BuilderContext.Provider>
  )
}

export function useBuilder() {
  const ctx = useContext(BuilderContext)
  if (!ctx) throw new Error('useBuilder must be used within BuilderProvider')
  return ctx
}
