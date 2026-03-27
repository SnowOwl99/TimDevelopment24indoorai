'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AgGridReact } from 'ag-grid-react'
import type { ColDef, ValueFormatterParams, RowClickedEvent, ICellRendererParams } from 'ag-grid-community'
import '@/lib/ag-grid-setup'
import 'ag-grid-community/styles/ag-grid.css'
import 'ag-grid-community/styles/ag-theme-quartz.css'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Loader2, RotateCw, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { HREmployeeRequest, HREmployeeRequestCreateRequest, Venue } from '@/lib/api/types'
import { apiClient } from '@/lib/api/client'
import {
  REQUEST_TYPE_LABELS,
  STATUS_BADGE_VARIANTS,
  LOKET_STATUS_LABELS,
  EMPLOYMENT_TYPE_LABELS,
} from '../constants'
import { RequestDetailPanel } from './request-detail-panel'

function useIsDark() {
  const [dark, setDark] = useState(false)
  useEffect(() => {
    const check = () => setDark(document.documentElement.classList.contains('dark'))
    check()
    const obs = new MutationObserver(check)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => obs.disconnect()
  }, [])
  return dark
}

const APPROVAL_BADGE: Record<string, string> = STATUS_BADGE_VARIANTS

const LOKET_BADGE: Record<string, string> = {
  invulformulier_verstuurd: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  invulformulier_ingevuld: 'bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300',
  invulformulier_fout: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
  contract_aangemaakt: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300',
  contract_verstuurd: 'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300',
  bij_werknemer: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  bij_werkgever: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300',
  ondertekend: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
  contract_geweigerd: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
  werknemer_aangemaakt: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
  failed: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
}

function badgeCellRenderer(colorMap: Record<string, string>, labelMap?: Record<string, string>) {
  return (params: ICellRendererParams) => {
    const val = params.value as string | null | undefined
    if (!val) return '<span style="color:var(--ag-foreground-color,#999);font-size:11px">—</span>'
    const label = labelMap?.[val] ?? val.replace(/_/g, ' ')
    const cls = colorMap[val] ?? 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300'
    return `<span class="${cls}" style="display:inline-flex;align-items:center;border-radius:9999px;padding:1px 8px;font-size:11px;font-weight:500;white-space:nowrap">${label}</span>`
  }
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleDateString('nl-NL', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch {
    return iso
  }
}

interface RequestOverviewProps {
  requests: HREmployeeRequest[]
  venues: Venue[]
  isLoading: boolean
  onRefresh: () => void
}

export function RequestOverview({ requests, venues, isLoading, onRefresh }: RequestOverviewProps) {
  const isDark = useIsDark()
  const gridRef = useRef<AgGridReact>(null)
  const [selectedRequest, setSelectedRequest] = useState<HREmployeeRequest | null>(null)
  const [polling, setPolling] = useState(false)
  const [showNewDialog, setShowNewDialog] = useState(false)
  const [newForm, setNewForm] = useState<Partial<HREmployeeRequestCreateRequest>>({
    request_type: 'new',
    employment_type: 'parttime',
  })
  const [createError, setCreateError] = useState<string | null>(null)
  const queryClient = useQueryClient()

  const employeeTypesQuery = useQuery({
    queryKey: ['hr', 'employee-types'],
    queryFn: () => apiClient.hr.getEmployeeTypes(),
    staleTime: 5 * 60 * 1000,
  })

  const createMutation = useMutation({
    mutationFn: (data: HREmployeeRequestCreateRequest) => apiClient.hr.createRequest(data),
    onSuccess: () => {
      setShowNewDialog(false)
      setNewForm({ request_type: 'new', employment_type: 'parttime' })
      setCreateError(null)
      queryClient.invalidateQueries({ queryKey: ['hr', 'requests'] })
      onRefresh()
    },
    onError: (err: Error) => setCreateError(err.message),
  })

  const handleCreateSubmit = () => {
    if (!newForm.employee_first_name || !newForm.employee_last_name || !newForm.employee_email || !newForm.venue_id) {
      setCreateError('First name, last name, email, and venue are required.')
      return
    }
    setCreateError(null)
    createMutation.mutate(newForm as HREmployeeRequestCreateRequest)
  }

  const handlePollSignatures = async () => {
    setPolling(true)
    try {
      const eligible = requests.filter(
        (r) => r.loket_status && ['contract_verstuurd', 'bij_werknemer', 'bij_werkgever'].includes(r.loket_status)
      )
      await Promise.allSettled(eligible.map((r) => apiClient.hr.getSignatureStatus(r.request_id)))
      onRefresh()
    } finally {
      setPolling(false)
    }
  }

  const handleRowClicked = (e: RowClickedEvent<HREmployeeRequest>) => {
    if (e.data) setSelectedRequest(e.data)
  }

  const venueNameMap = useMemo(() => {
    const m = new Map<string, string>()
    for (const v of venues) m.set(v.venue_id, v.name)
    return m
  }, [venues])

  const columnDefs = useMemo<ColDef<HREmployeeRequest>[]>(() => [
    {
      headerName: 'Employee',
      flex: 1.2,
      minWidth: 160,
      filter: 'agTextColumnFilter',
      valueGetter: (p) => p.data ? `${p.data.employee_first_name} ${p.data.employee_last_name}` : '',
      cellStyle: { fontWeight: 500 },
    },
    {
      headerName: 'Email',
      field: 'employee_email',
      flex: 1,
      minWidth: 160,
      filter: 'agTextColumnFilter',
      valueFormatter: (p: ValueFormatterParams) => p.value || '—',
    },
    {
      headerName: 'Type',
      field: 'request_type',
      width: 120,
      filter: 'agSetColumnFilter',
      valueFormatter: (p: ValueFormatterParams) => REQUEST_TYPE_LABELS[p.value as keyof typeof REQUEST_TYPE_LABELS] ?? p.value,
    },
    {
      headerName: 'Venue',
      field: 'venue_id',
      flex: 1,
      minWidth: 140,
      filter: 'agSetColumnFilter',
      valueFormatter: (p: ValueFormatterParams) => {
        if (!p.value) return '—'
        return venueNameMap.get(p.value) ?? (p.data as HREmployeeRequest)?.venue_name ?? p.value
      },
      filterValueGetter: (p) => {
        const vid = p.data?.venue_id
        if (!vid) return ''
        return venueNameMap.get(vid) ?? p.data?.venue_name ?? vid
      },
    },
    {
      headerName: 'Approval',
      field: 'status',
      width: 150,
      filter: 'agSetColumnFilter',
      cellRenderer: badgeCellRenderer(APPROVAL_BADGE),
    },
    {
      headerName: 'Onboarding',
      field: 'loket_status',
      width: 160,
      filter: 'agSetColumnFilter',
      cellRenderer: badgeCellRenderer(LOKET_BADGE, LOKET_STATUS_LABELS),
    },
    {
      headerName: 'Submitted',
      field: 'created_at',
      width: 130,
      filter: 'agDateColumnFilter',
      sort: 'desc',
      valueFormatter: (p: ValueFormatterParams) => formatDate(p.value),
      filterParams: {
        comparator: (filterDate: Date, cellValue: string) => {
          if (!cellValue) return -1
          const cellDate = new Date(cellValue)
          cellDate.setHours(0, 0, 0, 0)
          filterDate.setHours(0, 0, 0, 0)
          return cellDate.getTime() - filterDate.getTime()
        },
      },
    },
  ], [venueNameMap])

  const defaultColDef = useMemo<ColDef>(() => ({
    sortable: true,
    filter: true,
    floatingFilter: true,
    resizable: true,
    suppressHeaderMenuButton: false,
  }), [])

  return (
    <>
      <div className="flex items-center gap-2 mb-3">
        <Button size="sm" onClick={() => setShowNewDialog(true)}>
          <Plus className="h-4 w-4 mr-1" />
          New Request
        </Button>
        <Button variant="outline" size="sm" onClick={handlePollSignatures} disabled={polling}>
          {polling ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <RotateCw className="h-4 w-4 mr-1" />}
          Poll Signatures
        </Button>
        <Button variant="outline" size="sm" onClick={onRefresh} disabled={isLoading}>
          {isLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <RotateCw className="h-4 w-4 mr-1" />}
          Refresh
        </Button>
        <span className="ml-auto text-xs text-muted-foreground">{requests.length} request{requests.length !== 1 ? 's' : ''}</span>
      </div>

      <div
        className={cn('w-full staff-mix-ag-grid', isDark ? 'ag-theme-quartz-dark' : 'ag-theme-quartz')}
        style={{ height: 'calc(100vh - 340px)', minHeight: 400 }}
      >
        <AgGridReact<HREmployeeRequest>
          ref={gridRef}
          rowData={requests}
          columnDefs={columnDefs}
          defaultColDef={defaultColDef}
          getRowId={(params) => params.data.request_id}
          onRowClicked={handleRowClicked}
          theme="legacy"
          animateRows
          suppressRowClickSelection
          pagination
          paginationPageSize={50}
          paginationPageSizeSelector={[25, 50, 100, 200]}
          overlayNoRowsTemplate="No requests found"
          loading={isLoading}
        />
      </div>

      <RequestDetailPanel
        request={selectedRequest}
        onClose={() => setSelectedRequest(null)}
        onRefresh={onRefresh}
      />

      <Dialog open={showNewDialog} onOpenChange={(open) => { setShowNewDialog(open); if (!open) setCreateError(null) }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl">New Employee Request</DialogTitle>
            <DialogDescription>Fill in the details below to create a new onboarding request.</DialogDescription>
          </DialogHeader>
          <div className="space-y-6 py-2">
            {/* Personal Info */}
            <fieldset className="space-y-4">
              <legend className="text-sm font-medium text-muted-foreground">Personal Information</legend>
              <div className="grid grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="nr-first" className="text-xs">First Name <span className="text-destructive">*</span></Label>
                  <Input
                    id="nr-first"
                    value={newForm.employee_first_name ?? ''}
                    onChange={(e) => setNewForm((p) => ({ ...p, employee_first_name: e.target.value }))}
                    placeholder="Jan"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="nr-last" className="text-xs">Last Name <span className="text-destructive">*</span></Label>
                  <Input
                    id="nr-last"
                    value={newForm.employee_last_name ?? ''}
                    onChange={(e) => setNewForm((p) => ({ ...p, employee_last_name: e.target.value }))}
                    placeholder="de Vries"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="nr-email" className="text-xs">Email <span className="text-destructive">*</span></Label>
                  <Input
                    id="nr-email"
                    type="email"
                    value={newForm.employee_email ?? ''}
                    onChange={(e) => setNewForm((p) => ({ ...p, employee_email: e.target.value }))}
                    placeholder="jan@example.com"
                  />
                </div>
              </div>
            </fieldset>

            {/* Assignment */}
            <fieldset className="space-y-4">
              <legend className="text-sm font-medium text-muted-foreground">Assignment</legend>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs">Venue <span className="text-destructive">*</span></Label>
                  <Select
                    value={newForm.venue_id ?? ''}
                    onValueChange={(v) => setNewForm((p) => ({ ...p, venue_id: v }))}
                  >
                    <SelectTrigger><SelectValue placeholder="Select venue" /></SelectTrigger>
                    <SelectContent>
                      {venues.map((v) => (
                        <SelectItem key={v.venue_id} value={v.venue_id}>{v.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Employee Type</Label>
                  <Select
                    value={newForm.employee_type_id ?? ''}
                    onValueChange={(v) => setNewForm((p) => ({ ...p, employee_type_id: v }))}
                  >
                    <SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger>
                    <SelectContent>
                      {(employeeTypesQuery.data ?? []).map((t) => (
                        <SelectItem key={t.employee_type_id} value={t.employee_type_id}>{t.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </fieldset>

            {/* Employment Details */}
            <fieldset className="space-y-4">
              <legend className="text-sm font-medium text-muted-foreground">Employment Details</legend>
              <div className="grid grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs">Employment Type</Label>
                  <Select
                    value={newForm.employment_type ?? ''}
                    onValueChange={(v) => setNewForm((p) => ({ ...p, employment_type: v as 'fulltime' | 'parttime' | 'zero_hours' }))}
                  >
                    <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(EMPLOYMENT_TYPE_LABELS).map(([k, v]) => (
                        <SelectItem key={k} value={k}>{v}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="nr-start" className="text-xs">Start Date</Label>
                  <Input
                    id="nr-start"
                    type="date"
                    value={newForm.start_date ?? ''}
                    onChange={(e) => setNewForm((p) => ({ ...p, start_date: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="nr-hours" className="text-xs">Hours / Week</Label>
                  <Input
                    id="nr-hours"
                    type="number"
                    min={0}
                    max={40}
                    value={newForm.hours_per_week ?? ''}
                    onChange={(e) => setNewForm((p) => ({ ...p, hours_per_week: e.target.value ? Number(e.target.value) : undefined }))}
                    placeholder="e.g. 16"
                  />
                </div>
              </div>
            </fieldset>

            {createError && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
                <span className="shrink-0">&#9888;</span>
                {createError}
              </div>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowNewDialog(false)}>Cancel</Button>
            <Button onClick={handleCreateSubmit} disabled={createMutation.isPending}>
              {createMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Create Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
