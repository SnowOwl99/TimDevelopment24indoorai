'use client'

/**
 * Facilities Matrix – base layer for tickets, assignments, options
 * Flow: Category → SubCategory → Requirement (question) → multiple Dropdown answers.
 * Each answer has: pop-up tip, impact level, intern/extern, supplier, materialen op voorraad, levertijd.
 * View as Table (edit categories, subcategories, requirement, answers) or as Flowchart.
 */

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { ChevronLeft, Grid3X3, Table2, GitBranch } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { MatrixFlowState } from './types'
import { INITIAL_MATRIX_STATE } from './types'
import { MatrixTableView } from './MatrixTableView'
import { MatrixFlowchartView } from './MatrixFlowchartView'
import { apiClient } from '@/lib/api/client'
import { flattenMatrixStateToCreateRequests, mapRulesToMatrixState } from './api-mapper'
import { useTranslation } from 'react-i18next'
import type {
  FacilitiesMatrixRule,
  FacilitiesMatrixRuleCreateRequest,
  FacilitiesTicketingVenueOption,
  FacilitiesVenueResponderAssignment,
  User,
} from '@/lib/api/types'

const RESOLVER_QUEUE_LABELS = {
  internal_td_queue: 'Internal TD queue',
  external_expert_queue: 'External expert queue',
} as const

const buildRulePathVersionKey = (
  rule: Pick<
    FacilitiesMatrixRuleCreateRequest,
    'category_key' | 'sub_category_key' | 'requirement_key' | 'answer_key'
  > & { version_no?: number }
) =>
  [
    rule.category_key,
    rule.sub_category_key,
    rule.requirement_key,
    rule.answer_key,
    String(rule.version_no ?? 1),
  ].join('|')

const buildRuleKeyFromExisting = (rule: FacilitiesMatrixRule) =>
  buildRulePathVersionKey({
    category_key: rule.category_key,
    sub_category_key: rule.sub_category_key,
    requirement_key: rule.requirement_key,
    answer_key: rule.answer_key,
    version_no: rule.version_no,
  })

export default function FacilitiesMatrixPage() {
  const { t } = useTranslation()
  const [state, setState] = useState<MatrixFlowState>(INITIAL_MATRIX_STATE)
  const [view, setView] = useState<'table' | 'flowchart'>('table')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [savingAssignment, setSavingAssignment] = useState(false)
  const [assignments, setAssignments] = useState<FacilitiesVenueResponderAssignment[]>([])
  const [venues, setVenues] = useState<FacilitiesTicketingVenueOption[]>([])
  const [users, setUsers] = useState<User[]>([])
  const [assignmentVenueId, setAssignmentVenueId] = useState<string | undefined>(undefined)
  const [assignmentResponderUserId, setAssignmentResponderUserId] = useState('')
  const [assignmentQueue, setAssignmentQueue] = useState<'internal_td_queue' | 'external_expert_queue'>('internal_td_queue')
  const [assignmentPriority, setAssignmentPriority] = useState(100)
  const [error, setError] = useState<string | null>(null)
  const canSave = useMemo(
    () => state.dropdownAnswers.length > 0 && !loading && !saving,
    [state.dropdownAnswers.length, loading, saving]
  )
  const assignmentCanSave = !savingAssignment

  const venueById = useMemo(
    () => new Map(venues.map((v) => [v.venue_id, v])),
    [venues]
  )
  const userById = useMemo(
    () => new Map(users.map((u) => [u.user_id, u])),
    [users]
  )

  const loadRules = async () => {
    setLoading(true)
    setError(null)
    try {
      const rules = await apiClient.facilitiesMatrix.getRules({ is_active: true })
      if (rules.length > 0) {
        setState(mapRulesToMatrixState(rules))
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load matrix')
    } finally {
      setLoading(false)
    }
  }

  const loadVenueAssignments = async () => {
    const rows = await apiClient.facilitiesMatrix.listVenueResponderAssignments({ is_active: true })
    setAssignments(rows)
  }

  const loadAssignmentLookups = async () => {
    const [venueResult, userResult] = await Promise.allSettled([
      apiClient.facilitiesTicketing.getAccessibleVenues(),
      apiClient.user.getAll({ is_active: true, department_key: 'facilities', limit: 500 }),
    ])
    if (venueResult.status === 'fulfilled') {
      setVenues(venueResult.value.venues)
      if (!assignmentVenueId && venueResult.value.venues.length > 0) {
        setAssignmentVenueId(venueResult.value.venues[0].venue_id)
      }
    }
    if (userResult.status === 'fulfilled') {
      setUsers(userResult.value.users)
    }
  }

  const saveRules = async () => {
    setSaving(true)
    setError(null)
    try {
      // Pull both active and inactive rows so we can safely reactivate instead of colliding
      // with UQ_facilities_MatrixRules_PathVersion when a key already exists historically.
      const existing = await apiClient.facilitiesMatrix.getRules()
      const payloads = flattenMatrixStateToCreateRequests(state)

      const payloadByKey = new Map<string, FacilitiesMatrixRuleCreateRequest>()
      for (const payload of payloads) {
        const key = buildRulePathVersionKey(payload)
        if (payloadByKey.has(key)) {
          throw new Error(
            `Duplicate matrix path detected in current edit set: ${payload.category_key} / ${payload.sub_category_key} / ${payload.requirement_key} / ${payload.answer_key} (version ${payload.version_no ?? 1}).`
          )
        }
        payloadByKey.set(key, payload)
      }

      const existingByKey = new Map<string, FacilitiesMatrixRule>()
      for (const rule of existing) {
        existingByKey.set(buildRuleKeyFromExisting(rule), rule)
      }

      // Upsert each desired payload row: update/reactivate if key exists, otherwise create.
      for (const payload of payloads) {
        const key = buildRulePathVersionKey(payload)
        const match = existingByKey.get(key)
        if (match) {
          await apiClient.facilitiesMatrix.updateRule(match.matrix_rule_id, {
            ...payload,
            is_active: true,
          })
        } else {
          await apiClient.facilitiesMatrix.createRule(payload)
        }
      }

      // Deactivate any currently-active row not present in desired payload.
      for (const rule of existing) {
        if (!rule.is_active) continue
        const key = buildRuleKeyFromExisting(rule)
        if (!payloadByKey.has(key)) {
          await apiClient.facilitiesMatrix.updateRule(rule.matrix_rule_id, { is_active: false })
        }
      }

      await loadRules()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save matrix')
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    void Promise.allSettled([loadRules(), loadVenueAssignments(), loadAssignmentLookups()]).then((results) => {
      const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined
      if (failed) {
        setError(failed.reason instanceof Error ? failed.reason.message : 'Failed to load facilities matrix data')
      }
    })
  }, [])

  const saveVenueAssignment = async () => {
    if (!assignmentCanSave) return
    if (!assignmentVenueId) {
      setError('Select a venue before adding an assignment.')
      return
    }
    if (assignmentResponderUserId.trim().length === 0) {
      setError('Select a facilities responder before adding an assignment.')
      return
    }
    setSavingAssignment(true)
    setError(null)
    try {
      await apiClient.facilitiesMatrix.upsertVenueResponderAssignment({
        venue_id: assignmentVenueId,
        responder_user_id: assignmentResponderUserId.trim(),
        resolver_queue: assignmentQueue,
        priority: Math.max(0, Math.floor(assignmentPriority)),
        is_active: true,
      })
      await loadVenueAssignments()
      setAssignmentResponderUserId('')
      setAssignmentPriority(100)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save venue assignment')
    } finally {
      setSavingAssignment(false)
    }
  }

  const removeAssignment = async (assignmentId: string) => {
    setError(null)
    try {
      await apiClient.facilitiesMatrix.deleteVenueResponderAssignment(assignmentId)
      setAssignments((prev) => prev.filter((a) => a.assignment_id !== assignmentId))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete assignment')
    }
  }

  return (
    <div className="flex flex-col min-h-[calc(100vh-8rem)] gap-6">
      <div className="flex items-center gap-4 shrink-0">
        <Link
          href="/departments/facilities"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          Facilities
        </Link>
      </div>

      <div className="shrink-0">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <Grid3X3 className="h-6 w-6 text-primary" />
            <h1 className="text-3xl font-bold text-foreground">
              {t('navigation.matrix', { defaultValue: 'Matrix' })}
            </h1>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={loadRules} disabled={loading || saving}>
              {loading ? 'Loading...' : 'Reload'}
            </Button>
            <Button type="button" onClick={saveRules} disabled={!canSave}>
              {saving ? 'Saving...' : 'Save to database'}
            </Button>
          </div>
        </div>
        <p className="text-muted-foreground">
          Base layer for tickets, assignments, and options. Add categories and subcategories, define
          multiple requirements (questions) per subcategory, and add multiple dropdown answers. Each answer can have
          a tip, impact, internal/external owner, supplier, stock status, and lead time. Edit in table
          view or flowchart view.
        </p>
        {error && <p className="text-sm text-destructive mt-2">{error}</p>}
      </div>

      <Tabs value={view} onValueChange={(v) => setView(v as 'table' | 'flowchart')} className="flex flex-col flex-1 min-h-0">
        <TabsList className="shrink-0">
          <TabsTrigger value="table">
            <Table2 className="h-4 w-4 mr-2" />
            Table
          </TabsTrigger>
          <TabsTrigger value="flowchart">
            <GitBranch className="h-4 w-4 mr-2" />
            Flowchart
          </TabsTrigger>
        </TabsList>
        <TabsContent value="table" className="mt-4 flex-1 min-h-0 overflow-auto">
          <MatrixTableView state={state} onStateChange={setState} />
        </TabsContent>
        <TabsContent value="flowchart" className="mt-4 flex-1 flex flex-col min-h-0">
          <MatrixFlowchartView state={state} onStateChange={setState} />
        </TabsContent>
      </Tabs>

      {view === 'table' && (
        <Card>
          <CardHeader>
            <CardTitle>Venue assignment matrix</CardTitle>
            <CardDescription>
              Define which facilities responders are auto-assigned per venue. Internal TD queue assignments
              are applied automatically when a ticket is created and resolves to internal TD; assignee can
              still be manually overridden later in ticket operations.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 md:grid-cols-5">
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Venue</p>
                <Select value={assignmentVenueId} onValueChange={setAssignmentVenueId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select venue" />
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
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Responder (Facilities members)</p>
                <Select
                  value={users.some((u) => u.user_id === assignmentResponderUserId) ? assignmentResponderUserId : undefined}
                  onValueChange={setAssignmentResponderUserId}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select facilities member" />
                  </SelectTrigger>
                  <SelectContent>
                    {users.map((user) => (
                      <SelectItem key={user.user_id} value={user.user_id}>
                        {user.display_name || user.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Responder user id</p>
                <Input
                  value={assignmentResponderUserId}
                  onChange={(e) => setAssignmentResponderUserId(e.target.value)}
                  placeholder="UUID"
                />
              </div>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Resolver queue</p>
                <Select value={assignmentQueue} onValueChange={(value) => setAssignmentQueue(value as 'internal_td_queue' | 'external_expert_queue')}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="internal_td_queue">Internal TD queue</SelectItem>
                    <SelectItem value="external_expert_queue">External expert queue</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Priority (lower = first)</p>
                <Input
                  type="number"
                  min={0}
                  max={9999}
                  value={assignmentPriority}
                  onChange={(e) => setAssignmentPriority(Number(e.target.value || 0))}
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="button" onClick={saveVenueAssignment} disabled={savingAssignment}>
                {savingAssignment ? 'Saving assignment...' : 'Add / update assignment'}
              </Button>
            </div>

            <div className="rounded-md border overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted/30">
                  <tr>
                    <th className="text-left px-3 py-2 font-medium">Venue</th>
                    <th className="text-left px-3 py-2 font-medium">Responder</th>
                    <th className="text-left px-3 py-2 font-medium">Queue</th>
                    <th className="text-left px-3 py-2 font-medium">Priority</th>
                    <th className="text-left px-3 py-2 font-medium">Status</th>
                    <th className="text-right px-3 py-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {assignments.map((assignment) => {
                    const venue = venueById.get(assignment.venue_id)
                    const responder = userById.get(assignment.responder_user_id)
                    return (
                      <tr key={assignment.assignment_id} className="border-t border-border/60">
                        <td className="px-3 py-2">{venue?.name || assignment.venue_id}</td>
                        <td className="px-3 py-2">{responder?.display_name || responder?.email || assignment.responder_user_id}</td>
                        <td className="px-3 py-2">{RESOLVER_QUEUE_LABELS[assignment.resolver_queue]}</td>
                        <td className="px-3 py-2">{assignment.priority}</td>
                        <td className="px-3 py-2">
                          <Badge variant={assignment.is_active ? 'default' : 'secondary'}>
                            {assignment.is_active ? 'Active' : 'Inactive'}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            onClick={() => void removeAssignment(assignment.assignment_id)}
                          >
                            Remove
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                  {assignments.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                        No responder assignments yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
