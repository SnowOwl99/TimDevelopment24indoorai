'use client'

/**
 * Department-based access for the Departments section.
 * - Users can only see and access their own department (sidebar + routes).
 * - IT & Development can see and access all departments.
 */

import { useMemo } from 'react'
import { useAuth } from './useAuth'

/** Route slug for each department (segment after /departments/) */
export const DEPARTMENT_ROUTE_SLUGS = [
  'facilities',
  'finance',
  'hr',
  'it-development',
  'ops',
  'marketing',
  'commerce',
  'service-centre',
  'hq-expansion',
] as const

export type DepartmentRouteSlug = (typeof DEPARTMENT_ROUTE_SLUGS)[number]

/** Normalise backend department value to route slug (lowercase, hyphenated). */
function departmentToSlug(value: string | null | undefined): string | null {
  if (!value || typeof value !== 'string') return null
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/\s+and\s+/g, '-') // "IT and Development" -> "it-development" after next steps
    .replace(/\s*&\s*/g, '-')
    .replace(/\s+/g, '-')
    .replace(/_/g, '-')
  if (slug === 'it-development' || slug === 'itdevelopment') return 'it-development'
  return slug || null
}

/**
 * Returns which department routes the current user is allowed to access.
 * - IT & Development (department or role) → all departments.
 * - Others → only their own department (from AccessProfile.user.department or roles).
 */
export function useDepartmentAccess(): {
  /** Route slugs the user may access (e.g. ['finance'] or all if IT&D). */
  allowedDepartmentSlugs: DepartmentRouteSlug[]
  /** True if user is IT & Development and can access every department. */
  canAccessAllDepartments: boolean
  /** True while auth/access profile is still resolving. */
  isAccessLoading: boolean
  /** Auth state as reported by useAuth. */
  isAuthenticated: boolean
  /** True once an AccessProfile is available for checks. */
  hasAccessProfile: boolean
  /** User's own department as route slug, or null if unknown. */
  userDepartmentSlug: string | null
  /** Check if a given route slug is allowed. */
  canAccessDepartment: (slug: string) => boolean
} {
  const { user, isLoading, isMsalLoading, isAuthenticated } = useAuth()

  return useMemo(() => {
    const accessLoading = isLoading || isMsalLoading
    const baseState = {
      isAccessLoading: accessLoading,
      isAuthenticated,
      hasAccessProfile: Boolean(user?.accessProfile),
    }

    const noAccess = {
      ...baseState,
      allowedDepartmentSlugs: [],
      canAccessAllDepartments: false,
      userDepartmentSlug: null,
      canAccessDepartment: () => false,
    }

    if (!user?.accessProfile) {
      return noAccess
    }

    const profile = user.accessProfile
    const profileUser = profile.user as { department?: string | null; departments?: string[] | null; [k: string]: unknown } | undefined
    const userDept = profileUser?.department ?? null
    const userDepartments = profileUser?.departments ?? null
    const roles = profile.roles ?? []

    // Build list of department display names the user can access (single or multi-department)
    const departmentNames: string[] = Array.isArray(userDepartments) && userDepartments.length > 0
      ? userDepartments
      : userDept
        ? [userDept]
        : []

    // Normalise user's primary department to slug
    const userSlug = departmentToSlug(userDept)

    // Check if user is IT & Development: by department or by any role's department_key
    const isItDevelopment =
      userSlug === 'it-development' ||
      (typeof userDept === 'string' &&
        userDept.toLowerCase().includes('it') &&
        userDept.toLowerCase().includes('development')) ||
      roles.some((r) => {
        const key = (r.department_key ?? '').toString().toLowerCase().replace(/_/g, '-')
        return key === 'it-development' || key === 'itdevelopment'
      })

    if (isItDevelopment) {
      return {
        ...baseState,
        hasAccessProfile: true,
        allowedDepartmentSlugs: [...DEPARTMENT_ROUTE_SLUGS],
        canAccessAllDepartments: true,
        userDepartmentSlug: userSlug ?? 'it-development',
        canAccessDepartment: () => true,
      }
    }

    // Allowed departments: from profile.user.departments (multi-dept heads) or single user.department
    const allowed: DepartmentRouteSlug[] = []
    for (const name of departmentNames) {
      const slug = departmentToSlug(name)
      if (slug && DEPARTMENT_ROUTE_SLUGS.includes(slug as DepartmentRouteSlug)) {
        allowed.push(slug as DepartmentRouteSlug)
      }
    }

    return {
      ...baseState,
      hasAccessProfile: true,
      allowedDepartmentSlugs: allowed,
      canAccessAllDepartments: false,
      userDepartmentSlug: userSlug,
      canAccessDepartment: (slug: string) => allowed.includes(slug as DepartmentRouteSlug),
    }
  }, [user, isLoading, isMsalLoading, isAuthenticated])
}
