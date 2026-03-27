'use client'

/**
 * User Management Page
 * CRUD interface for managing users and their role assignments
 */

import { useState, useEffect, useMemo } from 'react'
import { apiClient } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Search, Plus, Edit, User, Shield, X, Grid3x3, List, Building2, Briefcase, Trash2, Loader2, Key, ChevronDown, ChevronUp, MapPin, BarChart3, Database, Users, CheckSquare } from 'lucide-react'
import type { User as UserType, Role, Department, Permission, Scope, Venue } from '@/lib/api/types'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { useTranslation } from 'react-i18next'

export default function UserManagementPage() {
  const { t } = useTranslation()
  const { hasPermission } = usePermissions()
  const [users, setUsers] = useState<UserType[]>([])
  const [roles, setRoles] = useState<Role[]>([])
  const [departments, setDepartments] = useState<Department[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingUser, setEditingUser] = useState<UserType | null>(null)
  const [viewMode, setViewMode] = useState<'gallery' | 'list'>('gallery')
  const [saving, setSaving] = useState(false)
  const [expandedPermissionSections, setExpandedPermissionSections] = useState<Set<string>>(new Set())
  const [expandedPermissionCategories, setExpandedPermissionCategories] = useState<Set<string>>(new Set())
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(new Set())
  const [bulkAction, setBulkAction] = useState<'role' | 'venue-manager' | null>(null)
  const [bulkRoleId, setBulkRoleId] = useState<number | null>(null)
  const [bulkManagerType, setBulkManagerType] = useState<'VM' | 'RM' | 'CM' | 'MD' | 'ADM' | ''>('')
  const [bulkVenueIds, setBulkVenueIds] = useState<string[]>([])
  const [bulkVenues, setBulkVenues] = useState<{ venue_id: string; name: string }[]>([])
  const [bulkProgress, setBulkProgress] = useState<{ total: number; done: number; errors: number } | null>(null)
  const [allVenues, setAllVenues] = useState<Venue[]>([])

  const [formData, setFormData] = useState<{
    display_name: string
    is_active: boolean
    departmentId: number | null
    selectedRoleId: number | null
  }>({
    display_name: '',
    is_active: true,
    departmentId: null,
    selectedRoleId: null,
  })

  // Check permissions
  const canRead = hasPermission('users.read')
  const canUpdate = hasPermission('users.update')
  const canManageRoles = hasPermission('users.manage_roles')

  useEffect(() => {
    if (canRead) {
      loadData()
    }
  }, [canRead])

  // Initialize form when editing user changes
  useEffect(() => {
    if (editingUser) {
      setFormData({
        display_name: editingUser.display_name || '',
        is_active: editingUser.is_active,
        departmentId: editingUser.department_id ?? null,
        selectedRoleId: null,
      })
    }
  }, [editingUser])

  async function loadData() {
    try {
      setLoading(true)
      const [usersRes, rolesRes, deptsRes, venuesRes] = await Promise.all([
        apiClient.user.getAll({ limit: 1000 }),
        apiClient.role.getAll({ limit: 1000 }),
        apiClient.department.getAll().catch(() => ({ departments: [], total: 0 })),
        apiClient.venue.venues.getAll({ limit: 500 }).catch(() => ({ venues: [], total: 0 })),
      ])
      setUsers(usersRes.users)
      setRoles(rolesRes.roles)
      setDepartments(deptsRes.departments ?? [])
      setAllVenues((venuesRes.venues ?? []) as Venue[])
    } catch (error) {
      console.error('Failed to load data:', error)
      alert(t('pages.users.failedToLoad', { defaultValue: 'Failed to load data. Please check your permissions.' }))
    } finally {
      setLoading(false)
    }
  }

  // Load venues for bulk venue-manager assignment
  useEffect(() => {
    if (bulkAction === 'venue-manager' && bulkVenues.length === 0) {
      apiClient.venue.venues.getAll({ limit: 500 }).then((res) => {
        setBulkVenues((res.venues ?? []).map((v: any) => ({ venue_id: v.venue_id, name: v.name })).sort((a: any, b: any) => a.name.localeCompare(b.name)))
      }).catch(() => {})
    }
  }, [bulkAction])

  const toggleUserSelection = (userId: string) => {
    setSelectedUserIds((prev) => {
      const next = new Set(prev)
      if (next.has(userId)) next.delete(userId)
      else next.add(userId)
      return next
    })
  }

  const toggleSelectAll = () => {
    if (selectedUserIds.size === filteredUsers.length) {
      setSelectedUserIds(new Set())
    } else {
      setSelectedUserIds(new Set(filteredUsers.map((u) => u.user_id)))
    }
  }

  const clearBulkSelection = () => {
    setSelectedUserIds(new Set())
    setBulkAction(null)
    setBulkRoleId(null)
    setBulkManagerType('')
    setBulkVenueIds([])
    setBulkProgress(null)
  }

  const executeBulkRoleAssign = async () => {
    if (!bulkRoleId || selectedUserIds.size === 0) return
    setBulkProgress({ total: selectedUserIds.size, done: 0, errors: 0 })
    let done = 0
    let errors = 0
    for (const userId of selectedUserIds) {
      try {
        await apiClient.user.assignRole(userId, { role_id: bulkRoleId })
        done++
      } catch {
        errors++
        done++
      }
      setBulkProgress({ total: selectedUserIds.size, done, errors })
    }
    await loadData()
    setBulkProgress({ total: selectedUserIds.size, done, errors })
  }

  const executeBulkVenueManagerAssign = async () => {
    if (!bulkManagerType || bulkVenueIds.length === 0 || selectedUserIds.size === 0) return
    const totalOps = bulkVenueIds.length
    setBulkProgress({ total: totalOps, done: 0, errors: 0 })
    let done = 0
    let errors = 0
    for (const venueId of bulkVenueIds) {
      try {
        await apiClient.venue.managers.assign(venueId, {
          user_ids: Array.from(selectedUserIds),
          manager_type: bulkManagerType as 'VM' | 'RM' | 'CM' | 'MD' | 'ADM',
        })
        done++
      } catch {
        errors++
        done++
      }
      setBulkProgress({ total: totalOps, done, errors })
    }
    setBulkProgress({ total: totalOps, done, errors })
  }

  const filteredUsers = users.filter((user) => {
    const query = searchQuery.toLowerCase()
    return (
      user.email.toLowerCase().includes(query) ||
      (user.display_name && user.display_name.toLowerCase().includes(query)) ||
      (user.department && user.department.toLowerCase().includes(query)) ||
      (user.department_display_name && user.department_display_name.toLowerCase().includes(query)) ||
      (user.job_title && user.job_title.toLowerCase().includes(query))
    )
  })

  // Effective permissions for the user being edited (from their roles)
  const getEffectivePermissionsForUser = (user: UserType): Permission[] => {
    const byKey = new Map<number, Permission>()
    for (const userRole of user.roles) {
      const role = roles.find((r) => r.role_id === userRole.role_id)
      if (role?.permissions) {
        for (const p of role.permissions) {
          byKey.set(p.permission_id, p)
        }
      }
    }
    return Array.from(byKey.values())
  }

  /** Merge role scopes into one effective scope (union; any role with scope.all => full access). */
  const getEffectiveScopeForUser = (user: UserType): Scope | null => {
    const roleScopes = user.roles?.map((r) => r.scope).filter(Boolean) as (Scope | undefined)[]
    if (!roleScopes?.length) return null
    if (roleScopes.some((s) => s?.all)) return { all: true }
    const countries = new Set<string>()
    const regions = new Set<string>()
    const venues = new Set<string>()
    for (const s of roleScopes) {
      if (!s) continue
      s.countries?.forEach((c) => countries.add(c))
      s.regions?.forEach((r) => regions.add(r))
      s.venues?.forEach((v) => venues.add(v))
    }
    if (countries.size === 0 && regions.size === 0 && venues.size === 0) return null
    return {
      countries: countries.size ? Array.from(countries).sort() : undefined,
      regions: regions.size ? Array.from(regions).sort() : undefined,
      venues: venues.size ? Array.from(venues).sort() : undefined,
    }
  }

  const DASHBOARD_DEFS = [
    { id: 'staff-insights', title: 'Staff Insights', department: 'ops', requiredAnyPermissions: ['workforce.read'] },
    { id: 'bureau-de-wit', title: 'Bureau de Wit', department: 'ops', requiredAnyPermissions: ['bdw.read'] },
    { id: 'facilities-tickets', title: 'Facilities Tickets', department: 'facilities', requiredAnyPermissions: ['facilities-insights.read', 'ops-facilities-insights.read', 'facilities-tickets.read', 'facilities-tickets.review', 'ops-facilities-ticketing.read', 'ops-facilities-ticketing.review'] },
  ] as const

  const getAccessibleDashboards = (user: UserType): string[] => {
    const dept = user.department_display_name ?? user.department ?? null
    const deptKey = user.roles?.[0]?.department_key ?? ''
    const norm = (s: string) => s.toLowerCase().replace(/_/g, '-')
    const isItDev = (dept && /it.*development|development.*it/i.test(dept)) || norm(deptKey) === 'it-development' || deptKey?.toLowerCase() === 'it'
    const userDeptSlug = dept ? norm(dept) : (deptKey ? norm(deptKey) : '')
    const userPerms = new Set(getEffectivePermissionsForUser(user).map((p) => p.permission_key))

    return DASHBOARD_DEFS.filter((d) => {
      if (isItDev) return true
      const hasDeptAccess = userDeptSlug === d.department
      if (hasDeptAccess) return true
      return d.requiredAnyPermissions?.some((p) => userPerms.has(p)) ?? false
    }).map((d) => d.title)
  }

  const getDataScopeLabel = (user: UserType): string => {
    const managedVenueIds = new Set<string>()
    for (const v of allVenues) {
      for (const m of v.managers ?? []) {
        if (m.user_id === user.user_id) managedVenueIds.add(v.venue_id)
      }
    }
    const scope = getEffectiveScopeForUser(user)
    if (scope?.all) return 'Full access'
    if (managedVenueIds.size === 0 && !scope) return 'No venues assigned'

    const managedVenues = allVenues.filter((v) => managedVenueIds.has(v.venue_id))
    if (managedVenues.length === 0 && scope) {
      const parts: string[] = []
      if (scope.venues?.length) parts.push(scope.venues.join(', '))
      if (scope.regions?.length) parts.push(scope.regions.join(', '))
      if (scope.countries?.length) parts.push(scope.countries.join(', '))
      return parts.join(' · ') || 'Not restricted'
    }

    // Smart grouping: venues → regions → countries
    const byRegion = new Map<string, Venue[]>()
    const byCountry = new Map<string, Venue[]>()
    for (const v of allVenues) {
      if (v.region) {
        if (!byRegion.has(v.region)) byRegion.set(v.region, [])
        byRegion.get(v.region)!.push(v)
      }
      if (v.country_code) {
        if (!byCountry.has(v.country_code)) byCountry.set(v.country_code, [])
        byCountry.get(v.country_code)!.push(v)
      }
    }

    const labels: string[] = []
    const coveredVenueIds = new Set<string>()

    for (const [cc, countryVenues] of byCountry) {
      if (countryVenues.every((v) => managedVenueIds.has(v.venue_id))) {
        labels.push(cc)
        countryVenues.forEach((v) => coveredVenueIds.add(v.venue_id))
      }
    }

    for (const [reg, regionVenues] of byRegion) {
      const uncovered = regionVenues.filter((v) => !coveredVenueIds.has(v.venue_id))
      if (uncovered.length === 0) continue
      if (uncovered.every((v) => managedVenueIds.has(v.venue_id))) {
        labels.push(reg)
        uncovered.forEach((v) => coveredVenueIds.add(v.venue_id))
      }
    }

    const remainingVenues = managedVenues.filter((v) => !coveredVenueIds.has(v.venue_id))
    for (const v of remainingVenues) labels.push(v.name)

    return labels.length ? labels.join(', ') : 'Not restricted'
  }

  type PermissionCategory = 'admin' | 'hr' | 'data' | 'finance' | 'departmental' | 'ops' | 'facilities' | 'other'
  const PERMISSION_CATEGORY_ORDER: PermissionCategory[] = ['admin', 'hr', 'data', 'finance', 'departmental', 'ops', 'facilities', 'other']
  const getPermissionCategory = (resource: string, permissionKey?: string): PermissionCategory => {
    const key = (permissionKey || '').toLowerCase()
    if (key.startsWith('admin.')) return 'admin'
    const r = resource.toLowerCase()
    if (['roles', 'users', 'permissions', 'departments', 'admin', 'audit'].includes(r)) return 'admin'
    if (r === 'hr' || r.startsWith('hr-')) return 'hr'
    if (['dashboards', 'kpis', 'reports', 'workforce', 'facilities-insights', 'ops-facilities-insights', 'data-pull', 'bdw', 'exact', 'spendcloud'].includes(r)) return 'data'
    if (['contracts', 'invoices'].includes(r)) return 'finance'
    if (['kanban'].includes(r)) return 'departmental'
    if (['ops-facilities-ticketing', 'ops'].includes(r)) return 'ops'
    if (['facilities-matrix', 'facilities', 'facilities-tickets'].includes(r)) return 'facilities'
    return 'other'
  }
  const getCategoryLabel = (cat: PermissionCategory): string => {
    const labels: Record<PermissionCategory, string> = {
      admin: t('pages.profile.permissionCategories.admin', { defaultValue: 'Admin & RBAC' }),
      hr: t('pages.profile.permissionCategories.hr', { defaultValue: 'HR permissions' }),
      data: t('pages.profile.permissionCategories.data', { defaultValue: 'Data permissions' }),
      finance: t('pages.profile.permissionCategories.finance', { defaultValue: 'Finance' }),
      departmental: t('pages.profile.permissionCategories.departmental', { defaultValue: 'Departmental / operations' }),
      ops: t('pages.profile.permissionCategories.ops', { defaultValue: 'Ops' }),
      facilities: t('pages.profile.permissionCategories.facilities', { defaultValue: 'Facilities' }),
      other: t('pages.profile.permissionCategories.other', { defaultValue: 'Other' }),
    }
    return labels[cat]
  }
  const getCategoryIcon = (cat: PermissionCategory) => {
    switch (cat) {
      case 'admin': return <Shield className="h-4 w-4 text-primary" />
      case 'hr': return <Users className="h-4 w-4 text-primary" />
      case 'data': return <Database className="h-4 w-4 text-primary" />
      case 'finance': return <Briefcase className="h-4 w-4 text-primary" />
      case 'departmental': return <Building2 className="h-4 w-4 text-primary" />
      case 'ops': return <Building2 className="h-4 w-4 text-primary" />
      case 'facilities': return <Building2 className="h-4 w-4 text-primary" />
      default: return <Key className="h-4 w-4 text-primary" />
    }
  }
  const getResourceDisplayName = (resource: string): string => {
    const names: Record<string, string> = {
      roles: t('pages.profile.resourceNames.roles', { defaultValue: 'Role Management' }),
      users: t('pages.profile.resourceNames.users', { defaultValue: 'User Management' }),
      permissions: t('pages.profile.resourceNames.permissions', { defaultValue: 'Permission Management' }),
      departments: t('pages.profile.resourceNames.departments', { defaultValue: 'Department Management' }),
      dashboards: t('pages.profile.resourceNames.dashboards', { defaultValue: 'Dashboards' }),
      kpis: t('pages.profile.resourceNames.kpis', { defaultValue: 'KPIs & Analytics' }),
      reports: t('pages.profile.resourceNames.reports', { defaultValue: 'Reports & Exports' }),
      audit: t('pages.profile.resourceNames.audit', { defaultValue: 'Audit Logs' }),
      admin: t('pages.profile.resourceNames.admin', { defaultValue: 'Admin (sessions, venues, job control, scope)' }),
      'admin.email': t('pages.profile.resourceNames.adminEmail', { defaultValue: 'Email templates' }),
      'admin.mailing': t('pages.profile.resourceNames.adminMailing', { defaultValue: 'Mailing rules' }),
      'admin.integrations': t('pages.profile.resourceNames.adminIntegrations', { defaultValue: 'OAuth integrations' }),
      workforce: t('pages.profile.resourceNames.workforce', { defaultValue: 'Workforce' }),
      'facilities-insights': t('pages.profile.resourceNames.facilitiesInsights', { defaultValue: 'Facilities insights' }),
      'ops-facilities-insights': t('pages.profile.resourceNames.opsFacilitiesInsights', { defaultValue: 'Ops facilities insights' }),
      kanban: t('pages.profile.resourceNames.kanban', { defaultValue: 'Kanban' }),
      'facilities-matrix': t('pages.profile.resourceNames.facilitiesMatrix', { defaultValue: 'Facilities matrix' }),
      'facilities-tickets': t('pages.profile.resourceNames.facilitiesTickets', { defaultValue: 'Facilities tickets' }),
      'ops-facilities-ticketing': t('pages.profile.resourceNames.opsFacilitiesTicketing', { defaultValue: 'Ops facilities ticketing' }),
      'data-pull': t('pages.profile.resourceNames.dataPull', { defaultValue: 'Data Pull' }),
      bdw: t('pages.profile.resourceNames.bdw', { defaultValue: 'Bureau de Wit' }),
      exact: t('pages.profile.resourceNames.exact', { defaultValue: 'Exact Online' }),
      spendcloud: t('pages.profile.resourceNames.spendcloud', { defaultValue: 'SpendCloud' }),
      contracts: t('pages.profile.resourceNames.contracts', { defaultValue: 'Contracts' }),
      invoices: t('pages.profile.resourceNames.invoices', { defaultValue: 'Invoices' }),
      hr: t('pages.profile.resourceNames.hr', { defaultValue: 'HR (employee management, config, overview)' }),
    }
    return names[resource] || resource.charAt(0).toUpperCase() + resource.slice(1)
  }
  /** Group user's effective permissions by category then resource (same structure as Role Management). */
  const permissionsByCategoryAndResource = (user: UserType): Record<PermissionCategory, Record<string, Permission[]>> => {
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
    const perms = getEffectivePermissionsForUser(user)
    for (const p of perms) {
      const resource = p.resource || p.permission_key.split('.')[0] || 'other'
      const cat = getPermissionCategory(resource, p.permission_key)
      if (!byCat[cat][resource]) byCat[cat][resource] = []
      byCat[cat][resource].push(p)
    }
    return byCat
  }
  const togglePermissionCategory = (cat: string) => {
    setExpandedPermissionCategories((prev) => {
      const next = new Set(prev)
      if (next.has(cat)) next.delete(cat)
      else next.add(cat)
      return next
    })
  }

  const getPermissionDescription = (perm: Permission): string => {
    const actionDescriptions: Record<string, string> = {
      read: 'View and access',
      create: 'Create new',
      update: 'Modify existing',
      delete: 'Remove',
      manage_roles: 'Assign and remove roles',
      manage_permissions: 'Configure permissions',
    }
    const resourceDescriptions: Record<string, string> = {
      roles: 'user roles and their configurations',
      users: 'user accounts and profiles',
      permissions: 'permission definitions',
      departments: 'department configurations',
      dashboards: 'dashboard data and visualizations',
      kpis: 'key performance indicators',
      reports: 'reports and exports',
      audit: 'audit logs and security events',
    }
    const actionDesc = actionDescriptions[perm.action] || perm.action
    const resourceDesc = resourceDescriptions[perm.resource] || perm.resource
    return `${actionDesc} ${resourceDesc}`
  }

  const togglePermissionSection = (resource: string) => {
    setExpandedPermissionSections((prev) => {
      const next = new Set(prev)
      if (next.has(resource)) next.delete(resource)
      else next.add(resource)
      return next
    })
  }

  if (!canRead) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground">
            {t('navigation.user_management', { defaultValue: 'User Management' })}
          </h1>
          <p className="text-muted-foreground mt-2">
            {t('pages.users.noPermission', { defaultValue: 'You do not have permission to view users.' })}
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
            {t('navigation.user_management', { defaultValue: 'User Management' })}
          </h1>
          <p className="text-muted-foreground mt-2">
            Manage users and their role assignments
          </p>
        </div>
      </div>

      {/* Search and View Toggle */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex items-center gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Search users by email, name, department, or job title..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
            {canManageRoles && (
              <Button variant="outline" size="sm" onClick={toggleSelectAll} className="h-9 gap-1.5">
                <Users className="h-4 w-4" />
                {selectedUserIds.size === filteredUsers.length && filteredUsers.length > 0 ? 'Deselect all' : 'Select all'}
                {selectedUserIds.size > 0 && <Badge variant="secondary" className="ml-1">{selectedUserIds.size}</Badge>}
              </Button>
            )}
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

      {/* Users list */}
      {loading ? (
        <Card>
          <CardContent className="pt-6">
            <div className="text-center py-12">
              <p className="text-muted-foreground">Loading users...</p>
            </div>
          </CardContent>
        </Card>
      ) : filteredUsers.length > 0 ? (
        viewMode === 'gallery' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredUsers.map((user) => (
              <Card key={user.user_id} className={selectedUserIds.has(user.user_id) ? 'ring-2 ring-primary' : ''}>
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div className="flex items-start gap-2 flex-1">
                      {canManageRoles && (
                        <Checkbox
                          checked={selectedUserIds.has(user.user_id)}
                          onChange={() => toggleUserSelection(user.user_id)}
                          className="mt-1"
                        />
                      )}
                      <div className="flex-1">
                        <CardTitle className="flex items-center gap-2">
                          <User className="h-5 w-5" />
                          {user.display_name || user.email}
                        </CardTitle>
                        <CardDescription className="mt-1">
                          {user.email}
                        </CardDescription>
                      </div>
                    </div>
                    {canUpdate && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setEditingUser(user)}
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">{t('pages.users.status', { defaultValue: 'Status' })}:</span>
                      <span className={user.is_active ? 'text-green-600' : 'text-red-600'}>
                        {user.is_active ? t('pages.users.active', { defaultValue: 'Active' }) : t('pages.users.inactive', { defaultValue: 'Inactive' })}
                      </span>
                    </div>
                    {(user.department_display_name ?? user.department) && (
                      <div className="flex items-center gap-2 text-sm">
                        <Building2 className="h-4 w-4 text-muted-foreground" />
                        <span className="text-muted-foreground">{t('pages.users.department', { defaultValue: 'Department' })}:</span>
                        <span className="font-medium">{user.department_display_name ?? user.department ?? '—'}</span>
                      </div>
                    )}
                    {user.job_title && (
                      <div className="flex items-center gap-2 text-sm">
                        <Briefcase className="h-4 w-4 text-muted-foreground" />
                        <span className="text-muted-foreground">{t('pages.users.jobTitle', { defaultValue: 'Job Title' })}:</span>
                        <span className="font-medium">{user.job_title}</span>
                      </div>
                    )}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">{t('pages.users.roles', { defaultValue: 'Roles' })}:</span>
                        <span className="font-medium">{user.roles.length}</span>
                      </div>
                      {user.roles.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-2">
                          {user.roles.slice(0, 3).map((userRole) => (
                            <span
                              key={userRole.role_id}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted text-xs"
                            >
                              <Shield className="h-3 w-3" />
                              {userRole.role_display_name}
                            </span>
                          ))}
                          {user.roles.length > 3 && (
                            <span className="text-xs text-muted-foreground">
                              {t('pages.users.moreRoles', { defaultValue: '+{{n}} more', n: user.roles.length - 3 })}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    {/* Data scope & dashboard access */}
                    <div className="space-y-2 pt-2 border-t border-border">
                      <div className="flex items-start gap-2 text-sm">
                        <MapPin className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                        <div>
                          <span className="text-muted-foreground">{t('pages.users.dataScope', { defaultValue: 'Data scope' })}:  </span>
                          <span className="text-xs font-medium">{getDataScopeLabel(user)}</span>
                        </div>
                      </div>
                      <div className="flex items-start gap-2 text-sm">
                        <BarChart3 className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                        <div>
                          <span className="text-muted-foreground">{t('pages.users.dashboards', { defaultValue: 'Dashboards' })}:  </span>
                          {(() => {
                            const dbs = getAccessibleDashboards(user)
                            if (dbs.length === 0) return <span className="text-xs font-medium text-muted-foreground">None</span>
                            if (dbs.length === DASHBOARD_DEFS.length) return <span className="text-xs font-medium">All dashboards</span>
                            return <span className="text-xs font-medium">{dbs.join(', ')}</span>
                          })()}
                        </div>
                      </div>
                    </div>
                    {user.last_login_at && (
                      <div className="text-xs text-muted-foreground mt-2">
                        {t('pages.users.lastLogin', { defaultValue: 'Last login' })}: {new Date(user.last_login_at).toLocaleDateString()}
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
                      {canManageRoles && (
                        <th className="py-3 px-4 w-10">
                          <Checkbox checked={selectedUserIds.size === filteredUsers.length && filteredUsers.length > 0} onChange={toggleSelectAll} />
                        </th>
                      )}
                      <th className="text-left py-3 px-4 font-medium text-sm">{t('pages.users.user', { defaultValue: 'User' })}</th>
                      <th className="text-left py-3 px-4 font-medium text-sm">{t('pages.users.email', { defaultValue: 'Email' })}</th>
                      <th className="text-left py-3 px-4 font-medium text-sm">{t('pages.users.department', { defaultValue: 'Department' })}</th>
                      <th className="text-left py-3 px-4 font-medium text-sm">{t('pages.users.jobTitle', { defaultValue: 'Job Title' })}</th>
                      <th className="text-left py-3 px-4 font-medium text-sm">{t('pages.users.status', { defaultValue: 'Status' })}</th>
                      <th className="text-left py-3 px-4 font-medium text-sm">{t('pages.users.roles', { defaultValue: 'Roles' })}</th>
                      <th className="text-left py-3 px-4 font-medium text-sm">{t('pages.users.dataScopeDashboards', { defaultValue: 'Data scope / Dashboards' })}</th>
                      <th className="text-left py-3 px-4 font-medium text-sm">{t('pages.users.lastLogin', { defaultValue: 'Last Login' })}</th>
                      {canUpdate && (
                        <th className="text-right py-3 px-4 font-medium text-sm">{t('pages.users.actions', { defaultValue: 'Actions' })}</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((user) => (
                      <tr key={user.user_id} className={`border-b hover:bg-muted/50 ${selectedUserIds.has(user.user_id) ? 'bg-primary/5' : ''}`}>
                        {canManageRoles && (
                          <td className="py-3 px-4">
                            <Checkbox checked={selectedUserIds.has(user.user_id)} onChange={() => toggleUserSelection(user.user_id)} />
                          </td>
                        )}
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <User className="h-4 w-4 text-muted-foreground" />
                            <span className="font-medium">
                              {user.display_name || user.email}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-sm text-muted-foreground">
                          {user.email}
                        </td>
                        <td className="py-3 px-4">
                          {(user.department_display_name ?? user.department) ? (
                            <div className="flex items-center gap-2">
                              <Building2 className="h-4 w-4 text-muted-foreground" />
                              <span className="text-sm">{user.department_display_name ?? user.department}</span>
                            </div>
                          ) : (
                            <span className="text-sm text-muted-foreground italic">{t('pages.users.notSet', { defaultValue: 'Not set' })}</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {user.job_title ? (
                            <div className="flex items-center gap-2">
                              <Briefcase className="h-4 w-4 text-muted-foreground" />
                              <span className="text-sm">{user.job_title}</span>
                            </div>
                          ) : (
                            <span className="text-sm text-muted-foreground italic">{t('pages.users.notSet', { defaultValue: 'Not set' })}</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span className={`text-sm ${user.is_active ? 'text-green-600' : 'text-red-600'}`}>
                            {user.is_active ? t('pages.users.active', { defaultValue: 'Active' }) : t('pages.users.inactive', { defaultValue: 'Inactive' })}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium">{user.roles.length}</span>
                            {user.roles.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {user.roles.slice(0, 2).map((userRole) => (
                                  <span
                                    key={userRole.role_id}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-muted text-xs"
                                  >
                                    <Shield className="h-3 w-3" />
                                    {userRole.role_display_name}
                                  </span>
                                ))}
                                {user.roles.length > 2 && (
                                  <span className="text-xs text-muted-foreground">
                                    +{user.roles.length - 2}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-sm">
                          <div className="flex flex-col gap-0.5">
                            <span className="text-muted-foreground" title="Data scope">
                              {getDataScopeLabel(user)}
                            </span>
                            <span className="text-xs text-muted-foreground" title="Dashboard access">
                              {(() => {
                                const dbs = getAccessibleDashboards(user)
                                return dbs.length === 0 ? 'None' : dbs.length === DASHBOARD_DEFS.length ? 'All dashboards' : dbs.join(', ')
                              })()}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-sm text-muted-foreground">
                          {user.last_login_at
                            ? new Date(user.last_login_at).toLocaleDateString()
                            : t('pages.users.never', { defaultValue: 'Never' })}
                        </td>
                        {canUpdate && (
                          <td className="py-3 px-4">
                            <div className="flex justify-end">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => {
                                  setEditingUser(user)
                                  setFormData({
                                    display_name: user.display_name || '',
                                    is_active: user.is_active,
                                    departmentId: user.department_id ?? null,
                                    selectedRoleId: null,
                                  })
                                }}
                                className="h-8 w-8"
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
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
              <User className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <p className="text-muted-foreground">
                {searchQuery ? 'No users found matching your search.' : 'No users found.'}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Edit Modal */}
      {editingUser && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[9999] p-4">
          <Card className="w-full max-w-3xl max-h-[90vh] overflow-y-auto scrollbar-dark">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Edit User</CardTitle>
                  <CardDescription className="mt-1">
                    {editingUser.email}
                  </CardDescription>
                  <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5" />
                      Data scope: {getDataScopeLabel(editingUser)}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <BarChart3 className="h-3.5 w-3.5" />
                      {(() => {
                        const dbs = getAccessibleDashboards(editingUser)
                        return dbs.length === 0 ? 'No dashboards' : dbs.length === DASHBOARD_DEFS.length ? 'All dashboards' : dbs.join(', ')
                      })()}
                    </span>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    setEditingUser(null)
                    setFormData({ display_name: '', is_active: true, departmentId: null, selectedRoleId: null })
                    setExpandedPermissionSections(new Set())
                  }}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* User Details Section */}
              <div className="space-y-4">
                <h3 className="text-lg font-semibold">{t('pages.users.userDetailsTitle', { defaultValue: 'User Details' })}</h3>
                
                <div className="space-y-2">
                  <Label htmlFor="display_name">{t('pages.users.displayName', { defaultValue: 'Display name' })}</Label>
                  <Input
                    id="display_name"
                    value={formData.display_name}
                    onChange={(e) => setFormData({ ...formData, display_name: e.target.value })}
                    placeholder={editingUser.display_name || t('pages.users.enterDisplayName', { defaultValue: 'Enter display name' })}
                  />
                </div>

                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="is_active"
                    checked={formData.is_active}
                    onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                  />
                  <Label htmlFor="is_active" className="cursor-pointer">
                    {t('pages.users.userIsActive', { defaultValue: 'User is active' })}
                  </Label>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="department">{t('pages.users.assignedDepartment', { defaultValue: 'Assigned department' })}</Label>
                  <Select
                    value={formData.departmentId?.toString() ?? 'none'}
                    onValueChange={(v) => setFormData({ ...formData, departmentId: v === 'none' ? null : parseInt(v, 10) })}
                  >
                    <SelectTrigger id="department" className="w-full max-w-xs">
                      <SelectValue placeholder={t('pages.users.selectDepartment', { defaultValue: 'Select department' })} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{t('pages.users.none', { defaultValue: 'None' })}</SelectItem>
                      {departments.map((d) => (
                        <SelectItem key={d.department_id} value={d.department_id.toString()}>
                          {d.display_name} ({d.department_key})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Read-only fields */}
                <div className="grid grid-cols-2 gap-4 pt-2">
                  <div>
                    <Label className="text-muted-foreground">{t('pages.users.email', { defaultValue: 'Email' })}</Label>
                    <p className="text-sm mt-1">{editingUser.email}</p>
                  </div>
                  <div>
                    <Label className="text-muted-foreground">{t('pages.users.entraDepartment', { defaultValue: 'Entra department' })}</Label>
                    <p className="text-sm mt-1">{editingUser.department || t('pages.users.notSet', { defaultValue: 'Not set' })}</p>
                  </div>
                  <div>
                    <Label className="text-muted-foreground">{t('pages.users.jobTitle', { defaultValue: 'Job Title' })}</Label>
                    <p className="text-sm mt-1">{editingUser.job_title || t('pages.users.notSet', { defaultValue: 'Not set' })}</p>
                  </div>
                  <div>
                    <Label className="text-muted-foreground">{t('pages.users.lastLogin', { defaultValue: 'Last Login' })}</Label>
                    <p className="text-sm mt-1">
                      {editingUser.last_login_at
                        ? new Date(editingUser.last_login_at).toLocaleString()
                        : t('pages.users.never', { defaultValue: 'Never' })}
                    </p>
                  </div>
                </div>
              </div>

              {/* Data scope & dashboard access (read-only) – placed high so it’s visible without scrolling */}
              <div className="space-y-4 border-t pt-6">
                <div className="flex items-center gap-2">
                  <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                    <MapPin className="h-5 w-5 text-primary" />
                  </div>
                  <div className="flex-1">
                    <h3 className="text-lg font-semibold">{t('pages.users.dataScopeDashboardAccess', { defaultValue: 'Data scope & dashboard access' })}</h3>
                    <p className="text-sm text-muted-foreground">
                      {t('pages.users.dataScopeDescription', { defaultValue: 'Which data this user can see on dashboards and for which venues. Dashboard access is limited by assigned department; IT & Development has full access.' })}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-lg border border-border bg-muted/20">
                  <div>
                    <Label className="text-muted-foreground text-xs">{t('pages.users.dataScopeLabel', { defaultValue: 'Data scope (venues, countries, regions)' })}</Label>
                    <p className="text-sm font-medium mt-1">{getDataScopeLabel(editingUser)}</p>
                  </div>
                  <div>
                    <Label className="text-muted-foreground text-xs">{t('pages.users.reportingDashboards', { defaultValue: 'Reporting dashboards' })}</Label>
                    <p className="text-sm font-medium mt-1">
                      {(() => {
                        const dbs = getAccessibleDashboards(editingUser)
                        return dbs.length === 0 ? 'None' : dbs.length === DASHBOARD_DEFS.length ? 'All dashboards' : dbs.join(', ')
                      })()}
                    </p>
                  </div>
                </div>
              </div>

              {/* Role Management Section */}
              {canManageRoles && (
                <div className="space-y-4 border-t pt-6">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-semibold">{t('pages.users.roleAssignments', { defaultValue: 'Role Assignments' })}</h3>
                    <div className="flex items-center gap-2">
                      <Select
                        value={formData.selectedRoleId?.toString() || ''}
                        onValueChange={(value) => setFormData({ ...formData, selectedRoleId: parseInt(value) })}
                      >
                        <SelectTrigger className="w-[250px]">
                          <SelectValue placeholder={t('pages.users.selectRoleToAssign', { defaultValue: 'Select a role to assign' })} />
                        </SelectTrigger>
                        <SelectContent>
                          {roles
                            .filter((role) => !editingUser.roles.some((ur) => ur.role_id === role.role_id))
                            .map((role) => (
                              <SelectItem key={role.role_id} value={role.role_id.toString()}>
                                {role.display_name} ({role.role_key})
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                      <Button
                        size="sm"
                        onClick={async () => {
                          if (!formData.selectedRoleId) return
                          try {
                            setSaving(true)
                            await apiClient.user.assignRole(editingUser.user_id, {
                              role_id: formData.selectedRoleId,
                            })
                            await loadData()
                            const updatedUser = await apiClient.user.getById(editingUser.user_id)
                            setEditingUser(updatedUser)
                            setFormData({ ...formData, selectedRoleId: null })
                          } catch (error) {
                            console.error('Failed to assign role:', error)
                            alert(t('pages.users.failedToAssignRole', { defaultValue: 'Failed to assign role' }))
                          } finally {
                            setSaving(false)
                          }
                        }}
                        disabled={!formData.selectedRoleId || saving}
                      >
                        <Plus className="h-4 w-4 mr-1" />
                        {t('pages.users.assign', { defaultValue: 'Assign' })}
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {editingUser.roles.length === 0 ? (
                      <p className="text-sm text-muted-foreground">{t('pages.users.noRolesAssigned', { defaultValue: 'No roles assigned' })}</p>
                    ) : (
                      editingUser.roles.map((userRole) => (
                        <div
                          key={userRole.role_id}
                          className="flex items-center justify-between p-3 border rounded-lg"
                        >
                          <div className="flex items-center gap-2">
                            <Shield className="h-4 w-4 text-muted-foreground" />
                            <div>
                              <p className="font-medium">{userRole.role_display_name}</p>
                              <p className="text-xs text-muted-foreground">{userRole.role_key}</p>
                            </div>
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={async () => {
                              if (!confirm(t('pages.users.removeRoleConfirm', { defaultValue: 'Remove role "{{role}}" from this user?', role: userRole.role_display_name }))) return
                              try {
                                setSaving(true)
                                await apiClient.user.removeRole(editingUser.user_id, userRole.role_id)
                                await loadData()
                                const updatedUser = await apiClient.user.getById(editingUser.user_id)
                                setEditingUser(updatedUser)
                              } catch (error) {
                                console.error('Failed to remove role:', error)
                                alert(t('pages.users.failedToRemoveRole', { defaultValue: 'Failed to remove role' }))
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
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* Permissions (oversight) – grouped by Admin, Data, Departmental, Other (same as Role Management) */}
              <div className="space-y-4 border-t pt-6">
                <div className="flex items-center gap-2">
                  <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                    <Key className="h-5 w-5 text-primary" />
                  </div>
                  <div className="flex-1">
                    <h3 className="text-lg font-semibold">{t('pages.users.permissionsOversight', { defaultValue: 'Permissions (oversight)' })}</h3>
                    <p className="text-sm text-muted-foreground">
                      {(() => {
                        const perms = getEffectivePermissionsForUser(editingUser)
                        return perms.length > 0
                          ? t('pages.users.permissionsFromRoles', { defaultValue: '{{count}} permission(s) from {{roles}} role(s)', count: perms.length, roles: editingUser.roles.length })
                          : t('pages.users.noPermissionsAssignRoles', { defaultValue: 'No permissions (assign roles above)' })
                      })()}
                    </p>
                  </div>
                </div>
                {(() => {
                  const byCat = permissionsByCategoryAndResource(editingUser)
                  const hasAny = PERMISSION_CATEGORY_ORDER.some((cat) => Object.keys(byCat[cat]).length > 0)
                  if (!hasAny) {
                    return (
                      <p className="text-sm text-muted-foreground py-4 border border-border rounded-lg text-center">
                        {t('pages.users.noPermissionsGrantedYet', { defaultValue: 'No permissions granted yet. Assign roles to grant permissions.' })}
                      </p>
                    )
                  }
                  return (
                    <div className="space-y-3">
                      {PERMISSION_CATEGORY_ORDER.map((category) => {
                        const byResource = byCat[category]
                        const resources = Object.keys(byResource).sort()
                        if (resources.length === 0) return null
                        const categoryKey = `cat-${category}`
                        const isCategoryExpanded = expandedPermissionCategories.has(categoryKey)
                        const totalInCat = resources.reduce((sum, res) => sum + byResource[res].length, 0)
                        return (
                          <div key={category} className="border border-border rounded-lg overflow-hidden">
                            <button
                              type="button"
                              onClick={() => togglePermissionCategory(categoryKey)}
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
                                    {totalInCat} permission{totalInCat !== 1 ? 's' : ''} across {resources.length} resource{resources.length !== 1 ? 's' : ''}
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
                                  const perms = byResource[resource]
                                  const isExpanded = expandedPermissionSections.has(resource)
                                  const roleNames = editingUser.roles
                                    .filter((ur) => roles.find((r) => r.role_id === ur.role_id && r.permissions?.some((p) => (p.resource || p.permission_key.split('.')[0]) === resource)))
                                    .map((ur) => ur.role_display_name)
                                  return (
                                    <div key={resource} className="border-b border-border/50 last:border-b-0">
                                      <button
                                        type="button"
                                        onClick={() => togglePermissionSection(resource)}
                                        className="w-full flex items-start justify-between gap-4 px-4 py-2.5 hover:bg-muted/50 transition-colors text-left"
                                      >
                                        <div className="flex-1 min-w-0">
                                          <div className="flex items-center gap-2">
                                            <span className="h-1.5 w-1.5 rounded-full bg-primary shrink-0 mt-0.5" />
                                            <p className="text-sm font-medium text-foreground">
                                              {getResourceDisplayName(resource)}
                                            </p>
                                            <Badge variant="secondary" className="text-xs">
                                              {perms.length} permission{perms.length !== 1 ? 's' : ''}
                                            </Badge>
                                          </div>
                                          {roleNames.length > 0 && (
                                            <p className="text-xs text-muted-foreground ml-3.5 mt-0.5">
                                              From: {roleNames.slice(0, 3).join(', ')}
                                              {roleNames.length > 3 ? ` +${roleNames.length - 3} more` : ''}
                                            </p>
                                          )}
                                        </div>
                                        {isExpanded ? (
                                          <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
                                        ) : (
                                          <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                                        )}
                                      </button>
                                      {isExpanded && (
                                        <div className="px-4 pb-3 pt-1 space-y-2">
                                          {perms.map((perm) => (
                                            <div
                                              key={perm.permission_id}
                                              className="flex items-start gap-3 p-3 rounded-md bg-muted/30 hover:bg-muted/50 transition-colors border border-border/50"
                                            >
                                              <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                                                  <Badge variant="outline" className="font-mono text-xs px-2.5 py-1 font-semibold">
                                                    {perm.action}
                                                  </Badge>
                                                  <span className="text-xs text-muted-foreground">•</span>
                                                  <span className="text-xs text-foreground font-medium">
                                                    {getPermissionDescription(perm)}
                                                  </span>
                                                </div>
                                                {perm.description && (
                                                  <p className="text-xs text-muted-foreground mt-1">{perm.description}</p>
                                                )}
                                              </div>
                                            </div>
                                          ))}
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
                  )
                })()}
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2 justify-end border-t pt-4">
                <Button
                  variant="outline"
                  onClick={() => {
                    setEditingUser(null)
                    setFormData({ display_name: '', is_active: true, departmentId: null, selectedRoleId: null })
                    setExpandedPermissionSections(new Set())
                  }}
                  disabled={saving}
                >
                  Cancel
                </Button>
                <Button
                  onClick={async () => {
                    try {
                      setSaving(true)
                      await apiClient.user.update(editingUser.user_id, {
                        display_name: formData.display_name || undefined,
                        is_active: formData.is_active,
                        department_id: formData.departmentId,
                      })
                      await loadData()
                      setEditingUser(null)
                      setFormData({ display_name: '', is_active: true, departmentId: null, selectedRoleId: null })
                      setExpandedPermissionSections(new Set())
                    } catch (error) {
                      console.error('Failed to update user:', error)
                      alert(t('pages.users.failedToUpdate', { defaultValue: 'Failed to update user' }))
                    } finally {
                      setSaving(false)
                    }
                  }}
                  disabled={saving}
                >
                  {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Save Changes
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ── Floating Bulk Action Bar ── */}
      {selectedUserIds.size > 0 && canManageRoles && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 w-full max-w-3xl">
          <div className="rounded-lg border bg-card shadow-xl p-4 space-y-3">
            {/* Header row */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <CheckSquare className="h-5 w-5 text-primary" />
                <span className="font-medium">{selectedUserIds.size} user{selectedUserIds.size > 1 ? 's' : ''} selected</span>
              </div>
              <div className="flex items-center gap-2">
                {!bulkAction && (
                  <>
                    <Button size="sm" variant="outline" onClick={() => setBulkAction('role')}>
                      <Shield className="h-4 w-4 mr-1" />
                      Assign Role
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setBulkAction('venue-manager')}>
                      <Building2 className="h-4 w-4 mr-1" />
                      Assign as Venue Manager
                    </Button>
                  </>
                )}
                <Button size="sm" variant="ghost" onClick={clearBulkSelection}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {/* Bulk Role Assignment */}
            {bulkAction === 'role' && (
              <div className="flex items-center gap-3 pt-2 border-t">
                <Select value={bulkRoleId?.toString() ?? ''} onValueChange={(v) => setBulkRoleId(parseInt(v))}>
                  <SelectTrigger className="w-[260px]">
                    <SelectValue placeholder="Select role..." />
                  </SelectTrigger>
                  <SelectContent>
                    {roles.map((r) => (
                      <SelectItem key={r.role_id} value={r.role_id.toString()}>
                        {r.display_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  size="sm"
                  onClick={executeBulkRoleAssign}
                  disabled={!bulkRoleId || !!bulkProgress}
                >
                  {bulkProgress ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Plus className="h-4 w-4 mr-1" />}
                  Assign to {selectedUserIds.size} user{selectedUserIds.size > 1 ? 's' : ''}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => { setBulkAction(null); setBulkRoleId(null); setBulkProgress(null) }}>Cancel</Button>
                {bulkProgress && (
                  <span className="text-sm text-muted-foreground">
                    {bulkProgress.done}/{bulkProgress.total} done{bulkProgress.errors > 0 && `, ${bulkProgress.errors} errors`}
                  </span>
                )}
              </div>
            )}

            {/* Bulk Venue Manager Assignment */}
            {bulkAction === 'venue-manager' && (
              <div className="space-y-3 pt-2 border-t">
                <div className="flex items-center gap-3">
                  <Select value={bulkManagerType} onValueChange={(v) => setBulkManagerType(v as any)}>
                    <SelectTrigger className="w-[160px]">
                      <SelectValue placeholder="Manager type..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="VM">VM — Venue Manager</SelectItem>
                      <SelectItem value="RM">RM — Regional Manager</SelectItem>
                      <SelectItem value="CM">CM — Country Manager</SelectItem>
                      <SelectItem value="MD">MD — Managing Director</SelectItem>
                      <SelectItem value="ADM">ADM — Administration</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm"
                    onClick={executeBulkVenueManagerAssign}
                    disabled={!bulkManagerType || bulkVenueIds.length === 0 || !!bulkProgress}
                  >
                    {bulkProgress ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Plus className="h-4 w-4 mr-1" />}
                    Assign to {bulkVenueIds.length} venue{bulkVenueIds.length !== 1 ? 's' : ''}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => { setBulkAction(null); setBulkManagerType(''); setBulkVenueIds([]); setBulkProgress(null) }}>Cancel</Button>
                  {bulkProgress && (
                    <span className="text-sm text-muted-foreground">
                      {bulkProgress.done}/{bulkProgress.total} done{bulkProgress.errors > 0 && `, ${bulkProgress.errors} errors`}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                  {bulkVenues.map((v) => {
                    const selected = bulkVenueIds.includes(v.venue_id)
                    return (
                      <button
                        key={v.venue_id}
                        className={`px-2.5 py-1 text-xs rounded-md border transition-colors ${
                          selected
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-muted/50 text-muted-foreground border-border hover:bg-muted'
                        }`}
                        onClick={() => {
                          setBulkVenueIds((prev) =>
                            selected ? prev.filter((id) => id !== v.venue_id) : [...prev, v.venue_id]
                          )
                        }}
                      >
                        {v.name}
                      </button>
                    )
                  })}
                  {bulkVenues.length === 0 && <span className="text-sm text-muted-foreground">Loading venues...</span>}
                </div>
                {bulkVenueIds.length > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{bulkVenueIds.length} venue{bulkVenueIds.length !== 1 ? 's' : ''} selected</span>
                    <Button size="sm" variant="ghost" className="h-6 text-xs" onClick={() => setBulkVenueIds(bulkVenues.map((v) => v.venue_id))}>Select all</Button>
                    <Button size="sm" variant="ghost" className="h-6 text-xs" onClick={() => setBulkVenueIds([])}>Clear</Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

