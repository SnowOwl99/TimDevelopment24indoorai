'use client'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { ChevronLeft, ChevronRight, Flag, Folder, Circle, ListChecks } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ColumnId, FinanceTask, TaskType } from '../types'
import { COLUMN_IDS, COLUMN_LABELS } from '../types'
import { getStatusIconComponent, isOverdue } from '../utils'
import type { CalendarCell } from '../useFinanceKanban'

export interface PlanningViewProps {
  calendarMonth: Date
  setCalendarMonth: (v: Date | ((prev: Date) => Date)) => void
  calendarWeeks: CalendarCell[][]
  tasksByDueDate: Record<string, FinanceTask[]>
  undatedTasks: FinanceTask[]
  streamsList: { id: string; label: string }[]
  getStreamLabel: (id: string) => string
  getStreamColor: (streamId: string) => { border: string; bg: string }
  onSelectTask: (taskId: string) => void
}

export function PlanningView({
  calendarMonth,
  setCalendarMonth,
  calendarWeeks,
  tasksByDueDate,
  undatedTasks,
  streamsList,
  getStreamLabel,
  getStreamColor,
  onSelectTask,
}: PlanningViewProps) {
  return (
    <div className="space-y-4 pb-4">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-semibold">
          {calendarMonth.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
        </h2>
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            onClick={() => setCalendarMonth((d: Date) => new Date(d.getFullYear(), d.getMonth() - 1))}
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 px-3"
            onClick={() => setCalendarMonth(() => new Date())}
          >
            Today
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            onClick={() => setCalendarMonth((d: Date) => new Date(d.getFullYear(), d.getMonth() + 1))}
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse table-fixed" style={{ minWidth: 560 }}>
            <thead>
              <tr className="border-b border-border">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                  <th
                    key={d}
                    className="p-2 text-left text-xs font-medium text-muted-foreground border-r border-border last:border-r-0"
                  >
                    {d}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {calendarWeeks.map((week, wi) => (
                <tr key={wi} className="border-b border-border last:border-b-0">
                  {week.map((cell, di) => {
                    const dayTasks = tasksByDueDate[cell.iso] ?? []
                    return (
                      <td
                        key={di}
                        className="align-top border-r border-border last:border-r-0 p-2 min-h-[100px] bg-muted/20"
                      >
                        <div
                          className={cn(
                            'text-sm font-medium mb-1.5',
                            cell.isCurrentMonth ? 'text-foreground' : 'text-muted-foreground'
                          )}
                        >
                          {cell.date.getDate()}
                        </div>
                        <div className="space-y-1">
                          {dayTasks.map((task) => {
                            const colors = getStreamColor(task.stream)
                            const StatusIcon = getStatusIconComponent(task.columnId)
                            const overdue = isOverdue(task.dueDate)
                            const statusTitle =
                              COLUMN_LABELS[task.columnId] + (overdue ? ' · Overdue' : '')
                            const typeBorder: Record<TaskType, string> = {
                              project: 'border-l-blue-500',
                              task: 'border-l-muted-foreground/40',
                              subtask: 'border-l-amber-500',
                            }
                            const TypeIcon = task.taskType === 'project' ? Folder : task.taskType === 'subtask' ? ListChecks : Circle
                            return (
                              <button
                                key={task.id}
                                type="button"
                                onClick={() => onSelectTask(task.id)}
                                className={cn(
                                  'w-full text-left rounded border border-border px-2 py-1.5 text-xs hover:opacity-90 truncate block border-l-4',
                                  typeBorder[task.taskType]
                                )}
                                style={{
                                  borderLeftColor: task.taskType === 'project' ? 'hsl(var(--chart-1))' : task.taskType === 'subtask' ? 'hsl(38 92% 50%)' : undefined,
                                  backgroundColor: colors.bg,
                                }}
                                title={task.title}
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <TypeIcon className="h-3 w-3 shrink-0 text-muted-foreground" />
                                  <span
                                    title={statusTitle}
                                    className="shrink-0 text-muted-foreground"
                                  >
                                    <StatusIcon className="h-3 w-3" />
                                  </span>
                                  <span className="font-medium truncate flex-1">{task.title}</span>
                                  {overdue && (
                                    <span title="Overdue" className="shrink-0 text-destructive">
                                      <Flag className="h-3 w-3" />
                                    </span>
                                  )}
                                </div>
                                <Badge variant="secondary" className="text-[10px] mt-0.5">
                                  {getStreamLabel(task.stream)}
                                </Badge>
                              </button>
                            )
                          })}
                        </div>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <div className="flex flex-wrap gap-6 pt-2 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-4">
          <span className="font-medium text-foreground">Streams:</span>
          {streamsList.map((s) => {
            const c = getStreamColor(s.id)
            return (
              <span key={s.id} className="flex items-center gap-1.5">
                <span
                  className="inline-block w-3 h-3 rounded-sm shrink-0"
                  style={{ backgroundColor: c.border }}
                />
                {s.label}
              </span>
            )
          })}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <span className="font-medium text-foreground">Status:</span>
          {COLUMN_IDS.map((colId) => {
            const Icon = getStatusIconComponent(colId)
            return (
              <span
                key={colId}
                className="flex items-center gap-1.5"
                title={COLUMN_LABELS[colId]}
              >
                <Icon className="h-3 w-3 shrink-0" />
                {COLUMN_LABELS[colId]}
              </span>
            )
          })}
          <span className="flex items-center gap-1.5" title="Overdue">
            <Flag className="h-3 w-3 shrink-0 text-destructive" />
            Overdue
          </span>
        </div>
      </div>
      {undatedTasks.length > 0 && (
        <Card>
          <CardHeader className="py-3 px-4">
            <CardTitle className="text-sm font-medium">No due date</CardTitle>
            <CardDescription className="text-xs">
              {undatedTasks.length} task(s)
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0 px-4 pb-4">
            <div className="flex flex-wrap gap-2">
              {undatedTasks.map((task) => {
                const colors = getStreamColor(task.stream)
                const StatusIcon = getStatusIconComponent(task.columnId)
                const overdue = isOverdue(task.dueDate)
                const statusTitle =
                  COLUMN_LABELS[task.columnId] + (overdue ? ' · Overdue' : '')
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => onSelectTask(task.id)}
                    className="text-left rounded-md border border-border px-3 py-2 text-sm hover:opacity-90 border-l-4"
                    style={{
                      borderLeftColor: colors.border,
                      backgroundColor: colors.bg,
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        title={statusTitle}
                        className="shrink-0 text-muted-foreground"
                      >
                        <StatusIcon className="h-3.5 w-3.5" />
                      </span>
                      <div className="font-medium truncate max-w-[200px]">{task.title}</div>
                      {overdue && (
                        <span title="Overdue" className="shrink-0 text-destructive">
                          <Flag className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </div>
                    <Badge variant="outline" className="text-xs mt-1">
                      {getStreamLabel(task.stream)}
                    </Badge>
                  </button>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
