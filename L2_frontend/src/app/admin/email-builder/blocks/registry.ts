/**
 * Block Registry
 * Defines all available block types with their default props, styles, and metadata.
 * String keys for forward-compatibility.
 */

import type { BlockDefinition } from '../types'

const BLOCK_DEFINITIONS: Map<string, BlockDefinition> = new Map()

function register(def: BlockDefinition) {
  BLOCK_DEFINITIONS.set(def.type, def)
}

// ─── Content Blocks ─────────────────────────────────────

register({
  type: 'text',
  label: 'Text',
  icon: 'Type',
  category: 'content',
  defaultProps: { content: '<p>Enter text here</p>' },
  defaultStyles: { padding: 'spacing.md', color: 'color.text', fontFamily: 'typography.body.fontFamily' },
})

register({
  type: 'heading',
  label: 'Heading',
  icon: 'Heading',
  category: 'content',
  defaultProps: { text: 'Heading', level: 'h2' },
  defaultStyles: { padding: 'spacing.md', color: 'color.text', fontFamily: 'typography.heading.fontFamily', fontWeight: '700' },
  availablePresets: ['h1', 'h2'],
})

register({
  type: 'button',
  label: 'Button',
  icon: 'MousePointer',
  category: 'interactive',
  defaultProps: { text: 'Click here', href: '#' },
  defaultStyles: { backgroundColor: 'color.primary', color: 'color.onPrimary', padding: 'spacing.sm spacing.lg', borderRadius: 'radii.md', fontFamily: 'typography.heading.fontFamily', textAlign: 'center' },
  availablePresets: ['primary', 'secondary'],
})

register({
  type: 'image',
  label: 'Image',
  icon: 'Image',
  category: 'media',
  defaultProps: { src: '', alt: '', width: 600 },
  defaultStyles: { padding: '0', textAlign: 'center' },
})

register({
  type: 'divider',
  label: 'Divider',
  icon: 'Minus',
  category: 'content',
  defaultProps: {},
  defaultStyles: { padding: 'spacing.md 0', borderTop: '1px solid #cccccc' },
})

register({
  type: 'spacer',
  label: 'Spacer',
  icon: 'ArrowUpDown',
  category: 'content',
  defaultProps: {},
  defaultStyles: { height: 'spacing.lg' },
})

// ─── Layout Blocks ──────────────────────────────────────

register({
  type: 'columns',
  label: 'Columns',
  icon: 'Columns',
  category: 'layout',
  defaultProps: { columnCount: 2 },
  defaultStyles: { padding: '0' },
  canHaveChildren: true,
})

register({
  type: 'section',
  label: 'Section',
  icon: 'Square',
  category: 'layout',
  defaultProps: {},
  defaultStyles: { padding: 'spacing.lg', backgroundColor: 'color.background' },
  canHaveChildren: true,
})

// ─── Media / Interactive ────────────────────────────────

register({
  type: 'video',
  label: 'Video',
  icon: 'Play',
  category: 'media',
  defaultProps: { videoUrl: '', thumbnailUrl: '' },
  defaultStyles: { padding: 'spacing.md', textAlign: 'center' },
})

register({
  type: 'social',
  label: 'Social Links',
  icon: 'Share2',
  category: 'interactive',
  defaultProps: { links: [{ platform: 'Instagram', url: '' }, { platform: 'Facebook', url: '' }] },
  defaultStyles: { padding: 'spacing.md', textAlign: 'center' },
})

register({
  type: 'menu',
  label: 'Menu / Nav',
  icon: 'Menu',
  category: 'interactive',
  defaultProps: { items: [{ label: 'Home', href: '#' }, { label: 'About', href: '#' }] },
  defaultStyles: { padding: 'spacing.sm', color: 'color.text' },
})

// ─── Special / Footer ───────────────────────────────────

register({
  type: 'footer',
  label: 'Footer',
  icon: 'AlignBottom',
  category: 'content',
  defaultProps: { content: '<p style="text-align:center;font-size:12px;color:#999999;">© {{company_name}} — {{unsubscribe_link}}</p>' },
  defaultStyles: { padding: 'spacing.lg', backgroundColor: 'color.surface', color: 'color.textLight' },
  availablePresets: ['minimal', 'full'],
})

register({
  type: 'preheader',
  label: 'Preheader',
  icon: 'EyeOff',
  category: 'advanced',
  defaultProps: { text: '' },
  defaultStyles: {},
})

// ─── Advanced ───────────────────────────────────────────

register({
  type: 'variable-block',
  label: 'Variable',
  icon: 'Code',
  category: 'advanced',
  defaultProps: { variableName: 'variable_name' },
  defaultStyles: { padding: 'spacing.sm' },
})

register({
  type: 'raw-html',
  label: 'Raw HTML',
  icon: 'FileCode',
  category: 'advanced',
  defaultProps: { html: '' },
  defaultStyles: { padding: '0' },
})

register({
  type: 'conditional',
  label: 'Conditional',
  icon: 'GitBranch',
  category: 'advanced',
  defaultProps: {},
  defaultStyles: {},
  canHaveChildren: true,
})

register({
  type: 'repeater',
  label: 'Repeater',
  icon: 'Repeat',
  category: 'advanced',
  defaultProps: { dataVariable: 'items' },
  defaultStyles: {},
  canHaveChildren: true,
})

// ─── Exports ────────────────────────────────────────────

export function getBlockDefinition(type: string): BlockDefinition | undefined {
  return BLOCK_DEFINITIONS.get(type)
}

export function getAllBlockDefinitions(): BlockDefinition[] {
  return Array.from(BLOCK_DEFINITIONS.values())
}

export function getBlocksByCategory(category: string): BlockDefinition[] {
  return getAllBlockDefinitions().filter((b) => b.category === category)
}
