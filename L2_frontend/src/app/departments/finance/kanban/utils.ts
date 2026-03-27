/**
 * Finance Kanban – shared utilities
 */

import type { ColumnId } from './types'
import { Circle, Play, CheckCircle, Eye, BadgeCheck } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

/**
 * Effective column for a project based on its subtasks.
 * See RECURRENCE_LABELS / COLUMN_LABELS for column names.
 *
 * Rules (in order):
 * 1. Approved: every subtask is Approved.
 * 2. Under review: every subtask is Under review or Approved.
 * 3. Done: every subtask is Done, Under review, or Approved.
 * 4. In progress: at least one subtask is In progress, OR work has started
 *    (e.g. one in Done and one in To do = project is in progress).
 * 5. To do: all subtasks are still in To do.
 */
export function getEffectiveColumnIdForProject(
  subtasks: { columnId: ColumnId }[]
): ColumnId {
  if (subtasks.length === 0) return 'todo'
  const columnIds = subtasks.map((s) => s.columnId)
  if (columnIds.every((c) => c === 'approved')) return 'approved'
  if (columnIds.every((c) => c === 'under-review' || c === 'approved')) return 'under-review'
  if (columnIds.every((c) => c === 'done' || c === 'under-review' || c === 'approved')) return 'done'
  if (columnIds.some((c) => c === 'in-progress')) return 'in-progress'
  if (columnIds.some((c) => c === 'done' || c === 'under-review' || c === 'approved')) return 'in-progress' // work started
  return 'todo'
}

export function slugifyStreamId(label: string): string {
  return label
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'stream'
}

export function getStatusIconComponent(columnId: ColumnId): LucideIcon {
  switch (columnId) {
    case 'todo':
      return Circle
    case 'in-progress':
      return Play
    case 'done':
      return CheckCircle
    case 'under-review':
      return Eye
    case 'approved':
      return BadgeCheck
  }
}

export function isOverdue(due: string | null): boolean {
  if (!due) return false
  return new Date(due) < new Date() && due !== new Date().toISOString().slice(0, 10)
}

export function generateId(): string {
  return 't-' + Math.random().toString(36).slice(2, 11)
}
