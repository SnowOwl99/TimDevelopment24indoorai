'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { FinanceTask } from '../types'
import type { StreamId } from '../types'
import { ASSIGNEE_OPTIONS_WHEN_EMPTY, ASSIGNEE_UNASSIGNED_VALUE } from '../types'
import type { AddFormState } from '../useFinanceKanban'
import { RecurrenceRuleEditor } from './RecurrenceRuleEditor'

/** Minimal user shape for assignee dropdown (from Um.Users via L3/L4a) */
export interface AssigneeUser {
  user_id: string
  display_name?: string | null
  email: string
}

export interface AddCardDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  addSubtaskParentId: string | null
  addForm: AddFormState
  setAddForm: React.Dispatch<React.SetStateAction<AddFormState>>
  streamsList: { id: string; label: string }[]
  projectTasks: FinanceTask[]
  tasks: FinanceTask[]
  /** Users from Um.Users (GET /api/admin/users). When provided, assignee dropdown uses these; otherwise fallback list. */
  assigneeUsers?: AssigneeUser[]
  /** When adding a subtask, pass true to add to all future instances of a recurring parent. */
  onAdd: (addToAllFuture?: boolean) => void
  onCloseReset: () => void
}

export function AddCardDialog({
  open,
  onOpenChange,
  addSubtaskParentId,
  addForm,
  setAddForm,
  streamsList,
  projectTasks,
  tasks,
  assigneeUsers,
  onAdd,
  onCloseReset,
}: AddCardDialogProps) {
  const [showInstanceScopeDialog, setShowInstanceScopeDialog] = useState(false)
  const parentProject = addForm.parentId
    ? projectTasks.find((p) => p.id === addForm.parentId)
    : null
  const isParentRecurring =
    !!parentProject &&
    (!!parentProject.recurrence_rule || (parentProject.recurrence && parentProject.recurrence !== 'none'))

  const assigneeOptions =
    assigneeUsers && assigneeUsers.length > 0
      ? [
          { value: ASSIGNEE_UNASSIGNED_VALUE, label: 'Unassigned' },
          ...assigneeUsers.map((u) => ({ value: u.user_id, label: u.display_name?.trim() || u.email })),
        ]
      : [...ASSIGNEE_OPTIONS_WHEN_EMPTY]
  return (
    <Dialog
      open={open}
      onOpenChange={(open) => {
        onOpenChange(open)
        if (!open) {
          setShowInstanceScopeDialog(false)
          onCloseReset()
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{addSubtaskParentId ? 'Add subtask' : 'Add card'}</DialogTitle>
          <DialogDescription>
            {addForm.taskType === 'subtask'
              ? 'Subtask inherits stream from parent. Assign to a team member.'
              : addForm.taskType === 'project'
                ? 'Projects are team-owned; assign work via subtasks. Tasks and projects can be recurring.'
                : 'New cards go to To Do. Tasks and projects can be recurring (e.g. monthly close).'}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          {!addSubtaskParentId && (
            <div className="grid gap-2">
              <Label>Type</Label>
              <Select
                value={addForm.taskType}
                onValueChange={(v) =>
                  setAddForm((f) => ({
                    ...f,
                    taskType: v as AddFormState['taskType'],
                    parentId: v === 'subtask' ? f.parentId : null,
                    recurrence: (v === 'project' || v === 'task') ? f.recurrence : 'none',
                    recurrenceRule: (v === 'project' || v === 'task') ? f.recurrenceRule : null,
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-[10000]">
                  <SelectItem value="task">Task</SelectItem>
                  <SelectItem value="project">Project</SelectItem>
                  <SelectItem value="subtask">Subtask</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          {addForm.taskType === 'subtask' && (
            <div className="grid gap-2">
              <Label>Parent project</Label>
              <Select
                value={addForm.parentId ?? ''}
                onValueChange={(v) => {
                  const parent = tasks.find((t) => t.id === v)
                  setAddForm((f) => ({
                    ...f,
                    parentId: v || null,
                    stream: parent?.stream ?? f.stream,
                  }))
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select project" />
                </SelectTrigger>
                <SelectContent className="z-[10000]">
                  {projectTasks.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="grid gap-2">
            <Label htmlFor="add-title">Title</Label>
            <Input
              id="add-title"
              placeholder={
                addForm.taskType === 'subtask'
                  ? 'e.g. Bank reconciliation'
                  : 'e.g. Approve batch #2848'
              }
              value={addForm.title}
              onChange={(e) => setAddForm((f) => ({ ...f, title: e.target.value }))}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="add-context">Context subtitle (optional)</Label>
            <Input
              id="add-context"
              placeholder="e.g. 8 invoices"
              value={addForm.contextSubtitle}
              onChange={(e) => setAddForm((f) => ({ ...f, contextSubtitle: e.target.value }))}
            />
          </div>
          {addForm.taskType !== 'subtask' && (
            <div className="grid gap-2">
              <Label>Stream</Label>
              <Select
                value={addForm.stream}
                onValueChange={(v) =>
                  setAddForm((f) => ({ ...f, stream: v as Exclude<StreamId, 'all'> }))
                }
              >
                <SelectTrigger>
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
          {(addForm.taskType === 'project' || addForm.taskType === 'task') && (
            <RecurrenceRuleEditor
              value={addForm.recurrenceRule ?? null}
              onChange={(rule) =>
                setAddForm((f) => ({
                  ...f,
                  recurrenceRule: rule,
                  recurrence: rule ? (rule.frequency === 'DAILY' ? 'daily' : rule.frequency === 'WEEKLY' ? 'weekly' : rule.frequency === 'MONTHLY' ? 'monthly' : 'yearly') : 'none',
                }))
              }
            />
          )}
          {addForm.taskType !== 'project' && (
            <div className="grid gap-2">
              <Label>Assignee</Label>
              <Select
                value={addForm.assignee}
                onValueChange={(v) => setAddForm((f) => ({ ...f, assignee: v }))}
              >
                <SelectTrigger>
                  <SelectValue />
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
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="add-due">Due date (optional)</Label>
              <Input
                id="add-due"
                type="date"
                value={addForm.dueDate}
                onChange={(e) => setAddForm((f) => ({ ...f, dueDate: e.target.value }))}
              />
            </div>
            <div className="grid gap-2">
              <Label>Priority</Label>
              <Select
                value={addForm.priority}
                onValueChange={(v) =>
                  setAddForm((f) => ({ ...f, priority: v as FinanceTask['priority'] }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-[10000]">
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="add-blocked"
              checked={addForm.blocked}
              onChange={(e) => setAddForm((f) => ({ ...f, blocked: e.target.checked }))}
              className="rounded border-input"
            />
            <Label htmlFor="add-blocked" className="cursor-pointer">
              Blocked
            </Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              if (addForm.taskType === 'subtask' && isParentRecurring) {
                setShowInstanceScopeDialog(true)
              } else {
                onAdd()
              }
            }}
            disabled={
              !addForm.title.trim() ||
              (addForm.taskType === 'subtask' && !addForm.parentId)
            }
          >
            {addForm.taskType === 'subtask' ? 'Add subtask' : 'Add to To Do'}
          </Button>
        </DialogFooter>
      </DialogContent>

      <Dialog open={showInstanceScopeDialog} onOpenChange={setShowInstanceScopeDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add subtask to recurring project</DialogTitle>
            <DialogDescription>
              This project repeats. Add this subtask to this instance only, or to all future instances?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowInstanceScopeDialog(false)}>
              Cancel
            </Button>
            <Button variant="secondary" onClick={() => { setShowInstanceScopeDialog(false); onAdd(false); }}>
              This instance only
            </Button>
            <Button onClick={() => { setShowInstanceScopeDialog(false); onAdd(true); }}>
              All future instances
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  )
}
