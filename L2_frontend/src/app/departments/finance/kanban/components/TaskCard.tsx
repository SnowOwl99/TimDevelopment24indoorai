'use client'

import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { GripVertical, Trash2, AlertCircle, User, Clock, Link2, Folder, Repeat, Circle, ListChecks } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { FinanceTask, TaskType } from '../types'
import { RECURRENCE_LABELS } from '../types'
import { isOverdue } from '../utils'
import { recurrenceRuleToLabel } from '../recurrence'

/** Card styling by type: project = blue, task = default, subtask = amber */
const TASK_TYPE_STYLES: Record<TaskType, { border: string; bg: string; icon: typeof Folder }> = {
  project: { border: 'border-l-4 border-l-blue-500', bg: 'bg-blue-500/8', icon: Folder },
  task: { border: 'border-l-4 border-l-muted-foreground/40', bg: 'bg-card', icon: Circle },
  subtask: { border: 'border-l-4 border-l-amber-500', bg: 'bg-amber-500/8', icon: ListChecks },
}

export interface TaskCardProps {
  task: FinanceTask
  streamLabel: string
  /** Resolved display name for assignee (from Um.Users when available) */
  assigneeLabel: string
  subtaskCount?: number
  parentTitle?: string
  isDragging: boolean
  onDragStart: (e: React.DragEvent) => void
  onDragEnd: () => void
  onSelect: () => void
  onRemove: () => void
}

export function TaskCard(props: TaskCardProps) {
  const {
    task,
    streamLabel,
    assigneeLabel,
    subtaskCount,
    parentTitle,
    isDragging,
    onDragStart,
    onDragEnd,
    onSelect,
    onRemove,
  } = props
  const typeStyle = TASK_TYPE_STYLES[task.taskType]
  const TypeIcon = typeStyle.icon
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onSelect}
      className={cn(
        'group rounded-lg border border-border p-3 cursor-grab active:cursor-grabbing shadow-sm hover:shadow transition-shadow text-left',
        typeStyle.border,
        typeStyle.bg,
        isDragging && 'opacity-50 ring-2 ring-primary'
      )}
    >
      <div className="flex items-start gap-2">
        <GripVertical className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <TypeIcon className={cn('h-3.5 w-3.5 shrink-0', task.taskType === 'project' && 'text-blue-600', task.taskType === 'subtask' && 'text-amber-600')} />
            <p className="font-medium text-sm text-foreground truncate">{task.title}</p>
          </div>
          {task.contextSubtitle && (
            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{task.contextSubtitle}</p>
          )}
          <div className="flex flex-wrap items-center gap-1.5 mt-2">
            <Badge variant="secondary" className="text-xs font-normal">
              {streamLabel}
            </Badge>
            {task.taskType === 'project' && (
              <Badge variant="outline" className="text-xs gap-0.5 text-blue-600 border-blue-500/50">
                <Folder className="h-3 w-3" />
                Project
                {subtaskCount != null && subtaskCount > 0 && ` · ${subtaskCount}`}
              </Badge>
            )}
            {task.taskType === 'subtask' && (
              <Badge variant="outline" className="text-xs gap-0.5 text-amber-600 border-amber-500/50">
                <ListChecks className="h-3 w-3" />
                Subtask
              </Badge>
            )}
            {(task.recurrence_rule || (task.recurrence && task.recurrence !== 'none')) && (
              <Badge variant="outline" className="text-xs gap-0.5">
                <Repeat className="h-3 w-3" />
                {task.recurrence_rule
                  ? recurrenceRuleToLabel(task.recurrence_rule)
                  : RECURRENCE_LABELS[task.recurrence]}
              </Badge>
            )}
            {task.taskType === 'subtask' && parentTitle && (
              <span className="text-xs text-muted-foreground" title={'Part of ' + parentTitle}>
                Part of {parentTitle}
              </span>
            )}
            <span className="flex items-center gap-0.5 text-xs text-muted-foreground">
              <User className="h-3 w-3" />
              {assigneeLabel || task.owner}
            </span>
            {task.dueDate && (
              <span className="flex items-center gap-0.5 text-xs text-muted-foreground">
                <Clock className="h-3 w-3" />
                {task.dueDate}
                {isOverdue(task.dueDate) && (
                  <Badge variant="destructive" className="text-xs py-0">
                    Overdue
                  </Badge>
                )}
              </span>
            )}
            {task.priority !== 'medium' && (
              <Badge variant="outline" className="text-xs capitalize py-0">
                {task.priority}
              </Badge>
            )}
            {task.blocked && (
              <span title="Blocked">
                <AlertCircle className="h-3.5 w-3.5 text-destructive" />
              </span>
            )}
            {task.linkedObjects.length > 0 && (
              <span
                className="flex items-center gap-0.5 text-xs text-muted-foreground"
                title={task.linkedObjects.join(', ')}
              >
                <Link2 className="h-3 w-3" />
                {task.linkedObjects.length}
              </span>
            )}
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive"
          onClick={(e) => {
            e.stopPropagation()
            onRemove()
          }}
          aria-label="Remove card"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  )
}
