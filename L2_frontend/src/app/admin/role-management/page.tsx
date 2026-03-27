'use client'

/**
 * Role Management Page
 * CRUD interface for managing roles and permissions
 */

import { useState, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Search, Plus, Edit, Trash2, Shield, X, Grid3x3, List, Loader2, Key, Sparkles, ChevronDown, ChevronUp, Building2, Database, Users } from 'lucide-react'
import type { Role, Department, Permission, RoleAssignmentRule } from '@/lib/api/types'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { useTranslation } from 'react-i18next'

export default function RoleManagementPage() {
  const { t } = useTranslation()
  const { hasPermission, permissions: userPermissions } = usePermissions()
  const [searchQuery, setSearchQuery] = useState('')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingRole, setEditingRole] = useState<Role | null>(null)
  const [viewMode, setViewMode] = useState<'gallery' | 'list'>('gallery')
  const [saving, setSaving] = useState(false)
  const [formData, setFormData] = useState<{
    role_key: string
    department_id: number | null
    display_name: string
    description: string
    is_active: boolean
    selectedPermissionIds: Set<number>
  }>({
    role_key: '',
    department_id: null,
    display_name: '',
    description: '',
    is_active: true,
    selectedPermissionIds: new Set(),
  })
  const [roleRules, setRoleRules] = useState<RoleAssignmentRule[]>([])
  const [loadingRules, setLoadingRules] = useState(false)
  const [editingRule, setEditingRule] = useState<RoleAssignmentRule | null>(null)
  const [expandedPermissionCategories, setExpandedPermissionCategories] = useState<Set<string>>(new Set())
  const [expandedPermissionResources, setExpandedPermissionResources] = useState<Set<string>>(new Set())
  const [newRule, setNewRule] = useState<{
    department: string
    job_title: string
    priority: number
    description: string
    is_active: boolean
  }>({
    department: '',
    job_title: '',
    priority: 100,
    description: '',
    is_active: true,
  })

  // Check permissions
  const canRead = hasPermission('roles.read')
  const canCreate = hasPermission('roles.create')
  const canUpdate = hasPermission('roles.update')
  const canDelete = hasPermission('roles.delete')
  const canManagePermissions = hasPermission('roles.manage_permissions')

  // Debug: Log permissions for troubleshooting
  useEffect(() => {
    console.log('Role Management - Current user permissions:', userPermissions)
    console.log('Role Management - canRead:', canRead)
    console.log('Role Management - has roles.read:', userPermissions.includes('roles.read'))
  }, [userPermissions, canRead])

  // Roles, departments, permissions: React Query (shared keys; only when user has roles.read)
  const STALE_MS = 5 * 60 * 1000
  const rolesQuery = useQuery({
    queryKey: ['admin', 'roles'],
    queryFn: () => apiClient.role.getAll({ limit: 1000 }),
    enabled: canRead && userPermissions.length > 0,
    staleTime: STALE_MS,
  })
  const departmentsQuery = useQuery({
    queryKey: ['admin', 'departments'],
    queryFn: () => apiClient.department.getAll(),
    enabled: canRead && userPermissions.length > 0,
    staleTime: STALE_MS,
  })
  const permissionsQuery = useQuery({
    queryKey: ['admin', 'permissions'],
    queryFn: () => apiClient.permission.getAll({ limit: 1000 }),
    enabled: canRead && userPermissions.length > 0,
    staleTime: STALE_MS,
  })
  const roles = rolesQuery.data?.roles ?? []
  const departments = departmentsQuery.data?.departments ?? []
  const permissions = permissionsQuery.data?.permissions ?? []
  const loading = rolesQuery.isLoading || departmentsQuery.isLoading || permissionsQuery.isLoading
  const loadData = () => {
    rolesQuery.refetch()
    departmentsQuery.refetch()
    permissionsQuery.refetch()
  }

  // Load rules when editing a role
  useEffect(() => {
    if (editingRole) {
      loadRoleRules(editingRole.role_id)
    } else {
      setRoleRules([])
      setEditingRule(null)
      setNewRule({
        department: '',
        job_title: '',
        priority: 100,
        description: '',
        is_active: true,
      })
    }
  }, [editingRole])

  async function loadRoleRules(roleId: number) {
    try {
      setLoadingRules(true)
      const result = await apiClient.roleAssignmentRule.getAll({ role_id: roleId })
      setRoleRules(result.rules)
    } catch (error) {
      console.error('Failed to load role rules:', error)
    } finally {
      setLoadingRules(false)
    }
  }

  const filteredRoles = roles.filter((role) =>
    role.role_key.toLowerCase().includes(searchQuery.toLowerCase()) ||
    role.display_name.toLowerCase().includes(searchQuery.toLowerCase())
  )

  // Group permissions by category for foldout UI: Admin | HR | Data | Finance | Departmental | Ops | Facilities | Other
  type PermissionCategory = 'admin' | 'hr' | 'data' | 'finance' | 'departmental' | 'ops' | 'facilities' | 'other'
  const PERMISSION_CATEGORY_ORDER: PermissionCategory[] = ['admin', 'hr', 'data', 'finance', 'departmental', 'ops', 'facilities', 'other']
  const getPermissionCategory = (resource: string, permissionKey?: string): PermissionCategory => {
    const key = (permissionKey || '').toLowerCase()
    if (key.startsWith('admin.')) return 'admin'
    const r = resource.toLowerCase()
    if (['roles', 'users', 'permissions', 'departments', 'admin', 'audit'].includes(r)) return 'admin'
    if (r === 'hr') return 'hr'
    if (['dashboards', 'kpis', 'reports', 'workforce', 'facilities-insights', 'ops-facilities-insights', 'data-pull', 'bdw', 'exact', 'spendcloud'].includes(r)) return 'data'
    if (['invoices', 'contracts'].includes(r)) return 'finance'
    if (['kanban'].includes(r)) return 'departmental'
    if (['ops-facilities-ticketing', 'ops'].includes(r)) return 'ops'
    if (['facilities-matrix', 'facilities', 'facilities-tickets'].includes(r)) return 'facilities'
    return 'other'
  }
  const getCategoryLabel = (cat: PermissionCategory): string => {
    const labels: Record<PermissionCategory, string> = {
      admin: 'Admin & RBAC',
      hr: 'HR permissions',
      data: 'Data permissions',
      finance: 'Finance',
      departmental: 'Departmental / operations',
      ops: 'Ops',
      facilities: 'Facilities',
      other: 'Other',
    }
    return labels[cat]
  }
  const getCategoryIcon = (cat: PermissionCategory) => {
    switch (cat) {
      case 'admin': return <Shield className="h-4 w-4 text-primary" />
      case 'hr': return <Users className="h-4 w-4 text-primary" />
      case 'data': return <Database className="h-4 w-4 text-primary" />
      case 'finance': return <Database className="h-4 w-4 text-primary" />
      case 'departmental': return <Building2 className="h-4 w-4 text-primary" />
      case 'ops': return <Building2 className="h-4 w-4 text-primary" />
      case 'facilities': return <Building2 className="h-4 w-4 text-primary" />
      default: return <Key className="h-4 w-4 text-primary" />
    }
  }
  const getResourceDisplayName = (resource: string): string => {
    const names: Record<string, string> = {
      roles: 'Role Management',
      users: 'User Management',
      permissions: 'Permission Management',
      departments: 'Department Management',
      admin: 'Admin (sessions, venues, job control, scope)',
      'admin.email': 'Email templates',
      'admin.mailing': 'Mailing rules',
      'admin.integrations': 'OAuth integrations',
      audit: 'Audit',
      dashboards: 'Dashboards',
      kpis: 'KPIs & Analytics',
      reports: 'Reports & Exports',
      workforce: 'Workforce',
      'facilities-insights': 'Facilities insights',
      'ops-facilities-insights': 'Ops facilities insights',
      kanban: 'Kanban',
      'facilities-matrix': 'Facilities matrix',
      'facilities-tickets': 'Facilities tickets',
      'ops-facilities-ticketing': 'Ops facilities ticketing',
      'data-pull': 'Data Pull',
      bdw: 'Bureau de Wit',
      exact: 'Exact Online',
      spendcloud: 'SpendCloud',
      invoices: 'Invoices',
      contracts: 'Contracts',
      hr: 'HR (employee management, config, overview)',
    }
    return names[resource] || resource.charAt(0).toUpperCase() + resource.slice(1)
  }
  const permissionsByCategoryAndResource = (): Record<PermissionCategory, Record<string, Permission[]>> => {
    const byCat: Record<PermissionCategory, Record<string, Permission[]>> = {
      admin: {},
      hr: {},
      data: {},
      finance: {},
      departmental: {},
      ops: {},
      facilities: {},
      other: {},
    }
    for (const p of permissions) {
      const resource = p.resource || p.permission_key.split('.')[0] || 'other'
      const cat = getPermissionCategory(resource, p.permission_key)
      if (!byCat[cat][resource]) byCat[cat][resource] = []
      byCat[cat][resource].push(p)
    }
    return byCat
  }
  const toggleCategory = (cat: string) => {
    setExpandedPermissionCategories((prev) => {
      const next = new Set(prev)
      if (next.has(cat)) next.delete(cat)
      else next.add(cat)
      return next
    })
  }
  const toggleResource = (key: string) => {
    setExpandedPermissionResources((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  if (!canRead) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground">
            {t('navigation.role_management', { defaultValue: 'Role Management' })}
          </h1>
          <p className="text-muted-foreground mt-2">
            {t('pages.roles.noPermission', { defaultValue: 'You do not have permission to view roles.' })}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">
            {t('navigation.role_management', { defaultValue: 'Role Management' })}
          </h1>
          <p className="text-muted-foreground mt-2">
            Manage user roles and their permissions
          </p>
        </div>
        {canCreate && (
          <Button
            onClick={() => {
              setShowCreateModal(true)
              setFormData({
                role_key: '',
                department_id: null,
                display_name: '',
                description: '',
                is_active: true,
                selectedPermissionIds: new Set(),
              })
            }}
          >
            <Plus className="h-4 w-4 mr-2" />
            Create Role
          </Button>
        )}
      </div>

      {/* Search and View Toggle */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex items-center gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Search roles..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="flex items-center gap-2 border rounded-md p-1">
              <Button
                variant={viewMode === 'gallery' ? 'default' : 'ghost'}
                size="sm"
                onClick={() => setViewMode('gallery')}
                className="h-8"
              >
                <Grid3x3 className="h-4 w-4" />
              </Button>
              <Button
                variant={viewMode === 'list' ? 'default' : 'ghost'}
                size="sm"
                onClick={() => setViewMode('list')}
                className="h-8"
              >
                <List className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Roles list */}
      {loading ? (
        <Card>
          <CardContent className="pt-6">
            <div className="text-center py-12">
              <p className="text-muted-foreground">Loading roles...</p>
            </div>
          </CardContent>
        </Card>
      ) : filteredRoles.length > 0 ? (
        viewMode === 'gallery' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredRoles.map((role) => (
              <Card key={role.role_id}>
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <CardTitle className="flex items-center gap-2">
                        <Shield className="h-5 w-5" />
                        {role.display_name}
                      </CardTitle>
                      <CardDescription className="mt-1">
                        {role.role_key} • {role.department_name || 'No Department'}
                      </CardDescription>
                    </div>
                    <div className="flex gap-1">
                      {canUpdate && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            setEditingRole(role)
                            setFormData({
                              role_key: role.role_key,
                              department_id: role.department_id,
                              display_name: role.display_name,
                              description: role.description || '',
                              is_active: role.is_active,
                              selectedPermissionIds: new Set(role.permissions.map((p) => p.permission_id)),
                            })
                          }}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                      )}
                      {canDelete && !role.is_system && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={async () => {
                            if (confirm(`Delete role "${role.display_name}"?`)) {
                              try {
                                await apiClient.role.delete(role.role_id)
                                await loadData()
                              } catch (error) {
                                alert('Failed to delete role')
                              }
                            }
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  {role.description && (
                    <p className="text-sm text-muted-foreground mb-3">{role.description}</p>
                  )}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Status:</span>
                      <span className={role.is_active ? 'text-green-600' : 'text-red-600'}>
                        {role.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Permissions:</span>
                      <span className="font-medium">{role.permissions.length}</span>
                    </div>
                    {role.is_system && (
                      <div className="text-xs text-muted-foreground italic">
                        System role (cannot be deleted)
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <Card>
            <CardContent className="pt-6">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-3 px-4 font-medium text-sm">Role</th>
                      <th className="text-left py-3 px-4 font-medium text-sm">Key</th>
                      <th className="text-left py-3 px-4 font-medium text-sm">Department</th>
                      <th className="text-left py-3 px-4 font-medium text-sm">Description</th>
                      <th className="text-left py-3 px-4 font-medium text-sm">Status</th>
                      <th className="text-left py-3 px-4 font-medium text-sm">Permissions</th>
                      <th className="text-left py-3 px-4 font-medium text-sm">Type</th>
                      {(canUpdate || canDelete) && (
                        <th className="text-right py-3 px-4 font-medium text-sm">Actions</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRoles.map((role) => (
                      <tr key={role.role_id} className="border-b hover:bg-muted/50">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <Shield className="h-4 w-4 text-muted-foreground" />
                            <span className="font-medium">{role.display_name}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <code className="text-xs font-mono text-muted-foreground bg-muted px-2 py-1 rounded">
                            {role.role_key}
                          </code>
                        </td>
                        <td className="py-3 px-4 text-sm text-muted-foreground">
                          {role.department_name || 'N/A'}
                        </td>
                        <td className="py-3 px-4">
                          {role.description ? (
                            <p className="text-sm text-muted-foreground line-clamp-2 max-w-md">
                              {role.description}
                            </p>
                          ) : (
                            <span className="text-sm text-muted-foreground italic">No description</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span className={`text-sm ${role.is_active ? 'text-green-600' : 'text-red-600'}`}>
                            {role.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="text-sm font-medium">{role.permissions.length}</span>
                        </td>
                        <td className="py-3 px-4">
                          {role.is_system ? (
                            <Badge variant="secondary" className="text-xs">
                              System
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-xs">
                              Custom
                            </Badge>
                          )}
                        </td>
                        {(canUpdate || canDelete) && (
                          <td className="py-3 px-4">
                            <div className="flex justify-end gap-1">
                              {canUpdate && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => setEditingRole(role)}
                                  className="h-8 w-8"
                                >
                                  <Edit className="h-4 w-4" />
                                </Button>
                              )}
                              {canDelete && !role.is_system && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={async () => {
                                    if (confirm(`Delete role "${role.display_name}"?`)) {
                                      try {
                                        await apiClient.role.delete(role.role_id)
                                        await loadData()
                                      } catch (error) {
                                        alert('Failed to delete role')
                                      }
                                    }
                                  }}
                                  className="h-8 w-8 text-destructive hover:text-destructive"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )
      ) : (
        <Card>
          <CardContent className="pt-6">
            <div className="text-center py-12">
              <Shield className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <p className="text-muted-foreground">
                {searchQuery ? 'No roles found matching your search.' : 'No roles found.'}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Create/Edit Modal */}
      {(showCreateModal || editingRole) && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[9999] p-4">
          <Card className="w-full max-w-4xl max-h-[90vh] overflow-y-auto scrollbar-dark">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>{editingRole ? 'Edit Role' : 'Create Role'}</CardTitle>
                  <CardDescription className="mt-1">
                    {editingRole ? `Editing ${editingRole.display_name}` : 'Create a new role and assign permissions'}
                  </CardDescription>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    setShowCreateModal(false)
                    setEditingRole(null)
                    setExpandedPermissionCategories(new Set())
                    setExpandedPermissionResources(new Set())
                    setFormData({
                      role_key: '',
                      department_id: null,
                      display_name: '',
                      description: '',
                      is_active: true,
                      selectedPermissionIds: new Set(),
                    })
                  }}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Role Details Section */}
              <div className="space-y-4">
                <h3 className="text-lg font-semibold">Role Details</h3>
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="role_key">Role Key *</Label>
                    <Input
                      id="role_key"
                      value={formData.role_key}
                      onChange={(e) => setFormData({ ...formData, role_key: e.target.value.toUpperCase().replace(/\s+/g, '_') })}
                      placeholder="e.g., OPS_NL_MANAGER"
                      disabled={!!editingRole} // Can't change key after creation
                    />
                    <p className="text-xs text-muted-foreground">Unique identifier (uppercase, underscores)</p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="department_id">Department *</Label>
                    <Select
                      value={formData.department_id?.toString() || ''}
                      onValueChange={(value) => setFormData({ ...formData, department_id: parseInt(value) })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select department" />
                      </SelectTrigger>
                      <SelectContent>
                        {departments.map((dept) => (
                          <SelectItem key={dept.department_id} value={dept.department_id.toString()}>
                            {dept.display_name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="display_name">Display Name *</Label>
                  <Input
                    id="display_name"
                    value={formData.display_name}
                    onChange={(e) => setFormData({ ...formData, display_name: e.target.value })}
                    placeholder="e.g., Operations Manager (NL)"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="description">Description</Label>
                  <Textarea
                    id="description"
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Describe the role's purpose and responsibilities..."
                    rows={3}
                  />
                </div>

                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="is_active"
                    checked={formData.is_active}
                    onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                  />
                  <Label htmlFor="is_active" className="cursor-pointer">
                    Role is active
                  </Label>
                </div>
              </div>

              {/* Permission Assignment Section – grouped by Admin / Data / Departmental / Other, foldout by resource */}
              {canManagePermissions && (
                <div className="space-y-4 border-t pt-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-lg font-semibold">Permissions</h3>
                      <p className="text-sm text-muted-foreground">
                        Select permissions to assign to this role. Grouped by Admin, Data, and Departmental.
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setFormData({
                            ...formData,
                            selectedPermissionIds: new Set(permissions.map((p) => p.permission_id)),
                          })
                        }}
                      >
                        Select All
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setFormData({
                            ...formData,
                            selectedPermissionIds: new Set(),
                          })
                        }}
                      >
                        Deselect All
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-3 max-h-[420px] overflow-y-auto scrollbar-dark border rounded-lg p-4">
                    {PERMISSION_CATEGORY_ORDER.map((category) => {
                      const byResource = permissionsByCategoryAndResource()[category]
                      const resources = Object.keys(byResource).sort()
                      if (resources.length === 0) return null
                      const categoryKey = `cat-${category}`
                      const isCategoryExpanded = expandedPermissionCategories.has(categoryKey)
                      const totalInCat = resources.reduce((sum, res) => sum + byResource[res].length, 0)
                      const selectedInCat = resources.reduce(
                        (sum, res) =>
                          sum + byResource[res].filter((p) => formData.selectedPermissionIds.has(p.permission_id)).length,
                        0
                      )

                      return (
                        <div key={category} className="border border-border rounded-lg overflow-hidden">
                          <button
                            type="button"
                            onClick={() => toggleCategory(categoryKey)}
                            className="w-full flex items-center justify-between gap-4 p-3 hover:bg-muted/50 transition-colors text-left"
                          >
                            <div className="flex items-center gap-2">
                              <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center">
                                {getCategoryIcon(category)}
                              </div>
                              <div>
                                <p className="text-sm font-semibold text-foreground">
                                  {getCategoryLabel(category)}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {selectedInCat} / {totalInCat} selected
                                </p>
                              </div>
                            </div>
                            {isCategoryExpanded ? (
                              <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
                            ) : (
                              <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                            )}
                          </button>
                          {isCategoryExpanded && (
                            <div className="border-t border-border bg-muted/20">
                              {resources.map((resource) => {
                                const resourcePerms = byResource[resource]
                                const resourceKey = `${category}-${resource}`
                                const isResourceExpanded = expandedPermissionResources.has(resourceKey)
                                const allSelected = resourcePerms.every((p) =>
                                  formData.selectedPermissionIds.has(p.permission_id)
                                )
                                const selectedCount = resourcePerms.filter((p) =>
                                  formData.selectedPermissionIds.has(p.permission_id)
                                ).length

                                return (
                                  <div key={resourceKey} className="border-b border-border/50 last:border-b-0">
                                    <button
                                      type="button"
                                      onClick={() => toggleResource(resourceKey)}
                                      className="w-full flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-muted/50 transition-colors text-left"
                                    >
                                      <div className="flex items-center gap-2">
                                        <span className="h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                                        <span className="text-sm font-medium text-foreground">
                                          {getResourceDisplayName(resource)}
                                        </span>
                                        <Badge variant="secondary" className="text-xs">
                                          {selectedCount} / {resourcePerms.length}
                                        </Badge>
                                      </div>
                                      {isResourceExpanded ? (
                                        <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
                                      ) : (
                                        <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                                      )}
                                    </button>
                                    {isResourceExpanded && (
                                      <div className="px-4 pb-3 pt-1 space-y-2">
                                        <div className="flex items-center gap-2 mb-2">
                                          <Checkbox
                                            checked={allSelected}
                                            onChange={(e) => {
                                              const newSet = new Set(formData.selectedPermissionIds)
                                              if (e.target.checked) {
                                                resourcePerms.forEach((p) => newSet.add(p.permission_id))
                                              } else {
                                                resourcePerms.forEach((p) => newSet.delete(p.permission_id))
                                              }
                                              setFormData({ ...formData, selectedPermissionIds: newSet })
                                            }}
                                          />
                                          <Label className="text-xs cursor-pointer">
                                            Select all in this resource
                                          </Label>
                                        </div>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                          {resourcePerms.map((perm) => (
                                            <div key={perm.permission_id} className="flex items-start space-x-2 rounded-md border border-border/50 bg-muted/20 p-2">
                                              <Checkbox
                                                id={`perm-${perm.permission_id}`}
                                                checked={formData.selectedPermissionIds.has(perm.permission_id)}
                                                onChange={(e) => {
                                                  const newSet = new Set(formData.selectedPermissionIds)
                                                  if (e.target.checked) {
                                                    newSet.add(perm.permission_id)
                                                  } else {
                                                    newSet.delete(perm.permission_id)
                                                  }
                                                  setFormData({ ...formData, selectedPermissionIds: newSet })
                                                }}
                                              />
                                              <Label
                                                htmlFor={`perm-${perm.permission_id}`}
                                                className="cursor-pointer text-sm flex-1 min-w-0 leading-tight"
                                              >
                                                <span className="font-mono text-xs block">{perm.action}</span>
                                                {perm.description && (
                                                  <p className="text-xs text-muted-foreground mt-1 whitespace-normal break-words" title={perm.description}>
                                                    {perm.description}
                                                  </p>
                                                )}
                                              </Label>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Automatic Assignment Rules Section */}
              <div className="space-y-4 border-t pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-semibold flex items-center gap-2">
                      <Sparkles className="h-5 w-5 text-primary" />
                      Automatic Assignment Rules
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      Automatically assign this role to users based on their Entra ID department and/or job title.
                      Rules are applied when users first log in.
                    </p>
                  </div>
                </div>

                {loadingRules ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Existing Rules */}
                    {roleRules.length > 0 && (
                      <div className="space-y-2">
                        <Label className="text-sm font-medium">Existing Rules</Label>
                        {roleRules.map((rule) => (
                          <div
                            key={rule.rule_id}
                            className="flex items-start justify-between p-3 border rounded-lg bg-muted/30"
                          >
                            {editingRule?.rule_id === rule.rule_id ? (
                              <div className="flex-1 space-y-3">
                                <div className="grid grid-cols-2 gap-3">
                                  <div className="space-y-1">
                                    <Label className="text-xs">Department</Label>
                                    <Input
                                      value={newRule.department}
                                      onChange={(e) => setNewRule({ ...newRule, department: e.target.value })}
                                      placeholder="e.g., IT"
                                      className="h-8"
                                    />
                                  </div>
                                  <div className="space-y-1">
                                    <Label className="text-xs">Job Title</Label>
                                    <Input
                                      value={newRule.job_title}
                                      onChange={(e) => setNewRule({ ...newRule, job_title: e.target.value })}
                                      placeholder="e.g., Manager"
                                      className="h-8"
                                    />
                                  </div>
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                  <div className="space-y-1">
                                    <Label className="text-xs">Priority (lower = higher)</Label>
                                    <Input
                                      type="number"
                                      value={newRule.priority}
                                      onChange={(e) => setNewRule({ ...newRule, priority: parseInt(e.target.value) || 100 })}
                                      className="h-8"
                                    />
                                  </div>
                                  <div className="flex items-center space-x-2 pt-6">
                                    <Checkbox
                                      id={`rule-active-${rule.rule_id}`}
                                      checked={newRule.is_active}
                                      onChange={(e) => setNewRule({ ...newRule, is_active: e.target.checked })}
                                    />
                                    <Label htmlFor={`rule-active-${rule.rule_id}`} className="text-xs cursor-pointer">
                                      Active
                                    </Label>
                                  </div>
                                </div>
                                <div className="space-y-1">
                                  <Label className="text-xs">Description</Label>
                                  <Input
                                    value={newRule.description}
                                    onChange={(e) => setNewRule({ ...newRule, description: e.target.value })}
                                    placeholder="Optional description"
                                    className="h-8"
                                  />
                                </div>
                                <div className="flex gap-2">
                                  <Button
                                    size="sm"
                                    onClick={async () => {
                                      try {
                                        setSaving(true)
                                        await apiClient.roleAssignmentRule.update(rule.rule_id, {
                                          department: newRule.department || null,
                                          job_title: newRule.job_title || null,
                                          priority: newRule.priority,
                                          is_active: newRule.is_active,
                                          description: newRule.description || null,
                                        })
                                        if (editingRole) {
                                          await loadRoleRules(editingRole.role_id)
                                        }
                                        setEditingRule(null)
                                        setNewRule({
                                          department: '',
                                          job_title: '',
                                          priority: 100,
                                          description: '',
                                          is_active: true,
                                        })
                                      } catch (error) {
                                        console.error('Failed to update rule:', error)
                                        alert(`Failed to update rule: ${error instanceof Error ? error.message : 'Unknown error'}`)
                                      } finally {
                                        setSaving(false)
                                      }
                                    }}
                                    disabled={saving || (!newRule.department && !newRule.job_title)}
                                  >
                                    Save
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      setEditingRule(null)
                                      setNewRule({
                                        department: '',
                                        job_title: '',
                                        priority: 100,
                                        description: '',
                                        is_active: true,
                                      })
                                    }}
                                  >
                                    Cancel
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="flex-1">
                                  <div className="flex items-center gap-2 mb-1">
                                    <Badge variant={rule.is_active ? 'default' : 'secondary'} className="text-xs">
                                      {rule.is_active ? 'Active' : 'Inactive'}
                                    </Badge>
                                    {rule.priority && (
                                      <Badge variant="outline" className="text-xs">
                                        Priority: {rule.priority}
                                      </Badge>
                                    )}
                                  </div>
                                  <div className="text-sm space-y-1">
                                    {rule.department && (
                                      <p>
                                        <span className="font-medium">Department:</span> {rule.department}
                                      </p>
                                    )}
                                    {rule.job_title && (
                                      <p>
                                        <span className="font-medium">Job Title:</span> {rule.job_title}
                                      </p>
                                    )}
                                    {!rule.department && !rule.job_title && (
                                      <p className="text-muted-foreground italic">No criteria specified</p>
                                    )}
                                    {rule.description && (
                                      <p className="text-muted-foreground text-xs mt-1">{rule.description}</p>
                                    )}
                                  </div>
                                </div>
                                <div className="flex gap-2">
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      setEditingRule(rule)
                                      setNewRule({
                                        department: rule.department || '',
                                        job_title: rule.job_title || '',
                                        priority: rule.priority,
                                        description: rule.description || '',
                                        is_active: rule.is_active,
                                      })
                                    }}
                                    disabled={saving}
                                  >
                                    <Edit className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={async () => {
                                      if (!confirm(`Delete this assignment rule?`)) return
                                      try {
                                        setSaving(true)
                                        await apiClient.roleAssignmentRule.delete(rule.rule_id)
                                        if (editingRole) {
                                          await loadRoleRules(editingRole.role_id)
                                        }
                                      } catch (error) {
                                        console.error('Failed to delete rule:', error)
                                        alert(`Failed to delete rule: ${error instanceof Error ? error.message : 'Unknown error'}`)
                                      } finally {
                                        setSaving(false)
                                      }
                                    }}
                                    disabled={saving}
                                    className="text-destructive hover:text-destructive"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </div>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Create New Rule */}
                    {editingRole && !editingRule && (
                      <div className="border-t pt-4 space-y-3">
                        <Label className="text-sm font-medium">Create New Rule</Label>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <Label className="text-xs">Department (optional)</Label>
                            <Input
                              value={newRule.department}
                              onChange={(e) => setNewRule({ ...newRule, department: e.target.value })}
                              placeholder="e.g., IT"
                              className="h-8"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Job Title (optional)</Label>
                            <Input
                              value={newRule.job_title}
                              onChange={(e) => setNewRule({ ...newRule, job_title: e.target.value })}
                              placeholder="e.g., Manager"
                              className="h-8"
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <Label className="text-xs">Priority (lower = higher priority)</Label>
                            <Input
                              type="number"
                              value={newRule.priority}
                              onChange={(e) => setNewRule({ ...newRule, priority: parseInt(e.target.value) || 100 })}
                              className="h-8"
                            />
                          </div>
                          <div className="flex items-center space-x-2 pt-6">
                            <Checkbox
                              id="new-rule-active"
                              checked={newRule.is_active}
                              onChange={(e) => setNewRule({ ...newRule, is_active: e.target.checked })}
                            />
                            <Label htmlFor="new-rule-active" className="text-xs cursor-pointer">
                              Active
                            </Label>
                          </div>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Description (optional)</Label>
                          <Input
                            value={newRule.description}
                            onChange={(e) => setNewRule({ ...newRule, description: e.target.value })}
                            placeholder="Describe when this rule applies"
                            className="h-8"
                          />
                        </div>
                        <Button
                          size="sm"
                          onClick={async () => {
                            if (!newRule.department && !newRule.job_title) {
                              alert('Please specify at least one of: Department or Job Title')
                              return
                            }
                            try {
                              setSaving(true)
                              await apiClient.roleAssignmentRule.create({
                                role_id: editingRole.role_id,
                                department: newRule.department || null,
                                job_title: newRule.job_title || null,
                                priority: newRule.priority,
                                is_active: newRule.is_active,
                                description: newRule.description || null,
                              })
                              if (editingRole) {
                                await loadRoleRules(editingRole.role_id)
                              }
                              setNewRule({
                                department: '',
                                job_title: '',
                                priority: 100,
                                description: '',
                                is_active: true,
                              })
                            } catch (error) {
                              console.error('Failed to create rule:', error)
                              alert(`Failed to create rule: ${error instanceof Error ? error.message : 'Unknown error'}`)
                            } finally {
                              setSaving(false)
                            }
                          }}
                          disabled={saving || (!newRule.department && !newRule.job_title)}
                        >
                          <Plus className="h-4 w-4 mr-2" />
                          Add Rule
                        </Button>
                      </div>
                    )}

                    {roleRules.length === 0 && editingRole && !loadingRules && (
                      <p className="text-sm text-muted-foreground text-center py-4">
                        No automatic assignment rules configured. Create a rule to automatically assign this role to users based on their Entra ID attributes.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2 justify-end border-t pt-4">
                <Button
                  variant="outline"
                  onClick={() => {
                    setShowCreateModal(false)
                    setEditingRole(null)
                    setExpandedPermissionCategories(new Set())
                    setExpandedPermissionResources(new Set())
                    setFormData({
                      role_key: '',
                      department_id: null,
                      display_name: '',
                      description: '',
                      is_active: true,
                      selectedPermissionIds: new Set(),
                    })
                  }}
                  disabled={saving}
                >
                  Cancel
                </Button>
                <Button
                  onClick={async () => {
                    try {
                      setSaving(true)
                      
                      if (editingRole) {
                        // Update existing role
                        await apiClient.role.update(editingRole.role_id, {
                          display_name: formData.display_name || undefined,
                          description: formData.description || undefined,
                          is_active: formData.is_active,
                        })
                        
                        // Update permissions if changed
                        if (canManagePermissions) {
                          await apiClient.role.assignPermissions(
                            editingRole.role_id,
                            Array.from(formData.selectedPermissionIds)
                          )
                        }
                      } else {
                        // Create new role
                        if (!formData.role_key || !formData.department_id || !formData.display_name) {
                          alert('Please fill in all required fields (Role Key, Department, Display Name)')
                          return
                        }
                        
                        const newRole = await apiClient.role.create({
                          role_key: formData.role_key,
                          department_id: formData.department_id,
                          display_name: formData.display_name,
                          description: formData.description || undefined,
                          is_active: formData.is_active,
                        })
                        
                        // Assign permissions
                        if (canManagePermissions && formData.selectedPermissionIds.size > 0) {
                          await apiClient.role.assignPermissions(
                            newRole.role_id,
                            Array.from(formData.selectedPermissionIds)
                          )
                        }
                      }
                      
                      await loadData()
                      setShowCreateModal(false)
                      setEditingRole(null)
                      setExpandedPermissionCategories(new Set())
                      setExpandedPermissionResources(new Set())
                      setFormData({
                        role_key: '',
                        department_id: null,
                        display_name: '',
                        description: '',
                        is_active: true,
                        selectedPermissionIds: new Set(),
                      })
                    } catch (error) {
                      console.error('Failed to save role:', error)
                      alert(`Failed to ${editingRole ? 'update' : 'create'} role: ${error instanceof Error ? error.message : 'Unknown error'}`)
                    } finally {
                      setSaving(false)
                    }
                  }}
                  disabled={saving || !formData.role_key || !formData.department_id || !formData.display_name}
                >
                  {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  {editingRole ? 'Update Role' : 'Create Role'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}

