'use client'

import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { X, Plus, Folder, Repeat, Trash2, Pencil, Check } from 'lucide-react'
import type { FinanceTask } from '../types'
import type { ColumnId } from '../types'
import { COLUMN_IDS, COLUMN_LABELS, RECURRENCE_LABELS, isAssigneeUserId, ASSIGNEE_UNASSIGNED_VALUE } from '../types'
import type { RecurrenceRule } from '../recurrence'
import { recurrenceRuleToLabel } from '../recurrence'
import { RecurrenceRuleEditor } from './RecurrenceRuleEditor'

export interface TaskDrawerProps {
  task: FinanceTask
  /** All tasks (used to resolve template for recurring instances). */
  tasks?: FinanceTask[]
  getStreamLabel: (id: string) => string
  getAssigneeLabel: (assigneeId: string) => string
  streamsList: { id: string; label: string }[]
  assigneeOptions: { value: string; label: string }[]
  parentTitleById: Record<string, string>
  subtasksByParentId: Record<string, FinanceTask[]>
  onClose: () => void
  onSelectTask: (taskId: string) => void
  onAddSubtask: (parentId: string) => void
  onUpdateTask: (taskId: string, patch: Record<string, unknown>) => Promise<void>
  /** Called when user clicks Delete; pass full task so parent can show recurring scope modal if needed. */
  onRequestDelete: (task: FinanceTask) => void
  /** Optional contextual actions rendered above the destructive footer. */
  extraActions?: React.ReactNode
}

export function TaskDrawer({
  task: selectedTask,
  tasks = [],
  getStreamLabel,
  getAssigneeLabel,
  streamsList,
  assigneeOptions,
  parentTitleById,
  subtasksByParentId,
  onClose,
  onSelectTask,
  onAddSubtask,
  onUpdateTask,
  onRequestDelete,
  extraActions,
}: TaskDrawerProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [showRecurrenceScopeDialog, setShowRecurrenceScopeDialog] = useState(false)
  const [pendingPatch, setPendingPatch] = useState<Record<string, unknown> | null>(null)

  const isInstance = Boolean(selectedTask.recurrence_series_id)
  const templateTask = isInstance && tasks.length && selectedTask.recurrence_series_id
    ? tasks.find(
        (t) =>
          t.id != null &&
          selectedTask.recurrence_series_id != null &&
          String(t.id).toLowerCase() === String(selectedTask.recurrence_series_id).toLowerCase()
      ) ?? null
    : null
  /** Label for recurring series (from template when available, else instance’s own recurrence or “Repeating”). */
  const recurringSeriesLabel =
    templateTask != null
      ? templateTask.recurrence_rule
        ? recurrenceRuleToLabel(templateTask.recurrence_rule)
        : RECURRENCE_LABELS[templateTask.recurrence]
      : selectedTask.recurrence_rule
        ? recurrenceRuleToLabel(selectedTask.recurrence_rule)
        : selectedTask.recurrence && selectedTask.recurrence !== 'none'
          ? RECURRENCE_LABELS[selectedTask.recurrence]
          : 'Repeating'
  const isTemplateRecurring =
    !selectedTask.recurrence_series_id &&
    (selectedTask.recurrence !== 'none' || Boolean(selectedTask.recurrence_rule))
  const [editForm, setEditForm] = useState({
    title: '',
    contextSubtitle: '',
    stream: '',
    assignee: '',
    dueDate: '',
    priority: 'medium' as 'low' | 'medium' | 'high',
    blocked: false,
    recurrence: 'none' as FinanceTask['recurrence'],
    recurrenceRule: null as RecurrenceRule | null,
    columnId: 'todo' as ColumnId,
  })

  useEffect(() => {
    setEditForm({
      title: selectedTask.title,
      contextSubtitle: selectedTask.contextSubtitle || '',
      stream: selectedTask.stream,
      assignee: selectedTask.assignee?.trim() || ASSIGNEE_UNASSIGNED_VALUE,
      dueDate: selectedTask.dueDate || '',
      priority: selectedTask.priority,
      blocked: selectedTask.blocked,
      recurrence: selectedTask.recurrence,
      recurrenceRule: selectedTask.recurrence_rule ?? null,
      columnId: selectedTask.columnId,
    })
    setIsEditing(false)
  }, [selectedTask.id, selectedTask.title, selectedTask.contextSubtitle, selectedTask.stream, selectedTask.assignee, selectedTask.dueDate, selectedTask.priority, selectedTask.blocked, selectedTask.recurrence, selectedTask.recurrence_rule, selectedTask.columnId])

  const recurrenceRuleToSimple = (rule: RecurrenceRule): FinanceTask['recurrence'] => {
    switch (rule.frequency) {
      case 'DAILY': return 'daily'
      case 'WEEKLY': return 'weekly'
      case 'MONTHLY': return 'monthly'
      case 'YEARLY': return 'yearly'
      default: return 'monthly'
    }
  }

  const buildPatch = (): Record<string, unknown> => {
    const recurrence = (selectedTask.taskType === 'project' || selectedTask.taskType === 'task')
      ? (editForm.recurrenceRule ? recurrenceRuleToSimple(editForm.recurrenceRule) : editForm.recurrence)
      : undefined
    const patch: Record<string, unknown> = {
      title: editForm.title.trim(),
      context_subtitle: editForm.contextSubtitle.trim() || null,
      stream_key: editForm.stream,
      assignee_user_id: selectedTask.taskType === 'project' ? null : (isAssigneeUserId(editForm.assignee) ? editForm.assignee : null),
      due_date: editForm.dueDate || null,
      priority: editForm.priority,
      blocked: editForm.blocked,
      column_id: editForm.columnId,
    }
    if (selectedTask.taskType === 'project' || selectedTask.taskType === 'task') {
      patch.recurrence = recurrence
      if (editForm.recurrenceRule) patch.recurrence_rule = JSON.stringify(editForm.recurrenceRule)
    }
    return patch
  }

  /** True if the only change is status (column_id). Status always applies to this instance only; no dialog. */
  const isStatusOnlyChange =
    editForm.columnId !== selectedTask.columnId &&
    editForm.title.trim() === (selectedTask.title ?? '').trim() &&
    editForm.contextSubtitle.trim() === (selectedTask.contextSubtitle ?? '').trim() &&
    editForm.stream === selectedTask.stream &&
    editForm.assignee === (selectedTask.assignee?.trim() || ASSIGNEE_UNASSIGNED_VALUE) &&
    (editForm.dueDate || null) === (selectedTask.dueDate || null) &&
    editForm.priority === selectedTask.priority &&
    editForm.blocked === selectedTask.blocked &&
    editForm.recurrence === selectedTask.recurrence &&
    (editForm.recurrenceRule == null ? selectedTask.recurrence_rule == null : JSON.stringify(editForm.recurrenceRule) === JSON.stringify(selectedTask.recurrence_rule ?? null))

  const handleSave = async () => {
    const patch = buildPatch()
    // Status-only change: always apply to this occurrence only; never show "apply to all future?".
    if (isStatusOnlyChange) {
      await submitPatch(patch, false)
      setIsEditing(false)
      return
    }
    const isRecurring =
      !!selectedTask.recurrence_rule ||
      !!editForm.recurrenceRule ||
      (selectedTask.recurrence && selectedTask.recurrence !== 'none') ||
      (editForm.recurrence && editForm.recurrence !== 'none')
    if (isRecurring) {
      setPendingPatch(patch)
      setShowRecurrenceScopeDialog(true)
      return
    }
    await submitPatch(patch, false)
    setIsEditing(false)
  }

  const submitPatch = async (patch: Record<string, unknown>, applyToAllFuture: boolean) => {
    setSaving(true)
    try {
      await onUpdateTask(selectedTask.id, applyToAllFuture ? { ...patch, apply_to_all_future: true } : patch)
      setShowRecurrenceScopeDialog(false)
      setPendingPatch(null)
      setIsEditing(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
    <Dialog open={showRecurrenceScopeDialog} onOpenChange={(open) => { if (!open) { setShowRecurrenceScopeDialog(false); setPendingPatch(null) } }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Recurring task</DialogTitle>
          <DialogDescription>
            Apply changes to this instance only, or to this and all future instances? Past occurrences are never changed.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="outline"
            onClick={() => pendingPatch && submitPatch(pendingPatch, false)}
            disabled={saving}
          >
            This instance only
          </Button>
          <Button
            onClick={() => pendingPatch && submitPatch(pendingPatch, true)}
            disabled={saving}
          >
            This and all future
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <div className="fixed top-[7rem] right-4 bottom-4 w-[340px] z-40 flex flex-col rounded-lg border bg-card shadow-lg">
      <div className="flex items-center justify-between p-3 border-b border-border">
        <span className="text-sm font-medium">Task details</span>
        <div className="flex items-center gap-1">
          {!isEditing ? (
            <Button variant="ghost" size="sm" className="h-8 gap-1" onClick={() => setIsEditing(true)}>
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </Button>
          ) : (
            <Button variant="ghost" size="sm" className="h-8 gap-1" onClick={handleSave} disabled={saving || !editForm.title.trim()}>
              <Check className="h-3.5 w-3.5" />
              {saving ? 'Saving…' : 'Save'}
            </Button>
          )}
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {isEditing ? (
          <div className="space-y-3">
            <div className="grid gap-2">
              <Label>Title</Label>
              <Input
                value={editForm.title}
                onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Task title"
                className="text-sm"
              />
            </div>
            <div className="grid gap-2">
              <Label>Context subtitle (optional)</Label>
              <Input
                value={editForm.contextSubtitle}
                onChange={(e) => setEditForm((f) => ({ ...f, contextSubtitle: e.target.value }))}
                placeholder="e.g. 8 invoices"
                className="text-sm"
              />
            </div>
            {selectedTask.taskType !== 'subtask' && (
              <div className="grid gap-2">
                <Label>Stream</Label>
                <Select value={editForm.stream} onValueChange={(v) => setEditForm((f) => ({ ...f, stream: v }))}>
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[10000]">
                    {streamsList.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {selectedTask.taskType !== 'project' && (
              <div className="grid gap-2">
                <Label>Assignee</Label>
                <Select value={editForm.assignee} onValueChange={(v) => setEditForm((f) => ({ ...f, assignee: v }))}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Select assignee" />
                  </SelectTrigger>
                  <SelectContent className="z-[10000]">
                    {assigneeOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid gap-2">
              <Label>Due date</Label>
              <Input
                type="date"
                value={editForm.dueDate}
                onChange={(e) => setEditForm((f) => ({ ...f, dueDate: e.target.value }))}
                className="text-sm h-9"
              />
            </div>
            <div className="grid gap-2">
              <Label>Status</Label>
              <Select value={editForm.columnId} onValueChange={(v) => setEditForm((f) => ({ ...f, columnId: v as ColumnId }))}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-[10000]">
                  {COLUMN_IDS.map((colId) => (
                    <SelectItem key={colId} value={colId}>
                      {COLUMN_LABELS[colId]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>Priority</Label>
              <Select value={editForm.priority} onValueChange={(v) => setEditForm((f) => ({ ...f, priority: v as 'low' | 'medium' | 'high' }))}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-[10000]">
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {isInstance && (
              <p className="text-xs text-muted-foreground">
                Part of a recurring series. Edits apply to this occurrence only.
              </p>
            )}
            {(selectedTask.taskType === 'project' || selectedTask.taskType === 'task') && !isInstance && (
              <RecurrenceRuleEditor
                value={editForm.recurrenceRule ?? null}
                onChange={(rule) =>
                  setEditForm((f) => ({
                    ...f,
                    recurrenceRule: rule,
                    recurrence: rule
                      ? (rule.frequency === 'DAILY' ? 'daily' : rule.frequency === 'WEEKLY' ? 'weekly' : rule.frequency === 'MONTHLY' ? 'monthly' : 'yearly')
                      : 'none',
                  }))
                }
                showTimeOfDay
              />
            )}
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="drawer-edit-blocked"
                checked={editForm.blocked}
                onChange={(e) => setEditForm((f) => ({ ...f, blocked: e.target.checked }))}
                className="rounded border-input"
              />
              <Label htmlFor="drawer-edit-blocked" className="cursor-pointer text-sm">
                Blocked
              </Label>
            </div>
          </div>
        ) : (
          <>
            <div>
              <h3 className="font-semibold text-foreground">{selectedTask.title}</h3>
              {selectedTask.contextSubtitle && (
                <p className="text-sm text-muted-foreground mt-1">{selectedTask.contextSubtitle}</p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge variant="secondary">{getStreamLabel(selectedTask.stream)}</Badge>
              <Badge variant="outline">{COLUMN_LABELS[selectedTask.columnId]}</Badge>
              <Badge variant="outline" className="capitalize">
                {selectedTask.priority}
              </Badge>
              {selectedTask.taskType === 'project' && (
                <Badge variant="secondary" className="gap-1">
                  <Folder className="h-3 w-3" />
                  Project
                </Badge>
              )}
              {selectedTask.taskType === 'subtask' &&
                selectedTask.parentId &&
                parentTitleById[selectedTask.parentId] && (
                  <Badge variant="outline">
                    Subtask of {parentTitleById[selectedTask.parentId]}
                  </Badge>
                )}
              {isInstance && (
                <Badge variant="outline" className="gap-1">
                  <Repeat className="h-3 w-3" />
                  Part of series: {recurringSeriesLabel}
                </Badge>
              )}
              {!isInstance && (selectedTask.recurrence_rule || (selectedTask.recurrence && selectedTask.recurrence !== 'none')) && (
                <Badge variant="outline" className="gap-1">
                  <Repeat className="h-3 w-3" />
                  {selectedTask.recurrence_rule
                    ? recurrenceRuleToLabel(selectedTask.recurrence_rule)
                    : RECURRENCE_LABELS[selectedTask.recurrence]}
                </Badge>
              )}
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Owner</dt>
              <dd>{selectedTask.owner}</dd>
              <dt className="text-muted-foreground">Assignee</dt>
              <dd>{selectedTask.taskType === 'project' ? 'Team (see subtasks)' : getAssigneeLabel(selectedTask.assignee)}</dd>
              <dt className="text-muted-foreground">Due</dt>
              <dd>{selectedTask.dueDate ?? '—'}</dd>
              {(isInstance || (selectedTask.recurrence !== 'none' || selectedTask.recurrence_rule)) && (
                <>
                  <dt className="text-muted-foreground">Repeat</dt>
                  <dd>
                    {isInstance
                      ? `Part of series: ${recurringSeriesLabel}`
                      : selectedTask.recurrence_rule
                        ? recurrenceRuleToLabel(selectedTask.recurrence_rule)
                        : RECURRENCE_LABELS[selectedTask.recurrence]}
                  </dd>
                </>
              )}
              <dt className="text-muted-foreground">Blocked</dt>
              <dd>{selectedTask.blocked ? 'Yes' : 'No'}</dd>
              {selectedTask.linkedObjects.length > 0 && (
                <>
                  <dt className="text-muted-foreground">Linked</dt>
                  <dd>{selectedTask.linkedObjects.join(', ')}</dd>
                </>
              )}
            </dl>
            {selectedTask.taskType === 'project' && (
              <div className="pt-2 border-t border-border">
                <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
                  Subtasks ({subtasksByParentId[selectedTask.id]?.length ?? 0})
                </h4>
                <ul className="space-y-1.5">
                  {(subtasksByParentId[selectedTask.id] ?? [])
                    .sort((a, b) => a.createdAt - b.createdAt)
                    .map((st) => (
                      <li key={st.id}>
                        <button
                          type="button"
                          onClick={() => onSelectTask(st.id)}
                          className="w-full text-left rounded border border-border bg-muted/30 px-2 py-1.5 text-sm hover:bg-muted/50 flex items-center justify-between gap-2"
                        >
                          <span className="truncate font-medium">{st.title}</span>
                          <span className="text-xs text-muted-foreground shrink-0">
                            {getAssigneeLabel(st.assignee)} · {COLUMN_LABELS[st.columnId]}
                          </span>
                        </button>
                      </li>
                    ))}
                </ul>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2 w-full"
                  onClick={() => onAddSubtask(selectedTask.id)}
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Add subtask
                </Button>
              </div>
            )}
            {selectedTask.stream === 'invoices' && selectedTask.vendor && (
              <div className="pt-2 border-t border-border">
                <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
                  Invoices
                </h4>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                  <dt className="text-muted-foreground">Vendor</dt>
                  <dd>{selectedTask.vendor}</dd>
                </dl>
              </div>
            )}
            {selectedTask.stream === 'payroll' && selectedTask.signOffRequired != null && (
              <div className="pt-2 border-t border-border">
                <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
                  Payroll
                </h4>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                  <dt className="text-muted-foreground">Sign-off required</dt>
                  <dd>{selectedTask.signOffRequired ? 'Yes' : 'No'}</dd>
                </dl>
              </div>
            )}
            {selectedTask.stream === 'automations' &&
              (selectedTask.jobName || selectedTask.lastRun != null) && (
              <div className="pt-2 border-t border-border">
                <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
                  Automation
                </h4>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                  {selectedTask.jobName && (
                    <>
                      <dt className="text-muted-foreground">Job</dt>
                      <dd>{selectedTask.jobName}</dd>
                    </>
                  )}
                  {selectedTask.lastRun && (
                    <>
                      <dt className="text-muted-foreground">Last run</dt>
                      <dd>{selectedTask.lastRun}</dd>
                    </>
                  )}
                  {selectedTask.errorCount != null && (
                    <>
                      <dt className="text-muted-foreground">Errors</dt>
                      <dd>{selectedTask.errorCount}</dd>
                    </>
                  )}
                </dl>
              </div>
            )}
            {selectedTask.stream === 'month-close' &&
              (selectedTask.checklistDone != null || selectedTask.checklistTotal != null) && (
              <div className="pt-2 border-t border-border">
                <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
                  Month close
                </h4>
                <p className="text-sm">
                  Checklist: {selectedTask.checklistDone ?? 0} / {selectedTask.checklistTotal ?? 0}
                </p>
              </div>
            )}
          </>
        )}
      </div>
      {extraActions ? <div className="px-3 pb-3">{extraActions}</div> : null}
      <div className="p-3 border-t border-border">
        <Button
          variant="destructive"
          size="sm"
          className="w-full"
          onClick={() => onRequestDelete(selectedTask)}
        >
          <Trash2 className="h-4 w-4 mr-2" />
          Delete task
        </Button>
      </div>
    </div>
    </>
  )
}
