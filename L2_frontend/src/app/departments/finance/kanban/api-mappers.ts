/**
 * Map kanban API responses to Finance Kanban UI types.
 */
import type { KanbanTask } from '@/lib/api/client'
import type { FinanceTask } from './types'
import type { ColumnId, Recurrence } from './types'
import type { RecurrenceRule } from './recurrence'

const COLUMN_IDS_SET = new Set<string>(['todo', 'in-progress', 'done', 'under-review', 'approved'])

function parseLinkedObjects(s: string | null): string[] {
  if (!s?.trim()) return []
  try {
    const parsed = JSON.parse(s) as unknown
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function parseRecurrenceRule(raw: unknown): RecurrenceRule | null {
  if (raw == null) return null
  if (typeof raw === 'object' && raw !== null && 'frequency' in raw) return raw as RecurrenceRule
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown
      return typeof parsed === 'object' && parsed !== null && 'frequency' in parsed
        ? (parsed as RecurrenceRule)
        : null
    } catch {
      return null
    }
  }
  return null
}

export function mapKanbanTaskToFinanceTask(api: KanbanTask): FinanceTask {
  const columnId = COLUMN_IDS_SET.has(api.column_id) ? (api.column_id as ColumnId) : 'todo'
  const recurrenceRule = parseRecurrenceRule(api.recurrence_rule)
  const recurrence: Recurrence = (api.recurrence as Recurrence) ?? 'none'
  return {
    id: api.task_id,
    taskType: api.task_type as FinanceTask['taskType'],
    parentId: api.parent_task_id,
    title: api.title,
    contextSubtitle: api.context_subtitle ?? '',
    stream: api.stream_key,
    columnId,
    owner: api.owner_display_name ?? api.owner_user_id ?? 'Finance',
    assignee: api.assignee_user_id ?? api.assignee_display_name ?? '',
    dueDate: api.due_date ? api.due_date.slice(0, 10) : null,
    priority: api.priority as FinanceTask['priority'],
    blocked: api.blocked,
    linkedObjects: parseLinkedObjects(api.linked_objects),
    recurrence,
    recurrence_rule: recurrenceRule ?? undefined,
    recurrence_series_id: api.recurrence_series_id ?? undefined,
    occurrence_date: api.occurrence_date ? api.occurrence_date.slice(0, 10) : undefined,
    template_task_id: api.template_task_id ?? undefined,
    createdAt: new Date(api.created_at).getTime(),
    batchId: api.batch_id ?? undefined,
    vendor: api.vendor ?? undefined,
    amount: api.amount ?? undefined,
    payPeriod: api.pay_period ?? undefined,
  }
}
