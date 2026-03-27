/**
 * Variable utilities for email templates
 * Shared parsing and extraction logic
 */

import type { VariableDefinition } from '../types'

const VARIABLE_REGEX = /\{\{([a-zA-Z_][a-zA-Z0-9_]*)\}\}/g

export function extractVariablesFromText(text: string): string[] {
  const matches = new Set<string>()
  let match
  while ((match = VARIABLE_REGEX.exec(text)) !== null) {
    matches.add(match[1])
  }
  return Array.from(matches)
}

export function parseVariableSchema(schema: string | null | undefined): VariableDefinition[] {
  if (!schema) return []
  try {
    const parsed = JSON.parse(schema)
    if (Array.isArray(parsed)) return parsed
    if (typeof parsed === 'object') {
      return Object.entries(parsed).map(([name, config]) => ({
        name,
        label: (config as Record<string, string>).label || name,
        defaultValue: (config as Record<string, string>).default || '',
        type: ((config as Record<string, string>).type as VariableDefinition['type']) || 'text',
      }))
    }
  } catch {
    // ignore
  }
  return []
}

export function serializeVariableSchema(variables: VariableDefinition[]): string {
  return JSON.stringify(variables)
}

export function injectVariables(text: string, values: Record<string, string>): string {
  return text.replace(VARIABLE_REGEX, (_, name) => values[name] ?? `{{${name}}}`)
}
