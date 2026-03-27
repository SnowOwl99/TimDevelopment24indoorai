'use client'

/**
 * Ops Facilities Ticketing.
 * Flow-first view: create tickets or review/approve (ops managers). Approval/review happens here in Ops.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Ticket, AlertCircle, Pencil, Clock3, MessageSquare, Send, X, Package, Upload, ZoomIn, ZoomOut } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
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
  FacilitiesTicketingMatrixOption,
  FacilitiesTicketingVenueOption,
} from '@/lib/api/types'

type TicketingFlowMode = 'create' | 'review'
type ReviewStatusFilter = 'all' | FacilitiesTicketStatus
type ReviewApprovalFilter = 'include' | 'exclude_fully_approved' | 'only_fully_approved'
type ReviewActivityFilter = 'all' | 'new_response' | 'new_communication' | 'action_required'
type AttachmentPreviewState = {
  url: string
  name: string
  contentType?: string | null
}

type TicketActivitySummary = {
  newResponseCount: number
  newCommunicationCount: number
  openInfoRequestCount: number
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

const OPS_REVIEW_OPTIONS = [
  { value: 'good', label: 'Good' },
  { value: 'decent', label: 'Decent' },
  { value: 'bad', label: 'Bad' },
] as const

const REVIEW_APPROVAL_FILTER_LABELS: Record<ReviewApprovalFilter, string> = {
  include: 'Include all',
  exclude_fully_approved: 'Exclude fully approved',
  only_fully_approved: 'Only fully approved',
}

const REVIEW_ACTIVITY_FILTER_LABELS: Record<ReviewActivityFilter, string> = {
  all: 'All activity',
  new_response: 'New responses',
  new_communication: 'New communication',
  action_required: 'Action required',
}

const NEW_ACTIVITY_WINDOW_HOURS = 24
const NEW_ACTIVITY_WINDOW_MS = NEW_ACTIVITY_WINDOW_HOURS * 60 * 60 * 1000
const IMPACT_SEVERITY: Record<string, number> = {
  laag: 0,
  midden: 1,
  hoog: 2,
  critical: 3,
}
const MAX_ISSUE_ATTACHMENTS = 20
const MIN_ISSUE_ATTACHMENTS = 2

const formatFileSize = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const VIDEO_PREVIEW_EXTENSIONS = /\.(mp4|mov|m4v|avi|mkv|webm|wmv|ogv)$/i
const IMAGE_PREVIEW_EXTENSIONS = /\.(jpg|jpeg|png|gif|webp|bmp|heic|heif|svg)$/i

const isImagePreview = (contentType?: string | null, fileName?: string): boolean => {
  const normalizedType = (contentType ?? '').toLowerCase()
  if (normalizedType.startsWith('image/')) return true
  return IMAGE_PREVIEW_EXTENSIONS.test(fileName ?? '')
}

const isVideoPreview = (contentType?: string | null, fileName?: string): boolean => {
  const normalizedType = (contentType ?? '').toLowerCase()
  if (normalizedType.startsWith('video/')) return true
  return VIDEO_PREVIEW_EXTENSIONS.test(fileName ?? '')
}

const fileUploadKey = (file: File): string => `${file.name}-${file.size}-${file.lastModified}`

export default function OpsFacilitiesTicketingPage() {
  const { t } = useTranslation()
  const [venues, setVenues] = useState<FacilitiesTicketingVenueOption[]>([])
  const [rules, setRules] = useState<FacilitiesTicketingMatrixOption[]>([])
  const [tickets, setTickets] = useState<FacilitiesTicket[]>([])

  const [mode, setMode] = useState<TicketingFlowMode>('create')
  const [loading, setLoading] = useState(true)
  const [ticketsLoading, setTicketsLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [loadingError, setLoadingError] = useState<string | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)
  const [listError, setListError] = useState<string | null>(null)
  const [createSuccess, setCreateSuccess] = useState<string | null>(null)

  const [venueId, setVenueId] = useState('')
  const [reviewVenueId, setReviewVenueId] = useState<'all' | string>('all')
  const [reviewStatus, setReviewStatus] = useState<ReviewStatusFilter>('all')
  const [reviewApprovalFilter, setReviewApprovalFilter] = useState<ReviewApprovalFilter>('include')
  const [reviewActivityFilter, setReviewActivityFilter] = useState<ReviewActivityFilter>('all')
  const [categoryKey, setCategoryKey] = useState('')
  const [subCategoryKey, setSubCategoryKey] = useState('')
  const [selectedAnswerRuleIdByRequirement, setSelectedAnswerRuleIdByRequirement] = useState<Record<string, string>>({})
  const [description, setDescription] = useState('')
  const [descriptionAttachmentFiles, setDescriptionAttachmentFiles] = useState<File[]>([])
  const [createUploadProgress, setCreateUploadProgress] = useState<Record<string, UploadProgressEntry>>({})

  const [selectedTicket, setSelectedTicket] = useState<FacilitiesTicket | null>(null)
  const [updatingTicketId, setUpdatingTicketId] = useState<string | null>(null)
  const [loadingRoles, setLoadingRoles] = useState(false)
  const [managerTypes, setManagerTypes] = useState<string[]>([])
  const [approvalRating, setApprovalRating] = useState<'good' | 'decent' | 'bad'>('good')
  const [approvalComment, setApprovalComment] = useState('')
  const [rejectComment, setRejectComment] = useState('')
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
  const [infoRequestAnswers, setInfoRequestAnswers] = useState<Record<string, string>>({})
  const [infoRequestAnswerFiles, setInfoRequestAnswerFiles] = useState<Record<string, File | null>>({})
  const [infoRequestAnswerUploadProgress, setInfoRequestAnswerUploadProgress] = useState<Record<string, UploadProgressEntry>>({})
  const [activityLoading, setActivityLoading] = useState(false)
  const [ticketActivityById, setTicketActivityById] = useState<Record<string, TicketActivitySummary>>({})

  useEffect(() => {
    if (threadDrawerOpen || attachmentPreview) document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [threadDrawerOpen, attachmentPreview])

  const applyUpdatedTicket = useCallback((updated: FacilitiesTicket) => {
    setTickets((prev) => prev.map((t) => (t.ticket_id === updated.ticket_id ? updated : t)))
    setSelectedTicket((prev) => (prev?.ticket_id === updated.ticket_id ? updated : prev))
  }, [])

  const reloadTicketCollaboration = useCallback(async (ticketId: string) => {
    setLoadingTimeline(true)
    setTimelineError(null)
    try {
      const timeline = await apiClient.opsFacilitiesTicketing.getTicketTimeline(ticketId)
      setTimelineItems(timeline.items ?? [])
      setTicketMessages(timeline.messages ?? [])
      setInfoRequests(timeline.info_requests ?? [])
      setMaterialOrders(timeline.material_orders ?? [])
    } catch (e) {
      setTimelineError(e instanceof Error ? e.message : 'Failed to load ticket collaboration timeline')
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

  const approveTicketInOps = useCallback(async (role: 'vm' | 'rm') => {
    if (!selectedTicket) return
    if (selectedTicket.status !== 'done') {
      setListError('Only tickets in Done can be approved/reviewed in Ops.')
      return
    }
    setUpdatingTicketId(selectedTicket.ticket_id)
    setListError(null)
    try {
      if (role === 'vm') {
        // backend currently accepts happy/unhappy. Map Ops score into that + keep the exact score in note.
        const vmOutcome = approvalRating === 'bad' ? 'unhappy' : 'happy'
        const vmNote = approvalComment.trim()
          ? `Ops review score=${approvalRating}. ${approvalComment.trim()}`
          : `Ops review score=${approvalRating}`
        const updated = await apiClient.opsFacilitiesTicketing.approveTicket(selectedTicket.ticket_id, {
          role: 'vm',
          vm_review_outcome: vmOutcome,
          vm_review_note: vmNote,
        })
        applyUpdatedTicket(updated)
        await reloadTicketCollaboration(updated.ticket_id)
      } else {
        const updated = await apiClient.opsFacilitiesTicketing.approveTicket(selectedTicket.ticket_id, {
          role: 'rm',
        })
        applyUpdatedTicket(updated)
        await reloadTicketCollaboration(updated.ticket_id)
      }
    } catch (e) {
      setListError(e instanceof Error ? e.message : 'Failed to approve ticket')
    } finally {
      setUpdatingTicketId(null)
    }
  }, [selectedTicket, approvalRating, approvalComment, applyUpdatedTicket, reloadTicketCollaboration])

  const rejectTicketInOps = useCallback(async (role: 'vm' | 'rm') => {
    if (!selectedTicket) return
    if (selectedTicket.status !== 'done') {
      setListError('Only tickets in Done can be rejected in Ops.')
      return
    }
    const note = rejectComment.trim()
    if (!note) {
      setListError('Rejection comment is required.')
      return
    }
    setUpdatingTicketId(selectedTicket.ticket_id)
    setListError(null)
    try {
      const updated = await apiClient.opsFacilitiesTicketing.rejectTicket(selectedTicket.ticket_id, {
        role,
        comment: note,
      })
      applyUpdatedTicket(updated)
      await reloadTicketCollaboration(updated.ticket_id)
    } catch (e) {
      setListError(e instanceof Error ? e.message : 'Failed to reject ticket')
    } finally {
      setUpdatingTicketId(null)
    }
  }, [selectedTicket, rejectComment, applyUpdatedTicket, reloadTicketCollaboration])

  const submitThreadMessage = useCallback(async () => {
    if (!selectedTicket) return
    const body = threadBody.trim()
    if (!body) {
      setListError('Message cannot be empty.')
      return
    }
    setUpdatingTicketId(selectedTicket.ticket_id)
    setListError(null)
    try {
      await apiClient.opsFacilitiesTicketing.createTicketMessage(selectedTicket.ticket_id, {
        body,
        visibility: threadVisibility,
      })
      setThreadBody('')
      await reloadTicketCollaboration(selectedTicket.ticket_id)
    } catch (e) {
      setListError(e instanceof Error ? e.message : 'Failed to post message')
    } finally {
      setUpdatingTicketId(null)
    }
  }, [selectedTicket, threadBody, threadVisibility, reloadTicketCollaboration])

  const submitInfoRequestAnswer = useCallback(async (infoRequestId: string) => {
    if (!selectedTicket) return
    const answer = (infoRequestAnswers[infoRequestId] ?? '').trim()
    if (!answer) {
      setListError('Answer cannot be empty.')
      return
    }
    const attachmentFile = infoRequestAnswerFiles[infoRequestId] ?? null
    setUpdatingTicketId(selectedTicket.ticket_id)
    setListError(null)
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
          api: apiClient.opsFacilitiesTicketing,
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
      await apiClient.opsFacilitiesTicketing.answerTicketInfoRequest(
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
      setListError(e instanceof Error ? e.message : 'Failed to answer information request')
    } finally {
      setUpdatingTicketId(null)
    }
  }, [selectedTicket, infoRequestAnswers, infoRequestAnswerFiles, reloadTicketCollaboration])

  useEffect(() => {
    const loadRoles = async () => {
      if (!selectedTicket) {
        setManagerTypes([])
        return
      }
      setLoadingRoles(true)
      try {
        const roles = await apiClient.opsFacilitiesTicketing.getVenueRoles(selectedTicket.venue_id)
        setManagerTypes(roles.manager_types ?? [])
      } catch {
        setManagerTypes([])
      } finally {
        setLoadingRoles(false)
      }
    }
    void loadRoles()
  }, [selectedTicket])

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
      setInfoRequestAnswers({})
      setInfoRequestAnswerFiles({})
      return
    }
    setThreadBody('')
    setTimelineOpen(false)
    setThreadDrawerOpen(false)
    setAttachmentPreview(null)
    setAttachmentZoom(1)
    setInfoRequestAnswers({})
    setInfoRequestAnswerFiles({})
    void reloadTicketCollaboration(selectedTicket.ticket_id)
  }, [selectedTicket?.ticket_id, reloadTicketCollaboration])

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      setLoadingError(null)
      try {
        const [venueRes, ruleRes] = await Promise.all([
          apiClient.opsFacilitiesTicketing.getAccessibleVenues(),
          apiClient.opsFacilitiesTicketing.getMatrixOptions(),
        ])

        const loadedVenues = venueRes.venues ?? []
        setVenues(loadedVenues)
        if (loadedVenues.length > 0) {
          setVenueId(loadedVenues[0].venue_id)
        }
        const orderedRules = [...ruleRes].sort((a, b) => {
          const aKey = `${a.category_label}|${a.sub_category_label}|${a.requirement_question}|${String(a.sort_order).padStart(6, '0')}`
          const bKey = `${b.category_label}|${b.sub_category_label}|${b.requirement_question}|${String(b.sort_order).padStart(6, '0')}`
          return aKey.localeCompare(bKey)
        })
        setRules(orderedRules)
      } catch (error) {
        setLoadingError(error instanceof Error ? error.message : 'Failed to load venues or matrix rules')
      } finally {
        setLoading(false)
      }
    }

    void load()
  }, [])

  useEffect(() => {
    if (mode !== 'review') return
    const loadTickets = async () => {
      setTicketsLoading(true)
      setListError(null)
      try {
        const result = await apiClient.opsFacilitiesTicketing.listTickets({
          venue_id: reviewVenueId === 'all' ? undefined : reviewVenueId,
          status: reviewStatus === 'all' ? undefined : reviewStatus,
          limit: 500,
          offset: 0,
        })
        setTickets(result.tickets ?? [])
      } catch (error) {
        setListError(error instanceof Error ? error.message : 'Failed to load tickets')
        setTickets([])
      } finally {
        setTicketsLoading(false)
      }
    }
    void loadTickets()
  }, [mode, reviewVenueId, reviewStatus])

  const categories = useMemo(() => {
    const seen = new Set<string>()
    return rules
      .filter((rule) => {
        if (seen.has(rule.category_key)) return false
        seen.add(rule.category_key)
        return true
      })
      .map((rule) => ({ key: rule.category_key, label: rule.category_label }))
  }, [rules])

  const subCategories = useMemo(() => {
    if (!categoryKey) return []
    const seen = new Set<string>()
    return rules
      .filter((rule) => rule.category_key === categoryKey)
      .filter((rule) => {
        if (seen.has(rule.sub_category_key)) return false
        seen.add(rule.sub_category_key)
        return true
      })
      .map((rule) => ({ key: rule.sub_category_key, label: rule.sub_category_label }))
  }, [rules, categoryKey])

  const requirementGroups = useMemo(() => {
    if (!categoryKey || !subCategoryKey) return []
    const grouped = new Map<
      string,
      {
        key: string
        label: string
        answers: Array<{
          matrix_rule_id: string
          answer_key: string
          label: string
          impact: string
          resolver: string
          pop_up_tip?: string | null
          sort_order: number
        }>
      }
    >()
    const scopedRules = [...rules]
      .filter((rule) => rule.category_key === categoryKey && rule.sub_category_key === subCategoryKey)
      .sort((a, b) => {
        const aKey = `${a.requirement_question}|${String(a.sort_order).padStart(6, '0')}|${a.answer_label}`
        const bKey = `${b.requirement_question}|${String(b.sort_order).padStart(6, '0')}|${b.answer_label}`
        return aKey.localeCompare(bKey)
      })
    scopedRules.forEach((rule) => {
      const existing = grouped.get(rule.requirement_key)
      if (existing) {
        existing.answers.push({
          matrix_rule_id: rule.matrix_rule_id,
          answer_key: rule.answer_key,
          label: rule.answer_label,
          impact: rule.impact_level,
          resolver: rule.resolver_type,
          pop_up_tip: rule.pop_up_tip,
          sort_order: rule.sort_order,
        })
        return
      }
      grouped.set(rule.requirement_key, {
        key: rule.requirement_key,
        label: rule.requirement_question,
        answers: [
          {
            matrix_rule_id: rule.matrix_rule_id,
            answer_key: rule.answer_key,
            label: rule.answer_label,
            impact: rule.impact_level,
            resolver: rule.resolver_type,
            pop_up_tip: rule.pop_up_tip,
            sort_order: rule.sort_order,
          },
        ],
      })
    })
    return Array.from(grouped.values())
  }, [rules, categoryKey, subCategoryKey])

  const selectedRuleIds = useMemo(
    () =>
      requirementGroups
        .map((requirement) => selectedAnswerRuleIdByRequirement[requirement.key])
        .filter((value): value is string => Boolean(value)),
    [requirementGroups, selectedAnswerRuleIdByRequirement]
  )

  const allRequirementsAnswered = useMemo(
    () =>
      requirementGroups.length > 0 &&
      requirementGroups.every((requirement) =>
        Boolean(selectedAnswerRuleIdByRequirement[requirement.key])
      ),
    [requirementGroups, selectedAnswerRuleIdByRequirement]
  )

  const selectedRules = useMemo(() => {
    const byId = new Map(rules.map((rule) => [rule.matrix_rule_id, rule]))
    return selectedRuleIds
      .map((ruleId) => byId.get(ruleId))
      .filter((rule): rule is FacilitiesTicketingMatrixOption => Boolean(rule))
  }, [rules, selectedRuleIds])

  const derivedImpact = useMemo(() => {
    if (selectedRules.length === 0) return null
    return selectedRules
      .slice()
      .sort(
        (a, b) =>
          (IMPACT_SEVERITY[b.impact_level] ?? 0) - (IMPACT_SEVERITY[a.impact_level] ?? 0)
      )[0].impact_level
  }, [selectedRules])

  const derivedResolver = useMemo(() => {
    if (selectedRules.length === 0) return null
    return selectedRules.some((rule) => rule.resolver_type === 'extern_expert')
      ? 'extern_expert'
      : 'intern_td'
  }, [selectedRules])

  const canSubmit = Boolean(
    venueId &&
      categoryKey &&
      subCategoryKey &&
      allRequirementsAnswered &&
      description.trim() &&
      descriptionAttachmentFiles.filter((file) => file.type.startsWith('image/')).length >= MIN_ISSUE_ATTACHMENTS
  )

  const visibleReviewTickets = useMemo(() => {
    return tickets.filter((ticket) => {
      const fullyApproved = Boolean(ticket.vm_approved_at && ticket.rm_approved_at)
      if (reviewApprovalFilter === 'exclude_fully_approved' && fullyApproved) return false
      if (reviewApprovalFilter === 'only_fully_approved' && !fullyApproved) return false
      return true
    })
  }, [tickets, reviewApprovalFilter])

  useEffect(() => {
    if (mode !== 'review' || ticketsLoading) return
    if (visibleReviewTickets.length === 0) {
      setTicketActivityById({})
      setActivityLoading(false)
      return
    }

    let cancelled = false
    const loadActivitySignals = async () => {
      setActivityLoading(true)
      const threshold = Date.now() - NEW_ACTIVITY_WINDOW_MS
      const entries = await Promise.all(
        visibleReviewTickets.map(async (ticket) => {
          try {
            const timeline = await apiClient.opsFacilitiesTicketing.getTicketTimeline(ticket.ticket_id)
            const infoRequestRows = timeline.info_requests ?? []
            const messageRows = timeline.messages ?? []

            const summary: TicketActivitySummary = {
              newResponseCount: infoRequestRows.filter((row) => {
                if (!row.answered_at) return false
                const ts = new Date(row.answered_at).getTime()
                return Number.isFinite(ts) && ts >= threshold
              }).length,
              newCommunicationCount: messageRows.filter((row) => {
                const ts = new Date(row.created_at).getTime()
                return Number.isFinite(ts) && ts >= threshold
              }).length,
              openInfoRequestCount: infoRequestRows.filter((row) => row.status !== 'closed').length,
            }
            return [ticket.ticket_id, summary] as const
          } catch {
            return [
              ticket.ticket_id,
              {
                newResponseCount: 0,
                newCommunicationCount: 0,
                openInfoRequestCount: 0,
              } satisfies TicketActivitySummary,
            ] as const
          }
        })
      )
      if (cancelled) return
      setTicketActivityById(Object.fromEntries(entries))
      setActivityLoading(false)
    }

    void loadActivitySignals()
    return () => {
      cancelled = true
    }
  }, [mode, ticketsLoading, visibleReviewTickets])

  const activityKpis = useMemo(() => {
    return visibleReviewTickets.reduce(
      (acc, ticket) => {
        const summary = ticketActivityById[ticket.ticket_id]
        if (!summary) return acc
        if (summary.newResponseCount > 0) acc.newResponses += 1
        if (summary.newCommunicationCount > 0) acc.newCommunication += 1
        if (summary.openInfoRequestCount > 0) acc.actionRequired += 1
        return acc
      },
      {
        newResponses: 0,
        newCommunication: 0,
        actionRequired: 0,
      }
    )
  }, [visibleReviewTickets, ticketActivityById])

  const activityFilteredReviewTickets = useMemo(() => {
    if (reviewActivityFilter === 'all') return visibleReviewTickets
    return visibleReviewTickets.filter((ticket) => {
      const summary = ticketActivityById[ticket.ticket_id]
      if (!summary) return false
      if (reviewActivityFilter === 'new_response') return summary.newResponseCount > 0
      if (reviewActivityFilter === 'new_communication') return summary.newCommunicationCount > 0
      return summary.openInfoRequestCount > 0
    })
  }, [visibleReviewTickets, reviewActivityFilter, ticketActivityById])

  const resetSelection = () => {
    setCategoryKey('')
    setSubCategoryKey('')
    setSelectedAnswerRuleIdByRequirement({})
    setDescription('')
    setDescriptionAttachmentFiles([])
    setCreateUploadProgress({})
  }

  const removeDescriptionAttachment = (indexToRemove: number) => {
    setDescriptionAttachmentFiles((prev) =>
      prev.filter((_, index) => index !== indexToRemove)
    )
  }

  const createTicket = async () => {
    const photoCount = descriptionAttachmentFiles.filter((file) => file.type.startsWith('image/')).length
    if (photoCount < MIN_ISSUE_ATTACHMENTS) {
      setCreateError(`Please upload at least ${MIN_ISSUE_ATTACHMENTS} issue photos before creating the ticket.`)
      return
    }
    if (!canSubmit || selectedRuleIds.length === 0) return
    setCreateError(null)
    setCreateSuccess(null)
    setCreating(true)
    setCreateUploadProgress({})
    try {
      const mediaAssetIds: string[] = []
      for (const [index, file] of descriptionAttachmentFiles.entries()) {
        const progressKey = fileUploadKey(file)
        setCreateUploadProgress((prev) => ({
          ...prev,
          [progressKey]: {
            fileName: file.name,
            progress: prev[progressKey]?.progress ?? 0,
            status: 'uploading',
          },
        }))
        const mediaAssetId = await uploadFileAsMediaAsset({
          api: apiClient.opsFacilitiesTicketing,
          contextType: 'ticket_issue',
          venueId,
          file,
          onProgress: (event) => {
            setCreateUploadProgress((prev) => ({
              ...prev,
              [progressKey]: {
                fileName: event.fileName,
                progress: event.progressPercent,
                status: 'uploading',
              },
            }))
          },
        })
        setCreateUploadProgress((prev) => ({
          ...prev,
          [progressKey]: {
            fileName: file.name,
            progress: 100,
            status: 'done',
          },
        }))
        mediaAssetIds.push(mediaAssetId)
        if (index === descriptionAttachmentFiles.length - 1) {
          setCreateUploadProgress((prev) => ({ ...prev }))
        }
      }
      const created = await apiClient.opsFacilitiesTicketing.createTicket({
        venue_id: venueId,
        matrix_rule_id: selectedRuleIds[0],
        matrix_rule_ids: selectedRuleIds,
        description: description.trim(),
        ...(mediaAssetIds.length > 0 ? { media_asset_ids: mediaAssetIds } : {}),
      })
      setCreateSuccess(`Ticket created: ${created.ticket_id}`)
      resetSelection()
      setMode('review')
      setReviewVenueId(venueId)
    } catch (error) {
      setCreateUploadProgress((prev) => {
        const next = { ...prev }
        const fallbackMessage = error instanceof Error ? error.message : 'Upload failed'
        Object.entries(next).forEach(([key, value]) => {
          if (value.status === 'uploading') {
            next[key] = { ...value, status: 'error', error: fallbackMessage }
          }
        })
        return next
      })
      setCreateError(error instanceof Error ? error.message : 'Failed to create ticket')
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Link
          href="/departments/ops"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          Ops
        </Link>
      </div>

      <div>
        <div className="flex items-center gap-2 mb-2">
          <Ticket className="h-6 w-6 text-primary" />
          <h1 className="text-3xl font-bold text-foreground">
            {t('pages.opsFacilitiesTicketing.title', { defaultValue: 'Facilities Ticketing' })}
          </h1>
        </div>
        <p className="text-muted-foreground">
          Choose what you want to do first, then continue in that flow.
        </p>
      </div>

      {loadingError && (
        <Card className="border-destructive/40">
          <CardContent className="pt-6">
            <p className="text-sm text-destructive flex items-start gap-2">
              <AlertCircle className="h-4 w-4 mt-0.5" />
              {loadingError}
            </p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>What are you trying to do?</CardTitle>
          <CardDescription>Create a new facilities ticket, or check/review existing tickets in your scoped venues.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          <Button type="button" variant={mode === 'create' ? 'default' : 'outline'} onClick={() => setMode('create')}>
            Create a ticket
          </Button>
          <Button type="button" variant={mode === 'review' ? 'default' : 'outline'} onClick={() => setMode('review')}>
            Check status / review tickets
          </Button>
        </CardContent>
      </Card>

      {mode === 'create' && (
        <Card>
          <CardHeader>
            <CardTitle>Create ticket</CardTitle>
            <CardDescription>
              Venue + Category + Subcategory + all requirement answers + Description
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {createSuccess && <p className="text-sm text-emerald-600">{createSuccess}</p>}
            {createError && <p className="text-sm text-destructive">{createError}</p>}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <label className="text-sm font-medium">Venue</label>
              <Select value={venueId || undefined} onValueChange={setVenueId} disabled={loading}>
                <SelectTrigger>
                  <SelectValue placeholder={loading ? 'Loading venues...' : 'Select venue'} />
                </SelectTrigger>
                <SelectContent>
                  {venues.map((venue) => (
                    <SelectItem key={venue.venue_id} value={venue.venue_id}>
                      {venue.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Category</label>
              <Select
                value={categoryKey || undefined}
                onValueChange={(value) => {
                  setCategoryKey(value)
                  setSubCategoryKey('')
                  setSelectedAnswerRuleIdByRequirement({})
                }}
                disabled={loading || categories.length === 0}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((category) => (
                    <SelectItem key={category.key} value={category.key}>
                      {category.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Subcategory</label>
              <Select
                value={subCategoryKey || undefined}
                onValueChange={(value) => {
                  setSubCategoryKey(value)
                  setSelectedAnswerRuleIdByRequirement({})
                }}
                disabled={!categoryKey || subCategories.length === 0}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select subcategory" />
                </SelectTrigger>
                <SelectContent>
                  {subCategories.map((subCategory) => (
                    <SelectItem key={subCategory.key} value={subCategory.key}>
                      {subCategory.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-3 md:col-span-2">
              <label className="text-sm font-medium">Requirements (answer all)</label>
              {!subCategoryKey ? (
                <p className="text-xs text-muted-foreground">
                  Select a category and subcategory first.
                </p>
              ) : requirementGroups.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No requirements configured for this subcategory yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {requirementGroups.map((requirement) => {
                    const selectedRuleId =
                      selectedAnswerRuleIdByRequirement[requirement.key] || undefined
                    const selectedAnswer = requirement.answers.find(
                      (answer) => answer.matrix_rule_id === selectedRuleId
                    )
                    return (
                      <div key={requirement.key} className="rounded-md border p-3 space-y-2">
                        <p className="text-sm font-medium">{requirement.label}</p>
                        <Select
                          value={selectedRuleId}
                          onValueChange={(value) =>
                            setSelectedAnswerRuleIdByRequirement((prev) => ({
                              ...prev,
                              [requirement.key]: value,
                            }))
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select answer" />
                          </SelectTrigger>
                          <SelectContent>
                            {requirement.answers.map((answer) => (
                              <SelectItem
                                key={answer.matrix_rule_id}
                                value={answer.matrix_rule_id}
                              >
                                {answer.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {selectedAnswer && (
                          <div className="text-xs text-muted-foreground space-y-1">
                            <p>
                              Impact: <span className="font-medium">{selectedAnswer.impact}</span> -
                              Resolver:{' '}
                              <span className="font-medium">
                                {selectedAnswer.resolver === 'extern_expert'
                                  ? 'External expert'
                                  : 'Internal TD'}
                              </span>
                            </p>
                            {selectedAnswer.pop_up_tip && (
                              <p className="text-foreground/80">{selectedAnswer.pop_up_tip}</p>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
              {selectedRules.length > 0 && (
                <div className="rounded-md border bg-muted/20 p-3 text-xs text-muted-foreground space-y-1">
                  <p>
                    Derived impact level:{' '}
                    <span className="font-medium text-foreground">{derivedImpact ?? '-'}</span>
                  </p>
                  <p>
                    Resolver routing:{' '}
                    <span className="font-medium text-foreground">
                      {derivedResolver === 'extern_expert' ? 'External expert' : 'Internal TD'}
                    </span>
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Description</label>
            <Textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Describe the issue and context for the facilities team..."
              className="min-h-[100px]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-sm font-medium">Issue media (minimum 2 photos required, video supported)</label>
            <div className="flex items-center gap-2 flex-wrap">
              <Input
                id="ops-ticket-issue-attachment"
                type="file"
                accept="image/*,video/*"
                multiple
                className="sr-only h-0 w-0 overflow-hidden opacity-0"
                onChange={(e) => {
                  const incomingFiles = Array.from(e.target.files ?? [])
                  if (incomingFiles.length === 0) return
                  setDescriptionAttachmentFiles((prev) => {
                    const next = [...prev]
                    for (const file of incomingFiles) {
                      const alreadySelected = next.some(
                        (existing) =>
                          existing.name === file.name &&
                          existing.size === file.size &&
                          existing.lastModified === file.lastModified
                      )
                      if (!alreadySelected) next.push(file)
                      if (next.length >= MAX_ISSUE_ATTACHMENTS) break
                    }
                    return next.slice(0, MAX_ISSUE_ATTACHMENTS)
                  })
                  // Clear native input so selecting the same file again is possible after removal.
                  e.currentTarget.value = ''
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => document.getElementById('ops-ticket-issue-attachment')?.click()}
              >
                <Upload className="mr-2 h-4 w-4" />
                Upload issue photos
              </Button>
              {descriptionAttachmentFiles.length > 0 && (
                <span className="text-sm text-muted-foreground">
                  {descriptionAttachmentFiles.length} file(s):{' '}
                  {descriptionAttachmentFiles.map((file) => file.name).join(', ')}
                </span>
              )}
            </div>
            {descriptionAttachmentFiles.length > 0 && (
              <div className="space-y-2 pt-1">
                {descriptionAttachmentFiles.map((file, index) => {
                  const progress = createUploadProgress[fileUploadKey(file)]
                  return (
                    <div
                      key={`${file.name}-${file.size}-${file.lastModified}-${index}`}
                      className="rounded-md border border-border bg-muted/30 px-2 py-1.5 text-xs"
                    >
                      <div className="flex items-center gap-1">
                        <span className="max-w-[260px] truncate">{file.name}</span>
                        <span className="text-muted-foreground">({formatFileSize(file.size)})</span>
                        <button
                          type="button"
                          className="ml-1 rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-50"
                          onClick={() => removeDescriptionAttachment(index)}
                          aria-label={`Remove ${file.name}`}
                          disabled={creating}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {progress && (
                        <div className="mt-1.5 space-y-1">
                          <div className="h-1.5 w-full rounded bg-muted">
                            <div
                              className={`h-1.5 rounded transition-all ${
                                progress.status === 'error'
                                  ? 'bg-destructive'
                                  : progress.status === 'done'
                                    ? 'bg-emerald-500'
                                    : 'bg-primary'
                              }`}
                              style={{ width: `${Math.max(2, progress.progress)}%` }}
                            />
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            {progress.status === 'uploading' && `Uploading... ${progress.progress}%`}
                            {progress.status === 'done' && 'Uploaded'}
                            {progress.status === 'error' && `Failed: ${progress.error ?? 'Upload error. Retry create.'}`}
                          </p>
                        </div>
                      )}
                    </div>
                  )
                })}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => setDescriptionAttachmentFiles([])}
                  disabled={creating}
                >
                  Remove all
                </Button>
              </div>
            )}
            <p
              className={`text-xs ${
                descriptionAttachmentFiles.filter((file) => file.type.startsWith('image/')).length < MIN_ISSUE_ATTACHMENTS
                  ? 'text-destructive'
                  : 'text-muted-foreground'
              }`}
            >
              Upload at least {MIN_ISSUE_ATTACHMENTS} photos. You can also include videos. Maximum {MAX_ISSUE_ATTACHMENTS} files.
            </p>
          </div>

            <Button type="button" onClick={createTicket} disabled={!canSubmit || loading || creating}>
              {creating ? 'Creating...' : 'Create ticket'}
            </Button>
          </CardContent>
        </Card>
      )}

      {mode === 'review' && (
        <Card>
          <CardHeader>
            <CardTitle>Tickets in your scoped venues</CardTitle>
            <CardDescription>Only venues where you are VM, RM, CM, or MD are returned by the backend scope checks.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Venue filter</label>
                <Select value={reviewVenueId} onValueChange={(v) => setReviewVenueId(v as 'all' | string)} disabled={loading}>
                  <SelectTrigger>
                    <SelectValue placeholder="All accessible venues" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All accessible venues</SelectItem>
                    {venues.map((venue) => (
                      <SelectItem key={venue.venue_id} value={venue.venue_id}>
                        {venue.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Status filter</label>
                <Select value={reviewStatus} onValueChange={(v) => setReviewStatus(v as ReviewStatusFilter)}>
                  <SelectTrigger>
                    <SelectValue placeholder="All statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All</SelectItem>
                    <SelectItem value="unassigned">Unassigned</SelectItem>
                    <SelectItem value="assigned">Assigned</SelectItem>
                    <SelectItem value="planned">Planned</SelectItem>
                    <SelectItem value="done">Done</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Approval filter</label>
                <Select value={reviewApprovalFilter} onValueChange={(v) => setReviewApprovalFilter(v as ReviewApprovalFilter)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="include">{REVIEW_APPROVAL_FILTER_LABELS.include}</SelectItem>
                    <SelectItem value="exclude_fully_approved">{REVIEW_APPROVAL_FILTER_LABELS.exclude_fully_approved}</SelectItem>
                    <SelectItem value="only_fully_approved">{REVIEW_APPROVAL_FILTER_LABELS.only_fully_approved}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Activity filter</label>
                <Select value={reviewActivityFilter} onValueChange={(v) => setReviewActivityFilter(v as ReviewActivityFilter)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{REVIEW_ACTIVITY_FILTER_LABELS.all}</SelectItem>
                    <SelectItem value="new_response">{REVIEW_ACTIVITY_FILTER_LABELS.new_response}</SelectItem>
                    <SelectItem value="new_communication">{REVIEW_ACTIVITY_FILTER_LABELS.new_communication}</SelectItem>
                    <SelectItem value="action_required">{REVIEW_ACTIVITY_FILTER_LABELS.action_required}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <button
                type="button"
                onClick={() => setReviewActivityFilter('new_response')}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  reviewActivityFilter === 'new_response' ? 'border-primary bg-primary/5' : 'hover:bg-muted/40'
                }`}
              >
                <p className="text-xs text-muted-foreground">New response ({NEW_ACTIVITY_WINDOW_HOURS}h)</p>
                <p className="text-2xl font-semibold">{activityKpis.newResponses}</p>
              </button>
              <button
                type="button"
                onClick={() => setReviewActivityFilter('new_communication')}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  reviewActivityFilter === 'new_communication' ? 'border-primary bg-primary/5' : 'hover:bg-muted/40'
                }`}
              >
                <p className="text-xs text-muted-foreground">New communication ({NEW_ACTIVITY_WINDOW_HOURS}h)</p>
                <p className="text-2xl font-semibold">{activityKpis.newCommunication}</p>
              </button>
              <button
                type="button"
                onClick={() => setReviewActivityFilter('action_required')}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  reviewActivityFilter === 'action_required' ? 'border-primary bg-primary/5' : 'hover:bg-muted/40'
                }`}
              >
                <p className="text-xs text-muted-foreground">Action required (info requests open)</p>
                <p className="text-2xl font-semibold">{activityKpis.actionRequired}</p>
              </button>
            </div>

            {listError && <p className="text-sm text-destructive">{listError}</p>}
            {!ticketsLoading && activityLoading && (
              <p className="text-xs text-muted-foreground">Updating activity signals...</p>
            )}

            {ticketsLoading ? (
              <p className="text-sm text-muted-foreground">Loading tickets...</p>
            ) : activityFilteredReviewTickets.length === 0 ? (
              <p className="text-sm text-muted-foreground">No tickets found for the selected scope/filter.</p>
            ) : (
              <div className="divide-y rounded-lg border">
                {activityFilteredReviewTickets.map((ticket) => (
                  <div key={ticket.ticket_id} className="p-4 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">{ticket.status}</Badge>
                      <Badge variant="outline">{ticket.urgency}</Badge>
                      <Badge variant={ticket.vm_approved_at ? 'default' : 'outline'}>
                        VM: {ticket.vm_approved_at ? 'approved' : 'pending'}
                      </Badge>
                      <Badge variant={ticket.rm_approved_at ? 'default' : 'outline'}>
                        RM/CM: {ticket.rm_approved_at ? 'approved' : 'pending'}
                      </Badge>
                      {ticket.vm_approved_at && ticket.rm_approved_at && (
                        <Badge variant="default">Fully approved</Badge>
                      )}
                      {ticketActivityById[ticket.ticket_id]?.newResponseCount > 0 && (
                        <Badge variant="outline">
                          New responses: {ticketActivityById[ticket.ticket_id].newResponseCount}
                        </Badge>
                      )}
                      {ticketActivityById[ticket.ticket_id]?.newCommunicationCount > 0 && (
                        <Badge variant="outline">
                          New communication: {ticketActivityById[ticket.ticket_id].newCommunicationCount}
                        </Badge>
                      )}
                      {ticketActivityById[ticket.ticket_id]?.openInfoRequestCount > 0 && (
                        <Badge variant="destructive">
                          Action required: {ticketActivityById[ticket.ticket_id].openInfoRequestCount}
                        </Badge>
                      )}
                      <span className="text-xs text-muted-foreground">{new Date(ticket.created_at).toLocaleString()}</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="default"
                        className="ml-auto inline-flex items-center gap-1.5"
                        onClick={() => {
                          setSelectedTicket(ticket)
                          setApprovalRating('good')
                          setApprovalComment('')
                          setRejectComment('')
                          setListError(null)
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Review / Approve
                      </Button>
                    </div>
                    <p className="text-sm font-medium">
                      {ticket.category_label_snapshot} / {ticket.sub_category_label_snapshot}
                    </p>
                    {(ticket.selected_answers?.length ?? 0) > 0 ? (
                      <div className="text-xs text-muted-foreground space-y-1">
                        {ticket.selected_answers
                          ?.slice()
                          .sort((a, b) => a.sort_order - b.sort_order)
                          .map((selected) => (
                            <p key={selected.ticket_requirement_answer_id}>
                              <span className="font-medium text-foreground">
                                {selected.requirement_question_snapshot}:
                              </span>{' '}
                              {selected.answer_label_snapshot}
                            </p>
                          ))}
                      </div>
                    ) : (
                      <>
                        <p className="text-sm text-muted-foreground">
                          {ticket.requirement_question_snapshot}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          Selected answer: {ticket.answer_label_snapshot}
                        </p>
                      </>
                    )}
                    <p className="text-xs text-muted-foreground">
                      Submitted by:{' '}
                      {ticket.requested_by_display_name || ticket.requested_by_email || (
                        <span className="font-mono">{ticket.requested_by_user_id}</span>
                      )}
                    </p>
                    <p className="text-sm">{ticket.description}</p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog open={!!selectedTicket} onOpenChange={(open) => !open && setSelectedTicket(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto scrollbar-dark">
          <DialogHeader>
            <DialogTitle>Review ticket (Ops)</DialogTitle>
            <DialogDescription>
              Ops review is for approval/rejection after Facilities marks a ticket as Done.
            </DialogDescription>
          </DialogHeader>
          {selectedTicket && (
            <div className="space-y-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{STATUS_LABELS[selectedTicket.status]}</Badge>
                <Badge variant="outline">{selectedTicket.urgency}</Badge>
                {updatingTicketId === selectedTicket.ticket_id && (
                  <span className="text-xs text-muted-foreground">Updating…</span>
                )}
              </div>
              <hr className="border-muted" />
              <p className="font-mono text-xs">Ticket ID: {selectedTicket.ticket_id}</p>
              <p>
                <span className="font-medium">Assignee:</span>{' '}
                {selectedTicket.assigned_to_display_name || selectedTicket.assigned_to_email || 'Unassigned'}
              </p>
              <p>
                <span className="font-medium">Venue:</span>{' '}
                {selectedTicket.venue_name ?? selectedTicket.venue_id}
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
                <p>
                  <span className="font-medium">Requirement:</span>{' '}
                  {selectedTicket.requirement_question_snapshot}
                </p>
              )}
              <p>
                <span className="font-medium">Submitted by:</span>{' '}
                {selectedTicket.requested_by_display_name ||
                  selectedTicket.requested_by_email ||
                  selectedTicket.requested_by_user_id}
              </p>
              <p>
                <span className="font-medium">Description:</span> {selectedTicket.description}
              </p>
              {(selectedTicket.issue_attachments?.length ?? 0) > 0 && (
                <div className="space-y-2 rounded-md border p-3 bg-muted/10">
                  <p className="text-xs font-medium text-muted-foreground">Issue attachments</p>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {selectedTicket.issue_attachments?.map((attachment) => {
                      const attachmentUrl = apiClient.opsFacilitiesTicketing.getIssueAttachmentContentUrl(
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
                        Expected delivery: {(mo.expected_delivery_date ?? '').slice(0, 10)} · Logged{' '}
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
              <hr className="border-muted" />
              {selectedTicket.status !== 'done' ? (
                <p className="text-sm text-muted-foreground">
                  This ticket is not in <strong>Done</strong> yet. Ops approval/rejection starts after Facilities marks a ticket as Done.
                </p>
              ) : (
                <div className="space-y-4">
                  <div className="text-xs text-muted-foreground">
                    {loadingRoles ? (
                      <span>Loading your venue roles...</span>
                    ) : (
                      <span>
                        Your manager roles for this venue: {managerTypes.length ? managerTypes.join(', ') : 'none'}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant={selectedTicket.vm_approved_at ? 'default' : 'outline'}>
                      VM: {selectedTicket.vm_approved_at ? 'approved' : 'pending'}
                    </Badge>
                    <Badge variant={selectedTicket.rm_approved_at ? 'default' : 'outline'}>
                      RM/CM: {selectedTicket.rm_approved_at ? 'approved' : 'pending'}
                    </Badge>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium">Approval review score</label>
                    <Select
                      value={approvalRating}
                      onValueChange={(v) => setApprovalRating(v as 'good' | 'decent' | 'bad')}
                      disabled={!!updatingTicketId || !managerTypes.includes('VM') || !!selectedTicket.vm_approved_at}
                    >
                      <SelectTrigger className="w-[220px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {OPS_REVIEW_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium">VM review comment (optional)</label>
                    <Textarea
                      value={approvalComment}
                      onChange={(e) => setApprovalComment(e.target.value)}
                      placeholder="VM can optionally add review context..."
                      className="min-h-[80px]"
                      disabled={!!updatingTicketId || !managerTypes.includes('VM') || !!selectedTicket.vm_approved_at}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium">Rejection comment (required to reject)</label>
                    <Textarea
                      value={rejectComment}
                      onChange={(e) => setRejectComment(e.target.value)}
                      placeholder="Why is this ticket rejected and what should Facilities improve?"
                      className="min-h-[80px]"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {managerTypes.includes('VM') && (
                      <>
                        <Button
                          type="button"
                          onClick={() => void approveTicketInOps('vm')}
                          disabled={!!updatingTicketId || !!selectedTicket.vm_approved_at}
                        >
                          {selectedTicket.vm_approved_at ? 'VM approved' : 'Approve as VM'}
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          onClick={() => void rejectTicketInOps('vm')}
                          disabled={!!updatingTicketId || rejectComment.trim().length === 0}
                        >
                          Reject as VM
                        </Button>
                      </>
                    )}
                    {(managerTypes.includes('RM') || managerTypes.includes('CM')) && (
                      <>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => void approveTicketInOps('rm')}
                          disabled={!!updatingTicketId || !!selectedTicket.rm_approved_at}
                        >
                          {selectedTicket.rm_approved_at ? 'RM/CM approved' : 'Approve as RM/CM'}
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          onClick={() => void rejectTicketInOps('rm')}
                          disabled={!!updatingTicketId || rejectComment.trim().length === 0}
                        >
                          Reject as RM/CM
                        </Button>
                      </>
                    )}
                    {!managerTypes.includes('VM') && !managerTypes.includes('RM') && !managerTypes.includes('CM') && (
                      <p className="text-xs text-muted-foreground">
                        You do not have VM or RM/CM role on this venue, so you cannot approve/reject this ticket.
                      </p>
                    )}
                  </div>
                </div>
              )}
              <hr className="border-muted" />
              <div className="space-y-3">
                <h3 className="text-sm font-semibold">Information requests</h3>
                <p className="text-xs text-muted-foreground">
                  Ops can answer existing information requests. Request creation is handled by Facilities.
                </p>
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
                                    apiClient.opsFacilitiesTicketing.getInfoRequestAttachmentContentUrl(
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
                                    apiClient.opsFacilitiesTicketing.getInfoRequestAttachmentContentUrl(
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
                                    id={`ops-info-request-answer-file-${req.info_request_id}`}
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
                                      document.getElementById(`ops-info-request-answer-file-${req.info_request_id}`)?.click()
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
          {(() => {
            const previewIsImage = isImagePreview(attachmentPreview.contentType, attachmentPreview.name)
            const previewIsVideo = isVideoPreview(attachmentPreview.contentType, attachmentPreview.name)
            return (
              <>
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
              {previewIsImage && (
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
              {previewIsImage ? (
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
              ) : previewIsVideo ? (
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
              </>
            )
          })()}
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
    </div>
  )
}
