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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Loader2, Plus, Trash2, Download, Upload, FileText, RefreshCw } from 'lucide-react'
import type {
  Venue,
  HREmployeeType,
  HRContractTypeMapping,
  HRMasterTemplate,
  HRGeneratedTemplate,
} from '@/lib/api/types'

interface ContractManagementPanelProps {
  venues: Venue[]
}

const CONTRACT_TYPE_LABELS: Record<string, string> = {
  fulltime: 'Full-time',
  parttime: 'Part-time',
  zero_hours: '0-hours',
}

export function ContractManagementPanel({ venues }: ContractManagementPanelProps) {
  const [subTab, setSubTab] = useState<'mappings' | 'master' | 'generated'>('mappings')

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-semibold">Contract Management</h3>
        <p className="text-sm text-muted-foreground">
          Manage contract type mappings, master templates with salary placeholders, and generated templates
        </p>
      </div>

      <Tabs value={subTab} onValueChange={(v) => setSubTab(v as typeof subTab)}>
        <TabsList>
          <TabsTrigger value="mappings">Contract Type Mappings</TabsTrigger>
          <TabsTrigger value="master">Master Templates</TabsTrigger>
          <TabsTrigger value="generated">Generated Templates</TabsTrigger>
        </TabsList>

        <TabsContent value="mappings" className="mt-4">
          <ContractTypeMappingsTab venues={venues} />
        </TabsContent>

        <TabsContent value="master" className="mt-4">
          <MasterTemplatesTab />
        </TabsContent>

        <TabsContent value="generated" className="mt-4">
          <GeneratedTemplatesTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function ContractTypeMappingsTab({ venues }: { venues: Venue[] }) {
  const { hasPermission } = usePermissions()
  const canWrite = hasPermission('hr-config.write')
  const queryClient = useQueryClient()

  const [showAdd, setShowAdd] = useState(false)
  const [form, setForm] = useState({
    employee_type_id: '',
    venue_id: '',
    contract_type: 'fulltime',
    age_from: '14',
    age_to: '99',
    loket_template_id: '',
    template_name: '',
    description: '',
  })

  const typesQuery = useQuery({
    queryKey: ['hr', 'employee-types'],
    queryFn: () => apiClient.hr.getEmployeeTypes(),
  })
  const types = typesQuery.data ?? []

  const mappingsQuery = useQuery({
    queryKey: ['hr', 'contract-type-mappings'],
    queryFn: () => apiClient.hr.getContractTypeMappings(),
  })
  const mappings = mappingsQuery.data ?? []

  const createMut = useMutation({
    mutationFn: () =>
      apiClient.hr.createContractTypeMapping({
        employee_type_id: form.employee_type_id,
        venue_id: form.venue_id,
        contract_type: form.contract_type,
        age_from: parseInt(form.age_from, 10),
        age_to: parseInt(form.age_to, 10),
        loket_template_id: form.loket_template_id || null,
        template_name: form.template_name || null,
        description: form.description || null,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr', 'contract-type-mappings'] })
      setShowAdd(false)
    },
  })

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiClient.hr.deleteContractTypeMapping(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr', 'contract-type-mappings'] })
    },
  })

  const getTypeName = (id: string) => types.find((t) => t.employee_type_id === id)?.name ?? id
  const getVenueName = (id: string) => venues.find((v) => v.venue_id === id)?.name ?? id

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm">
            Contract Type Mappings
            <span className="text-muted-foreground font-normal ml-2">
              ({mappings.length})
            </span>
          </CardTitle>
          {canWrite && (
            <Button size="sm" variant="outline" onClick={() => setShowAdd(true)}>
              <Plus className="h-3 w-3 mr-1" />
              Add Mapping
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {mappingsQuery.isLoading ? (
          <div className="flex items-center gap-2 py-6 justify-center">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span className="text-muted-foreground text-sm">Loading...</span>
          </div>
        ) : mappings.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-6">No contract type mappings configured.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Employee Type</TableHead>
                <TableHead>Venue</TableHead>
                <TableHead>Contract Type</TableHead>
                <TableHead>Age Range</TableHead>
                <TableHead>Loket Template</TableHead>
                <TableHead>Template Name</TableHead>
                {canWrite && <TableHead className="w-10" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {mappings.map((m) => (
                <TableRow key={m.mapping_id}>
                  <TableCell>{getTypeName(m.employee_type_id)}</TableCell>
                  <TableCell>{getVenueName(m.venue_id)}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{CONTRACT_TYPE_LABELS[m.contract_type] ?? m.contract_type}</Badge>
                  </TableCell>
                  <TableCell>{m.age_from}–{m.age_to}</TableCell>
                  <TableCell className="font-mono text-xs">{m.loket_template_id ?? '—'}</TableCell>
                  <TableCell>{m.template_name ?? '—'}</TableCell>
                  {canWrite && (
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => deleteMut.mutate(m.mapping_id)}
                        disabled={deleteMut.isPending}
                      >
                        <Trash2 className="h-3 w-3" />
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
              <DialogTitle>Add Contract Type Mapping</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <Label>Employee Type</Label>
                <Select value={form.employee_type_id} onValueChange={(v) => setForm({ ...form, employee_type_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger>
                  <SelectContent>
                    {types.map((t) => (
                      <SelectItem key={t.employee_type_id} value={t.employee_type_id}>{t.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Venue</Label>
                <Select value={form.venue_id} onValueChange={(v) => setForm({ ...form, venue_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Select venue" /></SelectTrigger>
                  <SelectContent>
                    {venues.map((v) => (
                      <SelectItem key={v.venue_id} value={v.venue_id}>{v.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Contract Type</Label>
                <Select value={form.contract_type} onValueChange={(v) => setForm({ ...form, contract_type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(CONTRACT_TYPE_LABELS).map(([k, v]) => (
                      <SelectItem key={k} value={k}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Age From</Label>
                  <Input type="number" min={14} max={99} value={form.age_from} onChange={(e) => setForm({ ...form, age_from: e.target.value })} />
                </div>
                <div>
                  <Label>Age To</Label>
                  <Input type="number" min={14} max={99} value={form.age_to} onChange={(e) => setForm({ ...form, age_to: e.target.value })} />
                </div>
              </div>
              <div>
                <Label>Loket Template ID (optional)</Label>
                <Input value={form.loket_template_id} onChange={(e) => setForm({ ...form, loket_template_id: e.target.value })} placeholder="UUID from Loket" />
              </div>
              <div>
                <Label>Template Name (optional)</Label>
                <Input value={form.template_name} onChange={(e) => setForm({ ...form, template_name: e.target.value })} />
              </div>
              <div>
                <Label>Description (optional)</Label>
                <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
            </div>
            <DialogFooter>
              <Button
                onClick={() => createMut.mutate()}
                disabled={createMut.isPending || !form.employee_type_id || !form.venue_id}
              >
                {createMut.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                Save
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  )
}

function MasterTemplatesTab() {
  const { hasPermission } = usePermissions()
  const canWrite = hasPermission('hr-config.write')
  const queryClient = useQueryClient()

  const [showAdd, setShowAdd] = useState(false)
  const [form, setForm] = useState({ name: '', contract_type: 'fulltime', category: '', description: '' })

  const templatesQuery = useQuery({
    queryKey: ['hr', 'master-templates'],
    queryFn: () => apiClient.hr.getMasterTemplates(),
  })
  const templates = templatesQuery.data ?? []

  const createMut = useMutation({
    mutationFn: () =>
      apiClient.hr.createMasterTemplate({
        name: form.name,
        contract_type: form.contract_type,
        category: form.category || undefined,
        description: form.description || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr', 'master-templates'] })
      setShowAdd(false)
      setForm({ name: '', contract_type: 'fulltime', category: '', description: '' })
    },
  })

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiClient.hr.deleteMasterTemplate(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr', 'master-templates'] })
    },
  })

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-sm">
              Master Templates
              <span className="text-muted-foreground font-normal ml-2">({templates.length})</span>
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-1">
              DOCX templates with custom salary placeholders: {'{{baseSalary}}'}, {'{{holidayPay}}'}, {'{{holidayMoney}}'}, {'{{TotalSalaryHourly}}'}
            </p>
          </div>
          {canWrite && (
            <Button size="sm" variant="outline" onClick={() => setShowAdd(true)}>
              <Plus className="h-3 w-3 mr-1" />
              Add Template
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {templatesQuery.isLoading ? (
          <div className="flex items-center gap-2 py-6 justify-center">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span className="text-muted-foreground text-sm">Loading...</span>
          </div>
        ) : templates.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-6">No master templates uploaded.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Contract Type</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created</TableHead>
                {canWrite && <TableHead className="w-10" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {templates.map((t) => (
                <TableRow key={t.master_template_id}>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-muted-foreground" />
                      {t.name}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{CONTRACT_TYPE_LABELS[t.contract_type] ?? t.contract_type}</Badge>
                  </TableCell>
                  <TableCell>{t.category ?? '—'}</TableCell>
                  <TableCell>
                    <Badge variant={t.is_active ? 'default' : 'secondary'}>
                      {t.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </TableCell>
                  <TableCell>{new Date(t.created_at).toLocaleDateString('nl-NL')}</TableCell>
                  {canWrite && (
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => deleteMut.mutate(t.master_template_id)}
                        disabled={deleteMut.isPending}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        <Dialog open={showAdd} onOpenChange={setShowAdd}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add Master Template</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <Label>Name</Label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Standard Contract 2026-H1" />
              </div>
              <div>
                <Label>Contract Type</Label>
                <Select value={form.contract_type} onValueChange={(v) => setForm({ ...form, contract_type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(CONTRACT_TYPE_LABELS).map(([k, v]) => (
                      <SelectItem key={k} value={k}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Category (optional)</Label>
                <Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
              </div>
              <div>
                <Label>Description (optional)</Label>
                <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
            </div>
            <DialogFooter>
              <Button onClick={() => createMut.mutate()} disabled={createMut.isPending || !form.name}>
                {createMut.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                Create
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  )
}

function GeneratedTemplatesTab() {
  const templatesQuery = useQuery({
    queryKey: ['hr', 'generated-templates'],
    queryFn: () => apiClient.hr.getGeneratedTemplates(),
  })
  const templates = templatesQuery.data ?? []

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm">
            Generated Templates
            <span className="text-muted-foreground font-normal ml-2">({templates.length})</span>
          </CardTitle>
          <Button
            size="sm"
            variant="outline"
            onClick={() => templatesQuery.refetch()}
            disabled={templatesQuery.isRefetching}
          >
            <RefreshCw className={`h-3 w-3 mr-1 ${templatesQuery.isRefetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {templatesQuery.isLoading ? (
          <div className="flex items-center gap-2 py-6 justify-center">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span className="text-muted-foreground text-sm">Loading...</span>
          </div>
        ) : templates.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-6">
            No generated templates yet. Generate templates from a master template with active salary mappings.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Version</TableHead>
                <TableHead>Age Range</TableHead>
                <TableHead>Base Salary</TableHead>
                <TableHead>Holiday Money</TableHead>
                <TableHead>Holiday Pay</TableHead>
                <TableHead>Total Hourly</TableHead>
                <TableHead>Pushed to Loket</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {templates.map((g) => (
                <TableRow key={g.generated_template_id}>
                  <TableCell className="font-medium">{g.version_label}</TableCell>
                  <TableCell>{g.age_from}–{g.age_to}</TableCell>
                  <TableCell>EUR {g.base_salary.toFixed(2)}</TableCell>
                  <TableCell>EUR {g.holiday_money.toFixed(2)}</TableCell>
                  <TableCell>EUR {g.holiday_pay.toFixed(2)}</TableCell>
                  <TableCell className="font-semibold">EUR {g.total_salary_hourly.toFixed(2)}</TableCell>
                  <TableCell>
                    {g.pushed_to_loket_at ? (
                      <Badge variant="default">
                        {new Date(g.pushed_to_loket_at).toLocaleDateString('nl-NL')}
                      </Badge>
                    ) : (
                      <Badge variant="secondary">Not pushed</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={g.is_active ? 'default' : 'secondary'}>
                      {g.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}
