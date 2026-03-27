'use client'

import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import { ContractManagementPanel } from '../components/contract-management-panel'
import type { Venue } from '@/lib/api/types'

export default function HRContractManagementPage() {
  const { hasPermission } = usePermissions()
  const canRead = hasPermission('hr-overview.read')

  const venuesQuery = useQuery({
    queryKey: ['venues', 'all'],
    queryFn: () => apiClient.venue.venues.getAll(),
    enabled: canRead,
    staleTime: 5 * 60 * 1000,
  })
  const venues: Venue[] = venuesQuery.data?.venues ?? []

  return <ContractManagementPanel venues={venues} />
}
