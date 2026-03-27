'use client'

/**
 * Facilities Ticket Console (MVP)
 * Scoped table with sticky filter panel (pills + modal), assignee/age, sort, category chips.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, MessageSquare, Package, Search, Send, SlidersHorizontal, Ticket, TriangleAlert, Upload, X, ZoomIn, ZoomOut } from 'lucide-react'
import { apiClient } from '@/lib/api/client'
import { uploadFileAsMediaAsset } from '@/lib/media-upload'
import { useTranslation } from 'react-i18next'
import type {
  FacilitiesTicket,
  FacilitiesTicketInfoRequest,
  FacilitiesTicketMaterialOrder,
  FacilitiesTicketMessage,
  FacilitiesTicketMessageVisibility,
  FacilitiesTicketStatus,
  FacilitiesTicketTimelineItem,
  FacilitiesTicketUpdateRequest,
  FacilitiesTicketingVenueOption,
} from '@/lib/api/types'

type ConsoleView = 'table' | 'board' | 'map' | 'sla'
type StatusFilter = 'all' | FacilitiesTicketStatus
type SortOption = 'oldest_open' | 'priority' | 'last_updated' | 'venue' | 'assignee'
type ApprovalFilter = 'include' | 'exclude_fully_approved' | 'only_fully_approved'
type AttachmentPreviewState = {
  url: string
  name: string
  contentType?: string | null
}

type UploadProgressEntry = {
  fileName: string
  progress: number
  status: 'uploading' | 'done' | 'error'
  error?: string
}

const STATUS_LABELS: Record<FacilitiesTicketStatus, string> = {
  unassigned: 'Unassigned',
  assigned: 'Assigned',
  planned: 'Planned',
  done: 'Done',
}

const SORT_LABELS: Record<SortOption, string> = {
  oldest_open: 'Oldest open',
  priority: 'Priority',
  last_updated: 'Last updated',
  venue: 'Venue',
  assignee: 'Assignee',
}

const APPROVAL_FILTER_LABELS: Record<ApprovalFilter, string> = {
  include: 'Include all',
  exclude_fully_approved: 'Exclude fully approved',
  only_fully_approved: 'Only fully approved',
}

const STATUS_VARIANTS: Record<FacilitiesTicketStatus, 'secondary' | 'default' | 'outline' | 'destructive'> = {
  unassigned: 'secondary',
  assigned: 'default',
  planned: 'outline',
  done: 'outline',
}

const URGENCY_ORDER: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 }

const RESOLUTION_TYPES = [
  { value: 'Fixed', label: 'Fixed' },
  { value: 'Vendor', label: 'Vendor' },
  { value: 'Duplicate', label: 'Duplicate' },
  { value: "Won't fix", label: "Won't fix" },
  { value: 'Cannot reproduce', label: 'Cannot reproduce' },
]

/** Board columns for facilities workflow v2. */
const BOARD_COLUMNS: { id: string; status: FacilitiesTicketStatus | null; label: string }[] = [
  { id: 'unassigned', status: 'unassigned', label: 'Unassigned' },
  { id: 'assigned', status: 'assigned', label: 'Assigned' },
  { id: 'planned', status: 'planned', label: 'Planned' },
  { id: 'done', status: 'done', label: 'Done' },
]

const AGING_BUCKETS: { id: string; label: string; min: number; max: number }[] = [
  { id: '0-1', label: '0–1 days', min: 0, max: 1 },
  { id: '1-3', label: '1–3 days', min: 1, max: 3 },
  { id: '3-7', label: '3–7 days', min: 3, max: 7 },
  { id: '7-14', label: '7–14 days', min: 7, max: 14 },
  { id: '14+', label: '14+ days', min: 14, max: 9999 },
]

function ticketAgeDays(t: FacilitiesTicket): number {
  const created = new Date(t.created_at).getTime()
  const closed = t.closed_at ? new Date(t.closed_at).getTime() : Date.now()
  return Math.max(0, Math.floor((closed - created) / (24 * 60 * 60 * 1000)))
}

function formatAge(days: number): string {
  if (days === 0) return '<1d'
  if (days === 1) return '1d'
  if (days < 7) return `${days}d`
  if (days < 14) return `${Math.floor(days / 7)}w`
  return `${days}d`
}

function toDateInputValue(value?: string | null): string {
  if (!value) return ''
  return value.slice(0, 10)
}

function todayDateInputValue(): string {
  const now = new Date()
  const yyyy = now.getFullYear()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const VIDEO_PREVIEW_EXTENSIONS = /\.(mp4|mov|m4v|avi|mkv|webm|wmv|ogv)$/i
const IMAGE_PREVIEW_EXTENSIONS = /\.(jpg|jpeg|png|gif|webp|bmp|heic|heif|svg)$/i

function isImagePreview(contentType?: string | null, fileName?: string): boolean {
  const normalizedType = (contentType ?? '').toLowerCase()
  if (normalizedType.startsWith('image/')) return true
  return IMAGE_PREVIEW_EXTENSIONS.test(fileName ?? '')
}

function isVideoPreview(contentType?: string | null, fileName?: string): boolean {
  const normalizedType = (contentType ?? '').toLowerCase()
  if (normalizedType.startsWith('video/')) return true
  return VIDEO_PREVIEW_EXTENSIONS.test(fileName ?? '')
}

/** Deterministic colour for category+subcategory (left border / accent on board cards). */
const CARD_ACCENT_COLORS = [
  'border-l-blue-500 bg-blue-500/5',
  'border-l-emerald-500 bg-emerald-500/5',
  'border-l-amber-500 bg-amber-500/5',
  'border-l-violet-500 bg-violet-500/5',
  'border-l-rose-500 bg-rose-500/5',
  'border-l-cyan-500 bg-cyan-500/5',
  'border-l-orange-500 bg-orange-500/5',
  'border-l-teal-500 bg-teal-500/5',
] as const

function cardAccentForCategory(categoryKey: string, subCategoryKey: string): string {
  const s = `${categoryKey}:${subCategoryKey}`
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h << 5) - h + s.charCodeAt(i)
  const idx = Math.abs(h) % CARD_ACCENT_COLORS.length
  return CARD_ACCENT_COLORS[idx]
}

const URGENCY_STYLES: Record<string, { label: string; className: string }> = {
  critical: { label: 'Critical', className: 'bg-red-500/90 text-white border-red-600' },
  high: { label: 'High', className: 'bg-orange-500/80 text-white border-orange-600' },
  medium: { label: 'Medium', className: 'bg-amber-500/70 text-amber-950 border-amber-600' },
  low: { label: 'Low', className: 'bg-slate-400/60 text-slate-900 border-slate-500' },
}

export default function FacilitiesTicketsPage() {
  const { t } = useTranslation()
  const [view, setView] = useState<ConsoleView>('table')
  const [search, setSearch] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [venueFilter, setVenueFilter] = useState<'all' | string>('all')
  const [assigneeFilter, setAssigneeFilter] = useState<'all' | string>('all')
  const [categoryFilter, setCategoryFilter] = useState<string>('')
  const [subcategoryFilter, setSubcategoryFilter] = useState<string>('')
  const [sortBy, setSortBy] = useState<SortOption>('oldest_open')
  const [approvalFilter, setApprovalFilter] = useState<ApprovalFilter>('include')
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [venues, setVenues] = useState<FacilitiesTicketingVenueOption[]>([])
  const [tickets, setTickets] = useState<FacilitiesTicket[]>([])
  const [selectedTicket, setSelectedTicket] = useState<FacilitiesTicket | null>(null)
  const [updatingTicketId, setUpdatingTicketId] = useState<string | null>(null)
  const [doneFlowTicket, setDoneFlowTicket] = useState<{ ticket: FacilitiesTicket; resolutionType: string; comment: string } | null>(null)
  const [planFlowTicket, setPlanFlowTicket] = useState<{ ticket: FacilitiesTicket; plannedForDate: string } | null>(null)
  const [materialsFlow, setMaterialsFlow] = useState<{
    ticket: FacilitiesTicket
    expectedDeliveryDate: string
    orderDetails: string
    orderConfirmationFile: File | null
    invoiceFile: File | null
  } | null>(null)
  const [complicationFlow, setComplicationFlow] = useState<{
    ticket: FacilitiesTicket
    complicationType: string
    complicationNote: string
  } | null>(null)
  const [facilitiesAssignees, setFacilitiesAssignees] = useState<{ id: string; label: string }[]>([])
  const [draggedTicketId, setDraggedTicketId] = useState<string | null>(null)
  const [mapSelectedVenueId, setMapSelectedVenueId] = useState<string | null>(null)
  const [mapSelectedArea, setMapSelectedArea] = useState<string | null>(null)
  const searchParams = useSearchParams()
  const [venueRoles, setVenueRoles] = useState<string[]>([])
  const [rejectFlow, setRejectFlow] = useState<{ ticket: FacilitiesTicket; role: 'vm' | 'rm'; comment: string } | null>(null)
  const [vmReviewOutcome, setVmReviewOutcome] = useState<'happy' | 'unhappy'>('happy')
  const [vmReviewNote, setVmReviewNote] = useState('')
  const [timelineItems, setTimelineItems] = useState<FacilitiesTicketTimelineItem[]>([])
  const [ticketMessages, setTicketMessages] = useState<FacilitiesTicketMessage[]>([])
  const [infoRequests, setInfoRequests] = useState<FacilitiesTicketInfoRequest[]>([])
  const [materialOrders, setMaterialOrders] = useState<FacilitiesTicketMaterialOrder[]>([])
  const [loadingTimeline, setLoadingTimeline] = useState(false)
  const [timelineError, setTimelineError] = useState<string | null>(null)
  const [timelineOpen, setTimelineOpen] = useState(false)
  const [threadBody, setThreadBody] = useState('')
  const [threadVisibility, setThreadVisibility] = useState<FacilitiesTicketMessageVisibility>('internal')
  const [threadDrawerOpen, setThreadDrawerOpen] = useState(false)
  const [attachmentPreview, setAttachmentPreview] = useState<AttachmentPreviewState | null>(null)
  const [attachmentZoom, setAttachmentZoom] = useState(1)
  const [infoRequestOpen, setInfoRequestOpen] = useState(false)
  const [infoRequestQuestion, setInfoRequestQuestion] = useState('')
  const [infoRequestTargetUserId, setInfoRequestTargetUserId] = useState<string | null>(null)
  const [infoRequestAttachmentFile, setInfoRequestAttachmentFile] = useState<File | null>(null)
  const [infoRequestUploadProgress, setInfoRequestUploadProgress] = useState<UploadProgressEntry | null>(null)
  const [infoRequestAnswers, setInfoRequestAnswers] = useState<Record<string, string>>({})
  const [infoRequestAnswerFiles, setInfoRequestAnswerFiles] = useState<Record<string, File | null>>({})
  const [infoRequestAnswerUploadProgress, setInfoRequestAnswerUploadProgress] = useState<Record<string, UploadProgressEntry>>({})

  useEffect(() => {
    if (threadDrawerOpen || attachmentPreview) document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [threadDrawerOpen, attachmentPreview])

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      setError(null)
      try {
        const [venueRes, ticketRes, meRes, usersRes] = await Promise.all([
          apiClient.facilitiesTicketing.getAccessibleVenues(),
          apiClient.facilitiesTicketing.listTickets({ limit: 500, offset: 0 }),
          apiClient.auth.getMe().catch(() => null),
          apiClient.user.getAll({ is_active: true, limit: 1000, offset: 0 }).catch(() => null),
        ])
        setVenues(venueRes.venues ?? [])
        setTickets(ticketRes.tickets ?? [])
        setCurrentUserId(meRes?.user?.userId ?? null)
        const options = (usersRes?.users ?? [])
          .filter((u) => {
            if (!u.is_active) return false
            return (u.roles ?? []).some((role) => {
              const departmentKey = (role.department_key ?? '').toLowerCase()
              const roleKey = (role.role_key ?? '').toLowerCase()
              return departmentKey === 'facilities' || roleKey.includes('facilities')
            })
          })
          .map((u) => ({
            id: u.user_id,
            label: u.display_name || u.email || u.user_id,
          }))
        setFacilitiesAssignees(options)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load tickets')
      } finally {
        setLoading(false)
      }
    }
    void load()
  }, [])

  useEffect(() => {
    if (!selectedTicket || selectedTicket.status !== 'done' || !selectedTicket.venue_id) {
      setVenueRoles([])
      return
    }
    const load = async () => {
      try {
        const res = await apiClient.facilitiesTicketing.getVenueRoles(selectedTicket.venue_id)
        setVenueRoles(res.manager_types ?? [])
      } catch {
        setVenueRoles([])
      }
    }
    void load()
  }, [selectedTicket?.ticket_id, selectedTicket?.status, selectedTicket?.venue_id])

  const reloadTicketCollaboration = useCallback(async (ticketId: string) => {
    setLoadingTimeline(true)
    setTimelineError(null)
    try {
      const timeline = await apiClient.facilitiesTicketing.getTicketTimeline(ticketId)
      setTimelineItems(timeline.items ?? [])
      setTicketMessages(timeline.messages ?? [])
      setInfoRequests(timeline.info_requests ?? [])
      setMaterialOrders(timeline.material_orders ?? [])
    } catch (e) {
      setTimelineError(e instanceof Error ? e.message : 'Failed to load collaboration timeline')
      setTimelineItems([])
      setTicketMessages([])
      setInfoRequests([])
      setMaterialOrders([])
    } finally {
      setLoadingTimeline(false)
    }
  }, [])

  const openAttachmentPreview = useCallback((url: string, name: string, contentType?: string | null) => {
    setAttachmentPreview({ url, name, contentType })
    setAttachmentZoom(1)
  }, [])

  const closeAttachmentPreview = useCallback(() => {
    setAttachmentPreview(null)
    setAttachmentZoom(1)
  }, [])

  useEffect(() => {
    if (!selectedTicket) {
      setTimelineItems([])
      setTicketMessages([])
      setInfoRequests([])
      setMaterialOrders([])
      setTimelineError(null)
      setTimelineOpen(false)
      setThreadBody('')
      setThreadDrawerOpen(false)
      setAttachmentPreview(null)
      setAttachmentZoom(1)
      setInfoRequestOpen(false)
      setInfoRequestQuestion('')
      setInfoRequestTargetUserId(null)
      setInfoRequestAttachmentFile(null)
      setInfoRequestAnswers({})
      setInfoRequestAnswerFiles({})
      return
    }
    setThreadBody('')
    setTimelineOpen(false)
    setThreadDrawerOpen(false)
    setAttachmentPreview(null)
    setAttachmentZoom(1)
    setInfoRequestOpen(false)
    setInfoRequestQuestion('')
    setInfoRequestAttachmentFile(null)
    setInfoRequestAnswers({})
    setInfoRequestAnswerFiles({})
    setInfoRequestTargetUserId(selectedTicket.requested_by_user_id ?? null)
    void reloadTicketCollaboration(selectedTicket.ticket_id)
  }, [selectedTicket?.ticket_id, selectedTicket?.requested_by_user_id, reloadTicketCollaboration])

  useEffect(() => {
    if (loading) return
    const loadTickets = async () => {
      try {
        const ticketRes = await apiClient.facilitiesTicketing.listTickets({
          venue_id: venueFilter === 'all' ? undefined : venueFilter,
          status: statusFilter === 'all' ? undefined : statusFilter,
          limit: 500,
          offset: 0,
        })
        setTickets(ticketRes.tickets ?? [])
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load filtered tickets')
      }
    }
    void loadTickets()
  }, [venueFilter, statusFilter, loading])

  const ticketIdFromUrl = searchParams.get('ticketId')
  useEffect(() => {
    if (!ticketIdFromUrl || tickets.length === 0) return
    const ticket = tickets.find((t) => t.ticket_id === ticketIdFromUrl)
    if (ticket) setSelectedTicket(ticket)
  }, [ticketIdFromUrl, tickets])

  const venueById = useMemo(() => {
    const m = new Map<string, string>()
    venues.forEach((v) => m.set(v.venue_id, v.name))
    return m
  }, [venues])

  const assigneeOptions = useMemo(() => {
    const byId = new Map<string, string>()
    tickets.forEach((t) => {
      const id = t.assigned_to_user_id ?? ''
      if (!id) return
      if (!byId.has(id)) byId.set(id, t.assigned_to_display_name || t.assigned_to_email || id)
    })
    facilitiesAssignees.forEach((u) => {
      if (!byId.has(u.id)) byId.set(u.id, u.label)
    })
    return Array.from(byId.entries())
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label))
  }, [tickets, facilitiesAssignees])

  const categoryOptions = useMemo(() => {
    const byKey = new Map<string, string>()
    tickets.forEach((t) => {
      if (!byKey.has(t.category_key)) byKey.set(t.category_key, t.category_label_snapshot)
    })
    return Array.from(byKey.entries()).map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label))
  }, [tickets])

  const subcategoryOptions = useMemo(() => {
    if (!categoryFilter) return []
    return Array.from(
      new Set(
        tickets
          .filter((t) => t.category_key === categoryFilter)
          .map((t) => t.sub_category_key)
      )
    )
      .map((key) => {
        const t = tickets.find((x) => x.category_key === categoryFilter && x.sub_category_key === key)
        return { key, label: t?.sub_category_label_snapshot ?? key }
      })
      .sort((a, b) => a.label.localeCompare(b.label))
  }, [tickets, categoryFilter])

  const filtered = useMemo(() => {
    let list = tickets.filter((t) => {
      const fullyApproved = Boolean(t.vm_approved_at && t.rm_approved_at)
      if (approvalFilter === 'exclude_fully_approved' && fullyApproved) return false
      if (approvalFilter === 'only_fully_approved' && !fullyApproved) return false
      if (assigneeFilter !== 'all') {
        if ((t.assigned_to_user_id ?? '') !== assigneeFilter) return false
      }
      if (categoryFilter && t.category_key !== categoryFilter) return false
      if (subcategoryFilter && t.sub_category_key !== subcategoryFilter) return false
      const haystack = [
        t.ticket_id,
        t.category_label_snapshot,
        t.sub_category_label_snapshot,
        t.requirement_question_snapshot,
        t.answer_label_snapshot,
        t.description,
        t.requested_by_user_id,
        venueById.get(t.venue_id) ?? t.venue_id,
      ]
        .join(' ')
        .toLowerCase()
      if (search && !haystack.includes(search.toLowerCase())) return false
      return true
    })
    const cmp = (a: FacilitiesTicket, b: FacilitiesTicket): number => {
      switch (sortBy) {
        case 'oldest_open':
          return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        case 'last_updated':
          return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
        case 'priority':
          return (URGENCY_ORDER[a.urgency] ?? 99) - (URGENCY_ORDER[b.urgency] ?? 99)
        case 'venue':
          return (venueById.get(a.venue_id) ?? a.venue_id).localeCompare(venueById.get(b.venue_id) ?? b.venue_id)
        case 'assignee':
          return (a.assigned_to_display_name || a.assigned_to_email || '').localeCompare(
            b.assigned_to_display_name || b.assigned_to_email || ''
          )
        default:
          return 0
      }
    }
    list = [...list].sort(cmp)
    return list
  }, [tickets, approvalFilter, assigneeFilter, categoryFilter, subcategoryFilter, search, venueById, sortBy])

  const resetFilters = useCallback(() => {
    setStatusFilter('all')
    setVenueFilter('all')
    setAssigneeFilter('all')
    setCategoryFilter('')
    setSubcategoryFilter('')
    setSortBy('oldest_open')
    setApprovalFilter('include')
    setSearch('')
  }, [])

  const myTicketsActive = Boolean(currentUserId && assigneeFilter === currentUserId)

  const patchTicket = useCallback(async (ticket: FacilitiesTicket, patch: FacilitiesTicketUpdateRequest, fallbackError: string) => {
    setUpdatingTicketId(ticket.ticket_id)
    setError(null)
    try {
      const updated = await apiClient.facilitiesTicketing.updateTicket(ticket.ticket_id, patch)
      setTickets((prev) => prev.map((t) => (t.ticket_id === updated.ticket_id ? updated : t)))
      setSelectedTicket((prev) => (prev?.ticket_id === updated.ticket_id ? updated : prev))
      if (selectedTicket?.ticket_id === updated.ticket_id) {
        await reloadTicketCollaboration(updated.ticket_id)
      }
      return updated
    } catch (e) {
      setError(e instanceof Error ? e.message : fallbackError)
      return null
    } finally {
      setUpdatingTicketId(null)
    }
  }, [reloadTicketCollaboration, selectedTicket?.ticket_id])

  const updateTicketStatus = useCallback(
    async (ticket: FacilitiesTicket, newStatus: FacilitiesTicketStatus, resolutionNote?: string | null) => {
      await patchTicket(
        ticket,
        {
          status: newStatus,
          ...(resolutionNote ? { resolution_note: resolutionNote } : {}),
        },
        'Failed to update ticket'
      )
    },
    [patchTicket]
  )

  const updateTicketAssignee = useCallback(
    async (ticket: FacilitiesTicket, assignedToUserId: string | null) => {
      await patchTicket(
        ticket,
        {
          assigned_to_user_id: assignedToUserId,
        },
        'Failed to update assignee'
      )
    },
    [patchTicket]
  )

  const approveTicketAs = useCallback(
    async (ticket: FacilitiesTicket, role: 'vm' | 'rm', vmReviewOutcome?: 'happy' | 'unhappy', vmReviewNote?: string | null) => {
      setUpdatingTicketId(ticket.ticket_id)
      setError(null)
      try {
        const updated = await apiClient.facilitiesTicketing.approveTicket(ticket.ticket_id, {
          role,
          ...(role === 'vm' && vmReviewOutcome != null
            ? { vm_review_outcome: vmReviewOutcome, vm_review_note: vmReviewNote ?? undefined }
            : {}),
        })
        setTickets((prev) => prev.map((t) => (t.ticket_id === updated.ticket_id ? updated : t)))
        setSelectedTicket((prev) => (prev?.ticket_id === updated.ticket_id ? updated : prev))
        if (selectedTicket?.ticket_id === updated.ticket_id) {
          await reloadTicketCollaboration(updated.ticket_id)
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to approve')
      } finally {
        setUpdatingTicketId(null)
      }
    },
    [reloadTicketCollaboration, selectedTicket?.ticket_id]
  )

  const rejectTicketWithComment = useCallback(
    async (ticket: FacilitiesTicket, role: 'vm' | 'rm', comment: string) => {
      setUpdatingTicketId(ticket.ticket_id)
      setError(null)
      try {
        const updated = await apiClient.facilitiesTicketing.rejectTicket(ticket.ticket_id, { role, comment })
        setTickets((prev) => prev.map((t) => (t.ticket_id === updated.ticket_id ? updated : t)))
        setSelectedTicket((prev) => (prev?.ticket_id === updated.ticket_id ? updated : prev))
        if (selectedTicket?.ticket_id === updated.ticket_id) {
          await reloadTicketCollaboration(updated.ticket_id)
        }
        setRejectFlow(null)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to reject')
      } finally {
        setUpdatingTicketId(null)
      }
    },
    [reloadTicketCollaboration, selectedTicket?.ticket_id]
  )

  const submitThreadMessage = useCallback(async () => {
    if (!selectedTicket) return
    const body = threadBody.trim()
    if (!body) {
      setError('Message cannot be empty.')
      return
    }
    setUpdatingTicketId(selectedTicket.ticket_id)
    setError(null)
    try {
      await apiClient.facilitiesTicketing.createTicketMessage(selectedTicket.ticket_id, {
        body,
        visibility: threadVisibility,
      })
      setThreadBody('')
      await reloadTicketCollaboration(selectedTicket.ticket_id)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to post message')
    } finally {
      setUpdatingTicketId(null)
    }
  }, [selectedTicket, threadBody, threadVisibility, reloadTicketCollaboration])

  const submitInfoRequest = useCallback(async () => {
    if (!selectedTicket) return
    const question = infoRequestQuestion.trim()
    if (!question) {
      setError('Question is required.')
      return
    }
    setUpdatingTicketId(selectedTicket.ticket_id)
    setError(null)
    try {
      let mediaAssetIds: string[] = []
      if (infoRequestAttachmentFile) {
        setInfoRequestUploadProgress({
          fileName: infoRequestAttachmentFile.name,
          progress: 0,
          status: 'uploading',
        })
        const mediaAssetId = await uploadFileAsMediaAsset({
          api: apiClient.facilitiesTicketing,
          contextType: 'info_request_request',
          ticketId: selectedTicket.ticket_id,
          venueId: selectedTicket.venue_id,
          file: infoRequestAttachmentFile,
          onProgress: (event) => {
            setInfoRequestUploadProgress({
              fileName: event.fileName,
              progress: event.progressPercent,
              status: 'uploading',
            })
          },
        })
        setInfoRequestUploadProgress({
          fileName: infoRequestAttachmentFile.name,
          progress: 100,
          status: 'done',
        })
        mediaAssetIds = [mediaAssetId]
      }
      await apiClient.facilitiesTicketing.createTicketInfoRequest(selectedTicket.ticket_id, {
        question,
        ...(infoRequestTargetUserId ? { target_user_id: infoRequestTargetUserId } : {}),
        ...(mediaAssetIds.length > 0 ? { media_asset_ids: mediaAssetIds } : {}),
      })
      setInfoRequestOpen(false)
      setInfoRequestQuestion('')
      setInfoRequestAttachmentFile(null)
      setInfoRequestUploadProgress(null)
      await reloadTicketCollaboration(selectedTicket.ticket_id)
    } catch (e) {
      if (infoRequestAttachmentFile) {
        setInfoRequestUploadProgress((prev) => ({
          fileName: infoRequestAttachmentFile.name,
          progress: prev?.progress ?? 0,
          status: 'error',
          error: e instanceof Error ? e.message : 'Upload failed',
        }))
      }
      setError(e instanceof Error ? e.message : 'Failed to create information request')
    } finally {
      setUpdatingTicketId(null)
    }
  }, [selectedTicket, infoRequestQuestion, infoRequestTargetUserId, infoRequestAttachmentFile, reloadTicketCollaboration])

  const submitInfoRequestAnswer = useCallback(async (infoRequestId: string) => {
    if (!selectedTicket) return
    const answer = (infoRequestAnswers[infoRequestId] ?? '').trim()
    if (!answer) {
      setError('Answer cannot be empty.')
      return
    }
    const attachmentFile = infoRequestAnswerFiles[infoRequestId] ?? null
    setUpdatingTicketId(selectedTicket.ticket_id)
    setError(null)
    try {
      let mediaAssetIds: string[] = []
      if (attachmentFile) {
        setInfoRequestAnswerUploadProgress((prev) => ({
          ...prev,
          [infoRequestId]: {
            fileName: attachmentFile.name,
            progress: prev[infoRequestId]?.progress ?? 0,
            status: 'uploading',
          },
        }))
        const mediaAssetId = await uploadFileAsMediaAsset({
          api: apiClient.facilitiesTicketing,
          contextType: 'info_request_answer',
          ticketId: selectedTicket.ticket_id,
          infoRequestId,
          venueId: selectedTicket.venue_id,
          file: attachmentFile,
          onProgress: (event) => {
            setInfoRequestAnswerUploadProgress((prev) => ({
              ...prev,
              [infoRequestId]: {
                fileName: event.fileName,
                progress: event.progressPercent,
                status: 'uploading',
              },
            }))
          },
        })
        setInfoRequestAnswerUploadProgress((prev) => ({
          ...prev,
          [infoRequestId]: {
            fileName: attachmentFile.name,
            progress: 100,
            status: 'done',
          },
        }))
        mediaAssetIds = [mediaAssetId]
      }
      await apiClient.facilitiesTicketing.answerTicketInfoRequest(
        selectedTicket.ticket_id,
        infoRequestId,
        {
          answer,
          close: true,
          ...(mediaAssetIds.length > 0 ? { media_asset_ids: mediaAssetIds } : {}),
        }
      )
      setInfoRequestAnswers((prev) => ({ ...prev, [infoRequestId]: '' }))
      setInfoRequestAnswerFiles((prev) => ({ ...prev, [infoRequestId]: null }))
      setInfoRequestAnswerUploadProgress((prev) => {
        const next = { ...prev }
        delete next[infoRequestId]
        return next
      })
      await reloadTicketCollaboration(selectedTicket.ticket_id)
    } catch (e) {
      if (attachmentFile) {
        setInfoRequestAnswerUploadProgress((prev) => ({
          ...prev,
          [infoRequestId]: {
            fileName: attachmentFile.name,
            progress: prev[infoRequestId]?.progress ?? 0,
            status: 'error',
            error: e instanceof Error ? e.message : 'Upload failed',
          },
        }))
      }
      setError(e instanceof Error ? e.message : 'Failed to answer information request')
    } finally {
      setUpdatingTicketId(null)
    }
  }, [selectedTicket, infoRequestAnswers, infoRequestAnswerFiles, reloadTicketCollaboration])

  const handleStatusChange = useCallback((ticket: FacilitiesTicket, newStatus: FacilitiesTicketStatus) => {
    setError(null)
    if (newStatus === 'unassigned') {
      if (ticket.assigned_to_user_id) {
        void patchTicket(ticket, { assigned_to_user_id: null }, 'Failed to unassign ticket')
        return
      }
      void updateTicketStatus(ticket, 'unassigned')
      return
    }
    if (newStatus === 'assigned') {
      if (!ticket.assigned_to_user_id) {
        setError('Assign a responder first. Unassigned tickets move to Assigned automatically after assignee is set.')
        return
      }
      void updateTicketStatus(ticket, 'assigned')
      return
    }
    if (newStatus === 'planned') {
      if (!ticket.assigned_to_user_id) {
        setError('Cannot move to Planned without an assignee.')
        return
      }
      setPlanFlowTicket({
        ticket,
        plannedForDate: toDateInputValue(ticket.planned_for_date) || todayDateInputValue(),
      })
      return
    }
    if (newStatus === 'done') {
      if (ticket.status !== 'planned') {
        setError('Only Planned tickets can move to Done.')
        return
      }
      setDoneFlowTicket({ ticket, resolutionType: 'Fixed', comment: '' })
      return
    }
  }, [patchTicket, updateTicketStatus])

  const submitDoneFlow = useCallback(async () => {
    if (!doneFlowTicket) return
    if (doneFlowTicket.ticket.status !== 'planned') {
      setError('Only tickets in Planned can move to Done.')
      return
    }
    const note = doneFlowTicket.comment.trim()
      ? `${doneFlowTicket.resolutionType}: ${doneFlowTicket.comment.trim()}`
      : doneFlowTicket.resolutionType
    const updated = await patchTicket(
      doneFlowTicket.ticket,
      { status: 'done', resolution_note: note },
      'Failed to close ticket'
    )
    if (updated) setDoneFlowTicket(null)
  }, [doneFlowTicket, patchTicket])

  const submitPlanFlow = useCallback(async () => {
    if (!planFlowTicket) return
    if (!planFlowTicket.plannedForDate) {
      setError('Planned date is required.')
      return
    }
    const updated = await patchTicket(
      planFlowTicket.ticket,
      {
        status: 'planned',
        planned_for_date: planFlowTicket.plannedForDate,
      },
      'Failed to plan ticket'
    )
    if (updated) setPlanFlowTicket(null)
  }, [planFlowTicket, patchTicket])

  const submitMaterialsFlow = useCallback(async () => {
    if (!materialsFlow) return
    if (
      !materialsFlow.expectedDeliveryDate ||
      !materialsFlow.orderDetails.trim() ||
      !materialsFlow.orderConfirmationFile ||
      !materialsFlow.invoiceFile
    ) {
      setError(
        'Materials ordered requires expected delivery date, order details, order confirmation image, and invoice image.'
      )
      return
    }
    setUpdatingTicketId(materialsFlow.ticket.ticket_id)
    setError(null)
    let updated: FacilitiesTicket | null = null
    try {
      const ticketUpdated = await apiClient.facilitiesTicketing.updateTicketWithMaterialFiles(
        materialsFlow.ticket.ticket_id,
        {
          workflow_action: 'materials_ordered',
          material_order_expected_delivery_date: materialsFlow.expectedDeliveryDate,
          material_order_details: materialsFlow.orderDetails.trim(),
          material_order_confirmation_file: materialsFlow.orderConfirmationFile,
          material_order_invoice_file: materialsFlow.invoiceFile,
        }
      )
      updated = ticketUpdated
      setTickets((prev) => prev.map((t) => (t.ticket_id === ticketUpdated.ticket_id ? ticketUpdated : t)))
      await reloadTicketCollaboration(ticketUpdated.ticket_id)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to log materials ordered')
    } finally {
      setUpdatingTicketId(null)
    }
    if (updated) setMaterialsFlow(null)
  }, [materialsFlow, reloadTicketCollaboration])

  const submitComplicationFlow = useCallback(async () => {
    if (!complicationFlow) return
    if (!complicationFlow.complicationType.trim()) {
      setError('Complication requires a complication type.')
      return
    }
    const updated = await patchTicket(
      complicationFlow.ticket,
      {
        workflow_action: 'complication',
        complication_type: complicationFlow.complicationType.trim(),
        complication_note: complicationFlow.complicationNote.trim() || undefined,
      },
      'Failed to log complication'
    )
    if (updated) setComplicationFlow(null)
  }, [complicationFlow, patchTicket])

  const openTickets = useMemo(() => tickets.filter((t) => t.status !== 'done'), [tickets])

  const venueHeatmap = useMemo(() => {
    const byVenue = new Map<string, { venueId: string; name: string; region?: string; open: number; tickets: FacilitiesTicket[] }>()
    openTickets.forEach((t) => {
      const name = t.venue_name ?? venueById.get(t.venue_id) ?? t.venue_id
      const region = venues.find((v) => v.venue_id === t.venue_id)?.region
      const existing = byVenue.get(t.venue_id)
      if (existing) {
        existing.open += 1
        existing.tickets.push(t)
      } else {
        byVenue.set(t.venue_id, { venueId: t.venue_id, name, region: region ?? undefined, open: 1, tickets: [t] })
      }
    })
    return Array.from(byVenue.values()).sort((a, b) => b.open - a.open)
  }, [openTickets, venueById, venues])

  const mapAreaCounts = useMemo(() => {
    if (!mapSelectedVenueId) return []
    const venueTickets = openTickets.filter((t) => t.venue_id === mapSelectedVenueId)
    const byArea = new Map<string, { area: string; count: number; tickets: FacilitiesTicket[] }>()
    venueTickets.forEach((t) => {
      const area = t.sub_category_label_snapshot || t.category_label_snapshot || 'Other'
      const existing = byArea.get(area)
      if (existing) {
        existing.count += 1
        existing.tickets.push(t)
      } else {
        byArea.set(area, { area, count: 1, tickets: [t] })
      }
    })
    return Array.from(byArea.values()).sort((a, b) => b.count - a.count)
  }, [mapSelectedVenueId, openTickets])

  const agingBucketsWithTickets = useMemo(() => {
    return AGING_BUCKETS.map((bucket) => {
      const inBucket = openTickets
        .filter((t) => {
          const d = ticketAgeDays(t)
          return d >= bucket.min && d < bucket.max
        })
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      return { ...bucket, tickets: inBucket }
    })
  }, [openTickets])

  const maxOpenForHeat = Math.max(1, ...venueHeatmap.map((v) => v.open))

  // Board keeps done tickets visible until fully approved (VM + RM/CM).
  const boardTickets = useMemo(
    () =>
      filtered.filter((t) => {
        if (t.status === 'done' && t.vm_approved_at && t.rm_approved_at) return false
        return true
      }),
    [filtered]
  )

  const handleBoardDrop = useCallback(
    (targetStatus: FacilitiesTicketStatus | null, ticketId: string) => {
      if (!targetStatus) return
      const ticket = tickets.find((t) => t.ticket_id === ticketId)
      if (!ticket || ticket.status === targetStatus) return
      setDraggedTicketId(null)
      setError(null)
      if (targetStatus === 'unassigned') {
        if (ticket.assigned_to_user_id) {
          void patchTicket(ticket, { assigned_to_user_id: null }, 'Failed to unassign ticket')
        } else {
          void updateTicketStatus(ticket, 'unassigned')
        }
        return
      }
      if (targetStatus === 'assigned' && !ticket.assigned_to_user_id) {
        setError('Assign a responder first. Unassigned tickets move to Assigned automatically after assignee is set.')
        return
      }
      if (targetStatus === 'planned') {
        if (!ticket.assigned_to_user_id) {
          setError('Cannot move to Planned without an assignee.')
          return
        }
        setPlanFlowTicket({
          ticket,
          plannedForDate: toDateInputValue(ticket.planned_for_date) || todayDateInputValue(),
        })
        return
      }
      if (targetStatus === 'done') {
        if (ticket.status !== 'planned') {
          setError('Only Planned tickets can move to Done.')
          return
        }
        setDoneFlowTicket({ ticket, resolutionType: 'Fixed', comment: '' })
        return
      }
      void updateTicketStatus(ticket, targetStatus)
    },
    [tickets, patchTicket, updateTicketStatus]
  )

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Link
          href="/departments/facilities"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          Facilities
        </Link>
      </div>

      <div>
        <div className="flex items-center gap-2 mb-2">
          <Ticket className="h-6 w-6 text-primary" />
          <h1 className="text-3xl font-bold text-foreground">
            {t('pages.facilitiesTickets.title', { defaultValue: 'Ticket Console' })}
          </h1>
        </div>
        <p className="text-muted-foreground">
          Facilities workflow console with scoped ticket access (VM/RM/CM/MD venues only).
        </p>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search ID, location, reporter, category..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant={myTicketsActive ? 'default' : 'outline'}
                size="sm"
                onClick={() => {
                  if (!currentUserId) return
                  setAssigneeFilter((prev) => (prev === currentUserId ? 'all' : currentUserId))
                }}
                disabled={!currentUserId}
              >
                My tickets
              </Button>
              {(['table', 'board', 'map', 'sla'] as const).map((v) => (
                <Button
                  key={v}
                  variant={view === v ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setView(v)}
                >
                  {v === 'table' ? 'Table' : v === 'board' ? 'Board' : v === 'map' ? 'Map' : 'Aging'}
                </Button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <Card className="h-fit lg:sticky lg:top-4">
          <CardHeader>
            <CardTitle className="text-base">Sticky filter panel</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">Click a pill or the button to change filters and sort.</p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setFiltersOpen(true)}
                className="inline-flex items-center gap-1 rounded-full border bg-muted/50 px-2.5 py-1 text-xs hover:bg-muted"
              >
                <SlidersHorizontal className="h-3 w-3" />
                Filters
              </button>
              {statusFilter !== 'all' && (
                <button type="button" onClick={() => setFiltersOpen(true)} className="rounded-full border bg-muted/50 px-2.5 py-1 text-xs hover:bg-muted">
                  Status: {STATUS_LABELS[statusFilter as FacilitiesTicketStatus]}
                </button>
              )}
              {venueFilter !== 'all' && (
                <button type="button" onClick={() => setFiltersOpen(true)} className="rounded-full border bg-muted/50 px-2.5 py-1 text-xs hover:bg-muted">
                  Venue: {venues.find((v) => v.venue_id === venueFilter)?.name ?? venueFilter}
                </button>
              )}
              {assigneeFilter !== 'all' && (
                <button type="button" onClick={() => setFiltersOpen(true)} className="rounded-full border bg-muted/50 px-2.5 py-1 text-xs hover:bg-muted">
                  {myTicketsActive
                    ? 'Assignee: My tickets'
                    : `Assignee: ${assigneeOptions.find((a) => a.id === assigneeFilter)?.label ?? assigneeFilter}`}
                </button>
              )}
              {categoryFilter && (
                <button type="button" onClick={() => setFiltersOpen(true)} className="rounded-full border bg-muted/50 px-2.5 py-1 text-xs hover:bg-muted">
                  Category: {categoryOptions.find((c) => c.key === categoryFilter)?.label ?? categoryFilter}
                </button>
              )}
              {subcategoryFilter && (
                <button type="button" onClick={() => setFiltersOpen(true)} className="rounded-full border bg-muted/50 px-2.5 py-1 text-xs hover:bg-muted">
                  Sub: {subcategoryOptions.find((s) => s.key === subcategoryFilter)?.label ?? subcategoryFilter}
                </button>
              )}
              <button type="button" onClick={() => setFiltersOpen(true)} className="rounded-full border bg-muted/50 px-2.5 py-1 text-xs hover:bg-muted">
                Approval: {APPROVAL_FILTER_LABELS[approvalFilter]}
              </button>
              <button type="button" onClick={() => setFiltersOpen(true)} className="rounded-full border bg-muted/50 px-2.5 py-1 text-xs hover:bg-muted">
                Sort: {SORT_LABELS[sortBy]}
              </button>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => setFiltersOpen(true)} className="w-full">
              Edit filters & sort
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={resetFilters} className="w-full text-muted-foreground">
              Reset all
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              {view === 'table' && 'Table view'}
              {view === 'board' && 'Board view'}
              {view === 'map' && 'Map view'}
              {view === 'sla' && 'Aging view'}
            </CardTitle>
            <CardDescription>
              {view === 'table' && 'Ticket ID, status, category, location, age, assignee, submitted date.'}
              {view === 'board' && 'Daily triage standup: unassigned → assigned → planned → done. Planned supports Materials ordered / Complication.'}
              {view === 'map' && 'Venue heatmap: which venues have the most open tickets; click venue for area breakdown.'}
              {view === 'sla' && 'Tickets by age bucket (oldest first). Don’t let stuff rot.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {error && <p className="text-sm text-destructive mb-3">{error}</p>}
            {loading ? (
              <p className="text-sm text-muted-foreground">Loading tickets...</p>
            ) : view === 'table' ? (
              filtered.length === 0 ? (
                <p className="text-sm text-muted-foreground">No tickets match your current filters.</p>
              ) : (
                <div className="space-y-2">
                  {categoryOptions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      <span className="text-xs text-muted-foreground self-center">Category:</span>
                      {categoryOptions.map((c) => (
                        <button
                          key={c.key}
                          type="button"
                          onClick={() => {
                            setCategoryFilter((prev) => (prev === c.key ? '' : c.key))
                            setSubcategoryFilter('')
                          }}
                          className={`rounded-full px-2.5 py-1 text-xs border ${
                            categoryFilter === c.key ? 'bg-primary text-primary-foreground border-primary' : 'bg-muted/50 hover:bg-muted'
                          }`}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="overflow-auto rounded-md border">
                    <table className="w-full min-w-[1100px] text-sm">
                      <thead className="bg-muted/40">
                        <tr className="text-left">
                          <th className="px-2 py-2 border-b">Ticket ID</th>
                          <th className="px-2 py-2 border-b">Status</th>
                          <th className="px-2 py-2 border-b">Urgency</th>
                          <th className="px-2 py-2 border-b">Category / Subcategory</th>
                          <th className="px-2 py-2 border-b">Venue</th>
                          <th className="px-2 py-2 border-b">Age</th>
                          <th className="px-2 py-2 border-b">Assignee</th>
                          <th className="px-2 py-2 border-b">Planned date</th>
                          <th className="px-2 py-2 border-b">Flags</th>
                          <th className="px-2 py-2 border-b">Submitted date</th>
                          <th className="px-2 py-2 border-b">Submitted by</th>
                          <th className="px-2 py-2 border-b">Last update</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.map((t) => (
                          <tr
                            key={t.ticket_id}
                            className="hover:bg-muted/40 cursor-pointer"
                            onClick={() => setSelectedTicket(t)}
                          >
                            <td className="px-2 py-2 border-b font-mono text-xs">{t.ticket_id}</td>
                            <td className="px-2 py-2 border-b">
                              <Badge variant={STATUS_VARIANTS[t.status]}>{STATUS_LABELS[t.status]}</Badge>
                            </td>
                            <td className="px-2 py-2 border-b">
                              <Badge variant="outline">{t.urgency}</Badge>
                            </td>
                            <td className="px-2 py-2 border-b">
                              {t.category_label_snapshot} / {t.sub_category_label_snapshot}
                            </td>
                            <td className="px-2 py-2 border-b">{t.venue_name ?? venueById.get(t.venue_id) ?? t.venue_id}</td>
                            <td className="px-2 py-2 border-b font-mono text-xs">{formatAge(ticketAgeDays(t))}</td>
                            <td className="px-2 py-2 border-b text-muted-foreground">
                              {t.assigned_to_display_name || t.assigned_to_email || '—'}
                            </td>
                            <td className="px-2 py-2 border-b font-mono text-xs">
                              {toDateInputValue(t.planned_for_date)}
                            </td>
                            <td className="px-2 py-2 border-b">
                              <div className="flex flex-wrap gap-1">
                                {t.has_materials_ordered && (
                                  <Badge variant="outline" className="text-[10px]">
                                    <Package className="mr-1 h-3 w-3" />
                                    Ordered
                                  </Badge>
                                )}
                                {t.has_complication && (
                                  <Badge variant="outline" className="text-[10px]">
                                    <TriangleAlert className="mr-1 h-3 w-3" />
                                    Complication
                                  </Badge>
                                )}
                              </div>
                            </td>
                            <td className="px-2 py-2 border-b">{new Date(t.created_at).toLocaleString()}</td>
                            <td className="px-2 py-2 border-b">
                              {t.requested_by_display_name || t.requested_by_email || (
                                <span className="font-mono text-xs">{t.requested_by_user_id}</span>
                              )}
                            </td>
                            <td className="px-2 py-2 border-b">{new Date(t.updated_at).toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )
            ) : view === 'board' ? (
              <div className="flex flex-col min-h-[420px] w-full overflow-x-auto">
                <div className="flex gap-4 flex-1 min-h-0 w-full min-w-[900px]">
                  {BOARD_COLUMNS.map((col) => {
                    const columnTickets = boardTickets.filter((t) => col.status === null ? false : t.status === col.status)
                    return (
                      <div
                        key={col.id}
                        className="flex flex-1 min-w-0 min-h-[380px] flex-col rounded-lg border bg-muted/20 p-2"
                        onDragOver={(e) => {
                          e.preventDefault()
                          e.currentTarget.classList.add('ring-2', 'ring-primary/50')
                        }}
                        onDragLeave={(e) => {
                          e.currentTarget.classList.remove('ring-2', 'ring-primary/50')
                        }}
                        onDrop={(e) => {
                          e.preventDefault()
                          e.currentTarget.classList.remove('ring-2', 'ring-primary/50')
                          const ticketId = e.dataTransfer.getData('text/plain')
                          if (ticketId) handleBoardDrop(col.status, ticketId)
                        }}
                      >
                        <div className="mb-2 flex shrink-0 items-center justify-between">
                          <span className="font-medium text-sm">{col.label}</span>
                          <span className="text-xs text-muted-foreground">{columnTickets.length}</span>
                        </div>
                        <div className="space-y-2 min-h-[60px] flex-1 overflow-y-auto">
                          {columnTickets.map((t) => {
                            const accent = cardAccentForCategory(t.category_key, t.sub_category_key)
                            const urgencyStyle = URGENCY_STYLES[t.urgency] ?? URGENCY_STYLES.medium
                            return (
                            <div
                              key={t.ticket_id}
                              draggable
                              onDragStart={(e) => {
                                setDraggedTicketId(t.ticket_id)
                                e.dataTransfer.setData('text/plain', t.ticket_id)
                                e.dataTransfer.effectAllowed = 'move'
                              }}
                              onDragEnd={() => setDraggedTicketId(null)}
                              className={`cursor-grab rounded-lg border-l-4 border border-border p-3 text-sm shadow-sm overflow-hidden active:cursor-grabbing hover:shadow-md hover:border-primary/30 transition-shadow ${accent} ${
                                draggedTicketId === t.ticket_id ? 'opacity-50' : ''
                              }`}
                              onClick={(e) => {
                                e.stopPropagation()
                                setSelectedTicket(t)
                              }}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="font-medium text-foreground truncate min-w-0 flex-1" title={t.requirement_question_snapshot || t.description}>
                                  {t.requirement_question_snapshot || t.description?.trim().slice(0, 80) || t.ticket_id.slice(0, 8)}
                                </p>
                                <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded border shrink-0 ${urgencyStyle.className}`} title="Urgency">
                                  {urgencyStyle.label}
                                </span>
                              </div>
                              <p className="text-xs text-muted-foreground mt-1 truncate block">
                                {t.venue_name ?? venueById.get(t.venue_id)} · {t.sub_category_label_snapshot}
                              </p>
                              <div className="mt-2 flex items-center justify-between gap-2 flex-wrap">
                                <span className="text-xs font-mono text-muted-foreground shrink-0">{formatAge(ticketAgeDays(t))}</span>
                                <Badge variant="secondary" className="text-[10px] px-1.5 py-0 truncate max-w-[120px] font-normal">
                                  {t.category_label_snapshot}
                                </Badge>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                {t.planned_for_date && (
                                  <Badge variant="outline" className="text-[10px]">
                                    <CalendarDays className="mr-1 h-3 w-3" />
                                    {toDateInputValue(t.planned_for_date)}
                                  </Badge>
                                )}
                                {t.has_materials_ordered && (
                                  <Badge variant="outline" className="text-[10px]">
                                    <Package className="mr-1 h-3 w-3" />
                                    Ordered
                                  </Badge>
                                )}
                                {t.has_complication && (
                                  <Badge variant="outline" className="text-[10px]">
                                    <TriangleAlert className="mr-1 h-3 w-3" />
                                    Complication
                                  </Badge>
                                )}
                              </div>
                              <p className="text-xs text-muted-foreground truncate block mt-1.5 pt-1.5 border-t border-border/50">
                                {t.assigned_to_display_name || t.assigned_to_email || 'Unassigned'}
                              </p>
                            </div>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : view === 'map' ? (
              <div className="grid gap-4 md:grid-cols-[240px_1fr]">
                <div className="space-y-1 rounded-md border p-2">
                  <p className="text-xs font-medium text-muted-foreground mb-2">Venues (open count)</p>
                  {venueHeatmap.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No open tickets</p>
                  ) : (
                    venueHeatmap.map((v) => {
                      const intensity = (v.open / maxOpenForHeat) * 100
                      const isSelected = mapSelectedVenueId === v.venueId
                      return (
                        <button
                          key={v.venueId}
                          type="button"
                          onClick={() => {
                            setMapSelectedVenueId((prev) => (prev === v.venueId ? null : v.venueId))
                            setMapSelectedArea(null)
                          }}
                          className={`w-full rounded px-2 py-1.5 text-left text-sm transition ${
                            isSelected ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'
                          }`}
                          style={
                            !isSelected
                              ? {
                                  backgroundColor: `hsl(var(--primary) / ${0.08 + (intensity / 100) * 0.3})`,
                                }
                              : undefined
                          }
                        >
                          <span className="font-medium">{v.name}</span>
                          {v.region && <span className="text-xs opacity-80"> · {v.region}</span>}
                          <span className="ml-1 font-mono text-xs">{v.open} open</span>
                        </button>
                      )
                    })
                  )}
                </div>
                <div className="space-y-3">
                  {mapSelectedVenueId ? (
                    <>
                      <p className="text-sm font-medium">Areas (selected venue)</p>
                      {mapAreaCounts.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No areas</p>
                      ) : (
                        <ul className="space-y-1">
                          {mapAreaCounts.map((a) => (
                            <li key={a.area}>
                              <button
                                type="button"
                                onClick={() => setMapSelectedArea((prev) => (prev === a.area ? null : a.area))}
                                className={`w-full rounded px-2 py-1.5 text-left text-sm ${mapSelectedArea === a.area ? 'bg-muted font-medium' : 'hover:bg-muted/70'}`}
                              >
                                {a.area} — {a.count} open
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {mapSelectedArea && (
                        <div className="rounded-md border p-2">
                          <p className="text-xs font-medium text-muted-foreground mb-2">Tickets in this area</p>
                          <ul className="space-y-1">
                            {mapAreaCounts
                              .find((a) => a.area === mapSelectedArea)
                              ?.tickets.map((t) => (
                                <li key={t.ticket_id}>
                                  <button
                                    type="button"
                                    className="w-full rounded px-2 py-1 text-left text-sm hover:bg-muted"
                                    onClick={() => setSelectedTicket(t)}
                                  >
                                    {t.sub_category_label_snapshot} — {formatAge(ticketAgeDays(t))} —{' '}
                                    {t.assigned_to_display_name || 'Unassigned'}
                                  </button>
                                </li>
                              ))}
                          </ul>
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">Select a venue to see area breakdown.</p>
                  )}
                </div>
              </div>
            ) : view === 'sla' ? (
              <div className="space-y-4">
                {agingBucketsWithTickets.map((bucket) => (
                  <div key={bucket.id} className="rounded-md border p-3">
                    <h3 className="text-sm font-medium mb-2">
                      {bucket.label} ({bucket.tickets.length})
                    </h3>
                    {bucket.tickets.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No tickets</p>
                    ) : (
                      <ul className="space-y-1">
                        {bucket.tickets.map((t) => (
                          <li key={t.ticket_id}>
                            <button
                              type="button"
                              className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-sm hover:bg-muted"
                              onClick={() => setSelectedTicket(t)}
                            >
                              <span className="truncate">
                                {t.venue_name ?? venueById.get(t.venue_id)} · {t.sub_category_label_snapshot} —{' '}
                                {t.requirement_question_snapshot?.slice(0, 40) || t.ticket_id.slice(0, 8)}
                              </span>
                              <span className="shrink-0 font-mono text-xs text-muted-foreground ml-2">
                                {formatAge(ticketAgeDays(t))}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Dialog open={filtersOpen} onOpenChange={setFiltersOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Filters &amp; sort</DialogTitle>
            <DialogDescription>
              Set status, venue, assignee, category, and sort. Server filter (status, venue) will refetch; the rest are applied in the table.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="space-y-2">
              <label className="text-sm font-medium">Status</label>
              <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as StatusFilter)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  {(['unassigned', 'assigned', 'planned', 'done'] as const).map((s) => (
                    <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Venue</label>
              <Select value={venueFilter} onValueChange={(v) => setVenueFilter(v as 'all' | string)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All scoped venues</SelectItem>
                  {venues.map((v) => (
                    <SelectItem key={v.venue_id} value={v.venue_id}>{v.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Assignee</label>
              <Select value={assigneeFilter} onValueChange={(v) => setAssigneeFilter(v as 'all' | string)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All assignees</SelectItem>
                  {assigneeOptions.map((a) => (
                    <SelectItem key={a.id} value={a.id}>{a.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Category</label>
              <Select value={categoryFilter || 'all'} onValueChange={(v) => { setCategoryFilter(v === 'all' ? '' : v); setSubcategoryFilter('') }}>
                <SelectTrigger>
                  <SelectValue placeholder="All categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All categories</SelectItem>
                  {categoryOptions.map((c) => (
                    <SelectItem key={c.key} value={c.key}>{c.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {categoryFilter && subcategoryOptions.length > 0 && (
              <div className="space-y-2">
                <label className="text-sm font-medium">Subcategory</label>
                <Select value={subcategoryFilter || 'all'} onValueChange={(v) => setSubcategoryFilter(v === 'all' ? '' : v)}>
                  <SelectTrigger>
                    <SelectValue placeholder="All subcategories" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All subcategories</SelectItem>
                    {subcategoryOptions.map((s) => (
                      <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-2">
              <label className="text-sm font-medium">Approval state</label>
              <Select value={approvalFilter} onValueChange={(v) => setApprovalFilter(v as ApprovalFilter)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="include">{APPROVAL_FILTER_LABELS.include}</SelectItem>
                  <SelectItem value="exclude_fully_approved">{APPROVAL_FILTER_LABELS.exclude_fully_approved}</SelectItem>
                  <SelectItem value="only_fully_approved">{APPROVAL_FILTER_LABELS.only_fully_approved}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Sort by</label>
              <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortOption)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(SORT_LABELS) as SortOption[]).map((s) => (
                    <SelectItem key={s} value={s}>{SORT_LABELS[s]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setFiltersOpen(false)}>Cancel</Button>
            <Button type="button" onClick={() => setFiltersOpen(false)}>Apply</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!selectedTicket} onOpenChange={(open) => !open && setSelectedTicket(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto scrollbar-dark">
          <DialogHeader>
            <DialogTitle>Ticket details</DialogTitle>
            <DialogDescription>
              Status, assignee, priority. Plan work date, close, or log Materials ordered / Complication for replanning.
            </DialogDescription>
          </DialogHeader>
          {selectedTicket && (
            <div className="space-y-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs font-medium text-muted-foreground">Status</label>
                <Select
                  value={selectedTicket.status}
                  onValueChange={(v) => handleStatusChange(selectedTicket, v as FacilitiesTicketStatus)}
                  disabled={!!updatingTicketId}
                >
                  <SelectTrigger className="w-[180px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(['unassigned', 'assigned', 'planned', 'done'] as const).map((s) => (
                      <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Badge variant="outline">{selectedTicket.urgency}</Badge>
                {updatingTicketId === selectedTicket.ticket_id && (
                  <span className="text-xs text-muted-foreground">Updating…</span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {selectedTicket.status === 'assigned' && (
                  <Button
                    size="sm"
                    onClick={() =>
                      setPlanFlowTicket({
                        ticket: selectedTicket,
                        plannedForDate: toDateInputValue(selectedTicket.planned_for_date) || todayDateInputValue(),
                      })
                    }
                    disabled={
                      !!updatingTicketId ||
                      !currentUserId ||
                      selectedTicket.assigned_to_user_id !== currentUserId
                    }
                  >
                    Move to planned
                  </Button>
                )}
                {selectedTicket.status === 'planned' && (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setDoneFlowTicket({ ticket: selectedTicket, resolutionType: 'Fixed', comment: '' })}
                      disabled={
                        !!updatingTicketId ||
                        !currentUserId ||
                        selectedTicket.assigned_to_user_id !== currentUserId
                      }
                    >
                      Move to done
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setMaterialsFlow({
                          ticket: selectedTicket,
                          expectedDeliveryDate: toDateInputValue(selectedTicket.latest_material_delivery_date) || '',
                          orderDetails: '',
                          orderConfirmationFile: null,
                          invoiceFile: null,
                        })
                      }
                      disabled={
                        !!updatingTicketId ||
                        !currentUserId ||
                        selectedTicket.assigned_to_user_id !== currentUserId
                      }
                    >
                      Materials ordered
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setComplicationFlow({
                          ticket: selectedTicket,
                          complicationType: '',
                          complicationNote: '',
                        })
                      }
                      disabled={
                        !!updatingTicketId ||
                        !currentUserId ||
                        selectedTicket.assigned_to_user_id !== currentUserId
                      }
                    >
                      Complication
                    </Button>
                  </>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setInfoRequestOpen(true)}
                  disabled={!!updatingTicketId}
                >
                  Request more information
                </Button>
              </div>
              {selectedTicket.status === 'done' && (
                <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">Review (two-step approval)</p>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span>VM: {selectedTicket.vm_approved_at ? `✓ ${selectedTicket.vm_review_outcome ?? 'approved'}` : 'Waiting'}</span>
                    <span>RM/CM: {selectedTicket.rm_approved_at ? '✓ Approved' : 'Waiting'}</span>
                  </div>
                  {((venueRoles.includes('VM') && !selectedTicket.vm_approved_at) || ((venueRoles.includes('RM') || venueRoles.includes('CM')) && !selectedTicket.rm_approved_at)) ? (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {venueRoles.includes('VM') && !selectedTicket.vm_approved_at && (
                        <>
                          <Select value={vmReviewOutcome} onValueChange={(v) => setVmReviewOutcome(v as 'happy' | 'unhappy')}>
                            <SelectTrigger className="w-[120px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="happy">Happy</SelectItem>
                              <SelectItem value="unhappy">Unhappy</SelectItem>
                            </SelectContent>
                          </Select>
                          <Input
                            placeholder="Optional note"
                            className="w-[180px]"
                            value={vmReviewNote}
                            onChange={(e) => setVmReviewNote(e.target.value)}
                          />
                          <Button
                            size="sm"
                            onClick={() => void approveTicketAs(selectedTicket, 'vm', vmReviewOutcome, vmReviewNote.trim() || null)}
                            disabled={!!updatingTicketId}
                          >
                            Approve as VM
                          </Button>
                        </>
                      )}
                      {(venueRoles.includes('RM') || venueRoles.includes('CM')) && !selectedTicket.rm_approved_at && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void approveTicketAs(selectedTicket, 'rm')}
                          disabled={!!updatingTicketId}
                        >
                          Approve as RM/CM
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => setRejectFlow({
                          ticket: selectedTicket,
                          role: (venueRoles.includes('VM') && !selectedTicket.vm_approved_at) ? 'vm' : 'rm',
                          comment: '',
                        })}
                        disabled={!!updatingTicketId}
                      >
                        Reject
                      </Button>
                    </div>
                  ) : null}
                </div>
              )}
              <hr className="border-muted" />
              <p className="font-mono text-xs">Ticket ID: {selectedTicket.ticket_id}</p>
              <div className="space-y-2">
                <label className="text-sm font-medium">Assignee</label>
                <Select
                  value={selectedTicket.assigned_to_user_id ?? '__unassigned__'}
                  onValueChange={(v) => void updateTicketAssignee(selectedTicket, v === '__unassigned__' ? null : v)}
                  disabled={!!updatingTicketId}
                >
                  <SelectTrigger className="w-[280px]">
                    <SelectValue placeholder="Unassigned" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__unassigned__">Unassigned</SelectItem>
                    {selectedTicket.assigned_to_user_id &&
                      !assigneeOptions.some((a) => a.id === selectedTicket.assigned_to_user_id) && (
                        <SelectItem value={selectedTicket.assigned_to_user_id}>
                          {selectedTicket.assigned_to_display_name ||
                            selectedTicket.assigned_to_email ||
                            selectedTicket.assigned_to_user_id}
                        </SelectItem>
                      )}
                    {assigneeOptions.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <p>
                <span className="font-medium">Venue · Area:</span>{' '}
                {selectedTicket.venue_name ?? venueById.get(selectedTicket.venue_id) ?? selectedTicket.venue_id}
                {' · '}
                {selectedTicket.sub_category_label_snapshot}
              </p>
              <p>
                <span className="font-medium">Category / Subcategory:</span>{' '}
                {selectedTicket.category_label_snapshot} / {selectedTicket.sub_category_label_snapshot}
              </p>
              {(selectedTicket.selected_answers?.length ?? 0) > 0 ? (
                <div className="space-y-1">
                  <p className="font-medium">Requirements / selected answers:</p>
                  <div className="space-y-1">
                    {selectedTicket.selected_answers
                      ?.slice()
                      .sort((a, b) => a.sort_order - b.sort_order)
                      .map((selected) => (
                        <p key={selected.ticket_requirement_answer_id} className="text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">
                            {selected.requirement_question_snapshot}:
                          </span>{' '}
                          {selected.answer_label_snapshot}
                        </p>
                      ))}
                  </div>
                </div>
              ) : (
                <>
                  <p>
                    <span className="font-medium">Requirement:</span>{' '}
                    {selectedTicket.requirement_question_snapshot}
                  </p>
                  <p>
                    <span className="font-medium">Selected answer:</span>{' '}
                    {selectedTicket.answer_label_snapshot}
                  </p>
                </>
              )}
              <p>
                <span className="font-medium">Age:</span> {formatAge(ticketAgeDays(selectedTicket))}
              </p>
              <p>
                <span className="font-medium">Planned date:</span>{' '}
                {toDateInputValue(selectedTicket.planned_for_date) || '—'}
              </p>
              <div className="flex flex-wrap gap-1">
                {selectedTicket.has_materials_ordered && (
                  <Badge variant="outline" className="text-[10px]">
                    <Package className="mr-1 h-3 w-3" />
                    Materials ordered
                  </Badge>
                )}
                {selectedTicket.has_complication && (
                  <Badge variant="outline" className="text-[10px]">
                    <TriangleAlert className="mr-1 h-3 w-3" />
                    Complication
                  </Badge>
                )}
                {selectedTicket.latest_material_delivery_date && (
                  <Badge variant="outline" className="text-[10px]">
                    <CalendarDays className="mr-1 h-3 w-3" />
                    ETA {toDateInputValue(selectedTicket.latest_material_delivery_date)}
                  </Badge>
                )}
              </div>
              {selectedTicket.complication_types && selectedTicket.complication_types.length > 0 && (
                <p>
                  <span className="font-medium">Complication types:</span> {selectedTicket.complication_types.join(', ')}
                </p>
              )}
              {selectedTicket.has_materials_ordered && materialOrders.length > 0 && (
                <div className="space-y-3 rounded-md border p-3 bg-muted/10">
                  <h3 className="text-sm font-semibold flex items-center gap-1">
                    <Package className="h-4 w-4" />
                    Material orders
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Order confirmation, estimated delivery, and invoice for each logged order.
                  </p>
                  {materialOrders.map((mo) => (
                    <div key={mo.material_order_id} className="rounded border p-3 space-y-2 bg-background">
                      <p className="text-xs text-muted-foreground">
                        Expected delivery: {toDateInputValue(mo.expected_delivery_date)} · Logged{' '}
                        {new Date(mo.created_at).toLocaleString()}
                        {mo.created_by_display_name ? ` by ${mo.created_by_display_name}` : ''}
                      </p>
                      <p className="text-sm whitespace-pre-wrap">{mo.order_details}</p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                          <p className="text-xs font-medium text-muted-foreground">Order confirmation</p>
                          <a
                            href={mo.order_confirmation_image_data_url}
                            target="_blank"
                            rel="noreferrer"
                            className="block rounded border overflow-hidden max-w-[240px]"
                          >
                            <img
                              src={mo.order_confirmation_image_data_url}
                              alt="Order confirmation"
                              className="max-h-32 w-auto object-contain"
                            />
                          </a>
                        </div>
                        <div className="space-y-1">
                          <p className="text-xs font-medium text-muted-foreground">Invoice</p>
                          <a
                            href={mo.invoice_image_data_url}
                            target="_blank"
                            rel="noreferrer"
                            className="block rounded border overflow-hidden max-w-[240px]"
                          >
                            <img
                              src={mo.invoice_image_data_url}
                              alt="Invoice"
                              className="max-h-32 w-auto object-contain"
                            />
                          </a>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <p>
                <span className="font-medium">Submitted date:</span>{' '}
                {new Date(selectedTicket.created_at).toLocaleString()}
              </p>
              <p>
                <span className="font-medium">Submitted by:</span>{' '}
                {selectedTicket.requested_by_display_name || selectedTicket.requested_by_email || (
                  <span className="font-mono text-xs">{selectedTicket.requested_by_user_id}</span>
                )}
              </p>
              <p>
                <span className="font-medium">Description:</span> {selectedTicket.description}
              </p>
              {(selectedTicket.issue_attachments?.length ?? 0) > 0 && (
                <div className="space-y-2 rounded-md border p-3 bg-muted/10">
                  <p className="text-xs font-medium text-muted-foreground">Issue attachments</p>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {selectedTicket.issue_attachments?.map((attachment) => {
                      const attachmentUrl = apiClient.facilitiesTicketing.getIssueAttachmentContentUrl(
                        selectedTicket.ticket_id,
                        attachment.attachment_id
                      )
                      const isImage = attachment.content_type?.startsWith('image/')
                      return (
                        <div key={attachment.attachment_id} className="space-y-2 rounded border p-2 bg-background/60 h-full">
                          {isImage && (
                            <div className="block rounded border overflow-hidden bg-muted/30">
                              <img
                                src={attachmentUrl}
                                alt={attachment.original_file_name}
                                className="h-40 w-full object-contain"
                              />
                            </div>
                          )}
                          <p className="text-xs break-words">
                            {attachment.original_file_name} ({formatFileSize(attachment.file_size_bytes)})
                          </p>
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              onClick={() => openAttachmentPreview(attachmentUrl, attachment.original_file_name, attachment.content_type)}
                            >
                              Open
                            </Button>
                            <a
                              href={attachmentUrl}
                              download={attachment.original_file_name}
                              className="inline-flex items-center rounded-md border px-2.5 py-1 text-xs hover:bg-muted"
                            >
                              Download
                            </a>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
              <hr className="border-muted" />
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold">Information requests</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Attachments submitted with requests or answers are listed below with preview, open, and download actions.
                    </p>
                  </div>
                  {!infoRequestOpen && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setInfoRequestOpen(true)}
                    >
                      Request more information
                    </Button>
                  )}
                </div>
                {infoRequestOpen && (
                  <div className="rounded-md border p-3 space-y-3 bg-muted/20">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground">Question</label>
                      <Textarea
                        value={infoRequestQuestion}
                        onChange={(e) => setInfoRequestQuestion(e.target.value)}
                        className="min-h-[72px]"
                        placeholder="What extra information do you need to continue this ticket?"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground">Target user</label>
                      <Select
                        value={infoRequestTargetUserId ?? '__default__'}
                        onValueChange={(v) => setInfoRequestTargetUserId(v === '__default__' ? null : v)}
                      >
                        <SelectTrigger className="w-[260px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__default__">Requester (default)</SelectItem>
                          <SelectItem value={selectedTicket.requested_by_user_id}>
                            {selectedTicket.requested_by_display_name || selectedTicket.requested_by_email || 'Requester'}
                          </SelectItem>
                          {selectedTicket.assigned_to_user_id &&
                            selectedTicket.assigned_to_user_id !== selectedTicket.requested_by_user_id && (
                            <SelectItem value={selectedTicket.assigned_to_user_id}>
                              {selectedTicket.assigned_to_display_name || selectedTicket.assigned_to_email || 'Assigned responder'}
                            </SelectItem>
                          )}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground">
                        Attachment (image or document, optional)
                      </label>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Input
                          id="info-request-attachment-new"
                          type="file"
                          accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
                          className="sr-only h-0 w-0 overflow-hidden opacity-0"
                          onChange={(e) => setInfoRequestAttachmentFile(e.target.files?.[0] ?? null)}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => document.getElementById('info-request-attachment-new')?.click()}
                        >
                          <Upload className="mr-2 h-4 w-4" />
                          Upload file
                        </Button>
                        {infoRequestAttachmentFile && (
                          <span className="text-sm text-muted-foreground">{infoRequestAttachmentFile.name}</span>
                        )}
                      </div>
                      {infoRequestUploadProgress && (
                        <div className="space-y-1">
                          <div className="h-1.5 w-full rounded bg-muted">
                            <div
                              className={`h-1.5 rounded transition-all ${
                                infoRequestUploadProgress.status === 'error'
                                  ? 'bg-destructive'
                                  : infoRequestUploadProgress.status === 'done'
                                    ? 'bg-emerald-500'
                                    : 'bg-primary'
                              }`}
                              style={{ width: `${Math.max(2, infoRequestUploadProgress.progress)}%` }}
                            />
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            {infoRequestUploadProgress.status === 'uploading' &&
                              `Uploading... ${infoRequestUploadProgress.progress}%`}
                            {infoRequestUploadProgress.status === 'done' && 'Uploaded'}
                            {infoRequestUploadProgress.status === 'error' &&
                              `Upload failed: ${infoRequestUploadProgress.error ?? 'Retry send request.'}`}
                          </p>
                        </div>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={submitInfoRequest}
                        disabled={!!updatingTicketId || !infoRequestQuestion.trim()}
                      >
                        Send request
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setInfoRequestOpen(false)
                          setInfoRequestQuestion('')
                          setInfoRequestAttachmentFile(null)
                          setInfoRequestUploadProgress(null)
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
                {infoRequests.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No information requests on this ticket yet.</p>
                ) : (
                  <div className="space-y-2">
                    {infoRequests.map((req) => {
                      const attachments = req.attachments ?? []
                      const requestAttachments = attachments.filter((a) => a.attachment_scope === 'request')
                      const answerAttachments = attachments.filter((a) => a.attachment_scope === 'answer')
                      return (
                        <div key={req.info_request_id} className="rounded-md border p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <Badge variant={req.status === 'closed' ? 'default' : 'outline'}>{req.status}</Badge>
                            <span className="text-[11px] text-muted-foreground">
                              {new Date(req.requested_at).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-sm">{req.question}</p>
                          <p className="text-xs text-muted-foreground">
                            Requested by {req.requested_by_display_name || req.requested_by_email || req.requested_by_user_id}
                            {req.target_user_id
                              ? ` -> ${req.target_user_display_name || req.target_user_email || req.target_user_id}`
                              : ''}
                          </p>
                          {requestAttachments.length > 0 && (
                            <div className="rounded border bg-muted/20 p-2 space-y-2">
                              <p className="text-xs font-medium text-muted-foreground">Request attachments</p>
                              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                                {requestAttachments.map((attachment) => {
                                  const attachmentUrl =
                                    apiClient.facilitiesTicketing.getInfoRequestAttachmentContentUrl(
                                      req.ticket_id,
                                      attachment.attachment_id
                                    )
                                  const isImage = attachment.content_type?.startsWith('image/')
                                  return (
                                    <div key={attachment.attachment_id} className="space-y-2 rounded border p-2 bg-background/60 h-full">
                                      {isImage && (
                                        <div className="block rounded border overflow-hidden bg-muted/30">
                                          <img
                                            src={attachmentUrl}
                                            alt={attachment.original_file_name}
                                            className="h-40 w-full object-contain"
                                          />
                                        </div>
                                      )}
                                      <p className="text-xs break-words">
                                        {attachment.original_file_name} ({formatFileSize(attachment.file_size_bytes)})
                                      </p>
                                      <div className="flex items-center gap-2">
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          className="h-7 px-2 text-xs"
                                          onClick={() => openAttachmentPreview(attachmentUrl, attachment.original_file_name, attachment.content_type)}
                                        >
                                          Open
                                        </Button>
                                        <a
                                          href={attachmentUrl}
                                          download={attachment.original_file_name}
                                          className="inline-flex items-center rounded-md border px-2.5 py-1 text-xs hover:bg-muted"
                                        >
                                          Download
                                        </a>
                                      </div>
                                    </div>
                                  )
                                })}
                              </div>
                            </div>
                          )}
                          {req.answer_text && (
                            <div className="rounded border bg-muted/30 p-2">
                              <p className="text-xs font-medium text-muted-foreground mb-1">Answer</p>
                              <p className="text-sm whitespace-pre-wrap">{req.answer_text}</p>
                            </div>
                          )}
                          {answerAttachments.length > 0 && (
                            <div className="rounded border bg-muted/20 p-2 space-y-2">
                              <p className="text-xs font-medium text-muted-foreground">Answer attachments</p>
                              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                                {answerAttachments.map((attachment) => {
                                  const attachmentUrl =
                                    apiClient.facilitiesTicketing.getInfoRequestAttachmentContentUrl(
                                      req.ticket_id,
                                      attachment.attachment_id
                                    )
                                  const isImage = attachment.content_type?.startsWith('image/')
                                  return (
                                    <div key={attachment.attachment_id} className="space-y-2 rounded border p-2 bg-background/60 h-full">
                                      {isImage && (
                                        <div className="block rounded border overflow-hidden bg-muted/30">
                                          <img
                                            src={attachmentUrl}
                                            alt={attachment.original_file_name}
                                            className="h-40 w-full object-contain"
                                          />
                                        </div>
                                      )}
                                      <p className="text-xs break-words">
                                        {attachment.original_file_name} ({formatFileSize(attachment.file_size_bytes)})
                                      </p>
                                      <div className="flex items-center gap-2">
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          className="h-7 px-2 text-xs"
                                          onClick={() => openAttachmentPreview(attachmentUrl, attachment.original_file_name, attachment.content_type)}
                                        >
                                          Open
                                        </Button>
                                        <a
                                          href={attachmentUrl}
                                          download={attachment.original_file_name}
                                          className="inline-flex items-center rounded-md border px-2.5 py-1 text-xs hover:bg-muted"
                                        >
                                          Download
                                        </a>
                                      </div>
                                    </div>
                                  )
                                })}
                              </div>
                            </div>
                          )}
                          {req.status !== 'closed' && (
                            <div className="space-y-2">
                              <Input
                                placeholder="Answer and close this request..."
                                value={infoRequestAnswers[req.info_request_id] ?? ''}
                                onChange={(e) =>
                                  setInfoRequestAnswers((prev) => ({
                                    ...prev,
                                    [req.info_request_id]: e.target.value,
                                  }))
                                }
                              />
                              <div className="space-y-1">
                                <label className="text-xs font-medium text-muted-foreground">
                                  Attachment (image or document, optional)
                                </label>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <Input
                                    id={`info-request-answer-file-${req.info_request_id}`}
                                    type="file"
                                    accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
                                    className="sr-only h-0 w-0 overflow-hidden opacity-0"
                                    onChange={(e) =>
                                      setInfoRequestAnswerFiles((prev) => ({
                                        ...prev,
                                        [req.info_request_id]: e.target.files?.[0] ?? null,
                                      }))
                                    }
                                  />
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() =>
                                      document.getElementById(`info-request-answer-file-${req.info_request_id}`)?.click()
                                    }
                                  >
                                    <Upload className="mr-2 h-4 w-4" />
                                    Upload file
                                  </Button>
                                  {infoRequestAnswerFiles[req.info_request_id] && (
                                    <span className="text-sm text-muted-foreground">
                                      {infoRequestAnswerFiles[req.info_request_id]?.name}
                                    </span>
                                  )}
                                </div>
                                {infoRequestAnswerUploadProgress[req.info_request_id] && (
                                  <div className="space-y-1">
                                    <div className="h-1.5 w-full rounded bg-muted">
                                      <div
                                        className={`h-1.5 rounded transition-all ${
                                          infoRequestAnswerUploadProgress[req.info_request_id]?.status === 'error'
                                            ? 'bg-destructive'
                                            : infoRequestAnswerUploadProgress[req.info_request_id]?.status === 'done'
                                              ? 'bg-emerald-500'
                                              : 'bg-primary'
                                        }`}
                                        style={{ width: `${Math.max(2, infoRequestAnswerUploadProgress[req.info_request_id]?.progress ?? 0)}%` }}
                                      />
                                    </div>
                                    <p className="text-[11px] text-muted-foreground">
                                      {infoRequestAnswerUploadProgress[req.info_request_id]?.status === 'uploading' &&
                                        `Uploading... ${infoRequestAnswerUploadProgress[req.info_request_id]?.progress ?? 0}%`}
                                      {infoRequestAnswerUploadProgress[req.info_request_id]?.status === 'done' && 'Uploaded'}
                                      {infoRequestAnswerUploadProgress[req.info_request_id]?.status === 'error' &&
                                        `Upload failed: ${infoRequestAnswerUploadProgress[req.info_request_id]?.error ?? 'Retry answer.'}`}
                                    </p>
                                  </div>
                                )}
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={!!updatingTicketId || !(infoRequestAnswers[req.info_request_id] ?? '').trim()}
                                onClick={() => void submitInfoRequestAnswer(req.info_request_id)}
                              >
                                Answer and close
                              </Button>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
              <hr className="border-muted" />
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold flex items-center gap-1.5">
                    <MessageSquare className="h-4 w-4" />
                    Communication thread
                  </h3>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setThreadDrawerOpen(true)}
                  >
                    Open thread drawer
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Thread is color-coded by department and opens in a right-side drawer.
                </p>
                {ticketMessages.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No thread messages yet.</p>
                ) : (
                  <div className="rounded-md border p-3 space-y-1">
                    <p className="text-xs text-muted-foreground">
                      {ticketMessages.length} message{ticketMessages.length === 1 ? '' : 's'} in thread
                    </p>
                    <p className="text-sm whitespace-pre-wrap">
                      {ticketMessages[ticketMessages.length - 1]?.body}
                    </p>
                  </div>
                )}
              </div>
              <hr className="border-muted" />
              <div className="space-y-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full justify-between"
                  onClick={() => setTimelineOpen((prev) => !prev)}
                >
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                    <Clock3 className="h-4 w-4" />
                    Ticket timeline
                  </span>
                  <ChevronRight className={`h-4 w-4 transition-transform ${timelineOpen ? 'rotate-90' : ''}`} />
                </Button>
                {timelineOpen && (
                  loadingTimeline ? (
                    <p className="text-xs text-muted-foreground">Loading timeline...</p>
                  ) : timelineError ? (
                    <p className="text-xs text-destructive">{timelineError}</p>
                  ) : timelineItems.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No timeline entries yet.</p>
                  ) : (
                    <ul className="space-y-2">
                      {timelineItems.map((item, idx) => (
                        <li key={`${item.reference_id ?? 'item'}-${idx}`} className="rounded-md border p-3">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <Badge variant="secondary" className="text-[10px]">{item.kind}</Badge>
                            <span className="text-xs font-medium">{item.title}</span>
                          </div>
                          {item.detail && (
                            <p className="text-sm whitespace-pre-wrap">{item.detail}</p>
                          )}
                          <p className="text-[11px] text-muted-foreground mt-1">
                            {new Date(item.occurred_at).toLocaleString()}
                            {item.created_by_display_name || item.created_by_email || item.created_by_user_id
                              ? ` • ${item.created_by_display_name || item.created_by_email || item.created_by_user_id}`
                              : ''}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Attachment preview drawer: opens from the right with zoom controls */}
      {attachmentPreview && (
        <div className="fixed inset-0 z-[10000] flex justify-end">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={closeAttachmentPreview}
            aria-hidden
          />
          <div className="relative z-50 flex h-full w-full max-w-3xl flex-col bg-background shadow-xl border-l rounded-l-lg overflow-hidden">
            <Button
              variant="ghost"
              size="sm"
              className="absolute right-2 top-2 z-10 rounded-sm opacity-70 hover:opacity-100"
              onClick={closeAttachmentPreview}
            >
              <span className="sr-only">Close</span>
              <X className="h-4 w-4" />
            </Button>
            <div className="shrink-0 border-b px-4 py-3 pr-12">
              <h2 className="text-lg font-semibold leading-none tracking-tight">
                Attachment preview
              </h2>
              <p className="mt-1.5 truncate text-xs text-muted-foreground">
                {attachmentPreview.name}
              </p>
              {isImagePreview(attachmentPreview.contentType, attachmentPreview.name) && (
                <div className="mt-3 flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2"
                    onClick={() => setAttachmentZoom((prev) => Math.max(0.5, prev - 0.25))}
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </Button>
                  <span className="text-xs text-muted-foreground min-w-[52px] text-center">
                    {Math.round(attachmentZoom * 100)}%
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2"
                    onClick={() => setAttachmentZoom((prev) => Math.min(4, prev + 0.25))}
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => setAttachmentZoom(1)}
                  >
                    Reset
                  </Button>
                </div>
              )}
            </div>
            <div className="flex-1 overflow-auto bg-black/60 p-4 scrollbar-dark">
              {isImagePreview(attachmentPreview.contentType, attachmentPreview.name) ? (
                <div
                  className="mx-auto w-fit origin-top transition-transform duration-150"
                  style={{ transform: `scale(${attachmentZoom})` }}
                >
                  <img
                    src={attachmentPreview.url}
                    alt={attachmentPreview.name}
                    className="max-w-none rounded border bg-background"
                  />
                </div>
              ) : isVideoPreview(attachmentPreview.contentType, attachmentPreview.name) ? (
                <video
                  src={attachmentPreview.url}
                  controls
                  playsInline
                  className="h-full w-full rounded border bg-black"
                />
              ) : (
                <iframe
                  src={attachmentPreview.url}
                  title={attachmentPreview.name}
                  className="h-full w-full rounded border bg-background"
                />
              )}
            </div>
            <div className="shrink-0 border-t px-4 py-2">
              <a
                href={attachmentPreview.url}
                download={attachmentPreview.name}
                className="inline-flex items-center rounded-md border px-2.5 py-1 text-xs hover:bg-muted"
              >
                Download
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Thread drawer: custom overlay so it sits flush right on the viewport */}
      {threadDrawerOpen && selectedTicket && (
        <div className="fixed inset-0 z-[9999] flex justify-end">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setThreadDrawerOpen(false)}
            aria-hidden
          />
          <div className="relative z-50 flex h-full w-full max-w-lg flex-col bg-background shadow-xl border-l rounded-l-lg overflow-hidden">
            <Button
              variant="ghost"
              size="sm"
              className="absolute right-2 top-2 z-10 rounded-sm opacity-70 hover:opacity-100"
              onClick={() => setThreadDrawerOpen(false)}
            >
              <span className="sr-only">Close</span>
              <X className="h-4 w-4" />
            </Button>
            <div className="shrink-0 border-b px-4 py-3 pr-10">
              <h2 className="flex items-center gap-2 text-lg font-semibold leading-none tracking-tight">
                <MessageSquare className="h-4 w-4" />
                Communication thread
              </h2>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Right-side thread drawer with Ops/Facilities color coding.
              </p>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 scrollbar-dark">
                <div className="rounded-md border p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value={threadVisibility}
                      onValueChange={(v) => setThreadVisibility(v as FacilitiesTicketMessageVisibility)}
                    >
                      <SelectTrigger className="w-[150px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="internal">Internal</SelectItem>
                        <SelectItem value="public">Public</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <Textarea
                    className="min-h-[96px]"
                    placeholder="Write an update, question, or response for ticket visibility..."
                    value={threadBody}
                    onChange={(e) => setThreadBody(e.target.value)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void submitThreadMessage()}
                    disabled={!!updatingTicketId || !threadBody.trim()}
                  >
                    <Send className="mr-1 h-3.5 w-3.5" />
                    Post message
                  </Button>
                </div>
                {ticketMessages.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No thread messages yet.</p>
                ) : (
                  <div className="space-y-2">
                    {ticketMessages.map((msg) => {
                      const authorDepartment =
                        selectedTicket.assigned_to_user_id &&
                        msg.author_user_id === selectedTicket.assigned_to_user_id
                          ? 'facilities'
                          : msg.author_user_id === selectedTicket.requested_by_user_id
                            ? 'ops'
                            : 'other'
                      const authorStyle =
                        authorDepartment === 'facilities'
                          ? 'border-emerald-500/40 bg-emerald-500/10'
                          : authorDepartment === 'ops'
                            ? 'border-indigo-500/40 bg-indigo-500/10'
                            : 'border-border bg-muted/20'
                      return (
                        <div key={msg.message_id} className={`rounded-md border p-3 ${authorStyle}`}>
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <Badge variant="outline" className="text-[10px]">{msg.visibility}</Badge>
                            <Badge
                              variant="outline"
                              className={`text-[10px] ${
                                authorDepartment === 'facilities'
                                  ? 'border-emerald-500/40 text-emerald-300'
                                  : authorDepartment === 'ops'
                                    ? 'border-indigo-500/40 text-indigo-300'
                                    : ''
                              }`}
                            >
                              {authorDepartment}
                            </Badge>
                            <span className="text-xs text-muted-foreground">
                              {msg.author_display_name || msg.author_email || msg.author_user_id}
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              {new Date(msg.created_at).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-sm whitespace-pre-wrap">{msg.body}</p>
                        </div>
                      )
                    })}
                  </div>
                )}
            </div>
          </div>
        </div>
      )}

      <Dialog open={!!rejectFlow} onOpenChange={(open) => !open && setRejectFlow(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reject ticket (reopen for facilities)</DialogTitle>
            <DialogDescription>
              Rejection is logged and the ticket is reopened to Assigned (or Unassigned if no assignee). You must leave a comment so facilities can improve or address the issue.
            </DialogDescription>
          </DialogHeader>
          {rejectFlow && (
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <label className="text-sm font-medium">Comment (required)</label>
                <Textarea
                  placeholder="Why is this being rejected? Facilities will use this to improve."
                  value={rejectFlow.comment}
                  onChange={(e) => setRejectFlow((prev) => prev ? { ...prev, comment: e.target.value } : null)}
                  className="min-h-[80px]"
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRejectFlow(null)}>Cancel</Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => rejectFlow && rejectFlow.comment.trim() && void rejectTicketWithComment(rejectFlow.ticket, rejectFlow.role, rejectFlow.comment.trim())}
              disabled={!rejectFlow?.comment.trim() || !!updatingTicketId}
            >
              Reject and reopen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!planFlowTicket} onOpenChange={(open) => !open && setPlanFlowTicket(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Set planned date</DialogTitle>
            <DialogDescription>
              Planned status requires a planned work date from the assigned facilities responder.
            </DialogDescription>
          </DialogHeader>
          {planFlowTicket && (
            <div className="space-y-3 py-2">
              <label className="text-sm font-medium">Planned date</label>
              <Input
                type="date"
                value={planFlowTicket.plannedForDate}
                onChange={(e) =>
                  setPlanFlowTicket((prev) => (prev ? { ...prev, plannedForDate: e.target.value } : null))
                }
              />
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPlanFlowTicket(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={submitPlanFlow} disabled={!planFlowTicket?.plannedForDate || !!updatingTicketId}>
              Move to planned
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!materialsFlow} onOpenChange={(open) => !open && setMaterialsFlow(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Materials ordered</DialogTitle>
            <DialogDescription>
              Required: (1) Order confirmation upload, (2) Estimated delivery date, (3) Invoice upload, and order details. Ticket moves back to Assigned for replanning.
            </DialogDescription>
          </DialogHeader>
          {materialsFlow && (
            <div className="space-y-4 py-2">
              <div className="space-y-1">
                <label className="text-sm font-medium">Estimated delivery date</label>
                <Input
                  type="date"
                  value={materialsFlow.expectedDeliveryDate}
                  onChange={(e) =>
                    setMaterialsFlow((prev) => (prev ? { ...prev, expectedDeliveryDate: e.target.value } : null))
                  }
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium">Order details</label>
                <Textarea
                  value={materialsFlow.orderDetails}
                  onChange={(e) =>
                    setMaterialsFlow((prev) => (prev ? { ...prev, orderDetails: e.target.value } : null))
                  }
                  placeholder="Invoice/order number, supplier details, and what was ordered."
                  className="min-h-[90px]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium">Order confirmation (required)</label>
                <Input
                  type="file"
                  accept="image/*"
                  onChange={(e) =>
                    setMaterialsFlow((prev) =>
                      (prev ? { ...prev, orderConfirmationFile: e.target.files?.[0] ?? null } : null)
                    )
                  }
                />
                <p className="text-xs text-muted-foreground">
                  Upload image of the order confirmation.
                </p>
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium">Invoice (required)</label>
                <Input
                  type="file"
                  accept="image/*"
                  onChange={(e) =>
                    setMaterialsFlow((prev) => (prev ? { ...prev, invoiceFile: e.target.files?.[0] ?? null } : null))
                  }
                />
                <p className="text-xs text-muted-foreground">
                  Upload image of the invoice for this order.
                </p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setMaterialsFlow(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={submitMaterialsFlow}
              disabled={
                !!updatingTicketId ||
                !materialsFlow?.expectedDeliveryDate ||
                !materialsFlow?.orderDetails.trim() ||
                !materialsFlow?.orderConfirmationFile ||
                !materialsFlow?.invoiceFile
              }
            >
              Save materials order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!complicationFlow} onOpenChange={(open) => !open && setComplicationFlow(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Log complication</DialogTitle>
            <DialogDescription>
              Log the complication. Ticket moves back to Assigned and must be re-planned with a new planned date.
            </DialogDescription>
          </DialogHeader>
          {complicationFlow && (
            <div className="space-y-4 py-2">
              <div className="space-y-1">
                <label className="text-sm font-medium">Complication type</label>
                <Input
                  value={complicationFlow.complicationType}
                  onChange={(e) =>
                    setComplicationFlow((prev) => (prev ? { ...prev, complicationType: e.target.value } : null))
                  }
                  placeholder="Example: Supplier delay / Access blocked / Permit issue"
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium">Note (optional)</label>
                <Textarea
                  value={complicationFlow.complicationNote}
                  onChange={(e) =>
                    setComplicationFlow((prev) => (prev ? { ...prev, complicationNote: e.target.value } : null))
                  }
                  className="min-h-[90px]"
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setComplicationFlow(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={submitComplicationFlow}
              disabled={
                !!updatingTicketId ||
                !complicationFlow?.complicationType.trim()
              }
            >
              Save complication
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!doneFlowTicket} onOpenChange={(open) => !open && setDoneFlowTicket(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Close ticket</DialogTitle>
            <DialogDescription>
              Set resolution type and optionally add a comment. This will set status to Done.
            </DialogDescription>
          </DialogHeader>
          {doneFlowTicket && (
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <label className="text-sm font-medium">Resolution type</label>
                <Select
                  value={doneFlowTicket.resolutionType}
                  onValueChange={(v) => setDoneFlowTicket((prev) => prev ? { ...prev, resolutionType: v } : null)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RESOLUTION_TYPES.map((r) => (
                      <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Comment (optional)</label>
                <Input
                  placeholder="Comment…"
                  value={doneFlowTicket.comment}
                  onChange={(e) => setDoneFlowTicket((prev) => prev ? { ...prev, comment: e.target.value } : null)}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDoneFlowTicket(null)}>Cancel</Button>
            <Button type="button" onClick={submitDoneFlow} disabled={!doneFlowTicket || !!updatingTicketId}>
              Close ticket
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
