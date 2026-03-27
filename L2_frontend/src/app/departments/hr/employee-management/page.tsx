'use client'

import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import { RequestOverview } from './components/request-overview'
import type { Venue } from '@/lib/api/types'

export default function HRRequestsPage() {
  const { hasPermission } = usePermissions()
  const canRead = hasPermission('hr-overview.read')

  const venuesQuery = useQuery({
    queryKey: ['venues', 'all'],
    queryFn: () => apiClient.venue.venues.getAll(),
    enabled: canRead,
    staleTime: 5 * 60 * 1000,
  })
  const venues: Venue[] = venuesQuery.data?.venues ?? []

  const requestsQuery = useQuery({
    queryKey: ['hr', 'requests', 'all'],
    queryFn: () => apiClient.hr.getRequests({ limit: 1000 }),
    enabled: canRead,
  })
  const requests = requestsQuery.data?.requests ?? []

  return (
    <RequestOverview
      requests={requests}
      venues={venues}
      isLoading={requestsQuery.isLoading}
      onRefresh={() => requestsQuery.refetch()}
    />
  )
}
