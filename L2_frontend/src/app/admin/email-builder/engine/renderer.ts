/**
 * Email HTML Renderer
 * Resolves tokens, then generates table-based email-safe HTML with inline CSS
 */

import type { EmailDocument, EmailNode, StyleValue } from '../types'
import type { DesignTokens } from '@/lib/api/types'
import { resolveToken, resolveStyles } from './token-resolver'

function stylesToInline(styles: Record<string, string>): string {
  return Object.entries(styles)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k.replace(/([A-Z])/g, '-$1').toLowerCase()}:${v}`)
    .join(';')
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function renderNode(node: EmailNode, tokens: DesignTokens | null, depth: number): string {
  if (depth > 10) return '<!-- max nesting -->'
  const resolved = resolveStyles(node.styles || {}, tokens)

  switch (node.type) {
    case 'text':
      return `<tr><td style="${stylesToInline(resolved)}">${node.props.content || ''}</td></tr>`
    case 'heading': {
      const tag = (node.props.level as string) || 'h2'
      return `<tr><td style="${stylesToInline(resolved)}"><${tag} style="margin:0;${stylesToInline(resolved)}">${escapeHtml(String(node.props.text || ''))}</${tag}></td></tr>`
    }
    case 'image': {
      const src = String(node.props.src || '')
      const alt = escapeHtml(String(node.props.alt || ''))
      const width = node.props.width ? ` width="${node.props.width}"` : ''
      return `<tr><td style="${stylesToInline(resolved)}"><img src="${src}" alt="${alt}"${width} style="display:block;max-width:100%;height:auto;" /></td></tr>`
    }
    case 'button': {
      const href = String(node.props.href || '#')
      const text = escapeHtml(String(node.props.text || 'Click here'))
      return `<tr><td style="${stylesToInline(resolved)}"><table cellpadding="0" cellspacing="0" border="0"><tr><td style="${stylesToInline(resolved)}"><a href="${href}" target="_blank" style="${stylesToInline(resolved)};display:inline-block;text-decoration:none;">${text}</a></td></tr></table></td></tr>`
    }
    case 'divider':
      return `<tr><td style="padding:${resolved.padding || '10px 0'}"><hr style="border:none;border-top:${resolved.borderTop || '1px solid #cccccc'};margin:0;" /></td></tr>`
    case 'spacer':
      return `<tr><td style="height:${resolved.height || '20px'};line-height:${resolved.height || '20px'};font-size:1px;">&nbsp;</td></tr>`
    case 'columns': {
      const children = node.children || []
      const colWidth = Math.floor(100 / Math.max(children.length, 1))
      const cols = children.map((child) =>
        `<td style="width:${colWidth}%;vertical-align:top;${stylesToInline(resolveStyles(child.styles || {}, tokens))}"><table width="100%" cellpadding="0" cellspacing="0" border="0">${(child.children || []).map((c) => renderNode(c, tokens, depth + 1)).join('')}</table></td>`
      ).join('')
      return `<tr><td style="${stylesToInline(resolved)}"><table width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${cols}</tr></table></td></tr>`
    }
    case 'section': {
      const inner = (node.children || []).map((c) => renderNode(c, tokens, depth + 1)).join('')
      return `<tr><td style="${stylesToInline(resolved)}"><table width="100%" cellpadding="0" cellspacing="0" border="0">${inner}</table></td></tr>`
    }
    case 'footer':
      return `<tr><td style="${stylesToInline(resolved)}">${node.props.content || ''}</td></tr>`
    case 'social': {
      const links = (node.props.links as Array<{ platform: string; url: string }>) || []
      const linkHtml = links.map((l) => `<a href="${l.url}" target="_blank" style="margin:0 4px;">${escapeHtml(l.platform)}</a>`).join(' ')
      return `<tr><td style="${stylesToInline(resolved)};text-align:center;">${linkHtml}</td></tr>`
    }
    case 'video':
      return `<tr><td style="${stylesToInline(resolved)}"><a href="${String(node.props.videoUrl || '#')}" target="_blank"><img src="${String(node.props.thumbnailUrl || '')}" alt="Video" style="display:block;max-width:100%;" /></a></td></tr>`
    case 'menu': {
      const items = (node.props.items as Array<{ label: string; href: string }>) || []
      const menuHtml = items.map((item) => `<a href="${item.href}" target="_blank" style="margin:0 8px;text-decoration:none;color:${resolved.color || '#333333'};">${escapeHtml(item.label)}</a>`).join(' | ')
      return `<tr><td style="${stylesToInline(resolved)};text-align:center;">${menuHtml}</td></tr>`
    }
    case 'preheader':
      return `<tr><td style="display:none !important;visibility:hidden;mso-hide:all;font-size:1px;color:#ffffff;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;">${escapeHtml(String(node.props.text || ''))}</td></tr>`
    case 'raw-html':
      return `<tr><td style="${stylesToInline(resolved)}">${node.props.html || ''}</td></tr>`
    case 'variable-block':
      return `<tr><td style="${stylesToInline(resolved)}">{{${String(node.props.variableName || 'variable')}}}</td></tr>`
    default:
      return `<tr><td style="${stylesToInline(resolved)}">${(node.children || []).map((c) => renderNode(c, tokens, depth + 1)).join('')}</td></tr>`
  }
}

export function renderDocument(doc: EmailDocument, tokens: DesignTokens | null): string {
  if (!doc.body.length) {
    return '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body></body></html>'
  }

  const bgColor = resolveToken(doc.settings.backgroundColor, tokens)
  const textColor = resolveToken(doc.settings.textColor, tokens)
  const fontFamily = resolveToken(doc.settings.fontFamily, tokens)

  const bodyHtml = doc.body.map((node) => renderNode(node, tokens, 0)).join('\n')

  return `<!DOCTYPE html>
<html lang="${doc.metadata.locale || 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;}table{border-collapse:collapse;}img{border:0;line-height:100%;outline:none;text-decoration:none;}</style>
</head>
<body style="margin:0;padding:0;background-color:${bgColor};color:${textColor};font-family:${fontFamily};font-size:${doc.settings.fontSize};line-height:${doc.settings.lineHeight};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${bgColor};">
<tr><td align="center" style="padding:20px 0;">
<table role="presentation" width="${doc.settings.maxWidth}" cellpadding="0" cellspacing="0" border="0" style="max-width:${doc.settings.maxWidth}px;width:100%;background-color:#ffffff;">
${bodyHtml}
</table>
</td></tr>
</table>
</body>
</html>`
}
