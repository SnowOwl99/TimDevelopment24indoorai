/**
 * Email Builder Core Types
 * Token-driven document model where style values can reference brand pack tokens
 */

export type StyleValue = string

export interface EmailDocument {
  metadata: {
    name: string
    description?: string
    category?: string
    locale?: string
  }
  brandPackId?: string | null
  themeOverrides?: Record<string, StyleValue>
  variables: VariableDefinition[]
  preheader?: string
  body: EmailNode[]
  settings: EmailSettings
}

export interface EmailNode {
  id: string
  type: string
  props: Record<string, unknown>
  styles: Record<string, StyleValue>
  preset?: string
  children?: EmailNode[]
  condition?: ConditionalRule
  responsiveOverrides?: Record<string, Record<string, StyleValue>>
}

export interface EmailSettings {
  maxWidth: number
  backgroundColor: StyleValue
  fontFamily: StyleValue
  fontSize: string
  lineHeight: string
  textColor: StyleValue
}

export interface VariableDefinition {
  name: string
  label: string
  defaultValue: string
  type: 'text' | 'url' | 'date' | 'number'
}

export interface ConditionalRule {
  variable: string
  operator: 'equals' | 'not_equals' | 'contains' | 'exists'
  value?: string
}

export interface BlockDefinition {
  type: string
  label: string
  icon: string
  category: 'content' | 'layout' | 'media' | 'interactive' | 'advanced'
  defaultProps: Record<string, unknown>
  defaultStyles: Record<string, StyleValue>
  availablePresets?: string[]
  canHaveChildren?: boolean
  allowedChildren?: string[]
}

export interface BlockCategory {
  id: string
  label: string
  blocks: BlockDefinition[]
}

export function createDefaultDocument(): EmailDocument {
  return {
    metadata: { name: 'Untitled Template', category: 'system', locale: 'nl' },
    brandPackId: null,
    variables: [],
    preheader: '',
    body: [],
    settings: {
      maxWidth: 600,
      backgroundColor: 'color.background',
      fontFamily: 'typography.body.fontFamily',
      fontSize: '16px',
      lineHeight: '1.5',
      textColor: 'color.text',
    },
  }
}

let _nodeIdCounter = 0
export function generateNodeId(): string {
  return `node_${Date.now()}_${++_nodeIdCounter}`
}
