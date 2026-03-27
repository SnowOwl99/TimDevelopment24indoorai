'use client'

/**
 * Guards department routes: only the user's own department is allowed,
 * except IT & Development who can access all departments.
 * Redirects to /departments when access is not allowed.
 */

import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useDepartmentAccess } from '@/hooks/useDepartmentAccess'

export function DepartmentGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { canAccessDepartment, isAccessLoading, isAuthenticated, hasAccessProfile } = useDepartmentAccess()

  useEffect(() => {
    if (isAccessLoading) return
    if (!isAuthenticated) return
    if (!hasAccessProfile) return
    if (!pathname?.startsWith('/departments/')) return
    const rest = pathname.slice('/departments/'.length)
    const slug = rest.split('/')[0]
    if (!slug) return // exactly /departments - allowed
    if (!canAccessDepartment(slug)) {
      router.replace('/departments')
    }
  }, [pathname, canAccessDepartment, router, isAccessLoading, isAuthenticated, hasAccessProfile])

  return <>{children}</>
}
