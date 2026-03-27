'use client'

/**
 * Client component for Brand mapping.
 *
 * Fetches the ~1MB GeoJSON topology directly from the CDN on the client
 * (avoids serializing it through the RSC protocol). Normalizes via the
 * geography adapter. Each feature ends up with `id = countryCode` (ISO
 * alpha-2) and `properties.countryCode` — the canonical join key for
 * AG Charts.
 *
 * Map data is derived via pure functions in `@/lib/maps/derive-map-data`.
 * Country display names and centroids come from `@/lib/maps/country-matcher`.
 */

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { AgGridReact } from 'ag-grid-react'
import { AgCharts } from 'ag-charts-react'
import type { ColDef, ICellRendererParams } from 'ag-grid-community'
import type { AgChartOptions } from 'ag-charts-community'
import '@/lib/ag-grid-setup'
import '@/lib/ag-charts-setup'
import 'ag-grid-community/styles/ag-grid.css'
import 'ag-grid-community/styles/ag-theme-quartz.css'
import { brandsApi } from '@/lib/api/brands'
import { venueApi } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { Plus, ArrowLeft, MapPin, Building2, Trash2, Users, Package } from 'lucide-react'
import type { Brand, Venue, BrandPack, DesignTokens } from '@/lib/api/types'
import type { GeoFeatureCollection, MapMode } from '@/lib/maps/types'
import { toDisplayName } from '@/lib/maps/country-matcher'
import { getAdapter } from '@/lib/maps/geography-adapter'
import { buildCountryAggregates, buildVenueMarkers, buildBrandFootprint } from '@/lib/maps/derive-map-data'

// ── Constants ────────────────────────────────────────────────────────

const FALLBACK_BRAND_COLORS = [
  '#3b82f6', '#ef4444', '#22c55e', '#f59e0b', '#8b5cf6',
  '#ec4899', '#06b6d4', '#f97316', '#6366f1', '#14b8a6',
]

function parsePrimaryColor(tokensJson: string | undefined): string | null {
  if (!tokensJson) return null
  try {
    const t = JSON.parse(tokensJson) as DesignTokens
    const values = Object.values(t.colors ?? {})
    return values.length > 0 ? values[0] : null
  } catch { return null }
}

const MAP_MODE_LABELS: Record<MapMode, string> = {
  'venue-density': 'Venue markers',
  'brand-footprint': 'Brand footprint',
  'country-aggregate': 'Country heatmap',
}

const slugFromName = (name: string) =>
  name.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')

// ── Helpers ──────────────────────────────────────────────────────────

function useIsDark() {
  const [dark, setDark] = useState(false)
  useEffect(() => {
    const check = () => setDark(document.documentElement.classList.contains('dark'))
    check()
    const obs = new MutationObserver(check)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => obs.disconnect()
  }, [])
  return dark
}

// ── AG Grid cell renderer ────────────────────────────────────────────

function BrandSelectCell(
  props: ICellRendererParams<Venue> & {
    brands: Brand[]
    onChange: (venueId: string, brandId: string | null) => void
  },
) {
  const data = props.data
  if (!data) return null
  const { brands, onChange } = props
  const activeBrands = brands.filter((b) => b.is_active)
  return (
    <Select
      value={data.brand_id ?? 'none'}
      onValueChange={(v) => onChange(data.venue_id, v === 'none' ? null : v)}
    >
      <SelectTrigger className="h-8 w-full border-0 bg-transparent shadow-none focus:ring-0">
        <SelectValue placeholder="No brand" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">Unmapped</SelectItem>
        {activeBrands.map((b) => (
          <SelectItem key={b.brand_id} value={b.brand_id}>{b.name}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

// ── Map chart container (focus-safe) ─────────────────────────────────

/**
 * AG Charts map series has a bug where keyboard focus triggers
 * `updatePickedFocus` which computes NaN screen coordinates for map
 * nodes, producing `<path d="M NaN NaN...">` errors that crash rendering.
 *
 * This wrapper prevents *keyboard* focus from reaching AG Charts' internal
 * FocusSwapChain without blocking mouse/pointer or canvas init (gotcha #40).
 *
 *  - tabIndex={-1} on the wrapper only (keeps container out of tab order)
 *  - MutationObserver strips tabindex from AG Charts' *injected* elements only
 *    (descendants, not the wrapper) so canvas init and resize observers work
 *  - Defensive: remove any `inert` set on this div — inert would block
 *    canvas init and produce a white map
 */
function MapChartContainer({ options }: { options: AgChartOptions }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    // Strip tabindex from AG Charts–injected descendants only (not the wrapper)
    const stripFocusFromDescendants = () => {
      el.querySelectorAll('[tabindex]').forEach((node) => {
        if (node === el) return
        if (node.getAttribute('tabindex') !== '-1') {
          node.setAttribute('tabindex', '-1')
        }
      })
    }

    stripFocusFromDescendants()

    const focusObserver = new MutationObserver(stripFocusFromDescendants)
    focusObserver.observe(el, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['tabindex'],
    })

    // Defensive: inert on this div blocks canvas init → white map; remove if set
    const removeInert = () => {
      if (el.hasAttribute('inert')) {
        el.removeAttribute('inert')
      }
    }
    removeInert()
    const inertObserver = new MutationObserver(removeInert)
    inertObserver.observe(el, { attributes: true, attributeFilter: ['inert'] })

    return () => {
      focusObserver.disconnect()
      inertObserver.disconnect()
    }
  }, [])

  return (
    <div
      ref={ref}
      tabIndex={-1}
      style={{ width: '100%', height: 560, outline: 'none' }}
    >
      <AgCharts options={options} style={{ width: '100%', height: '100%' }} />
    </div>
  )
}

// ── Props ────────────────────────────────────────────────────────────

interface BrandMappingClientProps {
  topologyUrl: string
  topologySource: 'gisco' | 'natural-earth'
}

// ── Main client component ────────────────────────────────────────────

export default function BrandMappingClient({ topologyUrl, topologySource }: BrandMappingClientProps) {
  const { hasPermission, isLoading: permissionsLoading } = usePermissions()
  const canAccess = hasPermission('marketing.brands.read')
  const canWrite = hasPermission('marketing.brands.write')
  const isDark = useIsDark()

  const [topology, setTopology] = useState<GeoFeatureCollection | null>(null)
  const [brands, setBrands] = useState<Brand[]>([])
  const [venues, setVenues] = useState<Venue[]>([])
  const [brandPacks, setBrandPacks] = useState<Record<string, BrandPack | null>>({})
  const [loading, setLoading] = useState(true)

  // Map controls
  const [mapMode, setMapMode] = useState<MapMode>('venue-density')
  const [selectedBrandId, setSelectedBrandId] = useState<string | null>(null)
  const [excludeFranchises, setExcludeFranchises] = useState(false)

  // Create dialog
  const [showCreate, setShowCreate] = useState(false)
  const [createName, setCreateName] = useState('')
  const [createSlug, setCreateSlug] = useState('')
  const [createSlugManuallyEdited, setCreateSlugManuallyEdited] = useState(false)
  const [createVenueIds, setCreateVenueIds] = useState<string[]>([])
  const [creating, setCreating] = useState(false)

  // Delete dialog
  const [deletingBrand, setDeletingBrand] = useState<Brand | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Bulk assignment dialog
  const [showBulkAssign, setShowBulkAssign] = useState(false)
  const [bulkTargetBrandId, setBulkTargetBrandId] = useState<string>('')
  const [bulkVenueIds, setBulkVenueIds] = useState<string[]>([])
  const [bulkAssigning, setBulkAssigning] = useState(false)

  // Fetch topology GeoJSON client-side to avoid serializing ~1MB through RSC
  useEffect(() => {
    let cancelled = false
    const adapter = getAdapter(topologySource)

    fetch(topologyUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`Topology fetch ${res.status}`)
        return res.json()
      })
      .then((raw) => {
        if (!cancelled) setTopology(adapter.normalize(raw))
      })
      .catch((err) => console.error('Failed to load topology:', err))

    return () => { cancelled = true }
  }, [topologyUrl, topologySource])

  const load = useCallback(async () => {
    try {
      setLoading(true)
      const [brandsRes, venuesRes] = await Promise.all([
        brandsApi.list(),
        venueApi.venues.getAll({ limit: 500 }),
      ])
      setBrands(brandsRes.brands)
      setVenues(venuesRes.venues)

      const packMap: Record<string, BrandPack | null> = {}
      await Promise.allSettled(
        brandsRes.brands.map(async (b) => {
          packMap[b.brand_id] = await brandsApi.getActivePack(b.brand_id).catch(() => null)
        })
      )
      setBrandPacks(packMap)
    } catch (err) {
      console.error('Failed to load:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  // ── Brand CRUD ──────────────────────────────────────────────────

  const handleCreateNameChange = (name: string) => {
    setCreateName(name)
    if (!createSlugManuallyEdited) setCreateSlug(slugFromName(name))
  }

  const handleCreate = async () => {
    const slug = createSlug.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') || slugFromName(createName)
    if (!createName.trim() || !slug) return
    setCreating(true)
    try {
      const newBrand = await brandsApi.create({ name: createName.trim(), slug })
      for (const venueId of createVenueIds) {
        try {
          await venueApi.venues.update(venueId, { brand_id: newBrand.brand_id })
        } catch (e) {
          console.warn('Failed to assign venue:', venueId, e)
        }
      }
      setShowCreate(false)
      setCreateName('')
      setCreateSlug('')
      setCreateSlugManuallyEdited(false)
      setCreateVenueIds([])
      await load()
    } catch (err) {
      console.error('Create brand failed:', err)
    } finally {
      setCreating(false)
    }
  }

  const handleVenueBrandChange = useCallback(async (venueId: string, brandId: string | null) => {
    const matchedBrand = brandId ? brands.find((b) => b.brand_id === brandId) : null
    setVenues((prev) =>
      prev.map((v) =>
        v.venue_id === venueId
          ? { ...v, brand_id: brandId, brand_name: matchedBrand?.name ?? null }
          : v,
      ),
    )
    try {
      await venueApi.venues.update(venueId, { brand_id: brandId })
    } catch (err) {
      console.error('Update venue brand failed:', err)
      await load()
    }
  }, [brands, load])

  const handleDeleteBrand = async () => {
    if (!deletingBrand) return
    setDeleting(true)
    try {
      await brandsApi.deleteBrand(deletingBrand.brand_id)
      setVenues((prev) =>
        prev.map((v) =>
          v.brand_id === deletingBrand.brand_id
            ? { ...v, brand_id: null, brand_name: null }
            : v,
        ),
      )
      setBrands((prev) => prev.filter((b) => b.brand_id !== deletingBrand.brand_id))
      setDeletingBrand(null)
    } catch (err) {
      console.error('Delete brand failed:', err)
      await load()
    } finally {
      setDeleting(false)
    }
  }

  const handleBulkAssign = async () => {
    if (!bulkTargetBrandId || bulkVenueIds.length === 0) return
    const targetBrand = brands.find((b) => b.brand_id === bulkTargetBrandId)
    setBulkAssigning(true)
    setVenues((prev) =>
      prev.map((v) =>
        bulkVenueIds.includes(v.venue_id)
          ? { ...v, brand_id: bulkTargetBrandId, brand_name: targetBrand?.name ?? null }
          : v,
      ),
    )
    try {
      await Promise.all(
        bulkVenueIds.map((id) =>
          venueApi.venues.update(id, { brand_id: bulkTargetBrandId }),
        ),
      )
      setShowBulkAssign(false)
      setBulkTargetBrandId('')
      setBulkVenueIds([])
    } catch (err) {
      console.error('Bulk assign failed:', err)
      await load()
    } finally {
      setBulkAssigning(false)
    }
  }

  // ── Derived data (memoized) ────────────────────────────────────

  const activeVenues = useMemo(
    () => excludeFranchises ? venues.filter((v) => !v.is_franchise) : venues,
    [venues, excludeFranchises],
  )

  const franchiseCount = useMemo(
    () => venues.filter((v) => v.is_franchise).length,
    [venues],
  )

  const brandColorMap = useMemo(() => {
    const map: Record<string, string> = {}
    let fallbackIdx = 0
    brands.forEach((b) => {
      const primary = parsePrimaryColor(brandPacks[b.brand_id]?.tokens_json)
      map[b.brand_id] = primary ?? FALLBACK_BRAND_COLORS[fallbackIdx++ % FALLBACK_BRAND_COLORS.length]
    })
    return map
  }, [brands, brandPacks])

  const venueCountByBrand = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const v of activeVenues) {
      const key = v.brand_id ?? 'unmapped'
      counts[key] = (counts[key] ?? 0) + 1
    }
    return counts
  }, [activeVenues])

  const countryAggregates = useMemo(
    () => buildCountryAggregates(activeVenues),
    [activeVenues],
  )

  const { markers: venueMarkers, missingCoordinatesCount } = useMemo(
    () => buildVenueMarkers(activeVenues, brands),
    [activeVenues, brands],
  )

  const brandFootprint = useMemo(() => {
    if (!selectedBrandId) return []
    const color = brandColorMap[selectedBrandId] ?? '#3b82f6'
    return buildBrandFootprint(activeVenues, selectedBrandId, color)
  }, [activeVenues, selectedBrandId, brandColorMap])

  // Topology IDs present in normalized GeoJSON (`properties.countryCode`).
  // We filter map-shape data against this set to avoid AG Charts
  // "data items do not have matches in the provided topology" warnings.
  const topologyCountryCodes = useMemo(() => {
    if (!topology) return new Set<string>()
    return new Set(
      topology.features
        .map((f) => {
          const p = f.properties as Record<string, unknown> | undefined
          return String(
            p?.countryCode ??
            p?.code ??
            p?.iso_a2 ??
            p?.CNTR_ID ??
            f.id ??
            '',
          ).trim().toUpperCase()
        })
        .filter(Boolean),
    )
  }, [topology])

  const filteredCountryAggregates = useMemo(
    () => countryAggregates
      .map((d) => ({ ...d, countryCode: d.countryCode.trim().toUpperCase() }))
      .filter((d) => topologyCountryCodes.has(d.countryCode)),
    [countryAggregates, topologyCountryCodes],
  )

  const filteredBrandFootprint = useMemo(
    () => brandFootprint
      .map((d) => ({ ...d, countryCode: d.countryCode.trim().toUpperCase() }))
      .filter((d) => topologyCountryCodes.has(d.countryCode)),
    [brandFootprint, topologyCountryCodes],
  )

  const unmatchedCountryCodes = useMemo(
    () => Array.from(new Set(countryAggregates.map((d) => d.countryCode).filter((code) => !topologyCountryCodes.has(code)))).sort(),
    [countryAggregates, topologyCountryCodes],
  )

  // ── AG Grid config ─────────────────────────────────────────────

  const venueGridRows = useMemo(() => {
    return [...activeVenues].sort((a, b) => {
      const aUnmapped = !a.brand_id ? 0 : 1
      const bUnmapped = !b.brand_id ? 0 : 1
      if (aUnmapped !== bUnmapped) return aUnmapped - bUnmapped
      const aName = a.brand_name ?? ''
      const bName = b.brand_name ?? ''
      if (aName !== bName) return aName.localeCompare(bName)
      return (a.country_code ?? '').localeCompare(b.country_code ?? '')
    })
  }, [activeVenues])

  const venueColumnDefs = useMemo<ColDef<Venue>[]>(() => [
    {
      field: 'brand_name',
      rowGroup: true,
      hide: true,
      valueGetter: (p) => p.data?.brand_name ?? 'Unmapped',
      comparator: (a, b) => (a === 'Unmapped' ? -1 : b === 'Unmapped' ? 1 : String(a).localeCompare(String(b))),
    },
    {
      field: 'country_code',
      rowGroup: true,
      hide: true,
      valueGetter: (p) => {
        const cc = p.data?.country_code ?? '—'
        return toDisplayName(cc)
      },
    },
    { field: 'name', headerName: 'Venue', flex: 1, minWidth: 180 },
    { field: 'code', headerName: 'Code', width: 90 },
    { field: 'region', headerName: 'Region', width: 120 },
    {
      headerName: 'Franchise',
      width: 100,
      valueGetter: (p) => p.data?.is_franchise ? 'Yes' : 'No',
    },
    {
      headerName: canWrite ? 'Reassign' : 'Brand',
      width: 200,
      ...(canWrite
        ? { cellRenderer: BrandSelectCell, cellRendererParams: { brands, onChange: handleVenueBrandChange } }
        : { valueGetter: (p) => p.data?.brand_name ?? 'Unmapped' }),
    },
  ], [brands, canWrite, handleVenueBrandChange])

  // ── AG Charts map config ───────────────────────────────────────

  const mapChartOptions = useMemo<AgChartOptions | null>(() => {
    if (!topology) return null

    const allSeries: object[] = []

    // Background — topology on the series, not chart level.
    allSeries.push({
      type: 'map-shape-background' as const,
      topology,
      fill: isDark ? '#1f2937' : '#f3f4f6',
      stroke: isDark ? '#374151' : '#d1d5db',
      strokeWidth: 0.6,
    })

    // Country shape overlay — topology on series.
    // idKey matches data field, topologyIdKey matches properties field.
    if (mapMode === 'country-aggregate') {
      allSeries.push({
        type: 'map-shape' as const,
        topology,
        title: 'Venue count',
        data: filteredCountryAggregates,
        idKey: 'countryCode',
        topologyIdKey: 'countryCode',
        colorKey: 'venueCount',
        colorName: 'Venues',
        legendItemName: 'Venue count by country',
        stroke: isDark ? '#374151' : '#d1d5db',
        strokeWidth: 0.5,
      })
    } else if (mapMode === 'brand-footprint') {
      const brand = selectedBrandId ? brands.find((b) => b.brand_id === selectedBrandId) : null
      const color = selectedBrandId ? (brandColorMap[selectedBrandId] ?? '#3b82f6') : '#3b82f6'
      const footprintData = selectedBrandId
        ? filteredBrandFootprint
        : filteredCountryAggregates.map((d) => ({
          countryCode: d.countryCode,
          countryName: d.countryName,
          brandColor: color,
        }))
      allSeries.push({
        type: 'map-shape' as const,
        topology,
        title: brand?.name ?? 'All brands',
        data: footprintData,
        idKey: 'countryCode',
        topologyIdKey: 'countryCode',
        fill: color,
        fillOpacity: 0.4,
        stroke: color,
        strokeWidth: 1.5,
        legendItemName: brand?.name ?? 'All brands footprint',
      })
    } else {
      allSeries.push({
        type: 'map-shape' as const,
        topology,
        title: 'Countries with venues',
        data: filteredCountryAggregates,
        idKey: 'countryCode',
        topologyIdKey: 'countryCode',
        fill: isDark ? '#064e3b' : '#dcfce7',
        stroke: isDark ? '#059669' : '#86efac',
        strokeWidth: 1,
        legendItemName: 'Countries with venues',
      })
    }

    // Venue markers — position from lat/lon, no topology needed.
    if (mapMode !== 'country-aggregate') {
      const markersByBrand: Record<string, typeof venueMarkers> = {}
      const filteredMarkers = mapMode === 'brand-footprint' && selectedBrandId
        ? venueMarkers.filter((m) => m.brandId === selectedBrandId)
        : venueMarkers

      for (const m of filteredMarkers) {
        const key = m.brandName ?? 'Unmapped'
        if (!markersByBrand[key]) markersByBrand[key] = []
        markersByBrand[key].push(m)
      }

      for (const [brandName, data] of Object.entries(markersByBrand)) {
        const brand = brands.find((b) => b.name === brandName)
        const color = brand ? (brandColorMap[brand.brand_id] ?? '#94a3b8') : '#94a3b8'
        allSeries.push({
          type: 'map-marker' as const,
          title: brandName,
          data,
          latitudeKey: 'lat' as const,
          longitudeKey: 'lon' as const,
          labelKey: 'venueName' as const,
          size: 10,
          shape: 'circle' as const,
          fill: color,
          fillOpacity: 0.9,
          stroke: '#ffffff',
          strokeWidth: 1.5,
          showInLegend: true,
          tooltip: {
            renderer: ({ datum }: { datum: Record<string, unknown> }) => ({
              title: String(datum.venueName ?? ''),
              content: [
                datum.brandName ? `Brand: ${datum.brandName}` : null,
                datum.tooltipCountry ? `Country: ${datum.tooltipCountry}` : null,
                `Coordinates: ${Number(datum.lat).toFixed(4)}, ${Number(datum.lon).toFixed(4)}`,
              ].filter(Boolean).join('<br/>'),
            }),
          },
        })
      }
    }

    // No chart-level topology — each series carries its own.
    // Prevents AG Charts from pushing topology into marker series
    // (which use lat/lon mode and don't need topology matching).
    return {
      theme: isDark ? 'ag-default-dark' : 'ag-default',
      background: { fill: 'transparent' },
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
      series: allSeries,
      legend: { enabled: true, position: 'bottom' as const },
      zoom: {
        enabled: true,
        enableScrolling: true,
        enablePanning: true,
        axes: 'xy' as const,
      },
    } as AgChartOptions
  }, [topology, filteredCountryAggregates, venueMarkers, filteredBrandFootprint, brands, brandColorMap, isDark, mapMode, selectedBrandId])

  // ── Render ─────────────────────────────────────────────────────

  if (permissionsLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-48" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-24 rounded-lg" />)}
        </div>
        <Skeleton className="h-[560px] rounded-lg" />
      </div>
    )
  }

  if (!canAccess) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="max-w-sm rounded-xl border border-border bg-card p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <MapPin className="h-5 w-5 text-muted-foreground" />
          </div>
          <h2 className="text-lg font-semibold text-foreground">Brand mapping</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            You need the <code className="rounded bg-muted px-1 text-xs">marketing.brands.read</code> permission to view this page. Contact your administrator to request access.
          </p>
          <Button variant="outline" size="sm" className="mt-4" asChild>
            <Link href="/departments/marketing/brand-management">Back to Brand Management</Link>
          </Button>
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-48" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-24 rounded-lg" />)}
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <Skeleton className="h-[560px] rounded-lg" />
          <Skeleton className="h-[560px] rounded-lg" />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-500/10 via-card to-background p-8 md:p-12 border border-indigo-500/20 mb-10 shadow-xl">
        <div className="absolute top-0 right-0 w-full h-full bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-[0.03] pointer-events-none mix-blend-overlay" />
        <div className="absolute -top-32 -right-32 h-72 w-72 rounded-full bg-indigo-500/20 blur-[80px] pointer-events-none animate-pulse" style={{ animationDuration: '6s' }} />
        <div className="absolute -bottom-32 -left-32 h-72 w-72 rounded-full bg-cyan-500/20 blur-[80px] pointer-events-none animate-pulse" style={{ animationDuration: '8s' }} />
        
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <div className="flex items-start md:items-center gap-6">
            <Button variant="ghost" size="icon" className="h-14 w-14 rounded-full bg-background/90 backdrop-blur-md border border-border/50 hover:bg-background shadow-md group" asChild>
              <Link href="/departments/marketing/brand-management">
                <ArrowLeft className="h-6 w-6 transition-transform group-hover:-translate-x-1" />
              </Link>
            </Button>
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-500/10 text-indigo-600 text-xs font-bold tracking-widest uppercase mb-4 border border-indigo-500/20 shadow-sm">
                <MapPin className="h-3.5 w-3.5" /> Distribution
              </div>
              <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight text-foreground drop-shadow-sm">
                Brand <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 to-cyan-500">Mapping</span>
              </h1>
              <p className="mt-4 text-muted-foreground text-lg max-w-2xl leading-relaxed">
                Manage brands and visualize how your venues are distributed globally.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            {franchiseCount > 0 && (
              <Button
                variant={excludeFranchises ? 'default' : 'outline'}
                size="sm"
                className={`h-12 px-6 rounded-full font-semibold transition-all hover:-translate-y-0.5 shadow-md ${excludeFranchises ? 'bg-indigo-600 hover:bg-indigo-700 shadow-lg' : 'bg-background/90 backdrop-blur-md border-border/60 hover:shadow-lg'}`}
                onClick={() => setExcludeFranchises((v) => !v)}
              >
                <Building2 className="h-4 w-4 mr-2 opacity-70" />
                {excludeFranchises ? `Franchises excluded (${franchiseCount})` : 'Exclude franchises'}
              </Button>
            )}
            {canWrite && (
              <>
                <Button variant="outline" className="h-12 px-6 rounded-full font-semibold bg-background/90 backdrop-blur-md border-border/60 shadow-md hover:shadow-lg transition-all hover:-translate-y-0.5" onClick={() => setShowBulkAssign(true)}>
                  <Users className="h-4 w-4 mr-2 opacity-70" /> Bulk assign
                </Button>
                <Button className="h-12 px-8 rounded-full font-bold shadow-lg bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-700 hover:to-cyan-700 text-white transition-all hover:-translate-y-0.5 border-none" onClick={() => setShowCreate(true)}>
                  <Plus className="h-4 w-4 mr-2" /> New brand
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Brand cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
        {brands.map((b) => {
          const count = venueCountByBrand[b.brand_id] ?? 0
          const color = brandColorMap[b.brand_id] ?? '#94a3b8'
          const isSelected = selectedBrandId === b.brand_id
          return (
            <Card
              key={b.brand_id}
              className={cn(
                'relative overflow-hidden group cursor-pointer transition-all duration-500 hover:-translate-y-2 hover:shadow-xl',
                isSelected ? 'ring-2 ring-indigo-500 shadow-lg border-indigo-500/50 bg-indigo-500/5' : 'border-border/60 hover:border-indigo-500/40'
              )}
              onClick={() => {
                if (mapMode === 'brand-footprint') {
                  setSelectedBrandId(isSelected ? null : b.brand_id)
                }
              }}
            >
              <div className="absolute left-0 top-0 h-full w-1.5 transition-all duration-500 group-hover:w-2" style={{ backgroundColor: color }} />
              <div className="absolute top-0 right-0 p-4 opacity-[0.03] transition-opacity duration-500 group-hover:opacity-10 pointer-events-none" style={{ color: color }}>
                <Package className="h-20 w-20 -mt-6 -mr-6" />
              </div>
              <CardContent className="p-6 pl-7 relative z-10">
                <div className="flex items-start justify-between">
                  <div className="min-w-0 flex-1">
                    <p className="font-extrabold text-lg text-foreground tracking-tight truncate transition-colors group-hover:text-indigo-600 dark:group-hover:text-indigo-400">{b.name}</p>
                    <p className="text-xs text-muted-foreground/70 font-mono mt-1 truncate">{b.slug}</p>
                  </div>
                  {canWrite && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-all duration-300 text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0 ml-2 -mr-2 -mt-2 rounded-full"
                      onClick={(e) => { e.stopPropagation(); setDeletingBrand(b) }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                <div className="mt-5 flex items-center gap-2">
                  <Badge variant="secondary" className="text-xs font-bold px-2.5 py-1 shadow-sm bg-background border">{count} venue{count !== 1 ? 's' : ''}</Badge>
                  {!b.is_active && <Badge variant="outline" className="text-[10px] uppercase tracking-wider text-muted-foreground">Inactive</Badge>}
                </div>
              </CardContent>
            </Card>
          )
        })}
        {venueCountByBrand['unmapped'] && (
          <Card className="border-dashed border-2 border-muted-foreground/25 bg-muted/10 transition-colors hover:border-muted-foreground/40">
            <CardContent className="p-6 flex flex-col justify-center h-full">
              <p className="font-extrabold text-lg text-muted-foreground tracking-tight">Unmapped</p>
              <div className="mt-5">
                <Badge variant="outline" className="text-xs font-bold px-2.5 py-1 text-muted-foreground shadow-sm bg-background">
                  {venueCountByBrand['unmapped']} venue{venueCountByBrand['unmapped'] !== 1 ? 's' : ''}
                </Badge>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Map + Grid side by side */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
        {/* Map */}
        <Card className="shadow-xl border-border/60 overflow-hidden rounded-2xl">
          <CardHeader className="pb-5 bg-gradient-to-b from-muted/30 to-card border-b border-border/50">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <CardTitle className="flex items-center gap-3 text-xl font-extrabold tracking-tight">
                <MapPin className="h-6 w-6 text-indigo-500 drop-shadow-sm" /> Venue Map
              </CardTitle>
              {/* Map mode toolbar */}
              <div className="flex items-center gap-2">
                <Select value={mapMode} onValueChange={(v) => { setMapMode(v as MapMode); if (v !== 'brand-footprint') setSelectedBrandId(null) }}>
                  <SelectTrigger className="h-8 w-[170px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.entries(MAP_MODE_LABELS) as [MapMode, string][]).map(([mode, label]) => (
                      <SelectItem key={mode} value={mode} className="text-xs">{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {mapMode === 'brand-footprint' && (
                  <Select
                    value={selectedBrandId ?? 'all'}
                    onValueChange={(v) => setSelectedBrandId(v === 'all' ? null : v)}
                  >
                    <SelectTrigger className="h-8 w-[150px] text-xs">
                      <SelectValue placeholder="All brands" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all" className="text-xs">All brands</SelectItem>
                      {brands.filter((b) => b.is_active).map((b) => (
                        <SelectItem key={b.brand_id} value={b.brand_id} className="text-xs">{b.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              {mapMode === 'country-aggregate'
                ? 'Countries colored by venue count. Darker = more venues.'
                : mapMode === 'brand-footprint'
                  ? 'Select a brand to highlight its countries. Click brand cards or use the dropdown.'
                  : 'Scroll to zoom, drag to pan. Markers show individual venues.'}
              {' '}Source: <a href="https://ec.europa.eu/eurostat/web/gisco" target="_blank" rel="noopener noreferrer" className="underline">Eurostat GISCO</a>.
            </p>
            {missingCoordinatesCount > 0 && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                <MapPin className="inline h-3 w-3 mr-1" />
                {missingCoordinatesCount} venue{missingCoordinatesCount === 1 ? ' is' : 's are'} not shown — add addresses in Entity Routing Config to enable geocoding.
              </p>
            )}
            {unmatchedCountryCodes.length > 0 && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                Unmatched country codes in venue data: {unmatchedCountryCodes.join(', ')}
              </p>
            )}
          </CardHeader>
          <CardContent>
            {mapChartOptions ? (
              <MapChartContainer options={mapChartOptions} />
            ) : (
              <div className="flex items-center justify-center h-[560px] text-sm text-muted-foreground">
                Map topology unavailable.
              </div>
            )}
          </CardContent>
        </Card>

        {/* AG Grid: venues grouped by brand > country */}
        <Card className="shadow-xl border-border/60 overflow-hidden rounded-2xl">
          <CardHeader className="pb-5 bg-gradient-to-b from-muted/30 to-card border-b border-border/50">
            <CardTitle className="flex items-center gap-3 text-xl font-extrabold tracking-tight">
              <Building2 className="h-6 w-6 text-indigo-500 drop-shadow-sm" /> Venues by Brand
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-1.5">
              All venues grouped by brand, then by country. Expand groups to see individual venues.
              {canWrite && ' Use the dropdown to reassign.'}
            </p>
          </CardHeader>
          <CardContent>
            {activeVenues.length === 0 ? (
              <p className="text-muted-foreground py-4">
                {excludeFranchises && venues.length > 0
                  ? 'All venues are franchises — toggle the filter above to see them.'
                  : 'No venues found.'}
              </p>
            ) : (
              <div className={cn('w-full staff-mix-ag-grid', isDark ? 'ag-theme-quartz-dark' : 'ag-theme-quartz')}
                   style={{ height: 560 }}>
                <AgGridReact
                  rowData={venueGridRows}
                  columnDefs={venueColumnDefs}
                  defaultColDef={{ sortable: true, resizable: true, flex: 1 }}
                  autoGroupColumnDef={{
                    headerName: 'Brand / Country',
                    minWidth: 220,
                    flex: 2,
                    cellRendererParams: { suppressCount: false },
                  }}
                  groupDefaultExpanded={1}
                  rowSelection={{ mode: 'singleRow', enableClickSelection: false }}
                  rowGroupPanelShow="never"
                  domLayout="normal"
                  theme="legacy"
                  animateRows
                />
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Create brand dialog */}
      <Dialog open={showCreate} onOpenChange={(open) => { if (!open) { setCreateSlugManuallyEdited(false); setCreateVenueIds([]) } setShowCreate(open) }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-xl">Create new brand</DialogTitle>
            <p className="text-sm text-muted-foreground">Slug is auto-generated from the name. Optionally assign venues now.</p>
          </DialogHeader>
          <div className="space-y-5 py-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="create-name">Brand name</Label>
                <Input
                  id="create-name"
                  value={createName}
                  onChange={(e) => handleCreateNameChange(e.target.value)}
                  placeholder="e.g. Monkey Town"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="create-slug">Slug</Label>
                <Input
                  id="create-slug"
                  value={createSlug}
                  onChange={(e) => { setCreateSlug(e.target.value); setCreateSlugManuallyEdited(true) }}
                  onFocus={() => setCreateSlugManuallyEdited(true)}
                  placeholder="e.g. monkey-town"
                  className="font-mono text-sm"
                />
              </div>
            </div>
            {venues.length > 0 && (
              <div className="space-y-2">
                <Label>Assign venues (optional)</Label>
                <div className="max-h-40 overflow-y-auto rounded-md border bg-muted/30 p-2 space-y-1">
                  {venues.map((v) => (
                    <label key={v.venue_id} className="flex items-center gap-2 cursor-pointer rounded px-2 py-1 hover:bg-muted/50">
                      <input
                        type="checkbox"
                        checked={createVenueIds.includes(v.venue_id)}
                        onChange={(e) => setCreateVenueIds((prev) => e.target.checked ? [...prev, v.venue_id] : prev.filter((id) => id !== v.venue_id))}
                        className="rounded border-input"
                      />
                      <span className="text-sm truncate">{v.name}</span>
                      {v.country_code && <span className="text-muted-foreground text-xs">({v.country_code})</span>}
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={creating || !createName.trim() || !(createSlug.trim() || slugFromName(createName))}>
              {creating ? 'Creating...' : 'Create brand'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete brand confirmation */}
      <Dialog open={!!deletingBrand} onOpenChange={(open) => { if (!open) setDeletingBrand(null) }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete brand &quot;{deletingBrand?.name}&quot;?</DialogTitle>
            <p className="text-sm text-muted-foreground">
              This will permanently delete the brand, all its packs, and all uploaded assets.
              Venues assigned to this brand will become unmapped.
            </p>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingBrand(null)} disabled={deleting}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={handleDeleteBrand}
              disabled={deleting}
            >
              {deleting ? 'Deleting...' : 'Delete brand'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk assignment dialog */}
      <Dialog open={showBulkAssign} onOpenChange={(open) => { if (!open) { setBulkTargetBrandId(''); setBulkVenueIds([]) } setShowBulkAssign(open) }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-xl">Bulk assign venues to brand</DialogTitle>
            <p className="text-sm text-muted-foreground">Select a target brand, then choose which venues to assign.</p>
          </DialogHeader>
          <div className="space-y-5 py-4">
            <div className="space-y-2">
              <Label>Target brand</Label>
              <Select value={bulkTargetBrandId} onValueChange={setBulkTargetBrandId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a brand..." />
                </SelectTrigger>
                <SelectContent>
                  {brands.filter((b) => b.is_active).map((b) => (
                    <SelectItem key={b.brand_id} value={b.brand_id}>{b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {bulkTargetBrandId && venues.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Venues to assign ({bulkVenueIds.length} selected)</Label>
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-auto p-0 text-xs"
                      onClick={() => setBulkVenueIds(venues.filter((v) => v.brand_id !== bulkTargetBrandId).map((v) => v.venue_id))}
                    >
                      Select all
                    </Button>
                    <span className="text-xs text-muted-foreground">·</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-auto p-0 text-xs"
                      onClick={() => setBulkVenueIds(venues.filter((v) => !v.brand_id).map((v) => v.venue_id))}
                    >
                      Unmapped only
                    </Button>
                    <span className="text-xs text-muted-foreground">·</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-auto p-0 text-xs"
                      onClick={() => setBulkVenueIds([])}
                    >
                      Clear
                    </Button>
                  </div>
                </div>
                <div className="max-h-60 overflow-y-auto rounded-md border bg-muted/30 p-2 space-y-1">
                  {venues
                    .filter((v) => v.brand_id !== bulkTargetBrandId)
                    .map((v) => (
                      <label key={v.venue_id} className="flex items-center gap-2 cursor-pointer rounded px-2 py-1 hover:bg-muted/50">
                        <input
                          type="checkbox"
                          checked={bulkVenueIds.includes(v.venue_id)}
                          onChange={(e) => setBulkVenueIds((prev) => e.target.checked ? [...prev, v.venue_id] : prev.filter((id) => id !== v.venue_id))}
                          className="rounded border-input"
                        />
                        <span className="text-sm truncate">{v.name}</span>
                        <span className="ml-auto text-xs text-muted-foreground whitespace-nowrap">
                          {v.brand_name ?? 'Unmapped'}
                        </span>
                      </label>
                    ))}
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowBulkAssign(false)}>Cancel</Button>
            <Button onClick={handleBulkAssign} disabled={bulkAssigning || !bulkTargetBrandId || bulkVenueIds.length === 0}>
              {bulkAssigning ? 'Assigning...' : `Assign ${bulkVenueIds.length} venue${bulkVenueIds.length !== 1 ? 's' : ''}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
