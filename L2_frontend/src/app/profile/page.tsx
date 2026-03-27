'use client'

/**
 * Profile Page
 * Displays user information, roles, permissions, and access scope
 */

import { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/lib/api/client'
import { useAuth } from '@/hooks/useAuth'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { User, Users, Shield, Key, Globe, Loader2, AlertCircle, RefreshCw, ArrowLeft, CheckCircle2, ChevronDown, ChevronUp, Database, Building2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { AuthMeResponse, RoleInfo, Scope } from '@/lib/api/types'
import { useTranslation } from 'react-i18next'

const STALE_MS = 5 * 60 * 1000

export default function ProfilePage() {
  const { t } = useTranslation()
  const router = useRouter()
  const { refreshSession } = useAuth()
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set())
  const [expandedPermissionCategories, setExpandedPermissionCategories] = useState<Set<string>>(
    new Set()
  )

  const meQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => apiClient.auth.getMe(),
    staleTime: STALE_MS,
    retry: 1,
  })
  const rolesQuery = useQuery({
    queryKey: ['admin', 'roles'],
    queryFn: () => apiClient.role.getAll({ limit: 1000 }),
    enabled: (meQuery.data?.accessProfile?.roles?.length ?? 0) > 0,
    staleTime: STALE_MS,
  })

  const data = meQuery.data ?? null
  const loading = meQuery.isLoading
  const rawError = meQuery.error
    ? (meQuery.error instanceof Error ? meQuery.error.message : String(meQuery.error))
    : null
  const error = rawError && (rawError.includes('401') || rawError.includes('Unauthorized'))
    ? t('pages.profile.sessionExpired', { defaultValue: 'Your session has expired. Please log out and log back in to refresh your permissions.' })
    : rawError

  const { rolePermissionsByKey, rolePermissionMappingAvailable } = useMemo(() => {
    if (!meQuery.data || !rolesQuery.data) {
      return { rolePermissionsByKey: {} as Record<string, string[]>, rolePermissionMappingAvailable: !rolesQuery.isError }
    }
    const assignedRoleKeys = new Set(meQuery.data.accessProfile.roles.map((r) => r.role_key))
    if (assignedRoleKeys.size === 0) {
      return { rolePermissionsByKey: {}, rolePermissionMappingAvailable: true }
    }
    const byRoleKey: Record<string, string[]> = {}
    for (const role of rolesQuery.data.roles) {
      if (!assignedRoleKeys.has(role.role_key)) continue
      const keys = (role.permissions ?? []).map((p) => p.permission_key).filter(Boolean)
      byRoleKey[role.role_key] = Array.from(new Set([...(byRoleKey[role.role_key] ?? []), ...keys]))
    }
    return { rolePermissionsByKey: byRoleKey, rolePermissionMappingAvailable: true }
  }, [meQuery.data, rolesQuery.data, rolesQuery.isError])

  async function loadProfile() {
    await meQuery.refetch()
    await rolesQuery.refetch()
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground">
            {t('userMenu.profile', { defaultValue: 'Profile' })}
          </h1>
        </div>
        <Card>
          <CardContent className="pt-6">
            <div className="space-y-4">
              <div className="flex items-center gap-3 text-destructive">
                <AlertCircle className="h-5 w-5" />
                <p>{error}</p>
              </div>
              <div className="flex gap-2 flex-wrap">
                <Button onClick={loadProfile} variant="outline" className="w-full sm:w-auto">
                  <RefreshCw className="h-4 w-4 mr-2" />
                  {t('common.retry', { defaultValue: 'Retry' })}
                </Button>
                <Button 
                  onClick={async () => {
                    try {
                      await refreshSession()
                      await loadProfile()
                    } catch (err) {
                      console.error('Failed to refresh session:', err)
                    }
                  }} 
                  variant="default" 
                  className="w-full sm:w-auto"
                >
                  <RefreshCw className="h-4 w-4 mr-2" />
                  {t('pages.profile.refreshSession', { defaultValue: 'Refresh Session' })}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!data) {
    return null
  }

  const { user, accessProfile } = data

  // Keep profile permission groupings aligned with role/user management.
  type PermissionCategory = 'admin' | 'hr' | 'data' | 'finance' | 'departmental' | 'ops' | 'facilities' | 'other'
  const PERMISSION_CATEGORY_ORDER: PermissionCategory[] = ['admin', 'hr', 'data', 'finance', 'departmental', 'ops', 'facilities', 'other']
  const getPermissionCategory = (resource: string, permissionKey?: string): PermissionCategory => {
    const key = (permissionKey || '').toLowerCase()
    if (key.startsWith('admin.')) return 'admin'
    const r = resource.toLowerCase()
    if (['roles', 'users', 'permissions', 'departments', 'admin', 'audit'].includes(r)) return 'admin'
    if (r === 'hr' || r.startsWith('hr-')) return 'hr'
    if (['dashboards', 'kpis', 'reports', 'workforce', 'facilities-insights', 'ops-facilities-insights', 'data-pull', 'bdw', 'exact', 'spendcloud'].includes(r)) return 'data'
    if (['invoices', 'contracts'].includes(r)) return 'finance'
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
      case 'admin':
        return <Shield className="h-4 w-4 text-primary" />
      case 'hr':
        return <Users className="h-4 w-4 text-primary" />
      case 'data':
      case 'finance':
        return <Database className="h-4 w-4 text-primary" />
      case 'departmental':
      case 'ops':
      case 'facilities':
        return <Building2 className="h-4 w-4 text-primary" />
      default:
        return <Key className="h-4 w-4 text-primary" />
    }
  }
  const permissionsByCategoryAndResource = accessProfile.permissions.reduce((acc, perm) => {
    const [resourceRaw] = perm.split('.')
    const resource = resourceRaw || 'other'
    const category = getPermissionCategory(resource, perm)
    if (!acc[category][resource]) acc[category][resource] = []
    acc[category][resource].push(perm)
    return acc
  }, {
    admin: {},
    hr: {},
    data: {},
    finance: {},
    departmental: {},
    ops: {},
    facilities: {},
    other: {},
  } as Record<PermissionCategory, Record<string, string[]>>)

  // Helper to get permission description
  const getPermissionDescription = (perm: string): string => {
    const [resource, action] = perm.split('.')
    const actionDescriptions: Record<string, string> = {
      read: t('pages.profile.permissionActions.read', { defaultValue: 'View and access' }),
      create: t('pages.profile.permissionActions.create', { defaultValue: 'Create new' }),
      update: t('pages.profile.permissionActions.update', { defaultValue: 'Modify existing' }),
      delete: t('pages.profile.permissionActions.delete', { defaultValue: 'Remove' }),
      manage_roles: t('pages.profile.permissionActions.manageRoles', { defaultValue: 'Assign and remove roles' }),
      manage_permissions: t('pages.profile.permissionActions.managePermissions', { defaultValue: 'Configure permissions' }),
    }
    const resourceDescriptions: Record<string, string> = {
      roles: t('pages.profile.permissionResources.roles', { defaultValue: 'user roles and their configurations' }),
      users: t('pages.profile.permissionResources.users', { defaultValue: 'user accounts and profiles' }),
      permissions: t('pages.profile.permissionResources.permissions', { defaultValue: 'permission definitions' }),
      departments: t('pages.profile.permissionResources.departments', { defaultValue: 'department configurations' }),
      dashboards: t('pages.profile.permissionResources.dashboards', { defaultValue: 'dashboard data and visualizations' }),
      kpis: t('pages.profile.permissionResources.kpis', { defaultValue: 'key performance indicators' }),
      reports: t('pages.profile.permissionResources.reports', { defaultValue: 'reports and exports' }),
      audit: t('pages.profile.permissionResources.audit', { defaultValue: 'audit logs and security events' }),
    }
    const actionDesc = actionDescriptions[action] || action
    const resourceDesc = resourceDescriptions[resource] || resource
    return `${actionDesc} ${resourceDesc}`
  }

  // Helper to get resource display name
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
      workforce: t('pages.profile.resourceNames.workforce', { defaultValue: 'Workforce' }),
      'facilities-insights': t('pages.profile.resourceNames.facilitiesInsights', { defaultValue: 'Facilities insights' }),
      'ops-facilities-insights': t('pages.profile.resourceNames.opsFacilitiesInsights', { defaultValue: 'Ops facilities insights' }),
      kanban: t('pages.profile.resourceNames.kanban', { defaultValue: 'Kanban' }),
      'facilities-matrix': t('pages.profile.resourceNames.facilitiesMatrix', { defaultValue: 'Facilities matrix' }),
      'facilities-tickets': t('pages.profile.resourceNames.facilitiesTickets', { defaultValue: 'Facilities tickets' }),
      'ops-facilities-ticketing': t('pages.profile.resourceNames.opsFacilitiesTicketing', { defaultValue: 'Ops facilities ticketing' }),
      'data-pull': t('pages.profile.resourceNames.dataPull', { defaultValue: 'Data Pull' }),
    }
    return names[resource] || resource.charAt(0).toUpperCase() + resource.slice(1)
  }

  const getRolesForPermission = (permissionKey: string): RoleInfo[] => {
    if (!rolePermissionMappingAvailable) return []
    return accessProfile.roles.filter((role) => (rolePermissionsByKey[role.role_key] ?? []).includes(permissionKey))
  }

  const getRolesForResourcePermissions = (permissionKeys: string[]): RoleInfo[] => {
    const seen = new Set<string>()
    const resolved: RoleInfo[] = []
    for (const permissionKey of permissionKeys) {
      for (const role of getRolesForPermission(permissionKey)) {
        const id = `${role.role_key}:${role.department_key}:${role.source}`
        if (!seen.has(id)) {
          seen.add(id)
          resolved.push(role)
        }
      }
    }
    return resolved
  }

  // Toggle section expansion
  const toggleSection = (resource: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev)
      if (next.has(resource)) {
        next.delete(resource)
      } else {
        next.add(resource)
      }
      return next
    })
  }

  const togglePermissionCategory = (category: string) => {
    setExpandedPermissionCategories((prev) => {
      const next = new Set(prev)
      if (next.has(category)) next.delete(category)
      else next.add(category)
      return next
    })
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button 
            variant="ghost" 
            size="icon"
            onClick={() => router.back()}
            className="h-9 w-9"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="text-3xl font-bold text-foreground">
              {t('pages.profile.myProfile', { defaultValue: 'My Profile' })}
            </h1>
            <p className="text-muted-foreground mt-1">
              {t('pages.profile.subtitle', {
                defaultValue: 'View your account information, roles, and permissions',
              })}
            </p>
          </div>
        </div>
        <Button onClick={loadProfile} variant="outline" size="sm">
          <RefreshCw className="h-4 w-4 mr-2" />
          {t('pages.profile.refresh', { defaultValue: 'Refresh' })}
        </Button>
      </div>

      {/* User Information */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-4">
            <div className="h-16 w-16 rounded-full bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center border-2 border-primary/20">
              <User className="h-8 w-8 text-primary" />
            </div>
            <div className="flex-1">
              <CardTitle className="text-2xl">{user.name || user.email}</CardTitle>
              <CardDescription className="text-base mt-1">{user.email}</CardDescription>
              {accessProfile.user.is_active && (
                <div className="flex items-center gap-2 mt-2">
                  <CheckCircle2 className="h-4 w-4 text-green-600" />
                  <span className="text-sm text-green-600 font-medium">
                    {t('pages.profile.activeAccount', { defaultValue: 'Active Account' })}
                  </span>
                </div>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-border">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">
                {t('pages.profile.userId', { defaultValue: 'User ID' })}
              </p>
              <p className="text-sm font-mono text-foreground break-all">{user.userId}</p>
            </div>
            {accessProfile.user.department ? (
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">
                  {t('pages.profile.entraDepartment', { defaultValue: 'Entra Department' })}
                </p>
                <p className="text-sm text-foreground">{accessProfile.user.department}</p>
              </div>
            ) : (
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">
                  {t('pages.profile.entraDepartment', { defaultValue: 'Entra Department' })}
                </p>
                <p className="text-sm text-muted-foreground italic">
                  {t('pages.profile.notSetInEntra', { defaultValue: 'Not set in Entra ID' })}
                </p>
              </div>
            )}
            {accessProfile.user.job_title ? (
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">
                  {t('pages.profile.entraJobTitle', { defaultValue: 'Entra Job Title' })}
                </p>
                <p className="text-sm text-foreground">{accessProfile.user.job_title}</p>
              </div>
            ) : (
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">
                  {t('pages.profile.entraJobTitle', { defaultValue: 'Entra Job Title' })}
                </p>
                <p className="text-sm text-muted-foreground italic">
                  {t('pages.profile.notSetInEntra', { defaultValue: 'Not set in Entra ID' })}
                </p>
              </div>
            )}
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">
                {t('pages.profile.appDepartments', { defaultValue: 'App Departments' })}
              </p>
              {Array.isArray(accessProfile.user.departments) && accessProfile.user.departments.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {accessProfile.user.departments.map((dept) => (
                    <Badge key={dept} variant="secondary">
                      {dept}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground italic">
                  {t('pages.profile.noAppDepartments', { defaultValue: 'No app departments assigned' })}
                </p>
              )}
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">
                {t('pages.profile.profileExpires', { defaultValue: 'Profile Expires' })}
              </p>
              <p className="text-sm text-foreground">
                {new Date(accessProfile.expires_at).toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">
                {t('pages.profile.accountStatus', { defaultValue: 'Account Status' })}
              </p>
              <p className="text-sm text-foreground">
                {accessProfile.user.is_active ? (
                  <span className="text-green-600 font-medium">
                    {t('pages.profile.active', { defaultValue: 'Active' })}
                  </span>
                ) : (
                  <span className="text-red-600 font-medium">
                    {t('pages.profile.inactive', { defaultValue: 'Inactive' })}
                  </span>
                )}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Roles */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
              <Shield className="h-5 w-5 text-primary" />
            </div>
            <div className="flex-1">
              <CardTitle>{t('pages.profile.rolesTitle', { defaultValue: 'Roles' })}</CardTitle>
              <CardDescription>
                {accessProfile.roles.length > 0
                  ? t('pages.profile.rolesAssigned', {
                      defaultValue: '{{count}} role(s) assigned',
                      count: accessProfile.roles.length,
                    })
                  : t('pages.profile.noRolesAssigned', { defaultValue: 'No roles assigned' })}
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {accessProfile.roles.length > 0 ? (
            <div className="space-y-3">
              {accessProfile.roles.map((role, index) => (
                <div
                  key={index}
                  className="flex items-start gap-4 p-4 rounded-lg border border-border bg-card hover:bg-accent/50 transition-colors"
                >
                  <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <Shield className="h-5 w-5 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-2 flex-wrap">
                      <p className="font-semibold text-base">{role.display_name}</p>
                      <Badge variant="outline" className="text-xs font-mono">
                        {role.role_key}
                      </Badge>
                      <Badge variant="secondary" className="text-xs">
                        {role.source === 'entra_group'
                          ? t('pages.profile.fromGroup', { defaultValue: 'From Group' })
                          : t('pages.profile.direct', { defaultValue: 'Direct' })}
                      </Badge>
                    </div>
                    <div className="space-y-1 text-sm">
                      <p className="text-muted-foreground">
                        <span className="font-medium">
                          {t('pages.profile.department', { defaultValue: 'Department:' })}
                        </span>{' '}
                        {role.department_key || t('pages.profile.na', { defaultValue: 'N/A' })}
                      </p>
                      {role.scope && (
                        <div className="mt-2 pt-2 border-t border-border">
                          <p className="text-xs font-medium text-muted-foreground mb-1">
                            {t('pages.profile.scopeRestrictions', { defaultValue: 'Scope Restrictions:' })}
                          </p>
                          <div className="space-y-1">
                            {role.scope.countries && role.scope.countries.length > 0 && (
                              <p className="text-xs text-muted-foreground">
                                <span className="font-medium">
                                  {t('pages.profile.countries', { defaultValue: 'Countries:' })}
                                </span>{' '}
                                {role.scope.countries.join(', ')}
                              </p>
                            )}
                            {role.scope.venues && role.scope.venues.length > 0 && (
                              <p className="text-xs text-muted-foreground">
                                <span className="font-medium">
                                  {t('pages.profile.venues', { defaultValue: 'Venues:' })}
                                </span>{' '}
                                {role.scope.venues.join(', ')}
                              </p>
                            )}
                            {role.scope.regions && role.scope.regions.length > 0 && (
                              <p className="text-xs text-muted-foreground">
                                <span className="font-medium">
                                  {t('pages.profile.regions', { defaultValue: 'Regions:' })}
                                </span>{' '}
                                {role.scope.regions.join(', ')}
                              </p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-12 text-muted-foreground">
              <Shield className="h-16 w-16 mx-auto mb-4 opacity-30" />
              <p className="font-medium">{t('pages.profile.noRolesAssigned', { defaultValue: 'No roles assigned' })}</p>
              <p className="text-sm mt-1">
                {t('pages.profile.contactAdmin', { defaultValue: 'Contact an administrator to request access.' })}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Permissions */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
              <Key className="h-5 w-5 text-primary" />
            </div>
            <div className="flex-1">
              <CardTitle>{t('pages.profile.permissionsTitle', { defaultValue: 'Permissions' })}</CardTitle>
              <CardDescription>
                {accessProfile.permissions.length > 0
                  ? t('pages.profile.permissionsGrantedSummary', {
                      defaultValue: '{{permissions}} permission(s) granted through {{roles}} role(s)',
                      permissions: accessProfile.permissions.length,
                      roles: accessProfile.roles.length,
                    })
                  : t('pages.profile.noPermissionsGranted', { defaultValue: 'No permissions granted' })}
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {accessProfile.permissions.length > 0 ? (
            <div className="space-y-4">
              {PERMISSION_CATEGORY_ORDER.map((category) => {
                const grouped = permissionsByCategoryAndResource[category]
                const resources = Object.keys(grouped)
                if (resources.length === 0) return null

                const totalInCategory = resources.reduce((sum, resource) => sum + grouped[resource].length, 0)

                return (
                  <div key={category} className="space-y-2">
                    <button
                      onClick={() => togglePermissionCategory(category)}
                      className="w-full flex items-center justify-between px-1 py-1 rounded hover:bg-muted/30 transition-colors"
                    >
                      <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                        {getCategoryIcon(category)}
                        <span>{getCategoryLabel(category)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-xs">
                          {t('pages.profile.permissionCount', {
                            defaultValue: '{{count}} permission(s)',
                            count: totalInCategory,
                          })}
                        </Badge>
                        {expandedPermissionCategories.has(category) ? (
                          <ChevronUp className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-muted-foreground" />
                        )}
                      </div>
                    </button>

                    {expandedPermissionCategories.has(category) &&
                      resources
                      .sort((a, b) => getResourceDisplayName(a).localeCompare(getResourceDisplayName(b)))
                      .map((resource) => {
                        const perms = grouped[resource]
                        const resourceRoles = getRolesForResourcePermissions(perms)
                        const departments = [...new Set(resourceRoles.map((r) => r.department_key).filter(Boolean))]
                        const sectionKey = `${category}:${resource}`
                        const isExpanded = expandedSections.has(sectionKey)

                        return (
                          <div key={sectionKey} className="border border-border rounded-lg overflow-hidden">
                            <button
                              onClick={() => toggleSection(sectionKey)}
                              className="w-full flex items-start justify-between gap-4 p-4 hover:bg-muted/50 transition-colors text-left"
                            >
                              <div className="flex-1">
                                <div className="flex items-center gap-2 mb-1">
                                  <span className="h-1.5 w-1.5 rounded-full bg-primary flex-shrink-0 mt-0.5"></span>
                                  <p className="text-sm font-semibold text-foreground">{getResourceDisplayName(resource)}</p>
                                </div>
                                {departments.length > 0 && (
                                  <p className="text-xs text-muted-foreground ml-3.5 mb-1">
                                    <span className="font-medium">
                                      {t('pages.profile.department', { defaultValue: 'Department:' })}
                                    </span>{' '}
                                    {departments.join(', ')}
                                  </p>
                                )}
                                <p className="text-xs text-muted-foreground ml-3.5">
                                  {rolePermissionMappingAvailable
                                    ? t('pages.profile.permissionsThroughRoles', {
                                        defaultValue: 'Permissions granted through your {{count}} role(s)',
                                        count: resourceRoles.length,
                                      })
                                    : t('pages.profile.permissionDerivationUnavailable', {
                                        defaultValue: 'Permission-to-role derivation unavailable for this session.',
                                      })}
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <Badge variant="secondary" className="text-xs">
                                  {t('pages.profile.permissionCount', {
                                    defaultValue: '{{count}} permission(s)',
                                    count: perms.length,
                                  })}
                                </Badge>
                                {isExpanded ? (
                                  <ChevronUp className="h-4 w-4 text-muted-foreground" />
                                ) : (
                                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                                )}
                              </div>
                            </button>
                            {isExpanded && (
                              <div className="px-4 pb-4 space-y-2 border-t border-border">
                                {perms.map((perm) => {
                                  const [, action] = perm.split('.')
                                  return (
                                    <div key={perm} className="flex items-start gap-3 p-3 rounded-md bg-muted/30 hover:bg-muted/50 transition-colors border border-border/50 mt-2">
                                      <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                                          <Badge variant="outline" className="font-mono text-xs px-2.5 py-1 font-semibold">
                                            {action}
                                          </Badge>
                                          <span className="text-xs text-muted-foreground">•</span>
                                          <span className="text-xs text-foreground font-medium">{getPermissionDescription(perm)}</span>
                                        </div>
                                        <div className="flex items-center gap-2 mt-2 flex-wrap">
                                          <span className="text-xs text-muted-foreground">
                                            {t('pages.profile.availableThrough', { defaultValue: 'Available through:' })}
                                          </span>
                                          {getRolesForPermission(perm).slice(0, 3).map((role) => (
                                            <Badge
                                              key={role.role_key}
                                              variant="secondary"
                                              className="text-xs px-2 py-0.5"
                                            >
                                              <Shield className="h-3 w-3 mr-1 inline" />
                                              {role.display_name}
                                              {role.department_key && (
                                                <span className="ml-1 text-muted-foreground">({role.department_key})</span>
                                              )}
                                            </Badge>
                                          ))}
                                          {getRolesForPermission(perm).length > 3 && (
                                            <span className="text-xs text-muted-foreground">
                                              {t('pages.profile.moreRoles', {
                                                defaultValue: '+{{count}} more role(s)',
                                                count: getRolesForPermission(perm).length - 3,
                                              })}
                                            </span>
                                          )}
                                          {rolePermissionMappingAvailable && getRolesForPermission(perm).length === 0 && (
                                            <span className="text-xs text-muted-foreground">
                                              {t('pages.profile.noSourceRoleForPermission', {
                                                defaultValue: 'No assigned role found for this permission.',
                                              })}
                                            </span>
                                          )}
                                          {!rolePermissionMappingAvailable && (
                                            <span className="text-xs text-muted-foreground">
                                              {t('pages.profile.permissionDerivationUnavailable', {
                                                defaultValue: 'Permission-to-role derivation unavailable for this session.',
                                              })}
                                            </span>
                                          )}
                                        </div>
                                      </div>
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
              })}
            </div>
          ) : (
            <div className="text-center py-12 text-muted-foreground">
              <Key className="h-16 w-16 mx-auto mb-4 opacity-30" />
              <p className="font-medium">
                {t('pages.profile.noPermissionsGranted', { defaultValue: 'No permissions granted' })}
              </p>
              <p className="text-sm mt-1">
                {t('pages.profile.permissionsAssignedThroughRoles', {
                  defaultValue: 'Permissions are assigned through roles.',
                })}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Scope */}
      {accessProfile.scope && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Globe className="h-5 w-5" />
              <CardTitle>{t('pages.profile.accessScopeTitle', { defaultValue: 'Access Scope' })}</CardTitle>
            </div>
            <CardDescription>
              {t('pages.profile.accessScopeDescription', {
                defaultValue: 'Geographic and organizational restrictions on your access',
              })}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {accessProfile.scope.countries && accessProfile.scope.countries.length > 0 && (
                <div>
                  <p className="text-sm font-semibold mb-1">
                    {t('pages.profile.countriesList', { defaultValue: 'Countries' })}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {accessProfile.scope.countries.map((country) => (
                      <Badge key={country} variant="secondary">
                        {country}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
              {accessProfile.scope.venues && accessProfile.scope.venues.length > 0 && (
                <div>
                  <p className="text-sm font-semibold mb-1">
                    {t('pages.profile.venuesList', { defaultValue: 'Venues' })}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {accessProfile.scope.venues.map((venue) => (
                      <Badge key={venue} variant="secondary">
                        {venue}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
              {accessProfile.scope.regions && accessProfile.scope.regions.length > 0 && (
                <div>
                  <p className="text-sm font-semibold mb-1">
                    {t('pages.profile.regionsList', { defaultValue: 'Regions' })}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {accessProfile.scope.regions.map((region) => (
                      <Badge key={region} variant="secondary">
                        {region}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Profile Metadata */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            {t('pages.profile.profileDetailsTitle', { defaultValue: 'Profile Details' })}
          </CardTitle>
          <CardDescription>
            {t('pages.profile.profileDetailsDescription', {
              defaultValue: 'Technical information about your access profile',
            })}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">
                {t('pages.profile.policyVersion', { defaultValue: 'Policy Version' })}
              </p>
              <p className="text-sm font-mono text-foreground">{accessProfile.policy_version}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">
                {t('pages.profile.computedAt', { defaultValue: 'Computed At' })}
              </p>
              <p className="text-sm text-foreground">{new Date(accessProfile.computed_at).toLocaleString()}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">
                {t('pages.profile.expiresAt', { defaultValue: 'Expires At' })}
              </p>
              <p className="text-sm text-foreground">{new Date(accessProfile.expires_at).toLocaleString()}</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

