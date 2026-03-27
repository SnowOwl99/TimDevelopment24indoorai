/**
 * Email Builder Constants
 * Email-safe CSS constraints and defaults
 */

export const EMAIL_SAFE_FONTS = [
  'Arial, Helvetica, sans-serif',
  '"Helvetica Neue", Arial, sans-serif',
  'Georgia, "Times New Roman", serif',
  '"Times New Roman", Times, serif',
  'Verdana, Geneva, sans-serif',
  'Tahoma, Geneva, sans-serif',
  '"Trebuchet MS", Arial, sans-serif',
  '"Courier New", Courier, monospace',
  '"Open Sans", Arial, sans-serif',
]

export const EMAIL_SAFE_UNITS = ['px', '%', 'em'] as const

export const DEFAULT_COLORS = [
  '#000000', '#333333', '#666666', '#999999', '#CCCCCC', '#FFFFFF',
  '#FF0000', '#FF6600', '#FFCC00', '#00CC00', '#0066FF', '#9900FF',
]

export const BLOCK_CATEGORIES = [
  { id: 'content', label: 'Content' },
  { id: 'layout', label: 'Layout' },
  { id: 'media', label: 'Media' },
  { id: 'interactive', label: 'Interactive' },
  { id: 'advanced', label: 'Advanced' },
] as const

export const MAX_NESTING_DEPTH = 4
export const MAX_BODY_JSON_SIZE = 2 * 1024 * 1024
