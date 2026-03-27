'use client'

/**
 * Ops Employee Management
 * Venue-scoped employee requests for Loket HR integration.
 * Permission: hr-employee-management.read
 */

import { useState, useCallback } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import { useAuth } from '@/hooks/useAuth'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ChevronLeft, Users, Plus, Eye, Check, X, Loader2, Inbox, UserCheck } from 'lucide-react'
import type {
  HREmployeeRequest,
  HREmployeeRequestStatus,
  HREmployeeRequestType,
  HREmploymentType,
} from '@/lib/api/types'

const REQUEST_TYPE_LABELS: Record<HREmployeeRequestType, string> = {
  new: 'New Employee',
  extension: 'Extension',
  change: 'Change',
  ending: 'Ending',
}

const STATUS_COLORS: Record<HREmployeeRequestStatus, string> = {
  draft: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300',
  pending_approval: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300',
  approved: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  rejected: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
  processing: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300',
  completed: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
  failed: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
}

const EMPLOYMENT_TYPES: { value: HREmploymentType; label: string }[] = [
  { value: 'fulltime', label: 'Fulltime' },
  { value: 'parttime', label: 'Parttime' },
  { value: 'zero_hours', label: 'Zero-hours' },
]

function reqId(req: HREmployeeRequest): string {
  return (req as { request_id?: string; employee_request_id?: string }).request_id
    ?? (req as { employee_request_id?: string }).employee_request_id
    ?? ''
}

export default function OpsEmployeeManagementPage() {
  const { user } = useAuth()
  const { hasPermission } = usePermissions()
  const canRead = hasPermission('hr-employee-management.read')
  const canApprove = hasPermission('hr-employee-management.write')
  const currentUserId = user?.userId ?? null

  const [showNewModal, setShowNewModal] = useState(false)
  const [selectedRequest, setSelectedRequest] = useState<HREmployeeRequest | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [actionLoading, setActionLoading] = useState(false)

  const [newForm, setNewForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    birthDate: '',
    venueId: '',
    requestType: 'new' as HREmployeeRequestType,
    employeeTypeId: '',
    employmentType: 'fulltime' as HREmploymentType,
    startDate: '',
    hoursPerWeek: '',
  })

  const venuesQuery = useQuery({
    queryKey: ['venues', 'all'],
    queryFn: () => apiClient.venue.venues.getAll(),
    enabled: canRead,
  })
  const venues = venuesQuery.data?.venues ?? []

  const requestsQuery = useQuery({
    queryKey: ['hr', 'requests', 'ops'],
    queryFn: () => apiClient.hr.getRequests({ limit: 500 }),
    enabled: canRead,
  })
  const allRequests = requestsQuery.data?.requests ?? []
  const refetch = useCallback(() => requestsQuery.refetch(), [requestsQuery])

  const pendingMyApproval = allRequests.filter((r) => r.status === 'pending_approval')
  const myRequests = currentUserId
    ? allRequests.filter((r) => (r as HREmployeeRequest & { requester_user_id?: string }).requester_user_id === currentUserId)
    : []

  const employeeTypesQuery = useQuery({
    queryKey: ['hr', 'employee-types'],
    queryFn: () => apiClient.hr.getEmployeeTypes(),
    enabled: canRead && showNewModal,
  })
  const employeeTypes = employeeTypesQuery.data ?? []

  const handleCreate = async () => {
    if (!newForm.firstName || !newForm.lastName || !newForm.email || !newForm.venueId) return
    setActionLoading(true)
    try {
      const hoursPerWeek =
        newForm.employmentType === 'fulltime'
          ? 40
          : newForm.employmentType === 'parttime' && newForm.hoursPerWeek
            ? parseFloat(newForm.hoursPerWeek)
            : undefined
      await apiClient.hr.createRequest({
        employee_first_name: newForm.firstName,
        employee_last_name: newForm.lastName,
        employee_email: newForm.email,
        birth_date: newForm.birthDate || undefined,
        venue_id: newForm.venueId,
        request_type: newForm.requestType,
        employee_type_id: newForm.employeeTypeId || undefined,
        employment_type: newForm.employmentType,
        start_date: newForm.startDate || undefined,
        hours_per_week: hoursPerWeek,
      })
      setShowNewModal(false)
      setNewForm({
        firstName: '',
        lastName: '',
        email: '',
        birthDate: '',
        venueId: '',
        requestType: 'new',
        employeeTypeId: '',
        employmentType: 'fulltime',
        startDate: '',
        hoursPerWeek: '',
      })
      await refetch()
    } catch (e) {
      console.error('Failed to create request:', e)
    } finally {
      setActionLoading(false)
    }
  }

  const handleApprove = async (id: string) => {
    setActionLoading(true)
    try {
      await apiClient.hr.approveRequest(id)
      setSelectedRequest(null)
      await refetch()
    } catch (e) {
      console.error('Failed to approve:', e)
    } finally {
      setActionLoading(false)
    }
  }

  const handleReject = async (id: string) => {
    if (!rejectReason.trim()) return
    setActionLoading(true)
    try {
      await apiClient.hr.rejectRequest(id, rejectReason)
      setSelectedRequest(null)
      setRejectReason('')
      await refetch()
    } catch (e) {
      console.error('Failed to reject:', e)
    } finally {
      setActionLoading(false)
    }
  }

  if (!canRead) {
    return (
      <div className="space-y-6">
        <Link
          href="/departments/ops"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          Ops
        </Link>
        <Card className="border-destructive/40">
          <CardContent className="pt-6">
            <p className="text-destructive">You do not have access to this page. (hr-employee-management.read)</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link
            href="/departments/ops"
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-2"
          >
            <ChevronLeft className="h-4 w-4" />
            Ops
          </Link>
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-2">
            <Users className="h-8 w-8" />
            Employee Management
          </h1>
          <p className="text-muted-foreground mt-1">
            Manage employee requests for your venues
          </p>
        </div>
        <Button onClick={() => setShowNewModal(true)}>
          <Plus className="h-4 w-4 mr-2" />
          New Request
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Employee requests</CardTitle>
          <CardDescription>
            Requests for your venues. Click a row for details. If you are RM, CM or MD (depending on the requested employee type),
            you can approve or reject requests with status &quot;Pending approval&quot; in the detail view.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {requestsQuery.isLoading ? (
            <div className="flex items-center gap-2 py-8">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-muted-foreground">Loading…</span>
            </div>
          ) : allRequests.length === 0 ? (
            <p className="text-muted-foreground py-8 text-center">No requests found.</p>
          ) : (
            <Tabs defaultValue="pending" className="w-full">
              <TabsList className="grid w-full max-w-md grid-cols-2">
                <TabsTrigger value="pending" className="flex items-center gap-2">
                  <UserCheck className="h-4 w-4" />
                  Pending my approval ({pendingMyApproval.length})
                </TabsTrigger>
                <TabsTrigger value="mine" className="flex items-center gap-2">
                  <Inbox className="h-4 w-4" />
                  My requests ({myRequests.length})
                </TabsTrigger>
              </TabsList>
              <TabsContent value="pending" className="mt-4">
                {pendingMyApproval.length === 0 ? (
                  <p className="text-muted-foreground py-6 text-center text-sm">No requests waiting for your approval.</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Employee</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Employment</TableHead>
                        <TableHead>Venue</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Created</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pendingMyApproval.map((req) => (
                        <TableRow key={reqId(req)}>
                          <TableCell className="font-medium">{req.employee_first_name} {req.employee_last_name}</TableCell>
                          <TableCell><Badge variant="outline">{REQUEST_TYPE_LABELS[req.request_type]}</Badge></TableCell>
                          <TableCell>{req.employment_type ?? '—'}</TableCell>
                          <TableCell>{req.venue_name ?? req.venue_id}</TableCell>
                          <TableCell><Badge className={STATUS_COLORS[req.status]}>{req.status}</Badge></TableCell>
                          <TableCell>{new Date(req.created_at).toLocaleDateString()}</TableCell>
                          <TableCell className="text-right">
                            <Button variant="ghost" size="sm" onClick={() => setSelectedRequest(req)}><Eye className="h-4 w-4" /></Button>
                            {canApprove && req.status === 'pending_approval' && (
                              <>
                                <Button variant="ghost" size="sm" className="text-green-600" onClick={() => handleApprove(reqId(req))} disabled={actionLoading}><Check className="h-4 w-4" /></Button>
                                <Button variant="ghost" size="sm" className="text-red-600" onClick={() => setSelectedRequest(req)} disabled={actionLoading}><X className="h-4 w-4" /></Button>
                              </>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </TabsContent>
              <TabsContent value="mine" className="mt-4">
                {myRequests.length === 0 ? (
                  <p className="text-muted-foreground py-6 text-center text-sm">No requests submitted by you.</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Employee</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Employment</TableHead>
                        <TableHead>Venue</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Created</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {myRequests.map((req) => (
                        <TableRow key={reqId(req)}>
                          <TableCell className="font-medium">{req.employee_first_name} {req.employee_last_name}</TableCell>
                          <TableCell><Badge variant="outline">{REQUEST_TYPE_LABELS[req.request_type]}</Badge></TableCell>
                          <TableCell>{req.employment_type ?? '—'}</TableCell>
                          <TableCell>{req.venue_name ?? req.venue_id}</TableCell>
                          <TableCell><Badge className={STATUS_COLORS[req.status]}>{req.status}</Badge></TableCell>
                          <TableCell>{new Date(req.created_at).toLocaleDateString()}</TableCell>
                          <TableCell className="text-right">
                            <Button variant="ghost" size="sm" onClick={() => setSelectedRequest(req)}><Eye className="h-4 w-4" /></Button>
                            {canApprove && req.status === 'pending_approval' && (
                              <>
                                <Button variant="ghost" size="sm" className="text-green-600" onClick={() => handleApprove(reqId(req))} disabled={actionLoading}><Check className="h-4 w-4" /></Button>
                                <Button variant="ghost" size="sm" className="text-red-600" onClick={() => setSelectedRequest(req)} disabled={actionLoading}><X className="h-4 w-4" /></Button>
                              </>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </TabsContent>
            </Tabs>
          )}
        </CardContent>
      </Card>

      {/* New Request Modal */}
      <Dialog open={showNewModal} onOpenChange={setShowNewModal}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>New Request</DialogTitle>
            <DialogDescription>Create a new employee request</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>First name *</Label>
                <Input
                  value={newForm.firstName}
                  onChange={(e) => setNewForm({ ...newForm, firstName: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Last name *</Label>
                <Input
                  value={newForm.lastName}
                  onChange={(e) => setNewForm({ ...newForm, lastName: e.target.value })}
                />
              </div>
            </div>
                <div className="space-y-2">
              <Label>E-mail *</Label>
              <Input
                type="email"
                value={newForm.email}
                onChange={(e) => setNewForm({ ...newForm, email: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Birth date</Label>
              <Input
                type="date"
                value={newForm.birthDate}
                onChange={(e) => setNewForm({ ...newForm, birthDate: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Venue *</Label>
              <Select value={newForm.venueId} onValueChange={(v) => setNewForm({ ...newForm, venueId: v })}>
                <SelectTrigger>
                  <SelectValue placeholder="Select venue" />
                </SelectTrigger>
                <SelectContent>
                  {venues.map((v) => (
                    <SelectItem key={v.venue_id} value={v.venue_id}>
                      {v.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Request type</Label>
              <Select
                value={newForm.requestType}
                onValueChange={(v) => setNewForm({ ...newForm, requestType: v as HREmployeeRequestType })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(['new', 'extension', 'change', 'ending'] as const).map((t) => (
                    <SelectItem key={t} value={t}>
                      {REQUEST_TYPE_LABELS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {newForm.requestType === 'new' && (
              <>
                <div className="space-y-2">
                  <Label>Employee type</Label>
                  <Select
                    value={newForm.employeeTypeId}
                    onValueChange={(v) => setNewForm({ ...newForm, employeeTypeId: v })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select" />
                    </SelectTrigger>
                    <SelectContent>
                      {employeeTypes
                        .filter((et) => et.employee_type_id != null && String(et.employee_type_id).trim() !== '')
                        .map((et) => (
                          <SelectItem key={et.employee_type_id} value={et.employee_type_id}>
                            {et.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Employment type</Label>
                    <Select
                      value={newForm.employmentType}
                      onValueChange={(v) => {
                        const employmentType = v as HREmploymentType
                        setNewForm({
                          ...newForm,
                          employmentType,
                          hoursPerWeek: employmentType === 'fulltime' ? '40' : employmentType === 'zero_hours' ? '' : newForm.hoursPerWeek,
                        })
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {EMPLOYMENT_TYPES.map((e) => (
                          <SelectItem key={e.value} value={e.value}>
                            {e.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Start date</Label>
                    <Input
                      type="date"
                      value={newForm.startDate}
                      onChange={(e) => setNewForm({ ...newForm, startDate: e.target.value })}
                    />
                  </div>
                </div>
                {newForm.employmentType === 'parttime' && (
                  <div className="space-y-2">
                    <Label>Hours/week (optional for part-time)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={39.5}
                      step={0.5}
                      placeholder="e.g. 24"
                      value={newForm.hoursPerWeek}
                      onChange={(e) => setNewForm({ ...newForm, hoursPerWeek: e.target.value })}
                    />
                  </div>
                )}
                {newForm.employmentType === 'fulltime' && (
                  <p className="text-sm text-muted-foreground">Full-time is 40 hours per week.</p>
                )}
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowNewModal(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => handleCreate()}
              disabled={
                !newForm.firstName ||
                !newForm.lastName ||
                !newForm.email ||
                !newForm.venueId ||
                actionLoading
              }
            >
              {actionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Detail / Reject Modal */}
      <Dialog open={!!selectedRequest} onOpenChange={(open) => !open && setSelectedRequest(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Request details</DialogTitle>
            <DialogDescription>
              {selectedRequest?.employee_first_name} {selectedRequest?.employee_last_name} — {selectedRequest && REQUEST_TYPE_LABELS[selectedRequest.request_type]}
            </DialogDescription>
          </DialogHeader>
          {selectedRequest && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 text-sm">
                <span className="text-muted-foreground">Status:</span>
                <Badge className={STATUS_COLORS[selectedRequest.status]}>{selectedRequest.status}</Badge>
                <span className="text-muted-foreground">Venue:</span>
                <span>{selectedRequest.venue_name ?? selectedRequest.venue_id}</span>
                <span className="text-muted-foreground">Loket status:</span>
                <span>{selectedRequest.loket_status ?? '—'}</span>
                <span className="text-muted-foreground">Created:</span>
                <span>{new Date(selectedRequest.created_at).toLocaleString('nl-NL')}</span>
              </div>
              {canApprove && selectedRequest.status === 'pending_approval' && (
                <div className="space-y-2 pt-4 border-t">
                  <Label>Rejection reason (required to reject)</Label>
                  <Input
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Reason for rejection…"
                  />
                  <div className="flex gap-2">
                    <Button
                      variant="default"
                      onClick={() => handleApprove(reqId(selectedRequest))}
                      disabled={actionLoading}
                    >
                      Approve
                    </Button>
                    <Button
                      variant="destructive"
                      onClick={() => handleReject(reqId(selectedRequest))}
                      disabled={!rejectReason.trim() || actionLoading}
                    >
                      Reject
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
