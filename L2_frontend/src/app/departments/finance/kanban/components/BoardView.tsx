'use client'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { ColumnId, FinanceTask } from '../types'
import { TaskCard } from './TaskCard'

export interface BoardViewProps {
  COLUMN_IDS: readonly ColumnId[]
  COLUMN_LABELS: Record<ColumnId, string>
  tasksByColumn: Record<ColumnId, FinanceTask[]>
  getStreamLabel: (id: string) => string
  getAssigneeLabel: (assigneeId: string) => string
  subtasksByParentId: Record<string, FinanceTask[]>
  parentTitleById: Record<string, string>
  draggedTaskId: string | null
  dragOverColumnId: ColumnId | null
  onDragOver: (e: React.DragEvent, columnId: ColumnId) => void
  onDragLeave: (e: React.DragEvent) => void
  onDrop: (e: React.DragEvent, columnId: ColumnId) => void
  onDragStart: (e: React.DragEvent, taskId: string) => void
  onDragEnd: () => void
  onSelectTask: (taskId: string) => void
  /** Called when user clicks delete on a card; receives full task so caller can show recurring scope modal if needed. */
  onRemoveTask: (task: FinanceTask) => void
}

export function BoardView({
  COLUMN_IDS,
  COLUMN_LABELS,
  tasksByColumn,
  getStreamLabel,
  getAssigneeLabel,
  subtasksByParentId,
  parentTitleById,
  draggedTaskId,
  dragOverColumnId,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragStart,
  onDragEnd,
  onSelectTask,
  onRemoveTask,
}: BoardViewProps) {
  return (
    <div className="flex gap-3 w-full min-h-[380px] h-full">
      {COLUMN_IDS.map((colId) => (
        <div
          key={colId}
          onDragOver={(e) => onDragOver(e, colId)}
          onDragLeave={onDragLeave}
          onDrop={(e) => onDrop(e, colId)}
          className={cn(
            'flex-1 min-w-0 flex flex-col rounded-lg border-2 border-dashed transition-colors',
            dragOverColumnId === colId ? 'border-primary bg-primary/5' : 'border-border bg-muted/30'
          )}
        >
          <Card className="h-full flex flex-col border-0 bg-transparent shadow-none">
            <CardHeader className="py-3 px-4 flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-base font-medium">{COLUMN_LABELS[colId]}</CardTitle>
              <Badge variant="secondary" className="font-normal">
                {tasksByColumn[colId].length}
              </Badge>
            </CardHeader>
            <CardContent className="flex-1 overflow-y-auto px-3 pb-3 pt-0 space-y-2">
              {tasksByColumn[colId].map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  streamLabel={getStreamLabel(task.stream)}
                  assigneeLabel={getAssigneeLabel(task.assignee)}
                  subtaskCount={task.taskType === 'project' ? (subtasksByParentId[task.id]?.length ?? 0) : undefined}
                  parentTitle={task.parentId ? parentTitleById[task.parentId] : undefined}
                  isDragging={draggedTaskId === task.id}
                  onDragStart={(e) => onDragStart(e, task.id)}
                  onDragEnd={onDragEnd}
                  onSelect={() => onSelectTask(task.id)}
                  onRemove={() => onRemoveTask(task)}
                />
              ))}
            </CardContent>
          </Card>
        </div>
      ))}
    </div>
  )
}
