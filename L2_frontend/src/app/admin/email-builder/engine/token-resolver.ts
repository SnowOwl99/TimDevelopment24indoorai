/**
 * Token Resolution Engine
 * Resolves token references (e.g. "color.primary") against brand pack design tokens
 */

import type { DesignTokens } from '@/lib/api/types'
import type { StyleValue } from '../types'

const TOKEN_PATTERN = /^[a-z]+\.[a-zA-Z]+(\.[a-zA-Z]+)?$/

export function isTokenReference(value: StyleValue): boolean {
  return TOKEN_PATTERN.test(value)
}

export function resolveToken(value: StyleValue, tokens: DesignTokens | null): string {
  if (!tokens || !isTokenReference(value)) return value
  const parts = value.split('.')
  if (parts.length < 2) return value

  const category = parts[0]
  const key = parts[1]
  const subKey = parts[2]

  switch (category) {
    case 'color':
    case 'colors':
      return tokens.colors?.[key] ?? value
    case 'typography': {
      const typoEntry = tokens.typography?.[key]
      if (!typoEntry) return value
      if (subKey) return (typoEntry as Record<string, string>)[subKey] ?? value
      return typoEntry.fontFamily ?? value
    }
    case 'spacing':
      return tokens.spacing?.[key] ?? value
    case 'radii':
      return tokens.radii?.[key] ?? value
    case 'borders':
      return tokens.borders?.[key] ?? value
    default:
      return value
  }
}

export function resolveStyles(styles: Record<string, StyleValue>, tokens: DesignTokens | null): Record<string, string> {
  const resolved: Record<string, string> = {}
  for (const [prop, value] of Object.entries(styles)) {
    resolved[prop] = resolveToken(value, tokens)
  }
  return resolved
}

export function findUnresolvedTokens(styles: Record<string, StyleValue>, tokens: DesignTokens | null): string[] {
  if (!tokens) return []
  const unresolved: string[] = []
  for (const [, value] of Object.entries(styles)) {
    if (isTokenReference(value) && resolveToken(value, tokens) === value) {
      unresolved.push(value)
    }
  }
  return unresolved
}
