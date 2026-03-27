/**
 * Email Document Validator
 * Checks for issues in the document: broken links, missing images, unresolved tokens, etc.
 */

import type { EmailDocument, EmailNode } from '../types'
import type { DesignTokens } from '@/lib/api/types'
import { findUnresolvedTokens } from './token-resolver'
import { MAX_NESTING_DEPTH } from '../constants'

export interface ValidationIssue {
  severity: 'error' | 'warning' | 'info'
  nodeId?: string
  message: string
}

function validateNode(node: EmailNode, tokens: DesignTokens | null, depth: number, issues: ValidationIssue[]) {
  if (depth > MAX_NESTING_DEPTH) {
    issues.push({ severity: 'error', nodeId: node.id, message: `Nesting depth exceeds ${MAX_NESTING_DEPTH} levels` })
  }

  const unresolved = findUnresolvedTokens(node.styles || {}, tokens)
  for (const token of unresolved) {
    issues.push({ severity: 'warning', nodeId: node.id, message: `Unresolved token: ${token}` })
  }

  if (node.type === 'image' && !node.props.src) {
    issues.push({ severity: 'warning', nodeId: node.id, message: 'Image block has no source URL' })
  }
  if (node.type === 'image' && !node.props.alt) {
    issues.push({ severity: 'info', nodeId: node.id, message: 'Image missing alt text (accessibility)' })
  }
  if (node.type === 'button' && !node.props.href) {
    issues.push({ severity: 'warning', nodeId: node.id, message: 'Button has no link URL' })
  }
  if (node.type === 'button' && node.props.href && !(node.props.href as string).startsWith('http') && !(node.props.href as string).startsWith('{{')) {
    issues.push({ severity: 'warning', nodeId: node.id, message: 'Button link should be an absolute URL or variable' })
  }

  for (const child of node.children || []) {
    validateNode(child, tokens, depth + 1, issues)
  }
}

export function validateDocument(doc: EmailDocument, tokens: DesignTokens | null): ValidationIssue[] {
  const issues: ValidationIssue[] = []

  if (!doc.body.length) {
    issues.push({ severity: 'info', message: 'Document has no content blocks' })
  }

  if (doc.settings) {
    const settingsUnresolved = findUnresolvedTokens(doc.settings as unknown as Record<string, string>, tokens)
    for (const token of settingsUnresolved) {
      issues.push({ severity: 'warning', message: `Unresolved document setting token: ${token}` })
    }
  }

  for (const node of doc.body) {
    validateNode(node, tokens, 0, issues)
  }

  const bodyStr = JSON.stringify(doc)
  if (bodyStr.length > 2 * 1024 * 1024) {
    issues.push({ severity: 'error', message: 'Document exceeds 2MB size limit' })
  }

  return issues
}
