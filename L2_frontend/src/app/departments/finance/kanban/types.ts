/**
 * Finance Kanban – shared types and constants
 */

import type { RecurrenceRule } from './recurrence'

export type StreamId = 'all' | string

export const INITIAL_STREAMS_LIST: { id: string; label: string }[] = [
  { id: 'invoices', label: 'Invoices' },
  { id: 'payroll', label: 'Payroll' },
  { id: 'administration', label: 'Administration' },
  { id: 'automations', label: 'Automations' },
  { id: 'reporting-budget', label: 'Reporting / Budget' },
  { id: 'month-close', label: 'Month Close' },
]

export const CALENDAR_COLOR_PALETTE: { border: string; bg: string }[] = [
  { border: 'hsl(var(--chart-1))', bg: 'hsl(var(--chart-1) / 0.22)' },
  { border: 'hsl(var(--chart-2))', bg: 'hsl(var(--chart-2) / 0.22)' },
  { border: 'hsl(var(--chart-3))', bg: 'hsl(var(--chart-3) / 0.22)' },
  { border: 'hsl(var(--chart-4))', bg: 'hsl(var(--chart-4) / 0.22)' },
  { border: 'hsl(var(--chart-5))', bg: 'hsl(var(--chart-5) / 0.22)' },
  { border: 'hsl(280 55% 50%)', bg: 'hsl(280 55% 50% / 0.22)' },
]

// Board columns
export const COLUMN_IDS = ['todo', 'in-progress', 'done', 'under-review', 'approved'] as const
export type ColumnId = (typeof COLUMN_IDS)[number]

export const COLUMN_LABELS: Record<ColumnId, string> = {
  todo: 'To Do',
  'in-progress': 'In Progress',
  done: 'Done',
  'under-review': 'Under review',
  approved: 'Approved',
}

// View mode
export type ViewMode = 'board' | 'list' | 'planning'

// Task type & recurrence
export const TASK_TYPES = ['task', 'project', 'subtask'] as const
export type TaskType = (typeof TASK_TYPES)[number]

export const RECURRENCE_OPTIONS = ['none', 'daily', 'weekly', 'monthly', 'quarterly', 'yearly'] as const
export type Recurrence = (typeof RECURRENCE_OPTIONS)[number]

export const RECURRENCE_LABELS: Record<Recurrence, string> = {
  none: 'None',
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  yearly: 'Yearly',
}

/**
 * Recurrence behaviour (backend should implement):
 * - When a project is set to recurring (monthly/daily/etc), its subtasks inherit the same recurrence and due dates.
 * - For monthly recurrence on e.g. the 31st: use the last day of the month when the month has fewer days (28, 29, 30).
 * - When recurrence is set, the system should create instances for the next 2 years.
 * - When editing a recurring item (assignee, due date, description): prompt "This instance only or all future?"; if all, update consequent instances (API param: apply_to_all_future). Status changes apply only to the specific instance.
 */

/** Sentinel for "Unassigned" in Select (Radix forbids value=""). */
export const ASSIGNEE_UNASSIGNED_VALUE = '__unassigned__'

/** Single option when no department users are loaded (no permission, API error, or no users in department). Do not use placeholder names. */
export const ASSIGNEE_OPTIONS_WHEN_EMPTY = [{ value: ASSIGNEE_UNASSIGNED_VALUE, label: 'Unassigned' }] as const

/** True if s looks like a UUID (so safe to send as assignee_user_id to API). Returns false for ASSIGNEE_UNASSIGNED_VALUE and empty. */
export function isAssigneeUserId(s: string | null | undefined): boolean {
  if (!s || typeof s !== 'string' || s === ASSIGNEE_UNASSIGNED_VALUE) return false
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s.trim())
}

// Task model
export interface FinanceTask {
  id: string
  taskType: TaskType
  parentId: string | null
  title: string
  contextSubtitle: string
  stream: string
  subStream?: string
  columnId: ColumnId
  owner: string
  assignee: string
  dueDate: string | null
  priority: 'low' | 'medium' | 'high'
  blocked: boolean
  linkedObjects: string[]
  recurrence: Recurrence
  /** Full rule (anchors, interval, end condition). When set, use for display and API. */
  recurrence_rule?: RecurrenceRule | null
  /** When set, this task is an instance of a series (template task id). */
  recurrence_series_id?: string | null
  /** For instance tasks: occurrence date (YYYY-MM-DD). */
  occurrence_date?: string | null
  /** For instance subtasks: template subtask id this was generated from. */
  template_task_id?: string | null
  createdAt: number
  batchId?: string
  vendor?: string
  amount?: string
  payPeriod?: string
  signOffRequired?: boolean
  jobName?: string
  lastRun?: string
  errorCount?: number
  checklistDone?: number
  checklistTotal?: number
}

// Saved view
export interface SavedView {
  id: string
  name: string
  stream?: StreamId
  columnId?: ColumnId
  overdueOnly?: boolean
}

export const DEFAULT_SAVED_VIEWS: SavedView[] = [
  { id: 'v1', name: 'Payroll week', stream: 'payroll' },
  { id: 'v2', name: 'Month close - February', stream: 'month-close' },
  { id: 'v3', name: 'Overdue invoice approvals', stream: 'invoices', columnId: 'todo', overdueOnly: true },
  { id: 'v4', name: 'Automation failures', stream: 'automations' },
  { id: 'v5', name: 'Budget reviews', stream: 'reporting-budget' },
]
