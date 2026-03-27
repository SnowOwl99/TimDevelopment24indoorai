'use client'

/**
 * Venue Management Page
 * Centralized venue management with two sections:
 * 1. Mapping - Manage venue mappings to source systems (country, code, region, source IDs)
 * 2. Rights - Manage user assignments for Venue Manager (VM), Regional Manager (RM), Country Manager (CM), and Managing Director (MD)
 *
 * Reference data (users, offices, budget sheets, aggregator, BDW, SpendCloud, entity config) is loaded
 * via React Query with shared keys and 5–10 min staleTime. Only runs when user has admin.venues.read.
 * Security: L3 enforces admin.venues.* and spendcloud.read|invoices.read for SpendCloud; cache is per-tab.
 */

import { useState, useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Building2,
  Plus,
  Search,
  Edit,
  MapPin,
  Users,
  Settings,
  CheckCircle2,
  XCircle,
  Globe,
  UserPlus,
  Shield,
  Trash2,
  X,
} from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import type { User, Venue, VenueMapping, WorkforceOffice, VenueCreateRequest, VenueUpdateRequest } from '@/lib/api/types'
import { useTranslation } from 'react-i18next'

// ============================================================================
// Constants
// ============================================================================

const SOURCE_SYSTEM_OPTIONS = [
  { value: 'nostradamus', label: 'Nostradamus (workforce.Offices)' },
  { value: 'budget_prognosis', label: 'Budget Prognosis (Excel sheet name)' },
  { value: 'aggregator', label: 'Aggregator (Chief IT Database)' },
  { value: 'bureau-de-wit', label: 'Bureau de Wit (Inspection Audits)' },
  { value: 'spendcloud', label: 'SpendCloud (Bookkeeping administrations)' },
  { value: 'exact', label: 'Exact Online (Divisions)' },
  { value: 'loket', label: 'Loket (Employers / HR)' },
  { value: 'lucanet', label: 'LucaNet (Financial Consolidation)' },
  { value: 'entity_routing_config', label: 'Entity routing config (Invoice Router)' },
] as const

// ============================================================================
// Types
// ============================================================================

interface VenueWithManagers extends Venue {
  // Manager assignments grouped by type
  venueManagers: User[] // VM
  regionalManagers: User[] // RM
  countryManagers: User[] // CM
  managingDirectors: User[] // MD
  administrationManagers: User[] // ADM
}

// ============================================================================
// Main Component
// ============================================================================

export default function VenueManagementPage() {
  const { t } = useTranslation()
  const { hasPermission } = usePermissions()
  const [activeTab, setActiveTab] = useState<'mapping' | 'rights'>('mapping')
  
  // Permissions
  const canRead = hasPermission('admin.venues.read')
  const canCreate = hasPermission('admin.venues.create')
  const canUpdate = hasPermission('admin.venues.update')
  const canDelete = hasPermission('admin.venues.delete')
  const canReadScope = hasPermission('admin.scope.read')
  const canUpdateScope = hasPermission('admin.scope.update')
  
  // Mapping tab state (venues from venuesQuery; loading derived from query)
  const [mappingSearchQuery, setMappingSearchQuery] = useState('')
  const [showCreateVenueModal, setShowCreateVenueModal] = useState(false)
  const [showEditMappingModal, setShowEditMappingModal] = useState(false)
  const [editingVenue, setEditingVenue] = useState<Venue | null>(null)
  const [editingMapping, setEditingMapping] = useState<VenueMapping | null>(null)
  
  // Venue type filter (shared between tabs)
  type VenueTypeFilter = 'all' | '24indoor' | 'franchise'
  const [mappingVenueFilter, setMappingVenueFilter] = useState<VenueTypeFilter>('all')
  const [rightsVenueFilter, setRightsVenueFilter] = useState<VenueTypeFilter>('all')

  // Rights tab state (rightsLoading derived from venuesQuery below)
  const [rightsSearchQuery, setRightsSearchQuery] = useState('')
  const [showAssignManagerModal, setShowAssignManagerModal] = useState(false)
  const [assigningVenue, setAssigningVenue] = useState<Venue | null>(null)
  const [assigningManagerType, setAssigningManagerType] = useState<'vm' | 'rm' | 'cm' | 'md' | 'adm' | null>(null)
  const [assignManagerSearch, setAssignManagerSearch] = useState('')
  
  // User selection state
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([])

  // Reference data via React Query (enabled only when canRead; 5 min stale)
  const STALE_MS = 5 * 60 * 1000
  const usersQuery = useQuery({
    queryKey: ['admin', 'venue-refs', 'users'],
    queryFn: async () => {
      const result = await apiClient.user.getAll({ limit: 1000 })
      return result.users ?? []
    },
    enabled: canRead,
    staleTime: STALE_MS,
  })
  const allUsers = usersQuery.data ?? []
  const usersLoading = usersQuery.isLoading

  // Add Role modal state
  const [showAddRoleModal, setShowAddRoleModal] = useState(false)
  const [addRoleUserId, setAddRoleUserId] = useState<string>('')
  const [addRoleType, setAddRoleType] = useState<'VM' | 'RM' | 'CM' | 'MD' | 'ADM' | ''>('')
  const [addRoleAdmScope, setAddRoleAdmScope] = useState<'venue' | 'region' | 'country'>('venue')
  const [addRoleScopeValue, setAddRoleScopeValue] = useState<string>('')
  const [addRoleUserSearch, setAddRoleUserSearch] = useState('')
  const [addRoleSaving, setAddRoleSaving] = useState(false)

  const officesQuery = useQuery({
    queryKey: ['admin', 'venue-refs', 'offices'],
    queryFn: async () => {
      const result = await apiClient.venue.workforceOffices.getAll({ source_system: 'nostradamus', limit: 1000 })
      return result.offices ?? []
    },
    enabled: canRead,
    staleTime: STALE_MS,
  })
  const allOffices = officesQuery.data ?? []
  const officesLoading = officesQuery.isLoading

  const budgetSheetsQuery = useQuery({
    queryKey: ['admin', 'venue-refs', 'budget-sheets'],
    queryFn: async () => {
      const result = await apiClient.dataPull.getBudgetPrognosisSheetNames()
      return result.sheet_names ?? []
    },
    enabled: canRead,
    staleTime: STALE_MS,
  })
  const budgetSheetNames = budgetSheetsQuery.data ?? []
  const sheetsLoading = budgetSheetsQuery.isLoading

  const aggregatorQuery = useQuery({
    queryKey: ['admin', 'venue-refs', 'aggregator-venues'],
    queryFn: async () => {
      const result = await apiClient.venue.aggregatorVenues.getAll()
      return result.venues ?? []
    },
    enabled: canRead,
    staleTime: STALE_MS,
  })
  const aggregatorVenues = aggregatorQuery.data ?? []
  const aggregatorLoading = aggregatorQuery.isLoading

  // BDW locations (for mapping to Bureau de Wit audits)
  const [bdwLocations, setBdwLocations] = useState<{ location_id: number; location_name: string | null; city: string | null; last_audit_date: string | null; audit_count: number }[]>([])
  const [bdwLocationsLoading, setBdwLocationsLoading] = useState(false)

  const spendcloudQuery = useQuery({
    queryKey: ['admin', 'venue-refs', 'spendcloud-administrations'],
    queryFn: async () => {
      const result = await apiClient.venue.spendcloudAdministrations.getAll()
      return result.data ?? []
    },
    enabled: canRead,
    staleTime: STALE_MS,
  })
  const spendcloudAdministrations = spendcloudQuery.data ?? []
  const spendcloudLoading = spendcloudQuery.isLoading

  const exactDivisionsQuery = useQuery({
    queryKey: ['admin', 'venue-refs', 'exact-divisions'],
    queryFn: async () => {
      const result = await apiClient.venue.exactDivisions.getAll()
      return result.data ?? []
    },
    enabled: canRead,
    staleTime: STALE_MS,
  })
  const exactDivisions = exactDivisionsQuery.data ?? []
  const exactDivisionsLoading = exactDivisionsQuery.isLoading

  const loketEmployersQuery = useQuery({
    queryKey: ['admin', 'venue-refs', 'loket-employers'],
    queryFn: async () => {
      const result = await apiClient.hr.getLoketEmployersRef()
      return result.data ?? []
    },
    enabled: canRead,
    staleTime: STALE_MS,
  })
  const loketEmployers = loketEmployersQuery.data ?? []
  const loketEmployersLoading = loketEmployersQuery.isLoading

  const lucanetOrgsQuery = useQuery({
    queryKey: ['admin', 'venue-refs', 'lucanet-organisations'],
    queryFn: async () => {
      const result = await apiClient.venue.lucanetOrganisations.getAll()
      return result.organisations ?? []
    },
    enabled: canRead,
    staleTime: STALE_MS,
  })
  const lucanetOrganisations = lucanetOrgsQuery.data ?? []
  const lucanetOrgsLoading = lucanetOrgsQuery.isLoading

  const entityConfigQuery = useQuery({
    queryKey: ['admin', 'venue-refs', 'entity-config'],
    queryFn: async () => {
      const list = await apiClient.invoiceRouter.listEntityConfigs()
      return (list ?? []).map((e: { entity_config_id: string; entity_name: string }) => ({ entity_config_id: e.entity_config_id, entity_name: e.entity_name }))
    },
    enabled: canRead,
    staleTime: STALE_MS,
  })
  const entityConfigList = entityConfigQuery.data ?? []
  const entityConfigListLoading = entityConfigQuery.isLoading

  // Form state for create/edit venue
  const [venueFormData, setVenueFormData] = useState({
    name: '',
    code: '',
    countryCode: '',
    region: '',
    description: '',
    isActive: true,
    isFranchise: false,
  })

  // Form state for mapping
  const [mappingFormData, setMappingFormData] = useState({
    sourceSystem: 'nostradamus',
    sourceVenueId: '',
    sourceVenueName: '',
    isPrimary: false,
    selectedOfficeId: '', // For selecting from workforce.Offices
  })

  // ============================================================================
  // Data Loading
  // ============================================================================

  // Venues list: React Query so we can refetch after create/update/delete
  const venuesQuery = useQuery({
    queryKey: ['admin', 'venues'],
    queryFn: async (): Promise<VenueWithManagers[]> => {
      const result = await apiClient.venue.venues.getAll({ limit: 1000 })
      return result.venues.map((venue) => {
        const venueManagers: User[] = []
        const regionalManagers: User[] = []
        const countryManagers: User[] = []
        const managingDirectors: User[] = []
        const administrationManagers: User[] = []
        venue.managers.forEach((manager) => {
          const user: User = {
            user_id: manager.user_id,
            email: manager.user_email || '',
            display_name: manager.user_display_name || undefined,
            is_active: true,
            roles: [],
            created_at: '',
            updated_at: '',
            entra_object_id: manager.user_id,
          }
          if (manager.manager_type === 'VM') venueManagers.push(user)
          else if (manager.manager_type === 'RM') regionalManagers.push(user)
          else if (manager.manager_type === 'CM') countryManagers.push(user)
          else if (manager.manager_type === 'MD') managingDirectors.push(user)
          else if (manager.manager_type === 'ADM') administrationManagers.push(user)
        })
        return {
          ...venue,
          venueManagers,
          regionalManagers,
          countryManagers,
          managingDirectors,
          administrationManagers,
        }
      })
    },
    enabled: canRead,
    staleTime: 1 * 60 * 1000,
  })
  const venues = venuesQuery.data ?? []
  const refetchVenues = useCallback(() => { venuesQuery.refetch() }, [venuesQuery])
  const mappingLoading = venuesQuery.isLoading && activeTab === 'mapping'
  const rightsLoading = venuesQuery.isLoading && activeTab === 'rights'

  async function loadVenues() {
    await refetchVenues()
  }

  // ============================================================================
  // Filtering
  // ============================================================================

  // Derived scope options for Add Role modal
  const uniqueRegions = [...new Set(venues.map(v => v.region).filter(Boolean))] as string[]
  const uniqueCountries = [...new Set(venues.map(v => v.country_code).filter(Boolean))] as string[]

  function getTargetVenuesForRole(roleType: string, admScope: string, scopeValue: string): VenueWithManagers[] {
    if (!scopeValue) return []
    if (roleType === 'VM') return venues.filter(v => v.venue_id === scopeValue)
    if (roleType === 'RM') return venues.filter(v => v.region === scopeValue)
    if (roleType === 'CM' || roleType === 'MD') return venues.filter(v => v.country_code === scopeValue)
    if (roleType === 'ADM') {
      if (admScope === 'venue') return venues.filter(v => v.venue_id === scopeValue)
      if (admScope === 'region') return venues.filter(v => v.region === scopeValue)
      if (admScope === 'country') return venues.filter(v => v.country_code === scopeValue)
    }
    return []
  }

  const addRoleTargetVenues = addRoleType
    ? getTargetVenuesForRole(addRoleType, addRoleAdmScope, addRoleScopeValue)
    : []

  function applyVenueTypeFilter(list: VenueWithManagers[], filter: VenueTypeFilter): VenueWithManagers[] {
    if (filter === '24indoor') return list.filter(v => !v.is_franchise)
    if (filter === 'franchise') return list.filter(v => v.is_franchise)
    return list
  }

  const filteredVenues = applyVenueTypeFilter(venues, mappingVenueFilter).filter((venue) => {
    const q = mappingSearchQuery.toLowerCase()
    return !q ||
      venue.name.toLowerCase().includes(q) ||
      venue.code?.toLowerCase().includes(q) ||
      venue.country_code?.toLowerCase().includes(q) ||
      venue.region?.toLowerCase().includes(q)
  })

  const filteredRightsVenues = applyVenueTypeFilter(venues, rightsVenueFilter).filter((venue) => {
    const q = rightsSearchQuery.toLowerCase()
    return !q ||
      venue.name.toLowerCase().includes(q) ||
      venue.code?.toLowerCase().includes(q) ||
      venue.country_code?.toLowerCase().includes(q) ||
      venue.region?.toLowerCase().includes(q)
  })

  // ============================================================================
  // Handlers
  // ============================================================================

  function handleCreateVenue() {
    setVenueFormData({
      name: '',
      code: '',
      countryCode: '',
      region: '',
      description: '',
      isActive: true,
      isFranchise: false,
    })
    setEditingVenue(null)
    setShowCreateVenueModal(true)
  }

  function handleEditVenue(venue: Venue) {
    setVenueFormData({
      name: venue.name,
      code: venue.code || '',
      countryCode: venue.country_code || '',
      region: venue.region || '',
      description: venue.description || '',
      isActive: venue.is_active,
      isFranchise: venue.is_franchise,
    })
    setEditingVenue(venue)
    setShowCreateVenueModal(true)
  }

  function handleEditMapping(venue: Venue, mapping: VenueMapping) {
    setEditingVenue(venue)
    setEditingMapping(mapping)
    
    // Find matching office if exists
    const matchingOffice = allOffices.find(
      o => o.source_key === mapping.source_venue_id && o.source_system === mapping.source_system
    )
    
    setMappingFormData({
      sourceSystem: mapping.source_system,
      sourceVenueId: mapping.source_venue_id,
      sourceVenueName: mapping.source_venue_name || '',
      isPrimary: mapping.is_primary,
      selectedOfficeId: matchingOffice?.office_id || '',
    })
    setShowEditMappingModal(true)
  }

  function handleAddMapping(venue: Venue) {
    setEditingVenue(venue)
    setEditingMapping(null)
    setMappingFormData({
      sourceSystem: 'nostradamus',
      sourceVenueId: '',
      sourceVenueName: '',
      isPrimary: false,
      selectedOfficeId: '',
    })
    setShowEditMappingModal(true)
  }

  function handleOfficeSelection(officeId: string) {
    const office = allOffices.find(o => o.office_id === officeId)
    if (office) {
      setMappingFormData({
        ...mappingFormData,
        selectedOfficeId: officeId,
        sourceVenueId: office.source_key,
        sourceVenueName: office.name,
        sourceSystem: office.source_system,
      })
    }
  }

  function handleAssignManager(venue: VenueWithManagers, managerType: 'vm' | 'rm' | 'cm' | 'md' | 'adm') {
    setAssigningVenue(venue)
    setAssigningManagerType(managerType)
    
    // Pre-select current users for this manager type
    let currentUserIds: string[] = []
    if (managerType === 'vm') currentUserIds = venue.venueManagers.map(u => u.user_id)
    else if (managerType === 'rm') currentUserIds = venue.regionalManagers.map(u => u.user_id)
    else if (managerType === 'cm') currentUserIds = venue.countryManagers.map(u => u.user_id)
    else if (managerType === 'md') currentUserIds = venue.managingDirectors.map(u => u.user_id)
    else if (managerType === 'adm') currentUserIds = venue.administrationManagers.map(u => u.user_id)
    
    setSelectedUserIds(currentUserIds)
    setShowAssignManagerModal(true)
  }

  async function handleSaveVenue() {
    try {
      // Transform form data from camelCase to snake_case for API
      const apiData = {
        name: venueFormData.name,
        code: venueFormData.code || undefined,
        country_code: venueFormData.countryCode || undefined,
        region: venueFormData.region || undefined,
        description: venueFormData.description || undefined,
        is_active: venueFormData.isActive,
        is_franchise: venueFormData.isFranchise,
      }
      
      if (editingVenue) {
        // Update existing
        const updateData: VenueUpdateRequest = apiData
        await apiClient.venue.venues.update(editingVenue.venue_id, updateData)
        await refetchVenues()
      } else {
        // Create new
        const createData: VenueCreateRequest = apiData
        await apiClient.venue.venues.create(createData)
        await refetchVenues()
      }
      
      setShowCreateVenueModal(false)
      setEditingVenue(null)
    } catch (error: any) {
      console.error('Failed to save venue:', error)
      const errorMessage = error?.message || 'Unknown error'
      if (errorMessage.includes('403') || errorMessage.includes('Forbidden')) {
        alert('Permission denied: You need the "admin.venues.create" permission to create venues.\n\nPlease:\n1. Ensure the venue management permissions SQL script has been run\n2. Verify your role has the permission assigned\n3. Log out and log back in to refresh your session')
      } else {
        alert(`Failed to save venue: ${errorMessage}`)
      }
    }
  }

  async function handleSaveMapping() {
    if (!editingVenue) return
    
    try {
      if (editingMapping) {
        // Update existing mapping
        await apiClient.venue.mappings.update(
          editingVenue.venue_id,
          editingMapping.mapping_id,
          {
            source_venue_name: mappingFormData.sourceVenueName,
            is_primary: mappingFormData.isPrimary,
          }
        )
      } else {
        // Add new mapping
        await apiClient.venue.mappings.create(editingVenue.venue_id, {
          source_system: mappingFormData.sourceSystem,
          source_venue_id: mappingFormData.sourceVenueId,
          source_venue_name: mappingFormData.sourceVenueName,
          is_primary: mappingFormData.isPrimary,
        })
      }
      
      // Reload venues to get updated data
      await loadVenues()
      
      setShowEditMappingModal(false)
      setEditingVenue(null)
      setEditingMapping(null)
    } catch (error: any) {
      console.error('Failed to save mapping:', error)
      const errorMessage = error?.message || 'Unknown error'
      if (errorMessage.includes('503') || errorMessage.includes('Service Unavailable')) {
        alert('Service unavailable: The backend service (L4a) may not be running.\n\nPlease:\n1. Check if L4a App Services is running\n2. Verify the service is accessible at http://localhost:8010\n3. Check the L4a logs for errors')
      } else if (errorMessage.includes('403') || errorMessage.includes('Forbidden')) {
        alert('Permission denied: You need the "admin.venues.update" permission to create mappings.\n\nPlease:\n1. Ensure your role has the permission assigned\n2. Log out and log back in to refresh your session')
      } else {
        alert(`Failed to save mapping: ${errorMessage}`)
      }
    }
  }

  async function handleDeleteMapping() {
    if (!editingVenue || !editingMapping) return

    const confirmed = window.confirm(
      `Remove mapping "${editingMapping.source_system}" from venue "${editingVenue.name}"?`
    )
    if (!confirmed) return

    try {
      await apiClient.venue.mappings.delete(editingVenue.venue_id, editingMapping.mapping_id)

      // Reload venues to get updated data
      await loadVenues()

      setShowEditMappingModal(false)
      setEditingVenue(null)
      setEditingMapping(null)
    } catch (error: any) {
      console.error('Failed to delete mapping:', error)
      const errorMessage = error?.message || 'Unknown error'
      if (errorMessage.includes('503') || errorMessage.includes('Service Unavailable')) {
        alert('Service unavailable: The backend service (L4a) may not be running.\n\nPlease:\n1. Check if L4a App Services is running\n2. Verify the service is accessible at http://localhost:8010\n3. Check the L4a logs for errors')
      } else if (errorMessage.includes('403') || errorMessage.includes('Forbidden')) {
        alert('Permission denied: You need the "admin.venues.delete" permission to remove mappings.\n\nPlease:\n1. Ensure your role has the permission assigned\n2. Log out and log back in to refresh your session')
      } else {
        alert(`Failed to delete mapping: ${errorMessage}`)
      }
    }
  }

  const managerTypeToKey = (mt: string): keyof Pick<VenueWithManagers, 'venueManagers' | 'regionalManagers' | 'countryManagers' | 'managingDirectors' | 'administrationManagers'> => {
    const upper = mt.toUpperCase()
    if (upper === 'VM') return 'venueManagers'
    if (upper === 'RM') return 'regionalManagers'
    if (upper === 'CM') return 'countryManagers'
    if (upper === 'MD') return 'managingDirectors'
    return 'administrationManagers'
  }

  async function handleSaveManagerAssignment() {
    if (!assigningVenue || !assigningManagerType) return
    
    try {
      await apiClient.venue.managers.assign(assigningVenue.venue_id, {
        user_ids: selectedUserIds,
        manager_type: assigningManagerType.toUpperCase() as 'VM' | 'RM' | 'CM' | 'MD' | 'ADM',
      })
      await refetchVenues()
      
      setShowAssignManagerModal(false)
      setAssigningVenue(null)
      setAssigningManagerType(null)
      setSelectedUserIds([])
      setAssignManagerSearch('')
    } catch (error) {
      console.error('Failed to assign managers:', error)
      alert('Failed to assign managers. Please check the console for details.')
    }
  }

  function handleOpenAddRole() {
    setAddRoleUserId('')
    setAddRoleType('')
    setAddRoleAdmScope('venue')
    setAddRoleScopeValue('')
    setAddRoleUserSearch('')
    setShowAddRoleModal(true)
  }

  async function handleSaveAddRole() {
    if (!addRoleUserId || !addRoleType || addRoleTargetVenues.length === 0) return

    setAddRoleSaving(true)
    try {
      const key = managerTypeToKey(addRoleType)
      const assignedVenueIds: string[] = []

      for (const venue of addRoleTargetVenues) {
        const existing = venue[key].map((u: User) => u.user_id)
        if (existing.includes(addRoleUserId)) continue
        const combined = [...existing, addRoleUserId]
        await apiClient.venue.managers.assign(venue.venue_id, {
          user_ids: combined,
          manager_type: addRoleType as 'VM' | 'RM' | 'CM' | 'MD' | 'ADM',
        })
        assignedVenueIds.push(venue.venue_id)
      }

      await refetchVenues()

      setShowAddRoleModal(false)
    } catch (error) {
      console.error('Failed to assign role:', error)
      alert('Failed to assign role. Please check the console for details.')
    } finally {
      setAddRoleSaving(false)
    }
  }

  async function handleRemoveManager(venueId: string, managerType: 'vm' | 'rm' | 'cm' | 'md' | 'adm', userId: string) {
    try {
      await apiClient.venue.managers.remove(venueId, userId, managerType.toUpperCase())
      await refetchVenues()
    } catch (error) {
      console.error('Failed to remove manager:', error)
      alert('Failed to remove manager. Please check the console for details.')
    }
  }

  // ============================================================================
  // Render
  // ============================================================================

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">
            {t('navigation.venue_management', { defaultValue: 'Venue Management' })}
          </h1>
          <p className="text-muted-foreground mt-2">
            Manage venue mappings to source systems and assign management roles
          </p>
        </div>
      </div>

      {/* Tabs */}
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'mapping' | 'rights')}>
        <TabsList>
          <TabsTrigger value="mapping">
            <MapPin className="h-4 w-4 mr-2" />
            Mapping
          </TabsTrigger>
          <TabsTrigger value="rights">
            <Shield className="h-4 w-4 mr-2" />
            Rights & Management
          </TabsTrigger>
        </TabsList>

        {/* Mapping Tab */}
        <TabsContent value="mapping" className="space-y-6">
          {/* Search and filters */}
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-4">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    type="text"
                    placeholder="Search venues by name, code, country, or region..."
                    value={mappingSearchQuery}
                    onChange={(e) => setMappingSearchQuery(e.target.value)}
                    className="pl-10"
                  />
                </div>
                <div className="flex rounded-lg border overflow-hidden shrink-0">
                  {(['all', '24indoor', 'franchise'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={`px-3 py-2 text-xs font-medium transition-colors ${
                        mappingVenueFilter === f
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-background text-muted-foreground hover:text-foreground hover:bg-accent'
                      }`}
                      onClick={() => setMappingVenueFilter(f)}
                    >
                      {f === 'all' ? 'All' : f === '24indoor' ? '24indoor' : 'Franchise'}
                    </button>
                  ))}
                </div>
                {canCreate && (
                  <Button onClick={handleCreateVenue}>
                    <Plus className="h-4 w-4 mr-2" />
                    Create Venue
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Venues table */}
          <Card>
            <CardHeader>
              <CardTitle>Venue Mappings</CardTitle>
              <CardDescription>
                Manage venues and their mappings to source systems (Nostradamus, etc.)
              </CardDescription>
            </CardHeader>
            <CardContent>
              {mappingLoading ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-16 w-full" />
                  ))}
                </div>
              ) : filteredVenues.length === 0 ? (
                <div className="text-center py-12">
                  <Building2 className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">
                    {mappingSearchQuery ? 'No venues found matching your search.' : 'No venues found.'}
                  </p>
                  {!mappingSearchQuery && canCreate && (
                    <p className="text-sm text-muted-foreground mt-2">
                      Use &quot;Create Venue&quot; above to add a venue, then use &quot;Add mapping&quot; in the Actions column to link it to a source system.
                    </p>
                  )}
                  {!mappingSearchQuery && canRead && !canUpdate && (
                    <p className="text-sm text-muted-foreground mt-2">
                      You need <strong>admin.venues.update</strong> to add or edit mappings. Ask an admin to assign that permission to your role.
                    </p>
                  )}
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Code</TableHead>
                      <TableHead>Country</TableHead>
                      <TableHead>Region</TableHead>
                      <TableHead>Source Mappings</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                      {filteredVenues.map((venue) => (
                      <TableRow key={venue.venue_id}>
                        <TableCell className="font-medium">{venue.name}</TableCell>
                        <TableCell>
                          {venue.code ? (
                            <Badge variant="outline">{venue.code}</Badge>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {venue.country_code ? (
                            <Badge variant="secondary">{venue.country_code}</Badge>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {venue.region ? (
                            <span className="text-sm">{venue.region}</span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {venue.mappings.map((mapping) => (
                              <Badge
                                key={mapping.mapping_id}
                                variant={mapping.is_primary ? 'default' : 'outline'}
                                className={`text-xs ${canUpdate ? 'cursor-pointer hover:opacity-80' : ''}`}
                                onClick={canUpdate ? () => handleEditMapping(venue, mapping) : undefined}
                                title={canUpdate ? 'Edit mapping' : undefined}
                              >
                                {mapping.source_system}
                                {mapping.is_primary && (
                                  <CheckCircle2 className="h-3 w-3 ml-1" />
                                )}
                              </Badge>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {venue.is_active ? (
                              <Badge variant="default" className="bg-green-600">
                                <CheckCircle2 className="h-3 w-3 mr-1" />
                                Active
                              </Badge>
                            ) : (
                              <Badge variant="secondary">
                                <XCircle className="h-3 w-3 mr-1" />
                                Inactive
                              </Badge>
                            )}
                            {venue.is_franchise && (
                              <Badge variant="outline" className="border-orange-500/50 text-orange-700 dark:text-orange-400">
                                Franchise
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            {canUpdate ? (
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleAddMapping(venue)}
                                  title="Add mapping"
                                >
                                  <Plus className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleEditVenue(venue)}
                                  title="Edit venue"
                                >
                                  <Edit className="h-4 w-4" />
                                </Button>
                              </>
                            ) : (
                              <span className="text-xs text-muted-foreground">admin.venues.update required</span>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          {/* Stats cards */}
          <div className="grid gap-4 grid-cols-1 md:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Total Venues</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{venues.length}</div>
                <p className="text-xs text-muted-foreground mt-1">All venues</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Active Venues</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {venues.filter((v) => v.is_active).length}
                </div>
                <p className="text-xs text-muted-foreground mt-1">Currently active</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Source Systems</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {new Set(venues.flatMap((v) => v.mappings.map((m) => m.source_system))).size}
                </div>
                <p className="text-xs text-muted-foreground mt-1">Connected systems</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Total Mappings</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {venues.reduce((sum, v) => sum + v.mappings.length, 0)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">All mappings</p>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Rights Tab */}
        <TabsContent value="rights" className="space-y-6">
          {/* Search + Add Role */}
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-4">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    type="text"
                    placeholder="Search venues by name, code, country, or region..."
                    value={rightsSearchQuery}
                    onChange={(e) => setRightsSearchQuery(e.target.value)}
                    className="pl-10"
                  />
                </div>
                <div className="flex rounded-lg border overflow-hidden shrink-0">
                  {(['all', '24indoor', 'franchise'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={`px-3 py-2 text-xs font-medium transition-colors ${
                        rightsVenueFilter === f
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-background text-muted-foreground hover:text-foreground hover:bg-accent'
                      }`}
                      onClick={() => setRightsVenueFilter(f)}
                    >
                      {f === 'all' ? 'All' : f === '24indoor' ? '24indoor' : 'Franchise'}
                    </button>
                  ))}
                </div>
                {canUpdateScope && (
                  <Button onClick={handleOpenAddRole}>
                    <UserPlus className="h-4 w-4 mr-2" />
                    Add Role
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Venues with manager assignments table */}
          <Card>
            <CardHeader>
              <CardTitle>Management Assignments</CardTitle>
              <CardDescription>
                Assign users as Venue Managers (VM), Regional Managers (RM), Country Managers (CM), Managing Directors (MD), or Administration (ADM)
              </CardDescription>
            </CardHeader>
            <CardContent>
              {rightsLoading ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-16 w-full" />
                  ))}
                </div>
              ) : filteredRightsVenues.length === 0 ? (
                <div className="text-center py-12">
                  <Building2 className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">
                    {rightsSearchQuery ? 'No venues found matching your search.' : 'No venues found.'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Venue</TableHead>
                        <TableHead>Code</TableHead>
                        <TableHead>Country</TableHead>
                        <TableHead>Region</TableHead>
                        <TableHead>VM</TableHead>
                        <TableHead>RM</TableHead>
                        <TableHead>CM</TableHead>
                        <TableHead>MD</TableHead>
                        <TableHead>ADM</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredRightsVenues.map((venue) => (
                        <TableRow key={venue.venue_id}>
                          <TableCell className="font-medium">{venue.name}</TableCell>
                          <TableCell>
                            {venue.code ? (
                              <Badge variant="outline">{venue.code}</Badge>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell>
                            {venue.country_code ? (
                              <Badge variant="secondary">{venue.country_code}</Badge>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell>
                            {venue.region ? (
                              <span className="text-sm">{venue.region}</span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          {/* VM Column */}
                          <TableCell>
                            <div className="space-y-1 min-w-[150px]">
                              {venue.venueManagers.length > 0 ? (
                                venue.venueManagers.map((user) => (
                                  <Badge key={user.user_id} variant="outline" className="flex items-center gap-1 w-fit">
                                    {user.display_name || user.email}
                                    {canUpdateScope && (
                                      <X
                                        className="h-3 w-3 cursor-pointer hover:text-destructive"
                                        onClick={() => handleRemoveManager(venue.venue_id, 'vm', user.user_id)}
                                      />
                                    )}
                                  </Badge>
                                ))
                              ) : (
                                <span className="text-xs text-muted-foreground">—</span>
                              )}
                              {canUpdateScope && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 text-xs"
                                  onClick={() => handleAssignManager(venue, 'vm')}
                                >
                                  <UserPlus className="h-3 w-3 mr-1" />
                                  Add
                                </Button>
                              )}
                            </div>
                          </TableCell>
                          {/* RM Column */}
                          <TableCell>
                            <div className="space-y-1 min-w-[150px]">
                              {venue.regionalManagers.length > 0 ? (
                                venue.regionalManagers.map((user) => (
                                  <Badge key={user.user_id} variant="secondary" className="flex items-center gap-1 w-fit">
                                    {user.display_name || user.email}
                                    {canUpdateScope && (
                                      <X
                                        className="h-3 w-3 cursor-pointer hover:text-destructive"
                                        onClick={() => handleRemoveManager(venue.venue_id, 'rm', user.user_id)}
                                      />
                                    )}
                                  </Badge>
                                ))
                              ) : (
                                <span className="text-xs text-muted-foreground">—</span>
                              )}
                              {canUpdateScope && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 text-xs"
                                  onClick={() => handleAssignManager(venue, 'rm')}
                                >
                                  <UserPlus className="h-3 w-3 mr-1" />
                                  Add
                                </Button>
                              )}
                            </div>
                          </TableCell>
                          {/* CM Column */}
                          <TableCell>
                            <div className="space-y-1 min-w-[150px]">
                              {venue.countryManagers.length > 0 ? (
                                venue.countryManagers.map((user) => (
                                  <Badge key={user.user_id} variant="default" className="flex items-center gap-1 w-fit">
                                    {user.display_name || user.email}
                                    {canUpdateScope && (
                                      <X
                                        className="h-3 w-3 cursor-pointer hover:text-destructive"
                                        onClick={() => handleRemoveManager(venue.venue_id, 'cm', user.user_id)}
                                      />
                                    )}
                                  </Badge>
                                ))
                              ) : (
                                <span className="text-xs text-muted-foreground">—</span>
                              )}
                              {canUpdateScope && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 text-xs"
                                  onClick={() => handleAssignManager(venue, 'cm')}
                                >
                                  <UserPlus className="h-3 w-3 mr-1" />
                                  Add
                                </Button>
                              )}
                            </div>
                          </TableCell>
                          {/* MD Column */}
                          <TableCell>
                            <div className="space-y-1 min-w-[150px]">
                              {venue.managingDirectors.length > 0 ? (
                                venue.managingDirectors.map((user) => (
                                  <Badge key={user.user_id} variant="default" className="flex items-center gap-1 w-fit bg-purple-600">
                                    {user.display_name || user.email}
                                    {canUpdateScope && (
                                      <X
                                        className="h-3 w-3 cursor-pointer hover:text-destructive"
                                        onClick={() => handleRemoveManager(venue.venue_id, 'md', user.user_id)}
                                      />
                                    )}
                                  </Badge>
                                ))
                              ) : (
                                <span className="text-xs text-muted-foreground">—</span>
                              )}
                              {canUpdateScope && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 text-xs"
                                  onClick={() => handleAssignManager(venue, 'md')}
                                >
                                  <UserPlus className="h-3 w-3 mr-1" />
                                  Add
                                </Button>
                              )}
                            </div>
                          </TableCell>
                          {/* ADM Column */}
                          <TableCell>
                            <div className="space-y-1 min-w-[150px]">
                              {venue.administrationManagers.length > 0 ? (
                                venue.administrationManagers.map((user) => (
                                  <Badge key={user.user_id} variant="outline" className="flex items-center gap-1 w-fit border-amber-500/50 text-amber-700 dark:text-amber-400">
                                    {user.display_name || user.email}
                                    {canUpdateScope && (
                                      <X
                                        className="h-3 w-3 cursor-pointer hover:text-destructive"
                                        onClick={() => handleRemoveManager(venue.venue_id, 'adm', user.user_id)}
                                      />
                                    )}
                                  </Badge>
                                ))
                              ) : (
                                <span className="text-xs text-muted-foreground">—</span>
                              )}
                              {canUpdateScope && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 text-xs"
                                  onClick={() => handleAssignManager(venue, 'adm')}
                                >
                                  <UserPlus className="h-3 w-3 mr-1" />
                                  Add
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Stats cards */}
          <div className="grid gap-4 grid-cols-1 md:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Total Venues</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{venues.length}</div>
                <p className="text-xs text-muted-foreground mt-1">All venues</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Venue Managers</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {venues.reduce((sum, v) => sum + v.venueManagers.length, 0)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">VM assignments</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Regional Managers</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {venues.reduce((sum, v) => sum + v.regionalManagers.length, 0)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">RM assignments</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Country Managers</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {venues.reduce((sum, v) => sum + v.countryManagers.length, 0)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">CM assignments</p>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

      </Tabs>

      {/* Create/Edit Venue Modal */}
      <Dialog open={showCreateVenueModal} onOpenChange={setShowCreateVenueModal}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingVenue ? 'Edit Venue' : 'Create Venue'}</DialogTitle>
            <DialogDescription>
              {editingVenue ? 'Update venue information' : 'Create a new venue'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="name">Name *</Label>
              <Input
                id="name"
                value={venueFormData.name}
                onChange={(e) => setVenueFormData({ ...venueFormData, name: e.target.value })}
                placeholder="Venue name"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="code">Code</Label>
                <Input
                  id="code"
                  value={venueFormData.code}
                  onChange={(e) => setVenueFormData({ ...venueFormData, code: e.target.value })}
                  placeholder="HQ"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="countryCode">Country Code</Label>
                <Input
                  id="countryCode"
                  value={venueFormData.countryCode}
                  onChange={(e) => setVenueFormData({ ...venueFormData, countryCode: e.target.value.toUpperCase().trim() })}
                  placeholder="NL"
                  maxLength={2}
                />
                <p className="text-xs text-muted-foreground">
                  ISO 2-letter country code (e.g., NL, DE, BE)
                </p>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="region">Region</Label>
              <Input
                id="region"
                value={venueFormData.region}
                onChange={(e) => setVenueFormData({ ...venueFormData, region: e.target.value })}
                placeholder="North, South, etc."
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                value={venueFormData.description}
                onChange={(e) => setVenueFormData({ ...venueFormData, description: e.target.value })}
                placeholder="Optional description"
                rows={3}
              />
            </div>
            <div className="flex items-center gap-6">
              <div className="flex items-center space-x-2">
                <Switch
                  id="isActive"
                  checked={venueFormData.isActive}
                  onCheckedChange={(checked) => setVenueFormData({ ...venueFormData, isActive: checked })}
                />
                <Label htmlFor="isActive">Active</Label>
              </div>
              <div className="flex items-center space-x-2">
                <Switch
                  id="isFranchise"
                  checked={venueFormData.isFranchise}
                  onCheckedChange={(checked) => setVenueFormData({ ...venueFormData, isFranchise: checked })}
                />
                <Label htmlFor="isFranchise">Franchise</Label>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreateVenueModal(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveVenue} disabled={!venueFormData.name}>
              {editingVenue ? 'Update' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Mapping Modal */}
      <Dialog open={showEditMappingModal} onOpenChange={setShowEditMappingModal}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editingMapping ? 'Edit Mapping' : 'Add Source Mapping'}
            </DialogTitle>
            <DialogDescription>
              {editingMapping
                ? 'Update source system mapping'
                : `Add a new source system mapping for ${editingVenue?.name}`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="sourceSystem">Source System *</Label>
              <SearchableSelect
                value={mappingFormData.sourceSystem}
                onValueChange={(value) => {
                  setMappingFormData({
                    ...mappingFormData,
                    sourceSystem: value,
                    selectedOfficeId: '',
                    sourceVenueId: '',
                    sourceVenueName: '',
                  })
                }}
                options={SOURCE_SYSTEM_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                placeholder="Select source system..."
                contentClassName="z-[10000]"
              />
            </div>
            
            {/* Entity routing config (Invoice Router entity → venue for SpendCloud reconciliation) */}
            {mappingFormData.sourceSystem === 'entity_routing_config' && (
              <div className="space-y-2">
                <Label>Invoice Router Entity *</Label>
                {entityConfigListLoading ? (
                  <Skeleton className="h-10 w-full" />
                ) : entityConfigList.length === 0 ? (
                  <div className="text-sm text-muted-foreground p-2 border rounded">
                    No entities found. Add entities under Invoice Router → Config → Entities.
                  </div>
                ) : (
                  <SearchableSelect
                    value={mappingFormData.sourceVenueId}
                    onValueChange={(value) => {
                      const ent = entityConfigList.find(e => e.entity_config_id === value)
                      setMappingFormData({
                        ...mappingFormData,
                        sourceVenueId: value,
                        sourceVenueName: ent?.entity_name ?? '',
                      })
                    }}
                    options={entityConfigList.map((ent) => ({
                      value: ent.entity_config_id,
                      label: ent.entity_name,
                    }))}
                    placeholder="Select an entity from the Invoice Router config..."
                    emptyMessage="No entities found."
                    contentClassName="z-[10000]"
                  />
                )}
                <p className="text-xs text-muted-foreground">
                  Links this venue to the Invoice Router “intended entity”. Use the same venue with a SpendCloud mapping for reminder reconciliation.
                </p>
              </div>
            )}

            {/* Office Selection (for Nostradamus) */}
            {mappingFormData.sourceSystem === 'nostradamus' && (
              <div className="space-y-2">
                <Label htmlFor="selectedOffice">Select Office from workforce.Offices *</Label>
                {officesLoading ? (
                  <Skeleton className="h-10 w-full" />
                ) : allOffices.length === 0 ? (
                  <div className="text-sm text-muted-foreground p-2 border rounded">
                    No offices found. Please ensure the workforce sync has been run.
                  </div>
                ) : (
                  <SearchableSelect
                    value={mappingFormData.selectedOfficeId}
                    onValueChange={handleOfficeSelection}
                    options={allOffices
                      .filter(o => o.source_system === 'nostradamus')
                      .map((office) => ({
                        value: office.office_id,
                        label: `${office.name} (${office.source_key})`,
                      }))}
                    placeholder="Select an office..."
                    emptyMessage="No offices found."
                    contentClassName="z-[10000]"
                  />
                )}
                <p className="text-xs text-muted-foreground">
                  Select an office from the workforce.Offices table to automatically map the Source Venue ID
                </p>
              </div>
            )}

            {/* Sheet Name Selection (for Budget Prognosis) */}
            {mappingFormData.sourceSystem === 'budget_prognosis' && (
              <div className="space-y-2">
                <Label>Excel Sheet Name *</Label>
                {sheetsLoading ? (
                  <Skeleton className="h-10 w-full" />
                ) : budgetSheetNames.length === 0 ? (
                  <div className="text-sm text-muted-foreground p-2 border rounded">
                    No sheet names found. Upload a budget prognosis Excel file first under Reporting &gt; Data Pull.
                  </div>
                ) : (
                  <SearchableSelect
                    value={mappingFormData.sourceVenueId}
                    onValueChange={(value) => {
                      setMappingFormData({
                        ...mappingFormData,
                        sourceVenueId: value,
                        sourceVenueName: value,
                      })
                    }}
                    options={budgetSheetNames.map((s) => ({
                      value: s.sheet_name,
                      label: s.is_matched ? `${s.sheet_name} (auto-matched)` : s.sheet_name,
                    }))}
                    placeholder="Select an Excel sheet name..."
                    emptyMessage="No sheet names found."
                    contentClassName="z-[10000]"
                  />
                )}
                <p className="text-xs text-muted-foreground">
                  Select the sheet name from the budget prognosis Excel that should map to this venue
                </p>
              </div>
            )}

            {/* Aggregator venue selection */}
            {mappingFormData.sourceSystem === 'aggregator' && (
              <div className="space-y-2">
                <Label>Aggregator Venue *</Label>
                {aggregatorLoading ? (
                  <Skeleton className="h-10 w-full" />
                ) : aggregatorVenues.length === 0 ? (
                  <div className="text-sm text-muted-foreground p-2 border rounded">
                    No venues found. Ensure the Aggregator Database (DAB) is running and reachable.
                  </div>
                ) : (
                  <SearchableSelect
                    value={mappingFormData.sourceVenueId}
                    onValueChange={(value) => {
                      const venue = aggregatorVenues.find(v => v.venue_code === value)
                      setMappingFormData({
                        ...mappingFormData,
                        sourceVenueId: value,
                        sourceVenueName: venue ? `${venue.venue_name}` : value,
                      })
                    }}
                    options={aggregatorVenues.map((v) => ({
                      value: v.venue_code,
                      label: `${v.venue_name} (${v.venue_code}) — ${v.venue_city}`,
                    }))}
                    placeholder="Select a venue from the Aggregator..."
                    emptyMessage="No venues found."
                    contentClassName="z-[10000]"
                  />
                )}
                <p className="text-xs text-muted-foreground">
                  Select the venue as it appears in the Chief IT Aggregator Database
                </p>
              </div>
            )}

            {/* Bureau de Wit Location selection */}
            {mappingFormData.sourceSystem === 'bureau-de-wit' && (
              <div className="space-y-2">
                <Label>Bureau de Wit Location *</Label>
                {bdwLocationsLoading ? (
                  <Skeleton className="h-10 w-full" />
                ) : bdwLocations.length === 0 ? (
                  <div className="text-sm text-muted-foreground p-2 border rounded">
                    No BDW locations found. Ensure the Bureau de Wit sync job has been run.
                  </div>
                ) : (
                  <SearchableSelect
                    value={mappingFormData.sourceVenueId}
                    onValueChange={(value) => {
                      const loc = bdwLocations.find(l => String(l.location_id) === value)
                      setMappingFormData({
                        ...mappingFormData,
                        sourceVenueId: value,
                        sourceVenueName: loc?.location_name || '',
                      })
                    }}
                    options={bdwLocations.map((loc, idx) => ({
                      value: String(loc.location_id),
                      label: `${loc.location_name || `Location ${loc.location_id}`}${loc.city ? ` — ${loc.city}` : ''} (${loc.audit_count} audits)`,
                    }))}
                    placeholder="Select a BDW location..."
                    emptyMessage="No BDW locations found."
                    contentClassName="z-[10000]"
                  />
                )}
                <p className="text-xs text-muted-foreground">
                  Select the location from Bureau de Wit audit reports. This maps the internal venue to the BDW location for dashboard scoping.
                </p>
              </div>
            )}

            {/* SpendCloud Administration selection */}
            {mappingFormData.sourceSystem === 'spendcloud' && (
              <div className="space-y-2">
                <Label>SpendCloud Administration *</Label>
                {spendcloudLoading ? (
                  <Skeleton className="h-10 w-full" />
                ) : spendcloudAdministrations.length === 0 ? (
                  <div className="text-sm text-muted-foreground p-2 border rounded">
                    No SpendCloud administrations found. Run the SpendCloud sync jobs (spendcloud.sync.administrations) and ensure L4b has BigQuery configured.
                  </div>
                ) : (
                  <SearchableSelect
                    value={mappingFormData.sourceVenueId}
                    onValueChange={(value) => {
                      const adm = spendcloudAdministrations.find(a => a.administration_id === value)
                      setMappingFormData({
                        ...mappingFormData,
                        sourceVenueId: value,
                        sourceVenueName: adm?.name ?? '',
                      })
                    }}
                    options={spendcloudAdministrations.map((adm) => ({
                      value: adm.administration_id,
                      label: `${adm.name} (${adm.number})${adm.export_number ? ` — ${adm.export_number}` : ''}`,
                    }))}
                    placeholder="Select a SpendCloud administration..."
                    emptyMessage="No SpendCloud administrations found."
                    contentClassName="z-[10000]"
                  />
                )}
                <p className="text-xs text-muted-foreground">
                  Select the administration (venue) from SpendCloud bookkeeping. Use this to link internal venues for invoice/reminder reconciliation.
                </p>
              </div>
            )}

            {/* Exact Online Division selection */}
            {mappingFormData.sourceSystem === 'exact' && (
              <div className="space-y-2">
                <Label>Exact Online Division *</Label>
                {exactDivisionsLoading ? (
                  <Skeleton className="h-10 w-full" />
                ) : exactDivisions.length === 0 ? (
                  <div className="text-sm text-muted-foreground p-2 border rounded">
                    No Exact divisions found. Run the Exact sync job (exact.sync.divisions) and ensure L4b has Exact Online configured.
                  </div>
                ) : (
                  <SearchableSelect
                    value={mappingFormData.sourceVenueId}
                    onValueChange={(value) => {
                      const div = exactDivisions.find((d) => d.division_id === value)
                      setMappingFormData({
                        ...mappingFormData,
                        sourceVenueId: value,
                        sourceVenueName: div?.division_name ?? '',
                      })
                    }}
                    options={exactDivisions.map((div) => ({
                      value: div.division_id,
                      label: `${div.division_name ?? div.division_code} (${div.division_code})`,
                    }))}
                    placeholder="Select an Exact division..."
                    emptyMessage="No Exact divisions found."
                    contentClassName="z-[10000]"
                  />
                )}
                <p className="text-xs text-muted-foreground">
                  Select the division from Exact Online. Use this to link internal venues to Exact bookkeeping divisions.
                </p>
              </div>
            )}

            {/* Loket Employer selection */}
            {mappingFormData.sourceSystem === 'loket' && (
              <div className="space-y-2">
                <Label>Loket Employer *</Label>
                {loketEmployersLoading ? (
                  <Skeleton className="h-10 w-full" />
                ) : loketEmployers.length === 0 ? (
                  <div className="text-sm text-muted-foreground p-2 border rounded">
                    No Loket employers found. Run the Loket employers sync job (loket.sync.employers-ref) first.
                  </div>
                ) : (
                  <SearchableSelect
                    value={mappingFormData.sourceVenueId}
                    onValueChange={(value) => {
                      const emp = loketEmployers.find((e: Record<string, unknown>) => e.external_employer_id === value)
                      setMappingFormData({
                        ...mappingFormData,
                        sourceVenueId: value,
                        sourceVenueName: (emp?.name as string) ?? '',
                      })
                    }}
                    options={loketEmployers.map((emp: Record<string, unknown>) => ({
                      value: emp.external_employer_id as string,
                      label: `${emp.name}${emp.country_code ? ` (${emp.country_code})` : ''}`,
                    }))}
                    placeholder="Select a Loket employer..."
                    emptyMessage="No Loket employers found."
                    contentClassName="z-[10000]"
                  />
                )}
                <p className="text-xs text-muted-foreground">
                  Select the employer from Loket. This maps the internal venue to a Loket employer for HR integration (onboarding, contracts, etc.).
                </p>
              </div>
            )}

            {/* LucaNet Organisation selection */}
            {mappingFormData.sourceSystem === 'lucanet' && (
              <div className="space-y-2">
                <Label>LucaNet Organisation *</Label>
                {lucanetOrgsLoading ? (
                  <Skeleton className="h-10 w-full" />
                ) : lucanetOrganisations.length === 0 ? (
                  <div className="text-sm text-muted-foreground p-2 border rounded">
                    No LucaNet organisations found. Verify L6 LucaNet DB connection is healthy.
                  </div>
                ) : (
                  <SearchableSelect
                    value={mappingFormData.sourceVenueId}
                    onValueChange={(value) => {
                      const org = lucanetOrganisations.find(o => String(o.OrganisationElementID) === value)
                      setMappingFormData({
                        ...mappingFormData,
                        sourceVenueId: value,
                        sourceVenueName: org?.OrganisationElementName ?? '',
                      })
                    }}
                    options={lucanetOrganisations.map((org) => ({
                      value: String(org.OrganisationElementID),
                      label: `${org.OrganisationElementName} (${org.SourceType}) — ${org.DefaultTransactionCurrency}`,
                    }))}
                    placeholder="Select a LucaNet organisation..."
                    emptyMessage="No LucaNet organisations found."
                    contentClassName="z-[10000]"
                  />
                )}
                <p className="text-xs text-muted-foreground">
                  Select the legal entity from LucaNet financial consolidation. Maps the internal venue to a LucaNet OrganisationElement for financial reporting.
                </p>
              </div>
            )}

            {/* Source Venue ID (hidden for budget_prognosis, aggregator, bureau-de-wit, spendcloud, exact, loket, lucanet, entity_routing_config since their fields handle it) */}
            {mappingFormData.sourceSystem !== 'budget_prognosis' && mappingFormData.sourceSystem !== 'aggregator' && mappingFormData.sourceSystem !== 'bureau-de-wit' && mappingFormData.sourceSystem !== 'spendcloud' && mappingFormData.sourceSystem !== 'exact' && mappingFormData.sourceSystem !== 'loket' && mappingFormData.sourceSystem !== 'lucanet' && mappingFormData.sourceSystem !== 'entity_routing_config' && (
              <div className="space-y-2">
                <Label htmlFor="sourceVenueId">
                  Source Venue ID * {mappingFormData.sourceSystem === 'nostradamus' && '(Auto-filled from office selection)'}
                </Label>
                <Input
                  id="sourceVenueId"
                  value={mappingFormData.sourceVenueId}
                  onChange={(e) => setMappingFormData({ ...mappingFormData, sourceVenueId: e.target.value })}
                  placeholder="UUID or identifier from source system"
                  disabled={(mappingFormData.sourceSystem === 'nostradamus' && !!mappingFormData.selectedOfficeId) || (mappingFormData.sourceSystem === 'spendcloud' && !!mappingFormData.sourceVenueId) || (mappingFormData.sourceSystem === 'exact' && !!mappingFormData.sourceVenueId) || (mappingFormData.sourceSystem === 'loket' && !!mappingFormData.sourceVenueId) || (mappingFormData.sourceSystem === 'lucanet' && !!mappingFormData.sourceVenueId) || (mappingFormData.sourceSystem === 'entity_routing_config' && !!mappingFormData.sourceVenueId)}
                />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="sourceVenueName">
                {mappingFormData.sourceSystem === 'budget_prognosis'
                  ? 'Display Name'
                  : mappingFormData.sourceSystem === 'aggregator'
                    ? 'Aggregator Venue Name (Auto-filled)'
                    : mappingFormData.sourceSystem === 'bureau-de-wit'
                      ? 'BDW Location Name (Auto-filled)'
                      : mappingFormData.sourceSystem === 'spendcloud'
                        ? 'SpendCloud Administration Name (Auto-filled)'
                        : mappingFormData.sourceSystem === 'exact'
                          ? 'Exact Division Name (Auto-filled)'
                          : mappingFormData.sourceSystem === 'loket'
                            ? 'Loket Employer Name (Auto-filled)'
                            : mappingFormData.sourceSystem === 'lucanet'
                              ? 'LucaNet Organisation Name (Auto-filled)'
                              : <>Source Venue Name {mappingFormData.sourceSystem === 'nostradamus' && '(Auto-filled from office selection)'}</>}
              </Label>
              <Input
                id="sourceVenueName"
                value={mappingFormData.sourceVenueName}
                onChange={(e) => setMappingFormData({ ...mappingFormData, sourceVenueName: e.target.value })}
                placeholder="Optional display name"
                disabled={(mappingFormData.sourceSystem === 'nostradamus' && !!mappingFormData.selectedOfficeId) || (mappingFormData.sourceSystem === 'aggregator' && !!mappingFormData.sourceVenueId) || (mappingFormData.sourceSystem === 'bureau-de-wit' && !!mappingFormData.sourceVenueId) || (mappingFormData.sourceSystem === 'spendcloud' && !!mappingFormData.sourceVenueId) || (mappingFormData.sourceSystem === 'exact' && !!mappingFormData.sourceVenueId) || (mappingFormData.sourceSystem === 'loket' && !!mappingFormData.sourceVenueId) || (mappingFormData.sourceSystem === 'lucanet' && !!mappingFormData.sourceVenueId) || (mappingFormData.sourceSystem === 'entity_routing_config' && !!mappingFormData.sourceVenueId)}
              />
            </div>
            <div className="flex items-center space-x-2">
              <Switch
                id="isPrimary"
                checked={mappingFormData.isPrimary}
                onCheckedChange={(checked) => setMappingFormData({ ...mappingFormData, isPrimary: checked })}
              />
              <Label htmlFor="isPrimary">Primary Mapping</Label>
            </div>
          </div>
          <DialogFooter>
            {editingMapping && canDelete && (
              <Button variant="destructive" onClick={handleDeleteMapping} className="mr-auto">
                <Trash2 className="h-4 w-4 mr-2" />
                Remove Mapping
              </Button>
            )}
            <Button variant="outline" onClick={() => {
              setShowEditMappingModal(false)
              setEditingVenue(null)
              setEditingMapping(null)
            }}>
              Cancel
            </Button>
            <Button onClick={handleSaveMapping} disabled={!mappingFormData.sourceVenueId}>
              {editingMapping ? 'Update' : 'Add'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Role Modal */}
      <Dialog open={showAddRoleModal} onOpenChange={setShowAddRoleModal}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add Role Assignment</DialogTitle>
            <DialogDescription>
              Select a user, choose a role level, then pick the scope to assign across
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-6 py-4">
            {/* Step 1: Select User */}
            <div className="space-y-2">
              <Label className="text-sm font-semibold">1. Select User</Label>
              <Input
                placeholder="Search users..."
                value={addRoleUserSearch}
                onChange={(e) => setAddRoleUserSearch(e.target.value)}
              />
              <div className="max-h-[200px] overflow-y-auto border rounded-lg">
                {usersLoading ? (
                  <div className="p-4 space-y-2">
                    {[1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
                  </div>
                ) : (
                  allUsers
                    .filter(u =>
                      !addRoleUserSearch ||
                      (u.display_name || '').toLowerCase().includes(addRoleUserSearch.toLowerCase()) ||
                      u.email.toLowerCase().includes(addRoleUserSearch.toLowerCase())
                    )
                    .map((user) => (
                      <div
                        key={user.user_id}
                        className={`flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-accent ${
                          addRoleUserId === user.user_id ? 'bg-accent border-l-2 border-primary' : ''
                        }`}
                        onClick={() => setAddRoleUserId(user.user_id)}
                      >
                        <div>
                          <div className="text-sm font-medium">{user.display_name || user.email}</div>
                          {user.display_name && (
                            <div className="text-xs text-muted-foreground">{user.email}</div>
                          )}
                        </div>
                        {addRoleUserId === user.user_id && (
                          <CheckCircle2 className="h-4 w-4 text-primary" />
                        )}
                      </div>
                    ))
                )}
              </div>
            </div>

            {/* Step 2: Select Role */}
            {addRoleUserId && (
              <div className="space-y-2">
                <Label className="text-sm font-semibold">2. Select Role Level</Label>
                <div className="grid grid-cols-5 gap-2">
                  {(['VM', 'RM', 'CM', 'MD', 'ADM'] as const).map((role) => {
                    const labels: Record<string, string> = {
                      VM: 'Venue Manager',
                      RM: 'Regional Manager',
                      CM: 'Country Manager',
                      MD: 'Managing Director',
                      ADM: 'Administration',
                    }
                    const descriptions: Record<string, string> = {
                      VM: 'Per venue',
                      RM: 'Per region',
                      CM: 'Per country',
                      MD: 'Per country',
                      ADM: 'Flexible scope',
                    }
                    return (
                      <button
                        key={role}
                        type="button"
                        className={`flex flex-col items-center gap-1 p-3 rounded-lg border-2 text-center transition-colors ${
                          addRoleType === role
                            ? 'border-primary bg-primary/10'
                            : 'border-border hover:border-primary/50'
                        }`}
                        onClick={() => {
                          setAddRoleType(role)
                          setAddRoleScopeValue('')
                          if (role !== 'ADM') setAddRoleAdmScope('venue')
                        }}
                      >
                        <span className="font-bold text-sm">{role}</span>
                        <span className="text-xs text-muted-foreground">{descriptions[role]}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Step 2b: ADM sub-scope */}
            {addRoleUserId && addRoleType === 'ADM' && (
              <div className="space-y-2">
                <Label className="text-sm font-semibold">Scope Level for ADM</Label>
                <div className="grid grid-cols-3 gap-2">
                  {(['venue', 'region', 'country'] as const).map((scope) => (
                    <button
                      key={scope}
                      type="button"
                      className={`p-2 rounded-lg border-2 text-sm capitalize transition-colors ${
                        addRoleAdmScope === scope
                          ? 'border-primary bg-primary/10'
                          : 'border-border hover:border-primary/50'
                      }`}
                      onClick={() => {
                        setAddRoleAdmScope(scope)
                        setAddRoleScopeValue('')
                      }}
                    >
                      {scope}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Step 3: Select Scope Value */}
            {addRoleUserId && addRoleType && (
              <div className="space-y-2">
                <Label className="text-sm font-semibold">
                  3. Select {
                    addRoleType === 'VM' ? 'Venue' :
                    addRoleType === 'RM' ? 'Region' :
                    addRoleType === 'CM' || addRoleType === 'MD' ? 'Country' :
                    addRoleAdmScope === 'venue' ? 'Venue' :
                    addRoleAdmScope === 'region' ? 'Region' : 'Country'
                  }
                </Label>

                {/* Venue selector (VM or ADM-venue) */}
                {(addRoleType === 'VM' || (addRoleType === 'ADM' && addRoleAdmScope === 'venue')) && (
                  <Select value={addRoleScopeValue} onValueChange={setAddRoleScopeValue}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select a venue..." />
                    </SelectTrigger>
                    <SelectContent className="z-[10000] max-h-[300px]">
                      {venues.filter(v => v.is_active).map((v) => (
                        <SelectItem key={v.venue_id} value={v.venue_id}>
                          {v.name} {v.region && `(${v.region})`} {v.country_code && `— ${v.country_code}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                {/* Region selector (RM or ADM-region) */}
                {(addRoleType === 'RM' || (addRoleType === 'ADM' && addRoleAdmScope === 'region')) && (
                  <Select value={addRoleScopeValue} onValueChange={setAddRoleScopeValue}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select a region..." />
                    </SelectTrigger>
                    <SelectContent className="z-[10000]">
                      {uniqueRegions.sort().map((r) => (
                        <SelectItem key={r} value={r}>
                          {r} ({venues.filter(v => v.region === r).length} venues)
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                {/* Country selector (CM, MD, or ADM-country) */}
                {(addRoleType === 'CM' || addRoleType === 'MD' || (addRoleType === 'ADM' && addRoleAdmScope === 'country')) && (
                  <Select value={addRoleScopeValue} onValueChange={setAddRoleScopeValue}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select a country..." />
                    </SelectTrigger>
                    <SelectContent className="z-[10000]">
                      {uniqueCountries.sort().map((c) => (
                        <SelectItem key={c} value={c}>
                          {c} ({venues.filter(v => v.country_code === c).length} venues)
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                {/* Preview */}
                {addRoleScopeValue && (
                  <div className="mt-3 p-3 bg-muted rounded-lg">
                    <div className="text-sm font-medium mb-1">
                      Assignment preview
                    </div>
                    <div className="text-sm text-muted-foreground">
                      <span className="font-medium text-foreground">
                        {allUsers.find(u => u.user_id === addRoleUserId)?.display_name || 'User'}
                      </span>
                      {' '}will be assigned as{' '}
                      <Badge variant="outline" className="mx-1">{addRoleType}</Badge>
                      {' '}to{' '}
                      <span className="font-medium text-foreground">
                        {addRoleTargetVenues.length} venue{addRoleTargetVenues.length !== 1 ? 's' : ''}
                      </span>
                    </div>
                    {addRoleTargetVenues.length > 0 && addRoleTargetVenues.length <= 10 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {addRoleTargetVenues.map(v => (
                          <Badge key={v.venue_id} variant="secondary" className="text-xs">
                            {v.name}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {addRoleTargetVenues.length > 10 && (
                      <div className="mt-2 text-xs text-muted-foreground">
                        {addRoleTargetVenues.slice(0, 5).map(v => v.name).join(', ')} and {addRoleTargetVenues.length - 5} more
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddRoleModal(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleSaveAddRole}
              disabled={!addRoleUserId || !addRoleType || !addRoleScopeValue || addRoleTargetVenues.length === 0 || addRoleSaving}
            >
              {addRoleSaving ? 'Assigning...' : `Assign to ${addRoleTargetVenues.length} venue${addRoleTargetVenues.length !== 1 ? 's' : ''}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assign Manager Modal (per-venue) */}
      <Dialog open={showAssignManagerModal} onOpenChange={setShowAssignManagerModal}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Assign {assigningManagerType === 'vm' ? 'Venue Manager' :
                      assigningManagerType === 'rm' ? 'Regional Manager' :
                      assigningManagerType === 'cm' ? 'Country Manager' :
                      assigningManagerType === 'md' ? 'Managing Director' :
                      assigningManagerType === 'adm' ? 'Administration' : 'Manager'}
            </DialogTitle>
            <DialogDescription>
              Select users to assign as {assigningManagerType?.toUpperCase()} for {assigningVenue?.name}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name or email..."
                value={assignManagerSearch}
                onChange={(e) => setAssignManagerSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            {usersLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : (
              <div className="space-y-2 max-h-[400px] overflow-y-auto">
                {allUsers.filter((u) => {
                  if (!assignManagerSearch) return true
                  const q = assignManagerSearch.toLowerCase()
                  return (u.display_name?.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
                }).map((user) => {
                  const isSelected = selectedUserIds.includes(user.user_id)
                  return (
                    <div
                      key={user.user_id}
                      className={`flex items-center justify-between p-3 border rounded-lg cursor-pointer hover:bg-accent ${
                        isSelected ? 'bg-accent border-primary' : ''
                      }`}
                      onClick={() => {
                        if (isSelected) {
                          setSelectedUserIds(selectedUserIds.filter(id => id !== user.user_id))
                        } else {
                          setSelectedUserIds([...selectedUserIds, user.user_id])
                        }
                      }}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`h-4 w-4 rounded border-2 flex items-center justify-center ${
                          isSelected ? 'bg-primary border-primary' : ''
                        }`}>
                          {isSelected && <CheckCircle2 className="h-3 w-3 text-primary-foreground" />}
                        </div>
                        <div>
                          <div className="font-medium">{user.display_name || user.email}</div>
                          {user.display_name && (
                            <div className="text-sm text-muted-foreground">{user.email}</div>
                          )}
                        </div>
                      </div>
                      {user.is_active ? (
                        <Badge variant="default" className="bg-green-600">Active</Badge>
                      ) : (
                        <Badge variant="secondary">Inactive</Badge>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setShowAssignManagerModal(false)
              setAssigningVenue(null)
              setAssigningManagerType(null)
              setSelectedUserIds([])
              setAssignManagerSearch('')
            }}>
              Cancel
            </Button>
            <Button onClick={handleSaveManagerAssignment}>
              Save Assignments ({selectedUserIds.length})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
