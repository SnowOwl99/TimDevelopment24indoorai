'use client'

import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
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
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Loader2, Plus, Trash2, Settings2, AlertCircle, Pencil } from 'lucide-react'
import type { Venue, HREmployeeType } from '@/lib/api/types'
import { REQUEST_TYPE_LABELS } from '../constants'

interface EmployeeConfigPanelProps {
  venues: Venue[]
}

const LEVEL_LABELS: Record<string, string> = {
  VM: 'Venue Manager',
  AVM: 'Asst. Venue Manager',
  RM: 'Regional Manager',
  CM: 'Country Manager',
  MD: 'Managing Director',
}

export function EmployeeConfigPanel({ venues }: EmployeeConfigPanelProps) {
  const { hasPermission } = usePermissions()
  const canWrite = hasPermission('hr-config.write')
  const queryClient = useQueryClient()

  const typesQuery = useQuery({
    queryKey: ['hr', 'employee-types'],
    queryFn: () => apiClient.hr.getEmployeeTypes(),
  })
  const types = typesQuery.data ?? []

  const [expandedTypes, setExpandedTypes] = useState<string[]>([])
  const [showAddType, setShowAddType] = useState(false)
  const [newTypeName, setNewTypeName] = useState('')
  const [newTypeDesc, setNewTypeDesc] = useState('')
  const [createTypeError, setCreateTypeError] = useState<string | null>(null)

  const [editingType, setEditingType] = useState<HREmployeeType | null>(null)
  const [editName, setEditName] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [editActive, setEditActive] = useState(true)
  const [editTypeError, setEditTypeError] = useState<string | null>(null)

  const openEditDialog = (et: HREmployeeType) => {
    setEditingType(et)
    setEditName(et.name)
    setEditDesc(et.description ?? '')
    setEditActive(et.is_active !== false)
    setEditTypeError(null)
  }

  const createTypeMut = useMutation({
    mutationFn: () => apiClient.hr.createEmployeeType({ name: newTypeName.trim(), description: newTypeDesc.trim() || undefined }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr', 'employee-types'] })
      setShowAddType(false)
      setNewTypeName('')
      setNewTypeDesc('')
      setCreateTypeError(null)
    },
    onError: (err: Error) => setCreateTypeError(err.message),
  })

  const updateTypeMut = useMutation({
    mutationFn: () =>
      apiClient.hr.updateEmployeeType(editingType!.employee_type_id, {
        name: editName.trim(),
        description: editDesc.trim() || undefined,
        is_active: editActive,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr', 'employee-types'] })
      setEditingType(null)
      setEditTypeError(null)
    },
    onError: (err: Error) => setEditTypeError(err.message),
  })

  const handleCreateType = () => {
    if (!newTypeName.trim()) {
      setCreateTypeError('Name is required.')
      return
    }
    setCreateTypeError(null)
    createTypeMut.mutate()
  }

  const handleUpdateType = () => {
    if (!editName.trim()) {
      setEditTypeError('Name is required.')
      return
    }
    setEditTypeError(null)
    updateTypeMut.mutate()
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">Employee Configuration</h3>
          <p className="text-sm text-muted-foreground">
            Configure role permissions, function mappings, and salary tables per employee type
          </p>
        </div>
        {canWrite && (
          <Button size="sm" onClick={() => setShowAddType(true)}>
            <Plus className="h-4 w-4 mr-1.5" />
            Add Employee Type
          </Button>
        )}
      </div>

      {typesQuery.isLoading ? (
        <div className="flex items-center gap-2 py-8 justify-center">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span className="text-muted-foreground">Loading employee types...</span>
        </div>
      ) : types.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="pt-6">
            <div className="text-center py-8 space-y-2">
              <Settings2 className="h-8 w-8 mx-auto text-muted-foreground/50" />
              <p className="text-muted-foreground">No employee types configured yet.</p>
              {canWrite && (
                <Button variant="outline" size="sm" onClick={() => setShowAddType(true)}>
                  <Plus className="h-4 w-4 mr-1" />
                  Create your first employee type
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      ) : (
        <Accordion
          type="multiple"
          value={expandedTypes}
          onValueChange={(val) => setExpandedTypes(Array.isArray(val) ? val : [val].filter(Boolean))}
        >
          {types.map((et) => (
            <AccordionItem key={et.employee_type_id} value={et.employee_type_id}>
              <div className="flex items-center">
                <AccordionTrigger className="px-4 hover:no-underline flex-1 min-w-0">
                  <div className="flex items-center gap-3 w-full">
                    <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary/10 text-primary shrink-0">
                      <Settings2 className="h-4 w-4" />
                    </div>
                    <div className="flex-1 text-left min-w-0">
                      <span className="font-semibold">{et.name}</span>
                      {et.description && (
                        <span className="text-muted-foreground text-sm ml-2 hidden sm:inline">{et.description}</span>
                      )}
                    </div>
                    <Badge variant={et.is_active !== false ? 'default' : 'secondary'} className="shrink-0">
                      {et.is_active !== false ? 'Active' : 'Inactive'}
                    </Badge>
                  </div>
                </AccordionTrigger>
                {canWrite && (
                  <button
                    type="button"
                    className="shrink-0 h-7 w-7 mr-4 inline-flex items-center justify-center rounded-md hover:bg-accent"
                    onClick={() => openEditDialog(et)}
                  >
                    <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                  </button>
                )}
              </div>
              <AccordionContent className="px-4 space-y-4 pb-4">
                <RolePermissionsSection employeeTypeId={et.employee_type_id} canWrite={canWrite} />
                <FunctionMappingsSection employeeTypeId={et.employee_type_id} venues={venues} canWrite={canWrite} />
                <SalaryMappingsSection employeeTypeId={et.employee_type_id} canWrite={canWrite} />
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}

      {/* Add Employee Type Dialog */}
      <Dialog open={showAddType} onOpenChange={(open) => { setShowAddType(open); if (!open) { setCreateTypeError(null); setNewTypeName(''); setNewTypeDesc('') } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-xl">Add Employee Type</DialogTitle>
            <DialogDescription>
              Create a new employee type. You can configure permissions, function mappings, and salary tables after creation.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="et-name" className="text-xs">Name <span className="text-destructive">*</span></Label>
              <Input
                id="et-name"
                value={newTypeName}
                onChange={(e) => setNewTypeName(e.target.value)}
                placeholder="e.g. Fulltime, Parttime, Oproepkracht"
                autoFocus
                onKeyDown={(e) => e.key === 'Enter' && handleCreateType()}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="et-desc" className="text-xs">Description</Label>
              <Input
                id="et-desc"
                value={newTypeDesc}
                onChange={(e) => setNewTypeDesc(e.target.value)}
                placeholder="Short description of this employee type"
              />
            </div>
            {createTypeError && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {createTypeError}
              </div>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowAddType(false)}>Cancel</Button>
            <Button onClick={handleCreateType} disabled={createTypeMut.isPending}>
              {createTypeMut.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Create Employee Type
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Employee Type Dialog */}
      <Dialog open={!!editingType} onOpenChange={(open) => { if (!open) { setEditingType(null); setEditTypeError(null) } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-xl">Edit Employee Type</DialogTitle>
            <DialogDescription>
              Update the name, description, or active status of this employee type.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="edit-et-name" className="text-xs">Name <span className="text-destructive">*</span></Label>
              <Input
                id="edit-et-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                autoFocus
                onKeyDown={(e) => e.key === 'Enter' && handleUpdateType()}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-et-desc" className="text-xs">Description</Label>
              <Input
                id="edit-et-desc"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                placeholder="Short description of this employee type"
              />
            </div>
            <div className="flex items-center gap-3">
              <Label htmlFor="edit-et-active" className="text-xs">Active</Label>
              <button
                id="edit-et-active"
                type="button"
                role="switch"
                aria-checked={editActive}
                onClick={() => setEditActive(!editActive)}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${editActive ? 'bg-primary' : 'bg-muted'}`}
              >
                <span className={`pointer-events-none block h-4 w-4 rounded-full bg-background shadow-lg transition-transform ${editActive ? 'translate-x-4' : 'translate-x-0'}`} />
              </button>
              <span className="text-xs text-muted-foreground">{editActive ? 'Active' : 'Inactive'}</span>
            </div>
            {editTypeError && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {editTypeError}
              </div>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setEditingType(null)}>Cancel</Button>
            <Button onClick={handleUpdateType} disabled={updateTypeMut.isPending}>
              {updateTypeMut.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function RolePermissionsSection({ employeeTypeId, canWrite }: { employeeTypeId: string; canWrite: boolean }) {
  const queryClient = useQueryClient()
  const [showAdd, setShowAdd] = useState(false)
  const [form, setForm] = useState({
    request_type: 'new',
    min_requester_level: 'VM',
    min_approver_level: 'RM',
  })

  const permsQuery = useQuery({
    queryKey: ['hr', 'request-permissions', employeeTypeId],
    queryFn: () => apiClient.hr.getRequestPermissions({ employee_type_id: employeeTypeId }),
  })
  const permissions = permsQuery.data ?? []

  const createMut = useMutation({
    mutationFn: () =>
      apiClient.hr.createRequestPermission({
        employee_type_id: employeeTypeId,
        ...form,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr', 'request-permissions', employeeTypeId] })
      setShowAdd(false)
    },
  })

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiClient.hr.deleteRequestPermission(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr', 'request-permissions', employeeTypeId] })
    },
  })

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm">Role Permissions</CardTitle>
          {canWrite && (
            <Button size="sm" variant="ghost" onClick={() => setShowAdd(true)}>
              <Plus className="h-3 w-3 mr-1" />
              Add
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {permsQuery.isLoading ? (
          <div className="flex items-center gap-2 py-4 justify-center">
            <Loader2 className="h-4 w-4 animate-spin" />
          </div>
        ) : permissions.length === 0 ? (
          <p className="text-sm text-muted-foreground py-2">No permissions configured.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Request Type</TableHead>
                <TableHead>Min. Requester Level</TableHead>
                <TableHead>Min. Approver Level</TableHead>
                {canWrite && <TableHead className="w-10" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {permissions.map((p) => (
                <TableRow key={p.permission_id}>
                  <TableCell>{REQUEST_TYPE_LABELS[p.request_type as keyof typeof REQUEST_TYPE_LABELS] ?? p.request_type}</TableCell>
                  <TableCell>{LEVEL_LABELS[p.min_requester_level] ?? p.min_requester_level} and up</TableCell>
                  <TableCell>{LEVEL_LABELS[p.min_approver_level] ?? p.min_approver_level} and up</TableCell>
                  {canWrite && (
                    <TableCell>
                      <Button variant="ghost" size="sm" onClick={() => deleteMut.mutate(p.permission_id)} disabled={deleteMut.isPending}>
                        <Trash2 className="h-3 w-3 text-muted-foreground hover:text-destructive" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        <Dialog open={showAdd} onOpenChange={setShowAdd}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="text-lg">Add Role Permission</DialogTitle>
              <DialogDescription>
                Define which venue role levels can request and approve employee changes of this type.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Request Type</Label>
                <Select value={form.request_type} onValueChange={(v) => setForm({ ...form, request_type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(REQUEST_TYPE_LABELS).map(([k, v]) => (
                      <SelectItem key={k} value={k}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs">Min. Requester Level</Label>
                  <Select value={form.min_requester_level} onValueChange={(v) => setForm({ ...form, min_requester_level: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(LEVEL_LABELS).map(([k, v]) => (
                        <SelectItem key={k} value={k}>{v}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Min. Approver Level</Label>
                  <Select value={form.min_approver_level} onValueChange={(v) => setForm({ ...form, min_approver_level: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {['RM', 'CM', 'MD'].map((k) => (
                        <SelectItem key={k} value={k}>{LEVEL_LABELS[k]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
              <Button onClick={() => createMut.mutate()} disabled={createMut.isPending}>
                {createMut.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Save Permission
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  )
}

function FunctionMappingsSection({
  employeeTypeId,
  venues,
  canWrite,
}: {
  employeeTypeId: string
  venues: Venue[]
  canWrite: boolean
}) {
  const queryClient = useQueryClient()
  const [showAdd, setShowAdd] = useState(false)
  const [form, setForm] = useState({ venue_id: '', loket_function_key: '', loket_function_name: '' })

  const mappingsQuery = useQuery({
    queryKey: ['hr', 'function-mappings', employeeTypeId],
    queryFn: () => apiClient.hr.getFunctionMappings({ employee_type_id: employeeTypeId }),
  })
  const mappings = mappingsQuery.data ?? []

  const nlNonFranchiseVenues = venues.filter((v) => v.country_code === 'NL' && !v.is_franchise)

  const functionsQuery = useQuery({
    queryKey: ['hr', 'venue-loket-functions', form.venue_id],
    queryFn: () => apiClient.hr.getLoketFunctionsForVenue(form.venue_id),
    enabled: !!form.venue_id,
    staleTime: 5 * 60 * 1000,
  })
  const loketFunctions = functionsQuery.data?.data ?? []
  const employerMapped = functionsQuery.data?.employer_mapped ?? true

  const handleVenueChange = (venueId: string) => {
    setForm({ venue_id: venueId, loket_function_key: '', loket_function_name: '' })
  }

  const handleFunctionSelect = (extFunctionId: string) => {
    const fn = loketFunctions.find((f) => f.external_function_id === extFunctionId)
    setForm((prev) => ({
      ...prev,
      loket_function_key: extFunctionId,
      loket_function_name: fn?.name ?? '',
    }))
  }

  const createMut = useMutation({
    mutationFn: () =>
      apiClient.hr.createFunctionMapping({
        employee_type_id: employeeTypeId,
        venue_id: form.venue_id,
        loket_function_key: form.loket_function_key,
        loket_function_name: form.loket_function_name || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr', 'function-mappings', employeeTypeId] })
      setShowAdd(false)
      setForm({ venue_id: '', loket_function_key: '', loket_function_name: '' })
    },
  })

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiClient.hr.deleteFunctionMapping(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr', 'function-mappings', employeeTypeId] })
    },
  })

  const noLoketMapping = form.venue_id && !functionsQuery.isLoading && !employerMapped

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm">Function Mappings (NL non-franchise)</CardTitle>
          {canWrite && (
            <Button size="sm" variant="ghost" onClick={() => setShowAdd(true)}>
              <Plus className="h-3 w-3 mr-1" />
              Add
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {mappingsQuery.isLoading ? (
          <div className="flex items-center gap-2 py-4 justify-center">
            <Loader2 className="h-4 w-4 animate-spin" />
          </div>
        ) : mappings.length === 0 ? (
          <p className="text-sm text-muted-foreground py-2">No function mappings configured.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Venue</TableHead>
                <TableHead>Loket Function Key</TableHead>
                <TableHead>Function Name</TableHead>
                {canWrite && <TableHead className="w-10" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {mappings.map((m) => {
                const venue = venues.find((v) => v.venue_id === m.venue_id)
                return (
                  <TableRow key={m.mapping_id}>
                    <TableCell>{venue?.name ?? m.venue_id}</TableCell>
                    <TableCell className="font-mono text-xs">{m.loket_function_key}</TableCell>
                    <TableCell>{m.loket_function_name ?? '—'}</TableCell>
                    {canWrite && (
                      <TableCell>
                        <Button variant="ghost" size="sm" onClick={() => deleteMut.mutate(m.mapping_id)} disabled={deleteMut.isPending}>
                          <Trash2 className="h-3 w-3 text-muted-foreground hover:text-destructive" />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}

        <Dialog open={showAdd} onOpenChange={(open) => {
          setShowAdd(open)
          if (!open) setForm({ venue_id: '', loket_function_key: '', loket_function_name: '' })
        }}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="text-lg">Add Function Mapping</DialogTitle>
              <DialogDescription>
                Select a venue to load its available Loket functions, then pick the function for this employee type.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Venue <span className="text-destructive">*</span></Label>
                <Select value={form.venue_id} onValueChange={handleVenueChange}>
                  <SelectTrigger><SelectValue placeholder="Select NL non-franchise venue" /></SelectTrigger>
                  <SelectContent>
                    {nlNonFranchiseVenues.map((v) => (
                      <SelectItem key={v.venue_id} value={v.venue_id}>{v.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {noLoketMapping && (
                <div className="flex items-center gap-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-300 text-sm">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  This venue has no Loket employer mapping. Set one up in Venue Management first.
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs">Loket Function <span className="text-destructive">*</span></Label>
                {functionsQuery.isLoading ? (
                  <div className="flex items-center gap-2 h-10 px-3 border rounded-md text-sm text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Loading functions...
                  </div>
                ) : loketFunctions.length > 0 ? (
                  <Select value={form.loket_function_key} onValueChange={handleFunctionSelect}>
                    <SelectTrigger><SelectValue placeholder="Select function" /></SelectTrigger>
                    <SelectContent>
                      {loketFunctions.map((fn) => (
                        <SelectItem key={fn.external_function_id} value={fn.external_function_id}>
                          {fn.name}{fn.code ? ` (${fn.code})` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    value={form.loket_function_key}
                    onChange={(e) => setForm({ ...form, loket_function_key: e.target.value })}
                    placeholder={form.venue_id ? 'No functions found — enter key manually' : 'Select a venue first'}
                    className="font-mono text-sm"
                    disabled={!form.venue_id}
                  />
                )}
              </div>

              {form.loket_function_name && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Function Name</Label>
                  <Input value={form.loket_function_name} readOnly className="bg-muted/50" />
                </div>
              )}
            </div>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
              <Button
                onClick={() => createMut.mutate()}
                disabled={createMut.isPending || !form.venue_id || !form.loket_function_key}
              >
                {createMut.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Save Mapping
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  )
}

function SalaryMappingsSection({ employeeTypeId, canWrite }: { employeeTypeId: string; canWrite: boolean }) {
  const queryClient = useQueryClient()
  const [showAdd, setShowAdd] = useState(false)
  const [form, setForm] = useState({
    age_from: '14',
    age_to: '15',
    base_salary: '',
    holiday_money: '0',
    holiday_pay: '0',
  })

  const salaryQuery = useQuery({
    queryKey: ['hr', 'salary-mappings', employeeTypeId],
    queryFn: () => apiClient.hr.getSalaryMappings({ employee_type_id: employeeTypeId }),
  })
  const salaries = salaryQuery.data ?? []

  const createMut = useMutation({
    mutationFn: () =>
      apiClient.hr.createSalaryMapping({
        employee_type_id: employeeTypeId,
        age_from: parseInt(form.age_from, 10),
        age_to: parseInt(form.age_to, 10),
        base_salary: parseFloat(form.base_salary),
        holiday_money: parseFloat(form.holiday_money) || 0,
        holiday_pay: parseFloat(form.holiday_pay) || 0,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr', 'salary-mappings', employeeTypeId] })
      setShowAdd(false)
      setForm({ age_from: '14', age_to: '15', base_salary: '', holiday_money: '0', holiday_pay: '0' })
    },
  })

  const fmt = (n: number) =>
    new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(n)

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm">Salary Mappings</CardTitle>
          {canWrite && (
            <Button size="sm" variant="ghost" onClick={() => setShowAdd(true)}>
              <Plus className="h-3 w-3 mr-1" />
              Add
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {salaryQuery.isLoading ? (
          <div className="flex items-center gap-2 py-4 justify-center">
            <Loader2 className="h-4 w-4 animate-spin" />
          </div>
        ) : salaries.length === 0 ? (
          <p className="text-sm text-muted-foreground py-2">No salary mappings configured.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Age Range</TableHead>
                <TableHead>Base Salary</TableHead>
                <TableHead>Holiday Money</TableHead>
                <TableHead>Holiday Pay</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {salaries.map((s) => (
                <TableRow key={s.salary_mapping_id}>
                  <TableCell>{s.age_from}–{s.age_to}</TableCell>
                  <TableCell className="tabular-nums">{fmt(s.base_salary)}</TableCell>
                  <TableCell className="tabular-nums">{fmt(s.holiday_money)}</TableCell>
                  <TableCell className="tabular-nums">{fmt(s.holiday_pay)}</TableCell>
                  <TableCell>
                    <Badge variant={s.is_active ? 'default' : 'secondary'}>
                      {s.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        <Dialog open={showAdd} onOpenChange={setShowAdd}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="text-lg">Add Salary Mapping</DialogTitle>
              <DialogDescription>
                Define hourly salary rates for an age bracket. Rates are in EUR per hour.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <fieldset className="space-y-3">
                <legend className="text-sm font-medium text-muted-foreground">Age Range</legend>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs">From</Label>
                    <Input type="number" min={14} max={99} value={form.age_from} onChange={(e) => setForm({ ...form, age_from: e.target.value })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">To</Label>
                    <Input type="number" min={14} max={99} value={form.age_to} onChange={(e) => setForm({ ...form, age_to: e.target.value })} />
                  </div>
                </div>
              </fieldset>
              <Separator />
              <fieldset className="space-y-3">
                <legend className="text-sm font-medium text-muted-foreground">Hourly Rates (EUR)</legend>
                <div className="grid grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Base Salary <span className="text-destructive">*</span></Label>
                    <Input type="number" step="0.01" value={form.base_salary} onChange={(e) => setForm({ ...form, base_salary: e.target.value })} placeholder="4.85" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Holiday Money</Label>
                    <Input type="number" step="0.01" value={form.holiday_money} onChange={(e) => setForm({ ...form, holiday_money: e.target.value })} placeholder="0.00" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Holiday Pay</Label>
                    <Input type="number" step="0.01" value={form.holiday_pay} onChange={(e) => setForm({ ...form, holiday_pay: e.target.value })} placeholder="0.00" />
                  </div>
                </div>
              </fieldset>
            </div>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
              <Button onClick={() => createMut.mutate()} disabled={createMut.isPending || !form.base_salary}>
                {createMut.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Save Salary
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  )
}
