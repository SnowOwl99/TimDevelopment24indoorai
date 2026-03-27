'use client'

/**
 * Finance Kanban + Planning Dashboard (modular)
 * Single Finance workspace: Board, List, Planning with stream filter and saved views.
 * State and logic live in useFinanceKanban; UI is split into components.
 * Assignees are loaded from Um.Users via L3 Gateway → L4a (users.read).
 */

import { useState, useEffect, useMemo, useCallback } from 'react'
import Link from 'next/link'
import { cn } from '@/lib/utils'
import { useFinanceKanban } from './useFinanceKanban'
import { usePermissions } from '@/hooks/usePermissions'
import { apiClient } from '@/lib/api/client'
import type { AssigneeUser } from './components/AddCardDialog'
import { ASSIGNEE_OPTIONS_WHEN_EMPTY, ASSIGNEE_UNASSIGNED_VALUE } from './types'
import type { FinanceTask } from './types'
import {
  TopBar,
  BoardView,
  ListView,
  PlanningView,
  TaskDrawer,
  AddCardDialog,
  ManageStreamsPopover,
} from './components'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { ChevronLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'

function isRecurringTask(task: FinanceTask): boolean {
  return (
    Boolean(task.recurrence_series_id) ||
    task.recurrence !== 'none' ||
    Boolean(task.recurrence_rule)
  )
}

export default function FinanceKanbanPage() {
  const { t } = useTranslation()
  const { hasPermission } = usePermissions()
  const canReadUsers = hasPermission('users.read')
  const [assigneeUsers, setAssigneeUsers] = useState<AssigneeUser[]>([])

  useEffect(() => {
    if (!canReadUsers) return
    apiClient.user
      .getAll({ is_active: true, department_key: 'finance', limit: 500 })
      .then((res) => setAssigneeUsers(res.users))
      .catch(() => setAssigneeUsers([]))
  }, [canReadUsers])

  const defaultAssignee = assigneeUsers.length > 0 ? (assigneeUsers[0]?.user_id ?? ASSIGNEE_UNASSIGNED_VALUE) : ASSIGNEE_UNASSIGNED_VALUE

  const kanban = useFinanceKanban({
    departmentKey: 'finance',
    defaultAssignee,
    defaultStream: 'invoices',
    allStreamsLabel: t('pages.financeKanban.allStreamsLabel', { defaultValue: 'All Finance' }),
  })

  const [pendingDeleteTask, setPendingDeleteTask] = useState<FinanceTask | null>(null)

  const getAssigneeLabel = (assigneeId: string) => {
    if (!assigneeId || assigneeId === ASSIGNEE_UNASSIGNED_VALUE) return 'Unassigned'
    const u = assigneeUsers.find((usr) => usr.user_id === assigneeId)
    return u?.display_name?.trim() || u?.email || assigneeId
  }

  const assigneeOptions = useMemo(
    () =>
      assigneeUsers.length > 0
        ? [
            { value: ASSIGNEE_UNASSIGNED_VALUE, label: 'Unassigned' },
            ...assigneeUsers.map((u) => ({
              value: u.user_id,
              label: u.display_name?.trim() || u.email || u.user_id,
            })),
          ]
        : [...ASSIGNEE_OPTIONS_WHEN_EMPTY],
    [assigneeUsers]
  )

  const {
    loading,
    error,
    refetch,
    searchQuery,
    setSearchQuery,
    selectedStream,
    setSelectedStream,
    selectedAssignee,
    setSelectedAssignee,
    assigneesOnBoard,
    streamsList,
    viewMode,
    setViewMode,
    addDialogOpen,
    setAddDialogOpen,
    manageStreamsOpen,
    setManageStreamsOpen,
    newStreamLabel,
    setNewStreamLabel,
    addForm,
    setAddForm,
    addSubtaskParentId,
    setAddSubtaskParentId,
    getStreamLabel,
    getStreamColor,
    filteredTasks,
    tasksByColumn,
    subtasksByParentId,
    parentTitleById,
    projectTasks,
    calendarWeeks,
    tasksByDueDate,
    undatedTasks,
    selectedTask,
    selectedTaskId,
    setSelectedTaskId,
    draggedTaskId,
    dragOverColumnId,
    calendarMonth,
    setCalendarMonth,
    tasks,
    addStream,
    removeStream,
    moveTask,
    addTask,
    updateTask,
    removeTask,
    handleDragStart,
    handleDragEnd,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    resetAddForm,
    COLUMN_IDS,
    COLUMN_LABELS,
  } = kanban

  const handleAddSubtask = (parentId: string) => {
    const parent = tasks.find((t) => t.id === parentId)
    setAddForm((f) => ({
      ...f,
      taskType: 'subtask',
      parentId,
      stream: parent?.stream ?? f.stream,
    }))
    setAddSubtaskParentId(parentId)
    setAddDialogOpen(true)
  }

  const handleBoardRemoveTask = useCallback(
    (task: FinanceTask) => {
      if (isRecurringTask(task)) {
        setPendingDeleteTask(task)
      } else {
        removeTask(task.id)
      }
    },
    [removeTask]
  )

  const handleConfirmDeleteScope = useCallback(
    (options: { futureOnly?: boolean; currentOnly?: boolean }) => {
      if (!pendingDeleteTask) return
      removeTask(pendingDeleteTask.id, options)
      setPendingDeleteTask(null)
    },
    [pendingDeleteTask, removeTask]
  )

  if (loading) {
    return (
      <div className="flex flex-col h-[calc(100vh-8rem)] min-h-[420px] items-center justify-center gap-2 text-muted-foreground">
        <p>Loading board…</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex flex-col h-[calc(100vh-8rem)] min-h-[420px] items-center justify-center gap-3 text-destructive">
        <p>{error}</p>
        <button
          type="button"
          onClick={() => refetch()}
          className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground hover:opacity-90"
        >
          Retry
        </button>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)] min-h-[420px]">
      <div className="flex items-center gap-2 mb-2">
        <Link
          href="/departments/finance"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          {t('pages.financeKanban.backToFinance', { defaultValue: 'Back to Finance' })}
        </Link>
      </div>
      <TopBar
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        selectedStream={selectedStream}
        setSelectedStream={setSelectedStream}
        selectedAssignee={selectedAssignee}
        setSelectedAssignee={setSelectedAssignee}
        assigneesOnBoard={assigneesOnBoard}
        getAssigneeLabel={getAssigneeLabel}
        streamsList={streamsList}
        getStreamLabel={getStreamLabel}
        viewMode={viewMode}
        setViewMode={setViewMode}
        manageStreamsPopover={
          <ManageStreamsPopover
            open={manageStreamsOpen}
            onOpenChange={setManageStreamsOpen}
            streamsList={streamsList}
            newStreamLabel={newStreamLabel}
            setNewStreamLabel={setNewStreamLabel}
            addStream={addStream}
            removeStream={removeStream}
          />
        }
        onAddCard={() => setAddDialogOpen(true)}
      />

      <div className="flex flex-1 min-h-0 gap-4">
        <div className={cn('flex-1 min-w-0 overflow-auto', selectedTaskId && 'pr-[360px]')}>
          {viewMode === 'board' && (
            <BoardView
              COLUMN_IDS={COLUMN_IDS}
              COLUMN_LABELS={COLUMN_LABELS}
              tasksByColumn={tasksByColumn}
              getStreamLabel={getStreamLabel}
              getAssigneeLabel={getAssigneeLabel}
              subtasksByParentId={subtasksByParentId}
              parentTitleById={parentTitleById}
              draggedTaskId={draggedTaskId}
              dragOverColumnId={dragOverColumnId}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
              onSelectTask={setSelectedTaskId}
              onRemoveTask={handleBoardRemoveTask}
            />
          )}
          {viewMode === 'list' && (
            <ListView
              filteredTasks={filteredTasks}
              selectedStream={selectedStream}
              selectedTaskId={selectedTaskId}
              parentTitleById={parentTitleById}
              getStreamLabel={getStreamLabel}
              getAssigneeLabel={getAssigneeLabel}
              onSelectTask={setSelectedTaskId}
            />
          )}
          {viewMode === 'planning' && (
            <PlanningView
              calendarMonth={calendarMonth}
              setCalendarMonth={setCalendarMonth}
              calendarWeeks={calendarWeeks}
              tasksByDueDate={tasksByDueDate}
              undatedTasks={undatedTasks}
              streamsList={streamsList}
              getStreamLabel={getStreamLabel}
              getStreamColor={getStreamColor}
              onSelectTask={setSelectedTaskId}
            />
          )}
        </div>

        {selectedTask && (
          <TaskDrawer
            task={selectedTask}
            tasks={tasks}
            getStreamLabel={getStreamLabel}
            getAssigneeLabel={getAssigneeLabel}
            streamsList={streamsList}
            assigneeOptions={assigneeOptions}
            parentTitleById={parentTitleById}
            subtasksByParentId={subtasksByParentId}
            onClose={() => setSelectedTaskId(null)}
            onSelectTask={setSelectedTaskId}
            onAddSubtask={handleAddSubtask}
            onUpdateTask={updateTask}
            onRequestDelete={handleBoardRemoveTask}
          />
        )}
      </div>

      <AddCardDialog
        open={addDialogOpen}
        onOpenChange={setAddDialogOpen}
        addSubtaskParentId={addSubtaskParentId}
        addForm={addForm}
        setAddForm={setAddForm}
        streamsList={streamsList}
        projectTasks={projectTasks}
        tasks={tasks}
        assigneeUsers={assigneeUsers}
        onAdd={addTask}
        onCloseReset={resetAddForm}
      />

      <Dialog open={Boolean(pendingDeleteTask)} onOpenChange={(open) => { if (!open) setPendingDeleteTask(null) }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete recurring task</DialogTitle>
            <DialogDescription>
              Delete only this occurrence or this one and all future occurrences?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => handleConfirmDeleteScope({ futureOnly: true })}
            >
              Current and all future
            </Button>
            <Button
              variant="destructive"
              onClick={() => handleConfirmDeleteScope({ currentOnly: true })}
            >
              Only this occurrence
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
