'use client'

import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { AlertCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ColumnId, FinanceTask } from '../types'
import { COLUMN_LABELS, RECURRENCE_LABELS } from '../types'
import { recurrenceRuleToLabel } from '../recurrence'

export interface ListViewProps {
  filteredTasks: FinanceTask[]
  selectedStream: string
  selectedTaskId: string | null
  parentTitleById: Record<string, string>
  getStreamLabel: (id: string) => string
  getAssigneeLabel: (assigneeId: string) => string
  onSelectTask: (taskId: string) => void
}

export function ListView({
  filteredTasks,
  selectedStream,
  selectedTaskId,
  parentTitleById,
  getStreamLabel,
  getAssigneeLabel,
  onSelectTask,
}: ListViewProps) {
  return (
    <Card>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="text-left p-3 font-medium">Title</th>
              <th className="text-left p-3 font-medium">Type</th>
              <th className="text-left p-3 font-medium">Stream</th>
              <th className="text-left p-3 font-medium">Assignee</th>
              <th className="text-left p-3 font-medium">Due</th>
              <th className="text-left p-3 font-medium">Priority</th>
              <th className="text-left p-3 font-medium">Status</th>
              <th className="text-left p-3 font-medium">Recurrence</th>
              <th className="text-left p-3 font-medium">Blocked</th>
            </tr>
          </thead>
          <tbody>
            {filteredTasks.map((task) => (
              <tr
                key={task.id}
                className={cn(
                  'border-b border-border hover:bg-muted/50 cursor-pointer',
                  selectedTaskId === task.id && 'bg-primary/10'
                )}
                onClick={() => onSelectTask(task.id)}
              >
                <td className="p-3">
                  <div className="font-medium">{task.title}</div>
                  {task.contextSubtitle && (
                    <div className="text-xs text-muted-foreground">{task.contextSubtitle}</div>
                  )}
                  {task.parentId && parentTitleById[task.parentId] && (
                    <div className="text-xs text-muted-foreground mt-0.5">
                      Part of {parentTitleById[task.parentId]}
                    </div>
                  )}
                </td>
                <td className="p-3 capitalize">{task.taskType}</td>
                <td className="p-3">
                  <Badge variant="secondary" className="font-normal text-xs">
                    {getStreamLabel(task.stream)}
                  </Badge>
                </td>
                <td className="p-3">{getAssigneeLabel(task.assignee)}</td>
                <td className="p-3">{task.dueDate ?? '—'}</td>
                <td className="p-3 capitalize">{task.priority}</td>
                <td className="p-3">{COLUMN_LABELS[task.columnId]}</td>
                <td className="p-3">
                  {task.recurrence_series_id
                    ? 'Repeating'
                    : task.recurrence !== 'none'
                      ? RECURRENCE_LABELS[task.recurrence]
                      : task.recurrence_rule
                        ? recurrenceRuleToLabel(task.recurrence_rule)
                        : '—'}
                </td>
                <td className="p-3">
                  {task.blocked ? <AlertCircle className="h-4 w-4 text-destructive" /> : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filteredTasks.length === 0 && (
        <div className="p-8 text-center text-muted-foreground">
          No tasks match the current filters.
        </div>
      )}
    </Card>
  )
}
