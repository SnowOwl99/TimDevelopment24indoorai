'use client'

/**
 * Dashboards Page
 * Navigator/library for all available dashboards.
 * Dashboard visibility is limited by department: users see only dashboards for their assigned department(s).
 * IT & Development has full access to all departments.
 */

import { useState, useEffect, useMemo } from 'react'
import { useDepartmentAccess } from '@/hooks/useDepartmentAccess'
import { usePermissions } from '@/hooks/usePermissions'
import { DashboardTile } from '@/components/dashboard/DashboardTile'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Search, BarChart3, TrendingUp, Users, ShoppingCart, Clock, Package, Building2, DollarSign, Headphones, Wrench, Star, Code2, ClipboardCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

interface Dashboard {
  id: string
  title: string
  description: string
  department: string
  icon: React.ReactNode
  href: string
  requiredAnyPermissions?: string[]
}

const dashboards: Dashboard[] = [
  {
    id: 'staff-insights',
    title: 'Staff Insights',
    description: 'Workforce analytics, employee metrics, and staff performance dashboard',
    department: 'ops',
    icon: <Users className="h-8 w-8" />,
    href: '/reporting/dashboards/staff-insights',
    requiredAnyPermissions: ['workforce.read'],
  },
  {
    id: 'bureau-de-wit',
    title: 'Bureau de Wit',
    description: 'Inspection audit scores, issues, venue heatmap, and quality trends',
    department: 'ops',
    icon: <ClipboardCheck className="h-8 w-8" />,
    href: '/reporting/dashboards/bureau-de-wit',
    requiredAnyPermissions: ['bdw.read', 'bdw.franchise.read'],
  },
  {
    id: 'facilities-tickets',
    title: 'Facilities Tickets',
    description: 'Ticket flow, open backlog, aging pressure, and venue/regional facilities performance',
    department: 'facilities',
    icon: <Building2 className="h-8 w-8" />,
    href: '/reporting/dashboards/facilities-tickets',
    requiredAnyPermissions: [
      'facilities-insights.read',
      'ops-facilities-insights.read',
      'facilities-tickets.read',
      'facilities-tickets.review',
      'ops-facilities-ticketing.read',
      'ops-facilities-ticketing.review',
    ],
  },
  {
    id: 'finance-creditors',
    title: 'Creditors',
    description: 'Open payables, intercompany filtering, and aging buckets from Exact Online',
    department: 'finance',
    icon: <DollarSign className="h-8 w-8" />,
    href: '/reporting/dashboards/finance/creditors',
    requiredAnyPermissions: ['exact.read'],
  },
  {
    id: 'finance-debtors',
    title: 'Debtors',
    description: 'Open receivables, intercompany filtering, and aging buckets from Exact Online',
    department: 'finance',
    icon: <DollarSign className="h-8 w-8" />,
    href: '/reporting/dashboards/finance/debtors',
    requiredAnyPermissions: ['exact.read'],
  },
]

const allDepartments = [
  { id: 'favourites', label: 'Favourites', icon: Star },
  { id: 'ops', label: 'Ops', icon: Clock },
  { id: 'facilities', label: 'Facilities', icon: Building2 },
  { id: 'finance', label: 'Finance', icon: DollarSign },
  { id: 'it-development', label: 'IT & Development', icon: Code2 },
  { id: 'marketing', label: 'Marketing', icon: Users },
  { id: 'commerce', label: 'Commerce', icon: ShoppingCart },
  { id: 'service-centre', label: 'Service Centre/Sales', icon: Headphones },
  { id: 'hq-expansion', label: 'HQ Expansion', icon: Wrench },
]

const MAX_FAVOURITES = 8
const FAVOURITES_STORAGE_KEY = '24indoor_dashboard_favourites'

function loadFavouritesFromStorage(): string[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(FAVOURITES_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

function saveFavouritesToStorage(ids: string[]) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(FAVOURITES_STORAGE_KEY, JSON.stringify(ids))
  } catch {
    // ignore quota or other storage errors
  }
}

export default function DashboardsPage() {
  const { t } = useTranslation()
  const { canAccessAllDepartments, allowedDepartmentSlugs } = useDepartmentAccess()
  const { hasAnyPermission } = usePermissions()
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedDepartment, setSelectedDepartment] = useState('favourites')
  const [favourites, setFavourites] = useState<string[]>([])

  // Department filters: Favourites + own departments + departments that have permission-accessible dashboards.
  const visibleDepartments = useMemo(() => {
    if (canAccessAllDepartments) return allDepartments
    const allowedSet = new Set<string>(allowedDepartmentSlugs)
    for (const d of dashboards) {
      if (d.requiredAnyPermissions?.length && hasAnyPermission(d.requiredAnyPermissions)) {
        allowedSet.add(d.department)
      }
    }
    return allDepartments.filter((d) => d.id === 'favourites' || allowedSet.has(d.id))
  }, [canAccessAllDepartments, allowedDepartmentSlugs, hasAnyPermission])

  const visibleDashboards = useMemo(() => {
    return dashboards.filter((d) => {
      const hasDeptAccess = canAccessAllDepartments || allowedDepartmentSlugs.includes(d.department as typeof allowedDepartmentSlugs[number])
      if (hasDeptAccess) return true
      const hasPermAccess = d.requiredAnyPermissions?.length ? hasAnyPermission(d.requiredAnyPermissions) : false
      return hasPermAccess
    })
  }, [canAccessAllDepartments, allowedDepartmentSlugs, hasAnyPermission])

  // Hydrate favourites from localStorage on mount (client-only)
  useEffect(() => {
    setFavourites(loadFavouritesFromStorage())
  }, [])

  // If selected department is not in visible list, switch to first visible
  useEffect(() => {
    if (visibleDepartments.length && !visibleDepartments.some((d) => d.id === selectedDepartment)) {
      setSelectedDepartment(visibleDepartments[0].id)
    }
  }, [visibleDepartments, selectedDepartment])

  const toggleFavourite = (dashboardId: string) => {
    setFavourites((prev) => {
      let next: string[]
      if (prev.includes(dashboardId)) {
        next = prev.filter((id) => id !== dashboardId)
      } else {
        if (prev.length >= MAX_FAVOURITES) return prev
        next = [...prev, dashboardId]
      }
      saveFavouritesToStorage(next)
      return next
    })
  }

  const filteredDashboards = visibleDashboards.filter((dashboard) => {
    const matchesSearch =
      dashboard.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      dashboard.description.toLowerCase().includes(searchQuery.toLowerCase())
    
    if (selectedDepartment === 'favourites') {
      return matchesSearch && favourites.includes(dashboard.id)
    }
    
    return matchesSearch && dashboard.department === selectedDepartment
  })

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-3xl font-bold text-foreground">
          {t('navigation.dashboards', { defaultValue: 'Dashboards' })}
        </h1>
        <p className="text-muted-foreground mt-2">
          {t('pages.dashboards.subtitle', {
            defaultValue: 'Access and manage all reporting dashboards. Switch between chart and data table views.',
          })}
        </p>
      </div>

      {/* Search and filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                type="text"
                placeholder={t('pages.dashboards.searchPlaceholder', { defaultValue: 'Search dashboards...' })}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="flex gap-2 flex-wrap">
              {visibleDepartments.map((dept) => {
                const Icon = dept.icon
                return (
                  <Button
                    key={dept.id}
                    variant={selectedDepartment === dept.id ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setSelectedDepartment(dept.id)}
                    className="flex items-center gap-2"
                  >
                    <Icon className="h-4 w-4" />
                    {dept.label}
                    {dept.id === 'favourites' && favourites.length > 0 && (
                      <span className="ml-1 px-1.5 py-0.5 rounded-full bg-primary/20 text-xs">
                        {favourites.length}
                      </span>
                    )}
                  </Button>
                )
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Dashboards grid */}
      {filteredDashboards.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDashboards.map((dashboard) => {
            const isFavourite = favourites.includes(dashboard.id)
            const canFavourite = !isFavourite && favourites.length < MAX_FAVOURITES
            
            return (
              <div key={dashboard.id} className="relative group">
                <DashboardTile {...dashboard} />
                <Button
                  variant="ghost"
                  size="icon"
                  className={`absolute top-2 right-2 h-8 w-8 z-10 ${
                    isFavourite
                      ? 'text-yellow-500 hover:text-yellow-600'
                      : canFavourite
                      ? 'text-muted-foreground hover:text-yellow-500 opacity-0 group-hover:opacity-100'
                      : 'text-muted-foreground opacity-50 cursor-not-allowed'
                  } transition-opacity`}
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    toggleFavourite(dashboard.id)
                  }}
                  disabled={!canFavourite && !isFavourite}
                  title={
                    isFavourite
                      ? t('pages.dashboards.removeFavourite', { defaultValue: 'Remove from favourites' })
                      : canFavourite
                      ? t('pages.dashboards.addFavourite', { defaultValue: 'Add to favourites' })
                      : t('pages.dashboards.maxFavourites', {
                          defaultValue: `Maximum ${MAX_FAVOURITES} favourites allowed`,
                          count: MAX_FAVOURITES,
                        })
                  }
                >
                  <Star className={`h-4 w-4 ${isFavourite ? 'fill-current' : ''}`} />
                </Button>
              </div>
            )
          })}
        </div>
      ) : (
        <Card>
          <CardContent className="pt-6">
            <div className="text-center py-12">
              <BarChart3 className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <p className="text-muted-foreground">
                {selectedDepartment === 'favourites'
                  ? t('pages.dashboards.noFavourites', {
                      defaultValue:
                        'No favourite dashboards yet. Click the star icon on any dashboard to add it to your favourites.',
                    })
                  : t('pages.dashboards.noResults', { defaultValue: 'No dashboards found matching your criteria.' })}
              </p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

