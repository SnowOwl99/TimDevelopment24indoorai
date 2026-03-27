/**
 * Email Exporter
 * Exports the document as HTML or JSON
 */

import type { EmailDocument } from '../types'
import type { DesignTokens } from '@/lib/api/types'
import { renderDocument } from './renderer'

export function exportAsHtml(doc: EmailDocument, tokens: DesignTokens | null): string {
  return renderDocument(doc, tokens)
}

export function exportAsJson(doc: EmailDocument): string {
  return JSON.stringify(doc, null, 2)
}

export function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
