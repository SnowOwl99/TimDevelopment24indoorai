'use client'

import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import { EmployeeConfigPanel } from '../components/employee-config-panel'
import type { Venue } from '@/lib/api/types'

export default function HREmployeeConfigPage() {
  const { hasPermission } = usePermissions()
  const canRead = hasPermission('hr-overview.read')

  const venuesQuery = useQuery({
    queryKey: ['venues', 'all'],
    queryFn: () => apiClient.venue.venues.getAll(),
    enabled: canRead,
    staleTime: 5 * 60 * 1000,
  })
  const venues: Venue[] = venuesQuery.data?.venues ?? []

  return <EmployeeConfigPanel venues={venues} />
}
