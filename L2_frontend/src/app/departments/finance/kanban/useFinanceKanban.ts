'use client'

import { useState, useCallback, useMemo, useEffect } from 'react'
import type {
  StreamId,
  ColumnId,
  ViewMode,
  TaskType,
  Recurrence,
  FinanceTask,
  SavedView,
} from './types'
import {
  COLUMN_IDS,
  COLUMN_LABELS,
  INITIAL_STREAMS_LIST,
  CALENDAR_COLOR_PALETTE,
  DEFAULT_SAVED_VIEWS,
  isAssigneeUserId,
} from './types'
import { slugifyStreamId, isOverdue, getEffectiveColumnIdForProject } from './utils'
import { mapKanbanTaskToFinanceTask } from './api-mappers'
import { apiClient } from '@/lib/api/client'
import type { FacilitiesTicket, PreventiveInstance, PreventiveSchedule } from '@/lib/api/types'
import type { RecurrenceRule } from './recurrence'
import {
  getOccurrenceDatesInMonth,
  isRecurringTask,
  simpleRecurrenceToRule,
} from './recurrence'

export interface AddFormState {
  taskType: TaskType
  parentId: string | null
  title: string
  contextSubtitle: string
  stream: string
  dueDate: string
  priority: FinanceTask['priority']
  blocked: boolean
  recurrence: Recurrence
  recurrenceRule: RecurrenceRule | null
  assignee: string
}

export const DEFAULT_ADD_FORM: AddFormState = {
  taskType: 'task',
  parentId: null,
  title: '',
  contextSubtitle: '',
  stream: 'invoices',
  dueDate: '',
  priority: 'medium',
  blocked: false,
  recurrence: 'none',
  recurrenceRule: null,
  assignee: 'Finance',
}

export interface CalendarCell {
  date: Date
  isCurrentMonth: boolean
  iso: string
}

/** Stream with optional streamId for API delete */
export type StreamItem = { id: string; label: string; streamId?: number }

export interface UseFinanceKanbanOptions {
  /** Department key for board (e.g. 'it-development'). Omit for default board. */
  departmentKey?: string
  /** Default assignee in add form (e.g. 'IT & Development'). */
  defaultAssignee?: string
  /** Default stream key in add form when board has different streams (e.g. 'development'). */
  defaultStream?: string
  /** Label for "all streams" filter (e.g. 'All IT & Development'). */
  allStreamsLabel?: string
}

export function useFinanceKanban(options?: UseFinanceKanbanOptions) {
  const departmentKey = options?.departmentKey
  const defaultAssignee = options?.defaultAssignee ?? 'Finance'
  const defaultStream = options?.defaultStream ?? 'invoices'
  const allStreamsLabel = options?.allStreamsLabel ?? 'All Finance'

  const [boardId, setBoardId] = useState<string | null>(null)
  const [tasks, setTasks] = useState<FinanceTask[]>([])
  const [streamsList, setStreamsList] = useState<StreamItem[]>(INITIAL_STREAMS_LIST)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedStream, setSelectedStream] = useState<StreamId>('all')
  const [selectedAssignee, setSelectedAssignee] = useState<string>('all')
  const [viewMode, setViewMode] = useState<ViewMode>('board')
  const [savedViews] = useState<SavedView[]>(DEFAULT_SAVED_VIEWS)
  const [activeSavedViewId, setActiveSavedViewId] = useState<string | null>(null)
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null)
  const [dragOverColumnId, setDragOverColumnId] = useState<ColumnId | null>(null)
  const [calendarMonth, setCalendarMonth] = useState(() => new Date())
  const [addDialogOpen, setAddDialogOpen] = useState(false)
  const [manageStreamsOpen, setManageStreamsOpen] = useState(false)
  const [newStreamLabel, setNewStreamLabel] = useState('')
  const [addForm, setAddForm] = useState<AddFormState>(() => ({
    ...DEFAULT_ADD_FORM,
    assignee: defaultAssignee,
    stream: defaultStream,
  }))
  const [addSubtaskParentId, setAddSubtaskParentId] = useState<string | null>(null)
  const includeOpsFacilities = departmentKey === 'ops'

  const OPS_STREAM_FACILITIES_PLANNED = 'ops-facilities-planned'
  const OPS_STREAM_PREVENTIVE = 'ops-preventive'

  const getTaskIdValue = useCallback((taskOrId: unknown): string | null => {
    if (typeof taskOrId === 'string') return taskOrId
    if (taskOrId && typeof taskOrId === 'object' && 'id' in taskOrId) {
      const idValue = (taskOrId as { id?: unknown }).id
      return typeof idValue === 'string' ? idValue : null
    }
    return null
  }, [])

  const isExternalOpsTask = useCallback(
    (taskOrId: unknown) => {
      const taskId = getTaskIdValue(taskOrId)
      if (!taskId) return false
      return taskId.startsWith('ops-facilities-ticket:') || taskId.startsWith('ops-preventive-instance:')
    },
    [getTaskIdValue]
  )

  const mapPlannedTicketToOpsTask = useCallback((ticket: FacilitiesTicket): FinanceTask | null => {
    const plannedForDate = ticket.planned_for_date ? ticket.planned_for_date.slice(0, 10) : null
    if (!plannedForDate) return null
    return {
      id: `ops-facilities-ticket:${ticket.ticket_id}`,
      taskType: 'task',
      parentId: null,
      title: `Ticket: ${ticket.category_label_snapshot}`,
      contextSubtitle: [
        ticket.venue_name || ticket.venue_id,
        ticket.sub_category_label_snapshot,
        ticket.requirement_question_snapshot,
      ]
        .filter(Boolean)
        .join(' • '),
      stream: OPS_STREAM_FACILITIES_PLANNED,
      columnId: 'todo',
      owner: 'Facilities',
      assignee: ticket.assigned_to_user_id?.trim() || '',
      dueDate: plannedForDate,
      priority:
        ticket.urgency === 'critical' || ticket.urgency === 'high'
          ? 'high'
          : ticket.urgency === 'low'
            ? 'low'
            : 'medium',
      blocked: Boolean(ticket.has_materials_ordered || ticket.has_complication),
      linkedObjects: [`Facilities ticket ${ticket.ticket_id}`],
      recurrence: 'none',
      createdAt: Date.parse(ticket.created_at) || Date.now(),
    }
  }, [])

  const mapPreventiveInstanceToOpsTask = useCallback(
    (instance: PreventiveInstance, scheduleById: Map<string, PreventiveSchedule>): FinanceTask => {
      const schedule = scheduleById.get(instance.schedule_id)
      const dueDate = instance.due_date ? instance.due_date.slice(0, 10) : null
      const columnId =
        instance.status === 'under_review'
          ? 'under-review'
          : instance.status === 'approved' || instance.status === 'completed'
            ? 'approved'
            : instance.status === 'in_progress'
              ? 'in-progress'
              : 'todo'
      return {
        id: `ops-preventive-instance:${instance.id}`,
        taskType: 'task',
        parentId: null,
        title: `Preventive: ${schedule?.name ?? instance.schedule_id}`,
        contextSubtitle: [schedule?.venue_name || schedule?.venue_id, schedule?.area]
          .filter(Boolean)
          .join(' • '),
        stream: OPS_STREAM_PREVENTIVE,
        columnId,
        owner: 'Facilities',
        assignee: schedule?.assigned_to_name?.trim() || '',
        dueDate,
        priority: instance.status === 'overdue' ? 'high' : 'medium',
        blocked: false,
        linkedObjects: [
          `Preventive instance ${instance.id}`,
          `Schedule ${instance.schedule_id}`,
          ...(instance.ticket_id ? [`Ticket ${instance.ticket_id}`] : []),
        ],
        recurrence: 'none',
        createdAt: dueDate ? Date.parse(`${dueDate}T00:00:00`) : Date.now(),
      }
    },
    []
  )

  const loadOpsFacilitiesTasks = useCallback(async (): Promise<FinanceTask[]> => {
    if (!includeOpsFacilities) return []
    const venuesRes = await apiClient.opsFacilitiesTicketing.getAccessibleVenues()
    const scopedVenueIds = new Set((venuesRes.venues ?? []).map((v) => v.venue_id))
    if (scopedVenueIds.size === 0) return []

    const [ticketsRes, schedulesRes, instancesRes] = await Promise.all([
      apiClient.opsFacilitiesTicketing.listTickets({ status: 'planned', limit: 1000, offset: 0 }),
      apiClient.opsFacilitiesTicketing.listPreventiveSchedules(),
      apiClient.opsFacilitiesTicketing.listPreventiveInstances(),
    ])

    const plannedTicketTasks = (ticketsRes.tickets ?? [])
      .filter((ticket) => scopedVenueIds.has(ticket.venue_id))
      .map((ticket) => mapPlannedTicketToOpsTask(ticket))
      .filter((task): task is FinanceTask => task !== null)

    const scheduleById = new Map(
      (schedulesRes.schedules ?? [])
        .filter((s) => scopedVenueIds.has(s.venue_id))
        .map((s) => [s.id, s])
    )
    const preventiveTasks = (instancesRes.instances ?? [])
      .filter((instance) => instance.status !== 'completed')
      .filter((instance) => scheduleById.has(instance.schedule_id))
      .map((instance) => mapPreventiveInstanceToOpsTask(instance, scheduleById))

    return [...plannedTicketTasks, ...preventiveTasks]
  }, [includeOpsFacilities, mapPlannedTicketToOpsTask, mapPreventiveInstanceToOpsTask])

  const loadBoard = useCallback(async () => {
    try {
      setError(null)
      const board = await apiClient.kanban.getBoard(departmentKey)
      setBoardId(board.board_id)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load board')
      setBoardId(null)
    }
  }, [departmentKey])

  const loadStreams = useCallback(async (bid: string) => {
    const streams = await apiClient.kanban.getStreams(bid)
    setStreamsList(
      streams.map((s) => ({ id: s.stream_key, label: s.label, streamId: s.stream_id }))
    )
  }, [])

  const loadTasks = useCallback(async (bid: string) => {
    const list = await apiClient.kanban.getTasks(bid)
    const coreTasks = list.map(mapKanbanTaskToFinanceTask)
    const opsFacilityTasks = await loadOpsFacilitiesTasks().catch(() => [])
    setTasks([...coreTasks, ...opsFacilityTasks])
  }, [loadOpsFacilitiesTasks])

  useEffect(() => {
    loadBoard()
  }, [loadBoard])

  useEffect(() => {
    if (!boardId) {
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    Promise.all([loadStreams(boardId), loadTasks(boardId)])
      .then(() => {
        if (!cancelled) setError(null)
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load data')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [boardId, loadStreams, loadTasks])

  const refetch = useCallback(() => {
    if (boardId) {
      loadStreams(boardId).catch(() => {})
      loadTasks(boardId).catch(() => {})
    }
  }, [boardId, loadStreams, loadTasks])

  const getStreamLabel = useCallback(
    (id: string) => {
      if (id === 'all') return allStreamsLabel
      if (id === OPS_STREAM_FACILITIES_PLANNED) return 'Facilities Planned'
      if (id === OPS_STREAM_PREVENTIVE) return 'Preventive Tasks'
      return streamsList.find((s) => s.id === id)?.label ?? id
    },
    [streamsList, allStreamsLabel]
  )

  const getStreamColor = useCallback(
    (streamId: string) => {
      const i = streamsList.findIndex((s) => s.id === streamId)
      return CALENDAR_COLOR_PALETTE[i >= 0 ? i % CALENDAR_COLOR_PALETTE.length : 0]
    },
    [streamsList]
  )

  const addStream = useCallback(async () => {
    const label = newStreamLabel.trim()
    if (!label || !boardId) return
    const stream_key = slugifyStreamId(label)
    const existingIds = new Set(streamsList.map((s) => s.id))
    let key = stream_key
    let suffix = 0
    while (existingIds.has(key)) {
      suffix += 1
      key = `${stream_key}-${suffix}`
    }
    await apiClient.kanban.createStream(boardId, { stream_key: key, label })
    setNewStreamLabel('')
    await loadStreams(boardId)
  }, [newStreamLabel, boardId, streamsList, loadStreams])

  const removeStream = useCallback(
    async (id: string) => {
      if (id === OPS_STREAM_FACILITIES_PLANNED || id === OPS_STREAM_PREVENTIVE) return
      if (!boardId) return
      const stream = streamsList.find((s) => s.id === id)
      if (stream?.streamId != null) {
        try {
          await apiClient.kanban.deleteStream(boardId, stream.streamId)
        } catch (e: unknown) {
          const msg = e instanceof Error ? e.message : String(e)
          if (msg.includes('404') || msg.includes('Stream not found')) {
            // Stream already deleted (e.g. another tab); treat as success and refresh
          } else {
            throw e
          }
        }
        await loadStreams(boardId)
        setSelectedStream((prev) => (prev === id ? 'all' : prev))
      } else {
        setStreamsList((prev) => prev.filter((s) => s.id !== id))
        setSelectedStream((prev) => (prev === id ? 'all' : prev))
      }
    },
    [boardId, streamsList, loadStreams, OPS_STREAM_FACILITIES_PLANNED, OPS_STREAM_PREVENTIVE]
  )

  const activeView = useMemo(
    () => savedViews.find((v) => v.id === activeSavedViewId),
    [savedViews, activeSavedViewId]
  )

  /** Unique assignees on this board (for user filter). */
  const assigneesOnBoard = useMemo(() => {
    const set = new Set<string>()
    tasks.forEach((t) => {
      const a = t.assignee?.trim()
      if (a) set.add(a)
    })
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [tasks])

  const filteredTasks = useMemo(() => {
    let list = tasks
    const streamFilter = activeView?.stream ?? selectedStream
    if (streamFilter && streamFilter !== 'all') {
      list = list.filter((t) => t.stream === streamFilter)
    }
    if (selectedAssignee && selectedAssignee !== 'all') {
      list = list.filter((t) => (t.assignee?.trim() || '') === selectedAssignee)
    }
    if (activeView?.columnId) {
      list = list.filter((t) => t.columnId === activeView.columnId)
    }
    if (activeView?.overdueOnly) {
      list = list.filter((t) => isOverdue(t.dueDate))
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      list = list.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.contextSubtitle.toLowerCase().includes(q) ||
          t.owner.toLowerCase().includes(q) ||
          t.linkedObjects.some((o) => o.toLowerCase().includes(q))
      )
    }
    return list
  }, [tasks, selectedStream, selectedAssignee, activeView, searchQuery])

  const subtasksByParentId = useMemo(() => {
    const map: Record<string, FinanceTask[]> = {}
    tasks.forEach((t) => {
      if (t.parentId) {
        if (!map[t.parentId]) map[t.parentId] = []
        map[t.parentId].push(t)
      }
    })
    return map
  }, [tasks])

  /** For projects: column derived from subtasks (in-progress if any subtask is todo/in-progress, etc.). For others: stored columnId. */
  const effectiveColumnIdByTaskId = useMemo(() => {
    const map: Record<string, ColumnId> = {}
    tasks.forEach((t) => {
      const isProject = t.taskType === 'project' && !t.parentId
      const subtasks = isProject ? subtasksByParentId[t.id] ?? [] : []
      map[t.id] =
        isProject && subtasks.length > 0
          ? getEffectiveColumnIdForProject(subtasks)
          : t.columnId
    })
    return map
  }, [tasks, subtasksByParentId])

  /** Board shows only tasks with due date in the current calendar month. List shows all. */
  const boardFilteredTasks = useMemo(() => {
    const y = calendarMonth.getFullYear()
    const m = calendarMonth.getMonth() + 1
    return filteredTasks.filter((t) => {
      if (!t.dueDate) return false
      const [ty, tm] = t.dueDate.split('-').map(Number)
      return ty === y && tm === m
    })
  }, [filteredTasks, calendarMonth])

  const tasksByColumn = useMemo(
    () =>
      COLUMN_IDS.reduce(
        (acc, colId) => {
          acc[colId] = boardFilteredTasks
            .filter((t) => (effectiveColumnIdByTaskId[t.id] ?? t.columnId) === colId)
            .sort((a, b) => a.createdAt - b.createdAt)
          return acc
        },
        {} as Record<ColumnId, FinanceTask[]>
      ),
    [boardFilteredTasks, effectiveColumnIdByTaskId]
  )

  const selectedTask = useMemo(
    () => (selectedTaskId ? tasks.find((t) => t.id === selectedTaskId) : null),
    [tasks, selectedTaskId]
  )

  const parentTitleById = useMemo(() => {
    const map: Record<string, string> = {}
    tasks.forEach((t) => {
      map[t.id] = t.title
    })
    return map
  }, [tasks])

  const projectTasks = useMemo(
    () => tasks.filter((t) => t.taskType === 'project' && !t.parentId),
    [tasks]
  )

  const calendarWeeks = useMemo((): CalendarCell[][] => {
    const y = calendarMonth.getFullYear()
    const m = calendarMonth.getMonth()
    const first = new Date(y, m, 1)
    const last = new Date(y, m + 1, 0)
    const startWd = (first.getDay() + 6) % 7
    const daysInMonth = last.getDate()
    const cells: CalendarCell[] = []
    // Use local date string (YYYY-MM-DD) so tasks appear on the correct calendar day in all timezones
    const toLocalIso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    for (let i = 0; i < startWd; i++) {
      const d = new Date(y, m, 1 - (startWd - i))
      cells.push({ date: d, isCurrentMonth: false, iso: toLocalIso(d) })
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(y, m, day)
      cells.push({ date: d, isCurrentMonth: true, iso: toLocalIso(d) })
    }
    const remaining = (7 - (cells.length % 7)) % 7
    for (let i = 0; i < remaining; i++) {
      const d = new Date(y, m + 1, i + 1)
      cells.push({ date: d, isCurrentMonth: false, iso: toLocalIso(d) })
    }
    const weeks: CalendarCell[][] = []
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
    return weeks
  }, [calendarMonth])

  const tasksByDueDate = useMemo(() => {
    const map: Record<string, FinanceTask[]> = {}
    const calYear = calendarMonth.getFullYear()
    const calMonth = calendarMonth.getMonth() + 1

    const addToDate = (iso: string, task: FinanceTask) => {
      if (!map[iso]) map[iso] = []
      map[iso].push(task)
    }

    const getRule = (t: FinanceTask): RecurrenceRule | null =>
      t.recurrence_rule ?? simpleRecurrenceToRule(t.recurrence)

    const occurrenceDatesFor = (t: FinanceTask): string[] => {
      const rule = getRule(t)
      const start = t.dueDate ?? `${calYear}-${String(calMonth).padStart(2, '0')}-01`
      if (!rule) return []
      return getOccurrenceDatesInMonth(rule, start, calYear, calMonth)
    }

    const recurringProjectIds = new Set(
      filteredTasks
        .filter(
          (t) =>
            t.taskType === 'project' &&
            !t.parentId &&
            isRecurringTask(t.recurrence, t.recurrence_rule)
        )
        .map((t) => t.id)
    )

    filteredTasks.forEach((t) => {
      // Instance task (DB row per occurrence): show only on its occurrence/due date.
      if (t.recurrence_series_id && t.dueDate) {
        const [y, m] = t.dueDate.split('-').map(Number)
        if (y === calYear && m === calMonth) addToDate(t.dueDate, t)
        return
      }
      // Subtask with its own due date: always show on that date (so overdue subtasks appear on the correct day).
      if (t.dueDate) {
        if (isRecurringTask(t.recurrence, t.recurrence_rule)) {
          occurrenceDatesFor(t).forEach((iso) => addToDate(iso, t))
        } else {
          const [y, m] = t.dueDate.split('-').map(Number)
          if (y === calYear && m === calMonth) addToDate(t.dueDate, t)
        }
        return
      }
      // No due date: if subtask of recurring project, show on parent's occurrence dates; else on parent's single due date or skip.
      if (t.parentId) {
        const parent = filteredTasks.find((p) => p.id === t.parentId)
        if (parent?.dueDate) {
          if (recurringProjectIds.has(t.parentId)) {
            const rule = getRule(parent)
            if (rule) {
              const dates = getOccurrenceDatesInMonth(rule, parent.dueDate, calYear, calMonth)
              dates.forEach((iso) => addToDate(iso, t))
            }
          } else {
            const [y, m] = parent.dueDate.split('-').map(Number)
            if (y === calYear && m === calMonth) addToDate(parent.dueDate, t)
          }
        }
      }
    })
    return map
  }, [filteredTasks, calendarMonth])

  const undatedTasks = useMemo(
    () => filteredTasks.filter((t) => !t.dueDate),
    [filteredTasks]
  )

  const moveTask = useCallback(
    async (taskId: string, targetColumnId: ColumnId) => {
      if (isExternalOpsTask(taskId)) return
      const task = tasks.find((t) => t.id === taskId)
      try {
        await apiClient.kanban.updateTask(taskId, { column_id: targetColumnId })
        if (boardId) await loadTasks(boardId)
        // Sync parent project's column from subtask states (effective column: in-progress / done / under-review / approved)
        if (task?.parentId) {
          const parent = tasks.find((t) => t.id === task.parentId)
          if (parent?.taskType === 'project') {
            const siblings = tasks.filter((t) => t.parentId === task.parentId)
            const siblingsWithNewColumn = siblings.map((t) =>
              t.id === taskId ? { ...t, columnId: targetColumnId } : t
            )
            const effectiveColumn = getEffectiveColumnIdForProject(siblingsWithNewColumn)
            if (effectiveColumn !== parent.columnId) {
              await apiClient.kanban.updateTask(parent.id, { column_id: effectiveColumn })
              if (boardId) await loadTasks(boardId)
            }
          }
        }
      } catch {
        setTasks((prev) =>
          prev.map((t) => (t.id === taskId ? { ...t, columnId: targetColumnId } : t))
        )
      }
    },
    [boardId, tasks, loadTasks, isExternalOpsTask]
  )

  /** Update any task fields (title, stream, assignee, due date, priority, column, etc.) and refetch. */
  const updateTask = useCallback(
    async (taskId: string, patch: Record<string, unknown>) => {
      if (isExternalOpsTask(taskId)) return
      await apiClient.kanban.updateTask(taskId, patch)
      const task = tasks.find((t) => t.id === taskId)
      const recurrenceJustSet =
        (patch.recurrence != null && patch.recurrence !== 'none') || patch.recurrence_rule != null
      if (
        boardId &&
        task?.taskType === 'project' &&
        !task.parentId &&
        recurrenceJustSet
      ) {
        await apiClient.kanban.generateRecurrenceInstances(boardId, taskId).catch(() => {})
      }
      if (boardId) await loadTasks(boardId)
    },
    [boardId, loadTasks, tasks, isExternalOpsTask]
  )

  /** Map full rule frequency to simple recurrence string for API backward compat. */
  const recurrenceRuleToSimple = (rule: RecurrenceRule): Recurrence => {
    switch (rule.frequency) {
      case 'DAILY': return 'daily'
      case 'WEEKLY': return 'weekly'
      case 'MONTHLY': return 'monthly'
      case 'YEARLY': return 'yearly'
      default: return 'monthly'
    }
  }

  const addTask = useCallback(async (addToAllFuture?: boolean) => {
    const title = addForm.title.trim()
    if (!title || !boardId) return
    const isSubtask = addForm.taskType === 'subtask' && addForm.parentId
    const parent = addForm.parentId ? tasks.find((t) => t.id === addForm.parentId) : null
    const stream = isSubtask && parent ? parent.stream : addForm.stream
    const body: Record<string, unknown> = {
      task_type: isSubtask ? 'subtask' : addForm.taskType,
      parent_task_id: addForm.parentId || null,
      stream_key: stream,
      column_id: 'todo',
      title,
      context_subtitle: addForm.contextSubtitle.trim() || null,
      owner_user_id: null,
      assignee_user_id: addForm.taskType === 'project' ? null : (isAssigneeUserId(addForm.assignee) ? addForm.assignee : null),
      due_date: addForm.dueDate || null,
      priority: addForm.priority,
      blocked: addForm.blocked,
      recurrence: (addForm.taskType === 'project' || addForm.taskType === 'task')
        ? (addForm.recurrenceRule ? recurrenceRuleToSimple(addForm.recurrenceRule) : addForm.recurrence)
        : 'none',
      linked_objects: [],
    }
    if (addForm.taskType === 'project' || addForm.taskType === 'task') {
      if (addForm.recurrenceRule) {
        body.recurrence_rule = JSON.stringify(addForm.recurrenceRule)
      }
    }
    if (isSubtask && addToAllFuture === true) {
      body.add_to_all_future = true
    }
    await apiClient.kanban.createTask(boardId, body)
    setAddForm({ ...DEFAULT_ADD_FORM, assignee: defaultAssignee })
    setAddSubtaskParentId(null)
    setAddDialogOpen(false)
    await loadTasks(boardId)
  }, [addForm, boardId, tasks, loadTasks])

  const removeTask = useCallback(
    async (
      taskIdOrTask: string | FinanceTask,
      options?: { futureOnly?: boolean; currentOnly?: boolean }
    ) => {
      const taskId = getTaskIdValue(taskIdOrTask)
      if (!taskId) return
      if (isExternalOpsTask(taskId)) return
      try {
        await apiClient.kanban.deleteTask(taskId, options)
        setSelectedTaskId((prev) => (prev === taskId ? null : prev))
        if (boardId) await loadTasks(boardId)
      } catch {
        const task = tasks.find((t) => t.id === taskId)
        setTasks((prev) => {
          if (task?.taskType === 'project') {
            return prev.filter((t) => t.id !== taskId && t.parentId !== taskId)
          }
          return prev.filter((t) => t.id !== taskId)
        })
        setSelectedTaskId((prev) => (prev === taskId ? null : prev))
      }
    },
    [boardId, tasks, loadTasks, isExternalOpsTask, getTaskIdValue]
  )

  const handleDragStart = useCallback((e: React.DragEvent, taskId: string) => {
    setDraggedTaskId(taskId)
    e.dataTransfer.setData('text/plain', taskId)
    e.dataTransfer.effectAllowed = 'move'
  }, [])

  const handleDragEnd = useCallback(() => {
    setDraggedTaskId(null)
    setDragOverColumnId(null)
  }, [])

  const handleDragOver = useCallback((e: React.DragEvent, columnId: ColumnId) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setDragOverColumnId(columnId)
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOverColumnId(null)
  }, [])

  const handleDrop = useCallback(
    (e: React.DragEvent, columnId: ColumnId) => {
      e.preventDefault()
      setDragOverColumnId(null)
      const taskId = e.dataTransfer.getData('text/plain')
      if (taskId) moveTask(taskId, columnId)
      setDraggedTaskId(null)
    },
    [moveTask]
  )

  const resetAddForm = useCallback(() => {
    setAddSubtaskParentId(null)
    setAddForm({ ...DEFAULT_ADD_FORM, assignee: defaultAssignee, stream: defaultStream })
  }, [defaultAssignee, defaultStream])

  return {
    loading,
    error,
    refetch,
    boardId,
    tasks,
    streamsList,
    searchQuery,
    setSearchQuery,
    selectedStream,
    setSelectedStream,
    selectedAssignee,
    setSelectedAssignee,
    assigneesOnBoard,
    viewMode,
    setViewMode,
    savedViews,
    activeSavedViewId,
    setActiveSavedViewId,
    selectedTaskId,
    setSelectedTaskId,
    draggedTaskId,
    dragOverColumnId,
    calendarMonth,
    setCalendarMonth,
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
    activeView,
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
    addStream,
    removeStream,
    moveTask,
    updateTask,
    addTask,
    removeTask,
    handleDragStart,
    handleDragEnd,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    resetAddForm,
    COLUMN_IDS,
    COLUMN_LABELS,
  }
}
