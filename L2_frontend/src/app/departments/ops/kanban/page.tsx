'use client'

/**
 * Ops Kanban - same modules as Finance Kanban, owner Ops.
 * Uses shared hook and components from Finance Kanban with department options.
 */

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { cn } from '@/lib/utils'
import { useFinanceKanban } from '../../finance/kanban/useFinanceKanban'
import { usePermissions } from '@/hooks/usePermissions'
import { apiClient } from '@/lib/api/client'
import type { AssigneeUser } from '../../finance/kanban/components/AddCardDialog'
import type { PreventiveInstanceContext } from '@/lib/api/types'
import { ASSIGNEE_OPTIONS_WHEN_EMPTY, ASSIGNEE_UNASSIGNED_VALUE } from '../../finance/kanban/types'
import {
  TopBar,
  BoardView,
  ListView,
  PlanningView,
  TaskDrawer,
  AddCardDialog,
  ManageStreamsPopover,
} from '../../finance/kanban/components'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Checkbox } from '@/components/ui/checkbox'
import { Textarea } from '@/components/ui/textarea'
import { ChevronLeft, Upload, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export default function OpsKanbanPage() {
  const { t } = useTranslation()
  const { hasPermission } = usePermissions()
  const canReadUsers = hasPermission('users.read')
  const [assigneeUsers, setAssigneeUsers] = useState<AssigneeUser[]>([])
  const [preventiveDialogOpen, setPreventiveDialogOpen] = useState(false)
  const [preventiveContext, setPreventiveContext] = useState<PreventiveInstanceContext | null>(null)
  const [preventiveLoading, setPreventiveLoading] = useState(false)
  const [preventiveError, setPreventiveError] = useState<string | null>(null)
  const [checklistDraft, setChecklistDraft] = useState<Record<string, { checked: boolean; note: string }>>({})
  const [submissionComment, setSubmissionComment] = useState('')
  const [submissionFiles, setSubmissionFiles] = useState<File[]>([])
  const [submittingPreventive, setSubmittingPreventive] = useState(false)

  useEffect(() => {
    if (!canReadUsers) return
    apiClient.user
      .getAll({ is_active: true, department_key: 'ops', limit: 500 })
      .then((res) => setAssigneeUsers(res.users))
      .catch(() => setAssigneeUsers([]))
  }, [canReadUsers])

  const defaultAssignee =
    assigneeUsers.length > 0 ? (assigneeUsers[0]?.user_id ?? ASSIGNEE_UNASSIGNED_VALUE) : ASSIGNEE_UNASSIGNED_VALUE

  const kanban = useFinanceKanban({
    departmentKey: 'ops',
    defaultAssignee,
    defaultStream: 'operations',
    allStreamsLabel: t('pages.opsKanban.allStreamsLabel', { defaultValue: 'All Ops' }),
  })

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

  const selectedPreventiveInstanceId = useMemo(() => {
    const id = selectedTask?.id ?? ''
    if (!id.startsWith('ops-preventive-instance:')) return null
    return id.split(':')[1] ?? null
  }, [selectedTask?.id])

  const fileToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result ?? ''))
      reader.onerror = () => reject(new Error('Failed to read file'))
      reader.readAsDataURL(file)
    })

  const openPreventiveDialog = async () => {
    if (!selectedPreventiveInstanceId) return
    setPreventiveDialogOpen(true)
    setPreventiveLoading(true)
    setPreventiveError(null)
    try {
      const ctx = await apiClient.opsFacilitiesTicketing.getPreventiveInstanceContext(selectedPreventiveInstanceId)
      setPreventiveContext(ctx)
      const nextDraft: Record<string, { checked: boolean; note: string }> = {}
      const latestItems = ctx.latest_submission?.checklist_items ?? []
      for (const item of ctx.checklist_template ?? []) {
        const fromLatest = latestItems.find((i) => i.checklist_item_id === item.id || i.label === item.label)
        nextDraft[item.id] = { checked: Boolean(fromLatest?.checked), note: fromLatest?.note ?? '' }
      }
      setChecklistDraft(nextDraft)
      setSubmissionComment('')
      setSubmissionFiles([])
    } catch (e) {
      setPreventiveError(e instanceof Error ? e.message : 'Failed to load preventive details')
      setPreventiveContext(null)
    } finally {
      setPreventiveLoading(false)
    }
  }

  const submitPreventiveChecklist = async () => {
    if (!selectedPreventiveInstanceId || !preventiveContext) return
    const template = preventiveContext.checklist_template ?? []
    const checklist_items = template.map((item) => ({
      checklist_item_id: item.id,
      label: item.label,
      required: Boolean(item.required),
      checked: Boolean(checklistDraft[item.id]?.checked),
      note: checklistDraft[item.id]?.note?.trim() || undefined,
      sort_order: item.sort_order,
    }))
    const missingRequired = checklist_items.some((item) => item.required && !item.checked)
    if (missingRequired) {
      setPreventiveError('All required checklist items must be checked before hand-in.')
      return
    }
    setSubmittingPreventive(true)
    setPreventiveError(null)
    try {
      const attachments = await Promise.all(
        submissionFiles.map(async (file) => ({
          file_name: file.name,
          content_type: file.type || undefined,
          file_data_url: await fileToDataUrl(file),
        }))
      )
      await apiClient.opsFacilitiesTicketing.submitPreventiveInstance(selectedPreventiveInstanceId, {
        checklist_items,
        comment: submissionComment.trim() || undefined,
        attachments,
      })
      await refetch()
      setPreventiveDialogOpen(false)
    } catch (e) {
      setPreventiveError(e instanceof Error ? e.message : 'Failed to submit preventive checklist')
    } finally {
      setSubmittingPreventive(false)
    }
  }

  const removeSubmissionFile = (index: number) => {
    setSubmissionFiles((prev) => prev.filter((_, i) => i !== index))
  }

  const preventiveMissingRequired = useMemo(() => {
    const template = preventiveContext?.checklist_template ?? []
    return template.some((item) => item.required && !Boolean(checklistDraft[item.id]?.checked))
  }, [preventiveContext?.checklist_template, checklistDraft])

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

  if (loading) {
    return (
      <div className="flex flex-col h-[calc(100vh-8rem)] min-h-[420px] items-center justify-center gap-2 text-muted-foreground">
        <p>Loading board...</p>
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
          href="/departments/ops"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          {t('pages.opsKanban.backToOps', { defaultValue: 'Back to Ops' })}
        </Link>
      </div>
      <TopBar
        boardTitle="Ops"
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
              onRemoveTask={removeTask}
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
            onRequestDelete={removeTask}
            extraActions={
              selectedPreventiveInstanceId ? (
                <Button type="button" className="w-full" onClick={() => void openPreventiveDialog()}>
                  Hand in preventive checklist
                </Button>
              ) : null
            }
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
      <Dialog open={preventiveDialogOpen} onOpenChange={setPreventiveDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Preventive hand-in</DialogTitle>
            <DialogDescription>
              Complete required checklist items, add optional comment and photos, then submit for Facilities review.
            </DialogDescription>
          </DialogHeader>
          {preventiveLoading ? (
            <p className="text-sm text-muted-foreground">Loading preventive context...</p>
          ) : (
            <div className="space-y-4">
              {preventiveError && <p className="text-sm text-destructive">{preventiveError}</p>}
              {preventiveContext?.instance?.status === 'under_review' && (
                <p className="text-xs text-muted-foreground">
                  This instance is currently under review. You can resubmit after rejection.
                </p>
              )}
              <div className="space-y-2">
                {(preventiveContext?.checklist_template ?? []).map((item) => (
                  <div key={item.id} className="rounded-md border p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <Checkbox
                        checked={Boolean(checklistDraft[item.id]?.checked)}
                        onChange={(e) =>
                          setChecklistDraft((prev) => ({
                            ...prev,
                            [item.id]: { checked: e.target.checked, note: prev[item.id]?.note ?? '' },
                          }))
                        }
                      />
                      <span className="text-sm font-medium">{item.label}</span>
                      {item.required && <span className="text-[10px] rounded border px-1.5 py-0.5">Required</span>}
                    </div>
                    <Textarea
                      placeholder="Optional note"
                      className="min-h-[64px]"
                      value={checklistDraft[item.id]?.note ?? ''}
                      onChange={(e) =>
                        setChecklistDraft((prev) => ({
                          ...prev,
                          [item.id]: { checked: prev[item.id]?.checked ?? false, note: e.target.value },
                        }))
                      }
                    />
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Comment (optional)</label>
                <Textarea
                  className="min-h-[80px]"
                  value={submissionComment}
                  onChange={(e) => setSubmissionComment(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Images / attachments (optional)</label>
                <div className="flex items-center gap-2 flex-wrap">
                  <Input
                    id="ops-preventive-submission-attachments"
                    type="file"
                    accept="image/*,video/*"
                    multiple
                    className="sr-only h-0 w-0 overflow-hidden opacity-0"
                    onChange={(e) => {
                      const incomingFiles = Array.from(e.target.files ?? [])
                      if (incomingFiles.length === 0) return
                      setSubmissionFiles((prev) => {
                        const next = [...prev]
                        for (const file of incomingFiles) {
                          const alreadySelected = next.some(
                            (existing) =>
                              existing.name === file.name &&
                              existing.size === file.size &&
                              existing.lastModified === file.lastModified
                          )
                          if (!alreadySelected) next.push(file)
                        }
                        return next
                      })
                      e.currentTarget.value = ''
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={submittingPreventive}
                    onClick={() => document.getElementById('ops-preventive-submission-attachments')?.click()}
                  >
                    <Upload className="mr-2 h-4 w-4" />
                    Add attachments
                  </Button>
                  {submissionFiles.length > 0 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8"
                      disabled={submittingPreventive}
                      onClick={() => setSubmissionFiles([])}
                    >
                      Remove all
                    </Button>
                  ) : null}
                </div>
                {submissionFiles.length > 0 && (
                  <div className="space-y-2 pt-1">
                    {submissionFiles.map((file, index) => (
                      <div
                        key={`${file.name}-${file.size}-${file.lastModified}-${index}`}
                        className="rounded-md border border-border bg-muted/30 px-2 py-1.5 text-xs"
                      >
                        <div className="flex items-center gap-1">
                          <span className="max-w-[420px] truncate">{file.name}</span>
                          <span className="text-muted-foreground">({Math.max(1, Math.round(file.size / 1024))} KB)</span>
                          <button
                            type="button"
                            className="ml-1 rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-50"
                            onClick={() => removeSubmissionFile(index)}
                            aria-label={`Remove ${file.name}`}
                            disabled={submittingPreventive}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <p className="text-xs text-muted-foreground">You can attach images and videos as hand-in evidence.</p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPreventiveDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void submitPreventiveChecklist()}
              disabled={submittingPreventive || preventiveLoading || preventiveMissingRequired}
              title={preventiveMissingRequired ? 'Tick all required checklist items before submitting.' : undefined}
            >
              {submittingPreventive ? 'Submitting...' : 'Submit for review'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

