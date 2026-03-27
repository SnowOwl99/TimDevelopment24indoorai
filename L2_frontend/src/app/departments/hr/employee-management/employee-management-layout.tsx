'use client'

import { useMemo } from 'react'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import {
  ArrowLeft,
  UserCog,
  ClipboardList,
  Clock,
  Loader2,
  CheckCircle2,
} from 'lucide-react'

const BASE = '/departments/hr/employee-management'

const TAB_ROUTES = [
  { segment: '', label: 'Requests' },
  { segment: 'config', label: 'Employee Configuration' },
  { segment: 'contracts', label: 'Contract Management' },
] as const

export function EmployeeManagementLayout({ children }: { children: React.ReactNode }) {
  const { hasPermission, isLoading: permLoading } = usePermissions()
  const canRead = hasPermission('hr-overview.read')
  const canConfig = hasPermission('hr-config.read')
  const pathname = usePathname() ?? ''
  const relativePath = pathname.replace(BASE, '').replace(/^\//, '')

  const requestsQuery = useQuery({
    queryKey: ['hr', 'requests', 'all'],
    queryFn: () => apiClient.hr.getRequests({ limit: 1000 }),
    enabled: canRead,
    staleTime: 30_000,
  })
  const requests = requestsQuery.data?.requests ?? []

  const stats = useMemo(() => {
    const now = new Date()
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
    return {
      total: requests.length,
      pending: requests.filter((r) => r.status === 'pending_approval').length,
      processing: requests.filter((r) => r.status === 'processing' || r.status === 'approved').length,
      completedThisMonth: requests.filter(
        (r) => r.status === 'completed' && r.completed_at && new Date(r.completed_at) >= monthStart
      ).length,
    }
  }, [requests])

  if (permLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-96" />
      </div>
    )
  }

  if (!canRead) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/departments/hr"><ArrowLeft className="h-4 w-4" /></Link>
        </Button>
        <Card className="border-destructive/40">
          <CardContent className="pt-6">
            <p className="text-destructive">
              You do not have access to this page. Request <strong>hr-overview.read</strong> from your administrator.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full gap-4">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" asChild aria-label="Back to HR">
          <Link href="/departments/hr"><ArrowLeft className="h-4 w-4" /></Link>
        </Button>
        <span className="text-muted-foreground">/</span>
        <div className="flex items-center gap-2">
          <UserCog className="h-5 w-5 text-primary" />
          <h1 className="text-2xl font-bold text-foreground">Employee Management</h1>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SummaryCard title="Total Requests" value={stats.total} icon={<ClipboardList className="h-4 w-4 text-muted-foreground" />} loading={requestsQuery.isLoading} />
        <SummaryCard title="Pending Approval" value={stats.pending} icon={<Clock className="h-4 w-4 text-yellow-500" />} loading={requestsQuery.isLoading} />
        <SummaryCard title="In Progress" value={stats.processing} icon={<Loader2 className="h-4 w-4 text-blue-500" />} loading={requestsQuery.isLoading} />
        <SummaryCard title="Completed This Month" value={stats.completedThisMonth} icon={<CheckCircle2 className="h-4 w-4 text-green-500" />} loading={requestsQuery.isLoading} />
      </div>

      {/* Route-based tab bar */}
      <div className="flex flex-wrap gap-1 border-b border-border">
        {TAB_ROUTES.map(({ segment, label }) => {
          const isConfigTab = segment === 'config' || segment === 'contracts'
          if (isConfigTab && !canConfig) return null

          const href = segment === '' ? BASE : `${BASE}/${segment}`
          const active = segment === ''
            ? relativePath === ''
            : relativePath === segment || relativePath.startsWith(segment + '/')

          return (
            <Link
              key={segment || 'requests'}
              href={href}
              className={`px-4 py-2 text-sm font-medium rounded-t-md border-b-2 -mb-px transition-colors ${
                active
                  ? 'border-primary text-primary bg-background'
                  : 'border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50'
              }`}
            >
              {label}
            </Link>
          )
        })}
      </div>

      {/* Page content */}
      <div className="flex-1 min-h-0">{children}</div>
    </div>
  )
}

function SummaryCard({ title, value, icon, loading }: { title: string; value: number; icon: React.ReactNode; loading: boolean }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        {icon}
      </CardHeader>
      <CardContent>
        {loading ? <Skeleton className="h-8 w-16" /> : <div className="text-2xl font-bold">{value}</div>}
      </CardContent>
    </Card>
  )
}
