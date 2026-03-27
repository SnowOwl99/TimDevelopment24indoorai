'use client'

import { useMemo, useState, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AgCharts } from 'ag-charts-react'
import type { AgChartOptions } from 'ag-charts-enterprise'
import '@/lib/ag-charts-setup'
import {
  TrendingUp,
  TrendingDown,
  Award,
  Target,
  ArrowUp,
  ArrowDown,
  Minus,
} from 'lucide-react'
import { useBdwDateRange } from '../bdw-layout'
import {
  bdwApi,
  type BdwVenueTrendRow,
} from '@/lib/api/client'

const STALE_5M = 5 * 60 * 1000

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

type SortPreset = 'score' | 'improved' | 'declined' | 'keurmerk' | 'at_risk'

/* ── KPI Card ───────────────────────────────────────────────────────── */

function KpiCard({
  title,
  value,
  subtitle,
  icon: Icon,
  accent,
}: {
  title: string
  value: string
  subtitle?: string
  icon: React.ElementType
  accent?: 'green' | 'red' | 'yellow' | 'blue'
}) {
  const accentCls =
    accent === 'green'
      ? 'text-green-600'
      : accent === 'red'
        ? 'text-red-600'
        : accent === 'yellow'
          ? 'text-yellow-600'
          : accent === 'blue'
            ? 'text-blue-600'
            : ''
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="flex items-center gap-2 mb-1">
        <Icon className={`h-4 w-4 ${accentCls || 'text-muted-foreground'}`} />
        <p className="text-sm text-muted-foreground">{title}</p>
      </div>
      <p className={`text-2xl font-bold tabular-nums ${accentCls}`}>{value}</p>
      {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
    </div>
  )
}

/* ── Delta badge ────────────────────────────────────────────────────── */

function DeltaBadge({ delta }: { delta: number | null }) {
  if (delta === null) return <span className="text-muted-foreground">-</span>
  const cls = delta > 0 ? 'text-green-600' : delta < 0 ? 'text-red-600' : 'text-muted-foreground'
  const Icon = delta > 0 ? ArrowUp : delta < 0 ? ArrowDown : Minus
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${cls}`}>
      <Icon className="h-3 w-3" />
      {delta > 0 ? '+' : ''}{delta.toFixed(1)}
    </span>
  )
}

/* ── Streak dots ────────────────────────────────────────────────────── */

function StreakDots({ count, max, redCount }: { count: number; max?: number; redCount?: number }) {
  const greenDots = Math.min(count, 6)
  const redDots = Math.min(redCount ?? 0, 6)
  const showMax = max !== undefined && max > count
  if (count > 0) {
    return (
      <span className="inline-flex items-center gap-1">
        {Array.from({ length: greenDots }, (_, i) => (
          <span key={i} className={`h-2.5 w-2.5 rounded-full ${i < 4 ? 'bg-green-500' : 'bg-green-300'}`} />
        ))}
        {count > 6 && <span className="text-xs text-muted-foreground">+{count - 6}</span>}
        <span className="text-xs tabular-nums ml-1">
          {count}{showMax ? <span className="text-muted-foreground"> (max {max})</span> : ''}
        </span>
      </span>
    )
  }
  if ((redCount ?? 0) > 0) {
    return (
      <span className="inline-flex items-center gap-1">
        {Array.from({ length: redDots }, (_, i) => (
          <span key={i} className="h-2.5 w-2.5 rounded-full bg-red-500" />
        ))}
        {(redCount ?? 0) > 6 && <span className="text-xs text-muted-foreground">+{(redCount ?? 0) - 6}</span>}
        <span className="text-xs tabular-nums ml-1 text-red-600">-{redCount}</span>
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1">
      <span className="h-2.5 w-2.5 rounded-full bg-muted" />
      <span className="text-xs tabular-nums ml-1">0</span>
    </span>
  )
}

/* ── Country / Region color palette ─────────────────────────────────── */

const GROUP_COLORS = [
  { bg: 'bg-blue-200/70 dark:bg-blue-800/50', text: 'text-blue-800 dark:text-blue-200', border: 'border-blue-300 dark:border-blue-700' },
  { bg: 'bg-emerald-200/70 dark:bg-emerald-800/50', text: 'text-emerald-800 dark:text-emerald-200', border: 'border-emerald-300 dark:border-emerald-700' },
  { bg: 'bg-violet-200/70 dark:bg-violet-800/50', text: 'text-violet-800 dark:text-violet-200', border: 'border-violet-300 dark:border-violet-700' },
  { bg: 'bg-amber-200/70 dark:bg-amber-800/50', text: 'text-amber-800 dark:text-amber-200', border: 'border-amber-300 dark:border-amber-700' },
  { bg: 'bg-rose-200/70 dark:bg-rose-800/50', text: 'text-rose-800 dark:text-rose-200', border: 'border-rose-300 dark:border-rose-700' },
  { bg: 'bg-cyan-200/70 dark:bg-cyan-800/50', text: 'text-cyan-800 dark:text-cyan-200', border: 'border-cyan-300 dark:border-cyan-700' },
  { bg: 'bg-orange-200/70 dark:bg-orange-800/50', text: 'text-orange-800 dark:text-orange-200', border: 'border-orange-300 dark:border-orange-700' },
  { bg: 'bg-teal-200/70 dark:bg-teal-800/50', text: 'text-teal-800 dark:text-teal-200', border: 'border-teal-300 dark:border-teal-700' },
]

function useGroupColorMap(items: { _country: string; _region: string }[]) {
  return useMemo(() => {
    const countries = [...new Set(items.map((v) => v._country))]
    const regions = [...new Set(items.map((v) => v._region))]
    const countryMap = new Map<string, typeof GROUP_COLORS[0]>()
    const regionMap = new Map<string, typeof GROUP_COLORS[0]>()
    countries.forEach((c, i) => countryMap.set(c, GROUP_COLORS[i % GROUP_COLORS.length]))
    regions.forEach((r, i) => regionMap.set(r, GROUP_COLORS[(i + 3) % GROUP_COLORS.length]))
    return { countryMap, regionMap }
  }, [items])
}

/* ── Sorters ────────────────────────────────────────────────────────── */

type VenueWithGroup = BdwVenueTrendRow & { _country: string; _region: string }

function getSortMetric(v: BdwVenueTrendRow, preset: SortPreset): number {
  switch (preset) {
    case 'score': return v.latest_score ?? 0
    case 'improved': return v.recent_delta_score ?? -999
    case 'declined': return -(v.recent_delta_score ?? 999)
    case 'keurmerk': return v.current_streak_80_plus
    case 'at_risk': {
      const risk = (v.latest_score ?? 100) < 80 ? 1000 : 0
      return risk + (100 - (v.latest_score ?? 100))
    }
    default: return v.latest_score ?? 0
  }
}

function sortVenuesGrouped(
  items: BdwVenueTrendRow[],
  preset: SortPreset,
  locationMap: Record<string, { venue_name: string; venue_code: string; region?: string | null; country?: string | null }> | null,
): { rows: (VenueWithGroup | { _groupHeader: true; _country: string; _region: string; _avgMetric: number })[]; hasGroups: boolean } {
  const enriched: VenueWithGroup[] = items.map((v) => {
    const mapping = locationMap?.[String(v.location_id)]
    return {
      ...v,
      _country: mapping?.country || 'Franchise',
      _region: mapping?.region || 'Unmapped',
    }
  })

  const countryRegionMap = new Map<string, Map<string, VenueWithGroup[]>>()
  for (const v of enriched) {
    if (!countryRegionMap.has(v._country)) countryRegionMap.set(v._country, new Map())
    const regionMap = countryRegionMap.get(v._country)!
    if (!regionMap.has(v._region)) regionMap.set(v._region, [])
    regionMap.get(v._region)!.push(v)
  }

  const hasGroups = countryRegionMap.size > 1 || [...countryRegionMap.values()].some((rm) => rm.size > 1)

  const avgMetric = (venues: VenueWithGroup[]) => {
    if (!venues.length) return 0
    return venues.reduce((s, v) => s + getSortMetric(v, preset), 0) / venues.length
  }

  const countryEntries = [...countryRegionMap.entries()]
    .map(([country, regionMap]) => {
      const allVenues = [...regionMap.values()].flat()
      return { country, regionMap, avg: avgMetric(allVenues) }
    })
    .sort((a, b) => b.avg - a.avg)

  const rows: (VenueWithGroup | { _groupHeader: true; _country: string; _region: string; _avgMetric: number })[] = []
  for (const { country, regionMap } of countryEntries) {
    const regionEntries = [...regionMap.entries()]
      .map(([region, venues]) => ({ region, venues, avg: avgMetric(venues) }))
      .sort((a, b) => b.avg - a.avg)

    for (const { region, venues, avg } of regionEntries) {
      if (hasGroups) {
        rows.push({ _groupHeader: true, _country: country, _region: region, _avgMetric: Math.round(avg * 10) / 10 })
      }
      const sorted = [...venues].sort((a, b) => getSortMetric(b, preset) - getSortMetric(a, preset))
      rows.push(...sorted)
    }
  }

  return { rows, hasGroups }
}

/* ── Main Page ──────────────────────────────────────────────────────── */

export default function BdwTrendsPage() {
  const isDark = useIsDark()
  const { startDate, endDate, locationMap, venueScope } = useBdwDateRange()

  const summaryQuery = useQuery({
    queryKey: ['bdw-venue-trend-summary', endDate, venueScope],
    queryFn: () => bdwApi.getVenueTrendSummary({ end_date: endDate, venue_scope: venueScope }),
    staleTime: STALE_5M,
  })

  const rolling12Start = useMemo(() => {
    const d = new Date(endDate)
    d.setFullYear(d.getFullYear() - 1)
    return d.toISOString().slice(0, 10)
  }, [endDate])

  const scoreTrendQuery = useQuery({
    queryKey: ['bdw-score-trend-monthly', rolling12Start, endDate, venueScope],
    queryFn: () =>
      bdwApi.getScoreTrend({ start_date: rolling12Start, end_date: endDate, venue_scope: venueScope, group_by: 'month' })
        .then((r) => r.items),
    staleTime: STALE_5M,
  })

  const ytdStart = useMemo(() => `${endDate.slice(0, 4)}-01-01`, [endDate])

  const ytdTrendQuery = useQuery({
    queryKey: ['bdw-score-trend-ytd', ytdStart, endDate, venueScope],
    queryFn: () =>
      bdwApi.getScoreTrend({ start_date: ytdStart, end_date: endDate, venue_scope: venueScope, group_by: 'month' })
        .then((r) => r.items),
    staleTime: STALE_5M,
  })

  const summary = summaryQuery.data
  const venues = summary?.items ?? []
  const scoreTrend = scoreTrendQuery.data ?? []
  const ytdTrend = ytdTrendQuery.data ?? []
  const loading = summaryQuery.isLoading
  const error = summaryQuery.error

  // --- Derived KPIs ---
  const kpis = useMemo(() => {
    if (!venues.length) return null
    const total = venues.length
    const avgScores = venues.filter((v) => v.ytd_avg_score != null).map((v) => v.ytd_avg_score!)
    const networkYtdAvg = avgScores.length > 0
      ? Math.round(avgScores.reduce((s, v) => s + v, 0) / avgScores.length)
      : 0
    const onStreak = venues.filter((v) => v.current_streak_80_plus >= 1).length
    const keurmerkEligible = venues.filter((v) => v.keurmerk_eligible).length
    const keurmerkRetracted = venues.filter((v) => v.keurmerk_retracted && v.retracted_at && v.retracted_at >= rolling12Start).length
    const improving = venues.filter((v) => v.recent_delta_score != null && v.recent_delta_score > 0).length
    const worsening = venues.filter((v) => v.recent_delta_score != null && v.recent_delta_score < 0).length
    return { total, networkYtdAvg, onStreak, keurmerkEligible, keurmerkRetracted, improving, worsening }
  }, [venues, rolling12Start])

  // --- Rolling 12m chart data (monthly avg + trailing 12m rolling avg) ---
  const rolling12ChartData = useMemo(() => {
    const byPeriod = new Map<string, { sum: number; count: number }>()
    for (const p of scoreTrend) {
      const existing = byPeriod.get(p.period)
      if (existing) {
        existing.sum += p.avg_score_perc * p.audit_count
        existing.count += p.audit_count
      } else {
        byPeriod.set(p.period, { sum: p.avg_score_perc * p.audit_count, count: p.audit_count })
      }
    }
    const monthly = [...byPeriod.entries()]
      .map(([period, { sum, count }]) => ({ period, avg: Math.round(sum / count * 10) / 10, audits: count, weightedSum: sum, weightedCount: count }))
      .sort((a, b) => a.period.localeCompare(b.period))

    return monthly.map((row, i) => {
      let totalSum = 0, totalCount = 0
      for (let j = Math.max(0, i - 11); j <= i; j++) {
        totalSum += monthly[j].weightedSum
        totalCount += monthly[j].weightedCount
      }
      const rolling12Avg = totalCount > 0 ? Math.round(totalSum / totalCount * 10) / 10 : null
      return { period: row.period, avg: row.avg, audits: row.audits, rolling12Avg }
    })
  }, [scoreTrend])

  // --- Distribution data (P25, P50, P75, mean per month) ---
  const distributionData = useMemo(() => {
    const byPeriod = new Map<string, number[]>()
    for (const p of scoreTrend) {
      const arr = byPeriod.get(p.period)
      if (arr) arr.push(p.avg_score_perc)
      else byPeriod.set(p.period, [p.avg_score_perc])
    }
    const percentile = (sorted: number[], p: number) => {
      const idx = (p / 100) * (sorted.length - 1)
      const lo = Math.floor(idx)
      const hi = Math.ceil(idx)
      if (lo === hi) return sorted[lo]
      return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo)
    }
    return [...byPeriod.entries()]
      .map(([period, scores]) => {
        const sorted = [...scores].sort((a, b) => a - b)
        const n = sorted.length
        const mean = Math.round(scores.reduce((s, v) => s + v, 0) / n * 10) / 10
        const p25 = Math.round(percentile(sorted, 25) * 10) / 10
        const p50 = Math.round(percentile(sorted, 50) * 10) / 10
        const p75 = Math.round(percentile(sorted, 75) * 10) / 10
        const min = Math.round(sorted[0] * 10) / 10
        const max = Math.round(sorted[n - 1] * 10) / 10
        return { period, mean, p25, p50, p75, min, max, venues: n }
      })
      .sort((a, b) => a.period.localeCompare(b.period))
  }, [scoreTrend])

  // --- Network Stability Index (IQR / Mean) ---
  const stabilityIndex = useMemo(() => {
    if (distributionData.length < 2) return null
    const latest = distributionData[distributionData.length - 1]
    const latestIqr = latest.p75 - latest.p25
    const latestIdx = latest.mean > 0 ? Math.round(latestIqr / latest.mean * 1000) / 10 : 0

    const compareIdx = Math.max(0, distributionData.length - 7)
    const earlier = distributionData[compareIdx]
    const earlierIqr = earlier.p75 - earlier.p25
    const earlierIdx = earlier.mean > 0 ? Math.round(earlierIqr / earlier.mean * 1000) / 10 : 0

    const delta = Math.round((latestIdx - earlierIdx) * 10) / 10
    return { current: latestIdx, earlier: earlierIdx, delta, latestPeriod: latest.period, earlierPeriod: earlier.period }
  }, [distributionData])

  // --- Per-venue rolling 12m chart data (pivoted: one key per venue) ---
  const perVenueRolling12 = useMemo(() => {
    if (!scoreTrend.length) return { rows: [] as Record<string, unknown>[], venueKeys: [] as { key: string; name: string }[] }
    const periods = [...new Set(scoreTrend.map((p) => p.period))].sort()
    const venueSet = new Map<number, string>()
    for (const p of scoreTrend) {
      if (!venueSet.has(p.location_id)) {
        const resolved = locationMap?.[String(p.location_id)]?.venue_name || p.location_name || `#${p.location_id}`
        venueSet.set(p.location_id, resolved)
      }
    }
    const lookup = new Map<string, number>()
    for (const p of scoreTrend) lookup.set(`${p.period}|${p.location_id}`, Math.round(p.avg_score_perc * 10) / 10)

    const rows: Record<string, unknown>[] = periods.map((period) => {
      const row: Record<string, unknown> = { period }
      let sum = 0, cnt = 0
      for (const [lid] of venueSet) {
        const val = lookup.get(`${period}|${lid}`) ?? null
        row[`v${lid}`] = val
        if (val !== null) { sum += val as number; cnt++ }
      }
      row.networkAvg = cnt > 0 ? Math.round(sum / cnt * 10) / 10 : null
      return row
    })
    const venueKeys = [...venueSet.entries()].map(([lid, name]) => ({ key: `v${lid}`, name }))
    return { rows, venueKeys }
  }, [scoreTrend, locationMap])

  // --- Per-venue YTD chart data (pivoted) ---
  const perVenueYtd = useMemo(() => {
    if (!ytdTrend.length) return { rows: [] as Record<string, unknown>[], venueKeys: [] as { key: string; name: string }[] }
    const periods = [...new Set(ytdTrend.map((p) => p.period))].sort()
    const venueSet = new Map<number, string>()
    for (const p of ytdTrend) {
      if (!venueSet.has(p.location_id)) {
        const resolved = locationMap?.[String(p.location_id)]?.venue_name || p.location_name || `#${p.location_id}`
        venueSet.set(p.location_id, resolved)
      }
    }
    const lookup = new Map<string, number>()
    for (const p of ytdTrend) lookup.set(`${p.period}|${p.location_id}`, Math.round(p.avg_score_perc * 10) / 10)

    const rows: Record<string, unknown>[] = periods.map((period) => {
      const row: Record<string, unknown> = { period }
      let sum = 0, cnt = 0
      for (const [lid] of venueSet) {
        const val = lookup.get(`${period}|${lid}`) ?? null
        row[`v${lid}`] = val
        if (val !== null) { sum += val as number; cnt++ }
      }
      row.networkAvg = cnt > 0 ? Math.round(sum / cnt * 10) / 10 : null
      return row
    })
    const venueKeys = [...venueSet.entries()].map(([lid, name]) => ({ key: `v${lid}`, name }))
    return { rows, venueKeys }
  }, [ytdTrend, locationMap])

  // --- Full streak distribution (collapsed bins for clean shape) ---
  const { streakBuckets, streakStats } = useMemo(() => {
    const rawStreaks: number[] = []
    for (const v of venues) {
      const s = v.current_streak_80_plus > 0
        ? v.current_streak_80_plus
        : v.current_streak_below_80 > 0
          ? -v.current_streak_below_80
          : 0
      rawStreaks.push(s)
    }

    const clamp = (s: number) => Math.max(-4, Math.min(4, s))
    const binMap = new Map<number, number>()
    for (const s of rawStreaks) {
      const bin = clamp(s)
      binMap.set(bin, (binMap.get(bin) ?? 0) + 1)
    }

    const binLabels: Record<number, string> = { [-4]: '≤ -4', [-3]: '-3', [-2]: '-2', [-1]: '-1', 1: '1', 2: '2', 3: '3', 4: '≥ 4' }
    const buckets: { label: string; streak: number; count: number }[] = []
    for (let k = -4; k <= 4; k++) {
      if (k === 0) continue
      buckets.push({ label: binLabels[k], streak: k, count: binMap.get(k) ?? 0 })
    }

    if (rawStreaks.length === 0) return { streakBuckets: buckets, streakStats: { mean: 0, median: 0, mode: 0 } }

    const mean = rawStreaks.reduce((a, b) => a + b, 0) / rawStreaks.length
    const sorted = [...rawStreaks].sort((a, b) => a - b)
    const mid = Math.floor(sorted.length / 2)
    const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]

    let modeVal = 0, modeCount = 0
    for (const [k, c] of binMap) { if (c > modeCount) { modeVal = k; modeCount = c } }

    return { streakBuckets: buckets, streakStats: { mean, median, mode: modeVal } }
  }, [venues])

  // --- Keurmerk funnel (cumulative: each stage includes all higher stages) ---
  const keurmerkFunnel = useMemo(() => {
    let at1 = 0, at2 = 0, at3 = 0, at4plus = 0
    let retractedRebuilding = 0, retractedStalled = 0
    for (const v of venues) {
      const isRetractedInPeriod = v.keurmerk_retracted && v.retracted_at && v.retracted_at >= rolling12Start
      if (isRetractedInPeriod) {
        if (v.current_streak_80_plus >= 1) retractedRebuilding++
        else retractedStalled++
      }
      const s = v.current_streak_80_plus
      if (s >= 4) at4plus++
      if (s >= 3) at3++
      if (s >= 2) at2++
      if (s >= 1) at1++
    }
    return {
      stages: [
        { stage: '1+ at 80+', count: at1 },
        { stage: '2+ consecutive', count: at2 },
        { stage: '3+ consecutive', count: at3 },
        { stage: '4+ (Keurmerk)', count: at4plus },
      ],
      retractedRebuilding,
      retractedStalled,
      retractedTotal: retractedRebuilding + retractedStalled,
    }
  }, [venues, rolling12Start])

  const [rolling12View, setRolling12View] = useState<'network' | 'distribution' | 'boxplot' | 'venues'>('network')
  const [ytdExpanded, setYtdExpanded] = useState(false)
  const [activeSortPreset, setActiveSortPreset] = useState<SortPreset>('score')
  const { rows: sortedRows, hasGroups } = useMemo(
    () => sortVenuesGrouped(venues, activeSortPreset, locationMap),
    [venues, activeSortPreset, locationMap],
  )
  const venueRows = useMemo(() => sortedRows.filter((r): r is VenueWithGroup => !('_groupHeader' in r)), [sortedRows])
  const { countryMap: countryColors, regionMap: regionColors } = useGroupColorMap(venueRows)

  const resolveName = (v: BdwVenueTrendRow) =>
    locationMap?.[String(v.location_id)]?.venue_name || v.location_name || `#${v.location_id}`

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => <div key={i} className="h-24 rounded-lg bg-muted" />)}
        </div>
        <div className="h-64 rounded-lg bg-muted" />
      </div>
    )
  }
  if (error) {
    return <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive">{(error as Error).message}</div>
  }
  if (!kpis) {
    return <div className="text-center text-muted-foreground py-8">No trend data for the selected period</div>
  }

  return (
    <div className="space-y-6">
      {/* ── KPI Row ─────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiCard
          title="Avg Score This Year"
          value={`${kpis.networkYtdAvg}%`}
          subtitle={`${kpis.total} venues`}
          icon={Target}
          accent={kpis.networkYtdAvg >= 80 ? 'green' : kpis.networkYtdAvg >= 60 ? 'yellow' : 'red'}
        />
        <KpiCard
          title="On 80+ Streak"
          value={`${kpis.onStreak}`}
          subtitle={`${Math.round((kpis.onStreak / kpis.total) * 100)}% of venues`}
          icon={TrendingUp}
          accent="green"
        />
        <KpiCard
          title="Keurmerk Eligible"
          value={`${kpis.keurmerkEligible}`}
          subtitle={kpis.keurmerkRetracted > 0 ? `${kpis.keurmerkRetracted} retracted` : '4+ consecutive 80+'}
          icon={Award}
          accent="blue"
        />
        <KpiCard
          title="Improving"
          value={`${kpis.improving}`}
          subtitle="last 3 mo avg > prior 3 mo avg"
          icon={TrendingUp}
          accent="green"
        />
        <KpiCard
          title="Worsening"
          value={`${kpis.worsening}`}
          subtitle="last 3 mo avg < prior 3 mo avg"
          icon={TrendingDown}
          accent="red"
        />
      </div>

      {/* ── Rolling 12-Month Chart ─────────────────────────────── */}
      <div className="rounded-lg border bg-card">
        <div className="px-4 py-3 border-b flex items-center justify-between flex-wrap gap-2">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="text-lg font-medium">Rolling 12-Month Score Trend</h2>
              {stabilityIndex && (rolling12View === 'distribution' || rolling12View === 'boxplot') && (
                <div className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1" title={`IQR / Mean — lower = more consistent. Comparing ${stabilityIndex.latestPeriod} vs ${stabilityIndex.earlierPeriod}`}>
                  <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">Stability</span>
                  <span className="text-sm font-bold tabular-nums">{stabilityIndex.current}%</span>
                  {stabilityIndex.delta !== 0 && (
                    <span className={`text-xs font-medium tabular-nums ${stabilityIndex.delta < 0 ? 'text-green-600' : 'text-red-600'}`}>
                      {stabilityIndex.delta > 0 ? '+' : ''}{stabilityIndex.delta}pp
                    </span>
                  )}
                </div>
              )}
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              {rolling12View === 'network'
                ? 'Network weighted average by month with rolling 12m trend'
                : rolling12View === 'distribution'
                  ? 'P25–P75 band shows where the middle 50% of venues score'
                  : rolling12View === 'boxplot'
                    ? 'Full statistical summary per month — whiskers show min/max, box shows IQR'
                    : 'Individual venue score lines by month'}
            </p>
          </div>
          <div className="flex gap-1">
            {([
              ['network', 'Trend'],
              ['distribution', 'IQR Band'],
              ['boxplot', 'Box Plot'],
              ['venues', 'All Venues'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setRolling12View(key)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  rolling12View === key
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground hover:bg-muted/80'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="p-4">
          {rolling12ChartData.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">No trend data</p>
          ) : rolling12View === 'network' ? (
            <Rolling12Chart data={rolling12ChartData} isDark={isDark} />
          ) : rolling12View === 'distribution' ? (
            <DistributionChart data={distributionData} isDark={isDark} />
          ) : rolling12View === 'boxplot' ? (
            <BoxPlotChart data={distributionData} isDark={isDark} />
          ) : (
            <PerVenueLineChart
              rows={perVenueRolling12.rows}
              venueKeys={perVenueRolling12.venueKeys}
              isDark={isDark}
              height={400}
            />
          )}
        </div>
      </div>

      {/* ── YTD Scores Per Venue ────────────────────────────────── */}
      <div className="rounded-lg border bg-card">
        <div className="px-4 py-3 border-b flex items-center justify-between">
          <div>
            <h2 className="text-lg font-medium">YTD Scores Per Venue</h2>
            <p className="text-sm text-muted-foreground">Monthly scores per venue since Jan 1</p>
          </div>
          <button
            type="button"
            onClick={() => setYtdExpanded((v) => !v)}
            className="rounded-md px-3 py-1 text-xs font-medium bg-muted text-muted-foreground hover:bg-muted/80 transition-colors"
          >
            {ytdExpanded ? 'Hide' : 'Show Chart'}
          </button>
        </div>
        {ytdExpanded && (
          <div className="p-4">
            {perVenueYtd.rows.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">No YTD trend data</p>
            ) : (
              <PerVenueLineChart
                rows={perVenueYtd.rows}
                venueKeys={perVenueYtd.venueKeys}
                isDark={isDark}
                height={400}
              />
            )}
          </div>
        )}
      </div>

      {/* ── Streak Distribution + Keurmerk Funnel ──────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Streak distribution */}
        <div className="rounded-lg border bg-card">
          <div className="px-4 py-3 border-b">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-base font-medium">Streak Distribution</h2>
                <p className="text-xs text-muted-foreground">← below 80 &nbsp;|&nbsp; above 80 →</p>
              </div>
              <div className="flex flex-col items-end gap-1 text-xs tabular-nums shrink-0 pt-0.5">
                <span className="inline-flex items-center gap-2 rounded-full bg-muted/60 px-2 py-0.5 font-medium">
                  Peak: {streakStats.mode >= 0 ? '+' : ''}{streakStats.mode}
                </span>
                <span className="flex items-center gap-3 text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <span className="h-3 w-0.5 bg-blue-500 inline-block" />
                    Mean {streakStats.mean.toFixed(1)}
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-3 w-0.5 bg-amber-500 inline-block" style={{ borderRight: '1px dashed' }} />
                    Median {streakStats.median.toFixed(1)}
                  </span>
                </span>
              </div>
            </div>
          </div>
          <div className="p-4">
            <StreakDistributionChart data={streakBuckets} isDark={isDark} mean={streakStats.mean} median={streakStats.median} />
          </div>
        </div>

        {/* Keurmerk funnel */}
        <div className="rounded-lg border bg-card">
          <div className="px-4 py-3 border-b">
            <h2 className="text-base font-medium">Keurmerk Funnel</h2>
            <p className="text-xs text-muted-foreground">Where venues currently sit on the path to Keurmerk</p>
          </div>
          <div className="p-4">
            <div className="flex items-stretch gap-4">
              <div className="flex-1 min-w-0">
                <KeurmerkFunnelChart data={keurmerkFunnel.stages} total={kpis.total} isDark={isDark} />
              </div>
              {keurmerkFunnel.retractedTotal > 0 && (
                <div className="flex flex-col items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-red-500/30 bg-red-500/5 min-w-[100px]">
                  <svg className="w-5 h-5 text-red-500 rotate-90" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 18l6-6-6-6" />
                  </svg>
                  <span className="text-2xl font-bold text-red-500">{keurmerkFunnel.retractedTotal}</span>
                  <span className="text-[10px] font-medium text-red-500/80 text-center leading-tight">Keurmerk<br />Retracted</span>
                  {(keurmerkFunnel.retractedRebuilding > 0 || keurmerkFunnel.retractedStalled > 0) && (
                    <div className="flex flex-col items-center gap-0.5 mt-1 pt-1 border-t border-red-500/20 w-full">
                      {keurmerkFunnel.retractedRebuilding > 0 && (
                        <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                          {keurmerkFunnel.retractedRebuilding} rebuilding
                        </span>
                      )}
                      {keurmerkFunnel.retractedStalled > 0 && (
                        <span className="text-[10px] text-red-500/70 font-medium">
                          {keurmerkFunnel.retractedStalled} stalled
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── Improving / Worsening Leaderboards ─────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Leaderboard
          title="Top Improving Venues"
          subtitle="Biggest positive delta: last 3 months avg vs prior 3 months avg"
          icon={TrendingUp}
          venues={venues
            .filter((v) => v.recent_delta_score != null && v.recent_delta_score > 0)
            .sort((a, b) => (b.recent_delta_score ?? 0) - (a.recent_delta_score ?? 0))
            .slice(0, 10)}
          resolveName={resolveName}
          accent="green"
        />
        <Leaderboard
          title="Top Declining Venues"
          subtitle="Biggest negative delta: last 3 months avg vs prior 3 months avg"
          icon={TrendingDown}
          venues={venues
            .filter((v) => v.recent_delta_score != null && v.recent_delta_score < 0)
            .sort((a, b) => (a.recent_delta_score ?? 0) - (b.recent_delta_score ?? 0))
            .slice(0, 10)}
          resolveName={resolveName}
          accent="red"
        />
      </div>

      {/* ── Venue Performance Table ────────────────────────────── */}
      <div className="rounded-lg border bg-card">
        <div className="px-4 py-3 border-b flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 className="text-lg font-medium">Venue Performance Matrix</h2>
            <p className="text-sm text-muted-foreground">All venues with trend metrics, streaks, and keurmerk status</p>
          </div>
          <div className="flex gap-1">
            {([
              ['score', 'Score'],
              ['improved', 'Most Improved'],
              ['declined', 'Most Declined'],
              ['keurmerk', 'Keurmerk'],
              ['at_risk', 'At Risk'],
            ] as [SortPreset, string][]).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveSortPreset(key)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  activeSortPreset === key
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground hover:bg-muted/80'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="px-3 py-2 text-left font-medium">Country</th>
                <th className="px-3 py-2 text-left font-medium">Region</th>
                <th className="px-3 py-2 text-left font-medium sticky left-0 bg-muted/50 z-10">Venue</th>
                <th className="px-3 py-2 text-right font-medium">Latest</th>
                <th className="px-3 py-2 text-right font-medium">YTD Avg</th>
                <th className="px-3 py-2 text-right font-medium">12m Avg</th>
                <th className="px-3 py-2 text-center font-medium" title="Last 3 months avg minus prior 3 months avg">Delta (3m)</th>
                <th className="px-3 py-2 text-center font-medium">Streak</th>
                <th className="px-3 py-2 text-center font-medium">Keurmerk</th>
                <th className="px-3 py-2 text-right font-medium">Audits (YTD)</th>
              </tr>
            </thead>
            <TableBody
              rows={sortedRows}
              resolveName={resolveName}
              countryColors={countryColors}
              regionColors={regionColors}
              rolling12Start={rolling12Start}
            />
          </table>
        </div>
      </div>
    </div>
  )
}

/* ── Table Body with merged Country/Region cells ───────────────────── */

function TableBody({
  rows,
  resolveName,
  countryColors,
  regionColors,
  rolling12Start,
}: {
  rows: (VenueWithGroup | { _groupHeader: true; _country: string; _region: string; _avgMetric: number })[]
  resolveName: (v: BdwVenueTrendRow) => string
  countryColors: Map<string, typeof GROUP_COLORS[0]>
  regionColors: Map<string, typeof GROUP_COLORS[0]>
  rolling12Start: string
}) {
  const venueRows = useMemo(() => rows.filter((r): r is VenueWithGroup => !('_groupHeader' in r)), [rows])

  const spans = useMemo(() => {
    const countrySpan = new Map<number, number>()
    const regionSpan = new Map<number, number>()
    let i = 0
    while (i < venueRows.length) {
      const country = venueRows[i]._country
      let cEnd = i + 1
      while (cEnd < venueRows.length && venueRows[cEnd]._country === country) cEnd++
      countrySpan.set(i, cEnd - i)

      let j = i
      while (j < cEnd) {
        const region = venueRows[j]._region
        let rEnd = j + 1
        while (rEnd < cEnd && venueRows[rEnd]._region === region) rEnd++
        regionSpan.set(j, rEnd - j)
        j = rEnd
      }
      i = cEnd
    }
    return { countrySpan, regionSpan }
  }, [venueRows])

  if (venueRows.length === 0) {
    return (
      <tbody>
        <tr>
          <td colSpan={10} className="px-3 py-8 text-center text-muted-foreground">No venues found</td>
        </tr>
      </tbody>
    )
  }

  return (
    <tbody>
      {venueRows.map((v, idx) => {
        const latestOk = v.latest_score != null && v.latest_score >= 80
        const cSpan = spans.countrySpan.get(idx)
        const rSpan = spans.regionSpan.get(idx)
        const cc = countryColors.get(v._country)
        const rc = regionColors.get(v._region)

        return (
          <tr key={v.location_id} className={`border-b last:border-0 hover:bg-muted/20 ${cSpan !== undefined && idx > 0 ? 'border-t-2' : ''}`}>
            {cSpan !== undefined && (
              <td
                rowSpan={cSpan}
                className={`px-3 py-2 align-top whitespace-nowrap border-r ${cc?.bg ?? ''}`}
              >
                <span className={`text-xs font-semibold ${cc?.text ?? 'text-muted-foreground'}`}>
                  {v._country}
                </span>
              </td>
            )}
            {rSpan !== undefined && (
              <td
                rowSpan={rSpan}
                className={`px-3 py-2 align-top whitespace-nowrap border-r ${rc?.bg ?? ''}`}
              >
                <span className={`text-xs font-semibold ${rc?.text ?? 'text-muted-foreground'}`}>
                  {v._region}
                </span>
              </td>
            )}
            <td className="px-3 py-2 font-medium whitespace-nowrap sticky left-0 bg-card z-10">
              {resolveName(v)}
              {v.city && <span className="text-muted-foreground ml-1 text-xs">({v.city})</span>}
            </td>
            <td className={`px-3 py-2 text-right tabular-nums ${latestOk ? 'text-green-600' : 'text-red-600'}`}>
              {v.latest_score != null ? `${v.latest_score}%` : '-'}
            </td>
            <td className="px-3 py-2 text-right tabular-nums">
              {v.ytd_avg_score != null ? `${v.ytd_avg_score}%` : '-'}
            </td>
            <td className="px-3 py-2 text-right tabular-nums">
              {v.rolling12_avg_score != null ? `${v.rolling12_avg_score}%` : '-'}
            </td>
            <td className="px-3 py-2 text-center">
              <DeltaBadge delta={v.recent_delta_score} />
            </td>
            <td className="px-3 py-2 text-center">
              <StreakDots count={v.current_streak_80_plus} max={v.max_streak_80_plus} redCount={v.current_streak_below_80} />
            </td>
            <td className="px-3 py-2 text-center">
              {v.keurmerk_eligible ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 dark:bg-blue-900/30 px-2 py-0.5 text-xs font-medium text-blue-700 dark:text-blue-300">
                  <Award className="h-3 w-3" /> Eligible
                </span>
              ) : v.keurmerk_retracted && v.retracted_at && v.retracted_at >= rolling12Start ? (
                v.current_streak_80_plus >= 1 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-900/30 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                    Rebuilding ({v.current_streak_80_plus})
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-red-100 dark:bg-red-900/30 px-2 py-0.5 text-xs font-medium text-red-700 dark:text-red-300">
                    <Award className="h-3 w-3" /> Retracted
                  </span>
                )
              ) : v.current_streak_80_plus >= 2 ? (
                <span className="text-xs text-muted-foreground">{4 - v.current_streak_80_plus} to go</span>
              ) : (
                <span className="text-xs text-muted-foreground">-</span>
              )}
            </td>
            <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{v.audits_ytd}</td>
          </tr>
        )
      })}
    </tbody>
  )
}

/* ── AG Charts: Rolling 12-Month Line Chart ────────────────────────── */

function Rolling12Chart({ data, isDark }: { data: { period: string; avg: number; audits: number; rolling12Avg: number | null }[]; isDark: boolean }) {
  const chartData = useMemo(() => data.map((d) => ({ ...d, refLine80: 80 })), [data])

  const options = useMemo(() => ({
    theme: isDark ? 'ag-default-dark' : 'ag-default',
    background: { fill: 'transparent' },
    data: chartData,
    series: [
      {
        type: 'line',
        xKey: 'period',
        yKey: 'avg',
        yName: 'Monthly Avg',
        stroke: isDark ? '#60a5fa' : '#2563eb',
        strokeWidth: 2,
        marker: { size: 6, fill: isDark ? '#60a5fa' : '#2563eb' },
        tooltip: {
          renderer: ({ datum }: { datum: Record<string, unknown> }) =>
            `<div class="ag-chart-tooltip-title">${datum.period}</div><div class="ag-chart-tooltip-content">Monthly Avg: ${datum.avg}% &middot; ${datum.audits} audits</div>`,
        },
      },
      {
        type: 'line',
        xKey: 'period',
        yKey: 'rolling12Avg',
        yName: 'Rolling 12m Avg',
        stroke: isDark ? '#f59e0b' : '#d97706',
        strokeWidth: 2.5,
        lineDash: [8, 4],
        connectMissingData: true,
        marker: { size: 4, fill: isDark ? '#f59e0b' : '#d97706' },
        tooltip: {
          renderer: ({ datum }: { datum: Record<string, unknown> }) =>
            `<div class="ag-chart-tooltip-title">${datum.period}</div><div class="ag-chart-tooltip-content">Rolling 12m Avg: ${datum.rolling12Avg}%</div>`,
        },
      },
      {
        type: 'line',
        xKey: 'period',
        yKey: 'refLine80',
        yName: '80% Target',
        stroke: '#22c55e',
        strokeWidth: 1,
        lineDash: [6, 3],
        marker: { enabled: false },
        tooltip: { enabled: false },
      },
    ],
    height: 280,
    padding: { top: 10, right: 20, bottom: 0, left: 0 },
  }), [chartData, isDark])

  return <AgCharts options={options as AgChartOptions} />
}

/* ── AG Charts: Distribution Chart (IQR Band + Median + Mean) ──────── */

type DistRow = { period: string; mean: number; p25: number; p50: number; p75: number; min: number; max: number; venues: number }

function DistributionChart({ data, isDark }: { data: DistRow[]; isDark: boolean }) {
  const chartData = useMemo(() => data.map((d) => ({ ...d, refLine80: 80 })), [data])

  const options = useMemo(() => ({
    theme: isDark ? 'ag-default-dark' : 'ag-default',
    background: { fill: 'transparent' },
    data: chartData,
    series: [
      {
        type: 'range-area',
        xKey: 'period',
        yLowKey: 'min',
        yHighKey: 'max',
        yName: 'Min – Max',
        fill: isDark ? 'rgba(96,165,250,0.08)' : 'rgba(37,99,235,0.06)',
        strokeWidth: 0,
        marker: { enabled: false },
        tooltip: { enabled: false },
      },
      {
        type: 'range-area',
        xKey: 'period',
        yLowKey: 'p25',
        yHighKey: 'p75',
        yName: 'IQR (P25–P75)',
        fill: isDark ? 'rgba(96,165,250,0.25)' : 'rgba(37,99,235,0.18)',
        strokeWidth: 0,
        marker: { enabled: false },
        tooltip: {
          renderer: ({ datum }: { datum: Record<string, unknown> }) =>
            `<div class="ag-chart-tooltip-title">${datum.period}</div><div class="ag-chart-tooltip-content">P25: ${datum.p25}% &middot; P75: ${datum.p75}%<br/>${datum.venues} venues</div>`,
        },
      },
      {
        type: 'line',
        xKey: 'period',
        yKey: 'p50',
        yName: 'Median (P50)',
        stroke: isDark ? '#a78bfa' : '#7c3aed',
        strokeWidth: 2,
        lineDash: [6, 3],
        marker: { size: 4, fill: isDark ? '#a78bfa' : '#7c3aed' },
        tooltip: {
          renderer: ({ datum }: { datum: Record<string, unknown> }) =>
            `<div class="ag-chart-tooltip-title">${datum.period}</div><div class="ag-chart-tooltip-content">Median: ${datum.p50}%</div>`,
        },
      },
      {
        type: 'line',
        xKey: 'period',
        yKey: 'mean',
        yName: 'Mean',
        stroke: isDark ? '#60a5fa' : '#2563eb',
        strokeWidth: 2.5,
        marker: { size: 5, fill: isDark ? '#60a5fa' : '#2563eb' },
        tooltip: {
          renderer: ({ datum }: { datum: Record<string, unknown> }) =>
            `<div class="ag-chart-tooltip-title">${datum.period}</div><div class="ag-chart-tooltip-content">Mean: ${datum.mean}% &middot; ${datum.venues} venues<br/>P25: ${datum.p25}% &middot; P50: ${datum.p50}% &middot; P75: ${datum.p75}%<br/>Min: ${datum.min}% &middot; Max: ${datum.max}%</div>`,
        },
      },
      {
        type: 'line',
        xKey: 'period',
        yKey: 'refLine80',
        yName: '80% Target',
        stroke: '#22c55e',
        strokeWidth: 1,
        lineDash: [6, 3],
        marker: { enabled: false },
        tooltip: { enabled: false },
      },
    ],
    legend: {
      enabled: true,
      position: 'bottom',
      item: { label: { fontSize: 10, color: isDark ? '#a1a1aa' : '#52525b' } },
    },
    height: 320,
    padding: { top: 10, right: 20, bottom: 0, left: 0 },
  }), [chartData, isDark])

  return <AgCharts options={options as AgChartOptions} />
}

/* ── AG Charts: Box Plot Chart ──────────────────────────────────────── */

function BoxPlotChart({ data, isDark }: { data: DistRow[]; isDark: boolean }) {
  const chartData = useMemo(() => data.map((d) => ({ ...d, refLine80: 80 })), [data])

  const options = useMemo(() => ({
    theme: isDark ? 'ag-default-dark' : 'ag-default',
    background: { fill: 'transparent' },
    data: chartData,
    series: [
      {
        type: 'box-plot',
        xKey: 'period',
        minKey: 'min',
        q1Key: 'p25',
        medianKey: 'p50',
        q3Key: 'p75',
        maxKey: 'max',
        yName: 'Score Distribution',
        fill: isDark ? 'rgba(96,165,250,0.3)' : 'rgba(37,99,235,0.2)',
        stroke: isDark ? '#60a5fa' : '#2563eb',
        strokeWidth: 1.5,
        whisker: {
          stroke: isDark ? '#60a5fa' : '#2563eb',
          strokeWidth: 1,
        },
        cap: { lengthRatio: 0.5 },
        tooltip: {
          renderer: ({ datum }: { datum: Record<string, unknown> }) =>
            `<div class="ag-chart-tooltip-title">${datum.period}</div><div class="ag-chart-tooltip-content">Max: ${datum.max}%<br/>P75: ${datum.p75}%<br/>Median: ${datum.p50}%<br/>P25: ${datum.p25}%<br/>Min: ${datum.min}%<br/>Mean: ${datum.mean}% &middot; ${datum.venues} venues</div>`,
        },
      },
      {
        type: 'line',
        xKey: 'period',
        yKey: 'mean',
        yName: 'Mean',
        stroke: isDark ? '#f59e0b' : '#d97706',
        strokeWidth: 2,
        marker: { size: 5, fill: isDark ? '#f59e0b' : '#d97706' },
        tooltip: {
          renderer: ({ datum }: { datum: Record<string, unknown> }) =>
            `<div class="ag-chart-tooltip-title">${datum.period}</div><div class="ag-chart-tooltip-content">Mean: ${datum.mean}%</div>`,
        },
      },
      {
        type: 'line',
        xKey: 'period',
        yKey: 'refLine80',
        yName: '80% Target',
        stroke: '#22c55e',
        strokeWidth: 1,
        lineDash: [6, 3],
        marker: { enabled: false },
        tooltip: { enabled: false },
      },
    ],
    legend: {
      enabled: true,
      position: 'bottom',
      item: { label: { fontSize: 10, color: isDark ? '#a1a1aa' : '#52525b' } },
    },
    height: 320,
    padding: { top: 10, right: 20, bottom: 0, left: 0 },
  }), [chartData, isDark])

  return <AgCharts options={options as AgChartOptions} />
}

/* ── AG Charts: Per-Venue Multi-Line Chart ─────────────────────────── */

const VENUE_PALETTE = [
  '#60a5fa', '#f97316', '#a78bfa', '#f472b6', '#34d399',
  '#fbbf24', '#e879f9', '#2dd4bf', '#fb923c', '#818cf8',
  '#f87171', '#4ade80', '#c084fc', '#38bdf8', '#facc15',
  '#a3e635', '#fb7185', '#22d3ee', '#d946ef', '#fdba74',
  '#86efac', '#c4b5fd', '#67e8f9', '#fca5a1',
]

function PerVenueLineChart({
  rows,
  venueKeys,
  isDark,
  height = 400,
}: {
  rows: Record<string, unknown>[]
  venueKeys: { key: string; name: string }[]
  isDark: boolean
  height?: number
}) {
  const chartRows = useMemo(() => rows.map((r) => ({ ...r, refLine80: 80 })), [rows])

  const options = useMemo(() => {
    const venueSeries = venueKeys.map((v, i) => ({
      type: 'line' as const,
      xKey: 'period',
      yKey: v.key,
      yName: v.name,
      stroke: VENUE_PALETTE[i % VENUE_PALETTE.length],
      strokeWidth: 1.5,
      strokeOpacity: 0.7,
      connectMissingData: true,
      marker: { size: 4, fill: VENUE_PALETTE[i % VENUE_PALETTE.length] },
      tooltip: {
        renderer: ({ datum }: { datum: Record<string, unknown> }) =>
          `<div class="ag-chart-tooltip-title">${v.name}</div><div class="ag-chart-tooltip-content">${datum[v.key] != null ? `${datum[v.key]}%` : 'No data'}</div>`,
      },
    }))

    const avgSeries = {
      type: 'line' as const,
      xKey: 'period',
      yKey: 'networkAvg',
      yName: 'Network Average',
      stroke: isDark ? '#ffffff' : '#18181b',
      strokeWidth: 3,
      connectMissingData: true,
      marker: { size: 6, fill: isDark ? '#ffffff' : '#18181b' },
      tooltip: {
        renderer: ({ datum }: { datum: Record<string, unknown> }) =>
          `<div class="ag-chart-tooltip-title">Network Average</div><div class="ag-chart-tooltip-content">${datum.networkAvg != null ? `${datum.networkAvg}%` : 'No data'}</div>`,
      },
    }

    const refLineSeries = {
      type: 'line' as const,
      xKey: 'period',
      yKey: 'refLine80',
      yName: '80% Target',
      stroke: '#22c55e',
      strokeWidth: 1.5,
      lineDash: [6, 3],
      marker: { enabled: false },
      tooltip: { enabled: false },
    }

    return {
      theme: isDark ? 'ag-default-dark' : 'ag-default',
      background: { fill: 'transparent' },
      data: chartRows,
      series: [...venueSeries, avgSeries, refLineSeries],
      legend: {
        enabled: true,
        position: 'bottom',
        item: { label: { fontSize: 10, color: isDark ? '#a1a1aa' : '#52525b' } },
      },
      height,
      padding: { top: 10, right: 20, bottom: 0, left: 0 },
    }
  }, [chartRows, venueKeys, isDark, height])

  return <AgCharts options={options as AgChartOptions} />
}

/* ── AG Charts: Streak Distribution Bar Chart ──────────────────────── */

const STREAK_GRADIENT: Record<number, string> = {
  [-4]: '#b91c1c', [-3]: '#dc2626', [-2]: '#ef4444', [-1]: '#f87171',
  1: '#86efac', 2: '#4ade80', 3: '#22c55e', 4: '#16a34a',
}
const STREAK_GRADIENT_DARK: Record<number, string> = {
  [-4]: '#dc2626', [-3]: '#ef4444', [-2]: '#f87171', [-1]: '#fca5a5',
  1: '#86efac', 2: '#4ade80', 3: '#22c55e', 4: '#16a34a',
}

function StreakDistributionChart({ data, isDark, mean, median }: { data: { label: string; streak: number; count: number }[]; isDark: boolean; mean: number; median: number }) {
  const pal = isDark ? STREAK_GRADIENT_DARK : STREAK_GRADIENT

  const options = useMemo(() => {
    const nearest = (val: number) => {
      let best = data[0]
      for (const d of data) {
        if (Math.abs(d.streak - val) < Math.abs(best.streak - val)) best = d
      }
      return best?.label ?? '0'
    }
    const meanLabel = nearest(mean)
    const medianLabel = nearest(median)
    const crossLines: { type: 'line'; value: string; stroke: string; strokeWidth: number; strokeOpacity: number; lineDash?: number[]; label?: { text: string; position: string; fontSize: number; color: string } }[] = []

    if (meanLabel === medianLabel) {
      crossLines.push({
        type: 'line', value: meanLabel, stroke: '#3b82f6', strokeWidth: 2, strokeOpacity: 0.8,
        label: { text: `Mean / Median`, position: 'top', fontSize: 10, color: isDark ? '#93c5fd' : '#2563eb' },
      })
    } else {
      crossLines.push({
        type: 'line', value: meanLabel, stroke: '#3b82f6', strokeWidth: 2, strokeOpacity: 0.8,
        label: { text: 'Mean', position: 'top', fontSize: 10, color: isDark ? '#93c5fd' : '#2563eb' },
      })
      crossLines.push({
        type: 'line', value: medianLabel, stroke: '#f59e0b', strokeWidth: 2, strokeOpacity: 0.8, lineDash: [4, 3],
        label: { text: 'Median', position: 'top', fontSize: 10, color: isDark ? '#fcd34d' : '#d97706' },
      })
    }

    return {
      theme: isDark ? 'ag-default-dark' : 'ag-default',
      background: { fill: 'transparent' },
      data,
      axes: {
        x: { type: 'category' as const, position: 'bottom' as const, crossLines },
        y: { type: 'number' as const, position: 'left' as const },
      },
      series: [
        {
          type: 'bar',
          xKey: 'label',
          yKey: 'count',
          yName: 'Venues',
          cornerRadius: 4,
          itemStyler: ({ datum }: { datum: Record<string, unknown> }) => ({
            fill: pal[datum.streak as number] ?? '#a3a3a3',
            fillOpacity: 0.9,
          }),
          tooltip: {
            renderer: ({ datum }: { datum: Record<string, unknown> }) => {
              const s = datum.streak as number
              const desc = s <= -4 ? '4+ consecutive below 80' : s < 0 ? `${Math.abs(s)} consecutive below 80` : s >= 4 ? '4+ consecutive at 80+' : `${s} consecutive at 80+`
              return `<div class="ag-chart-tooltip-title">Streak ${datum.label}</div><div class="ag-chart-tooltip-content">${datum.count} venues<br/>${desc}</div>`
            },
          },
        },
      ],
      legend: { enabled: false },
      height: 230,
      padding: { top: 10, right: 20, bottom: 5, left: 0 },
    }
  }, [data, isDark, pal, mean, median])

  return <AgCharts options={options as AgChartOptions} />
}

/* ── AG Charts: Keurmerk Funnel ────────────────────────────────────── */

function KeurmerkFunnelChart({
  data,
  total,
  isDark,
}: {
  data: { stage: string; count: number }[]
  total: number
  isDark: boolean
}) {
  const fills = data.map((d) =>
    d.stage.includes('Keurmerk') ? '#3b82f6' : '#22c55e',
  )

  const options = useMemo(() => ({
    theme: isDark ? 'ag-default-dark' : 'ag-default',
    background: { fill: 'transparent' },
    data,
    series: [
      {
        type: 'funnel',
        stageKey: 'stage',
        valueKey: 'count',
        fills,
        tooltip: {
          renderer: ({ datum }: { datum: Record<string, unknown> }) => {
            const count = datum.count as number
            const pct = total > 0 ? Math.round((count / total) * 100) : 0
            return `<div class="ag-chart-tooltip-title">${datum.stage as string}</div><div class="ag-chart-tooltip-content">${count} venues (${pct}% of ${total})</div>`
          },
        },
      },
    ],
    height: 220,
    padding: { top: 0, right: 0, bottom: 0, left: 0 },
  }), [data, fills, total, isDark])

  return <AgCharts options={options as AgChartOptions} />
}

/* ── Leaderboard sub-component ──────────────────────────────────────── */

function Leaderboard({
  title,
  subtitle,
  icon: Icon,
  venues,
  resolveName,
  accent,
}: {
  title: string
  subtitle?: string
  icon: React.ElementType
  venues: BdwVenueTrendRow[]
  resolveName: (v: BdwVenueTrendRow) => string
  accent: 'green' | 'red'
}) {
  const accentCls = accent === 'green' ? 'text-green-600' : 'text-red-600'
  return (
    <div className="rounded-lg border bg-card">
      <div className="px-4 py-3 border-b">
        <div className="flex items-center gap-2">
          <Icon className={`h-4 w-4 ${accentCls}`} />
          <h2 className="text-base font-medium">{title}</h2>
        </div>
        {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
      </div>
      <div className="divide-y">
        {venues.length === 0 && (
          <p className="px-4 py-4 text-sm text-muted-foreground text-center">No venues in this category</p>
        )}
        <div className="px-4 py-1.5 flex items-center gap-3 text-[10px] font-medium text-muted-foreground uppercase tracking-wider">
          <span className="w-5" />
          <span className="flex-1">Venue</span>
          <span className="w-16 text-right">Prior 3m</span>
          <span className="w-16 text-right">Last 3m</span>
          <span className="w-14 text-right">Delta</span>
        </div>
        {venues.map((v, i) => (
          <div key={v.location_id} className="px-4 py-2 flex items-center gap-3">
            <span className="text-xs font-medium text-muted-foreground w-5 text-right">{i + 1}.</span>
            <span className="flex-1 text-sm truncate">{resolveName(v)}</span>
            <span className="text-xs tabular-nums text-muted-foreground w-16 text-right">
              {v.prior_avg_score != null ? `${v.prior_avg_score}%` : '-'}
            </span>
            <span className="text-xs tabular-nums w-16 text-right font-medium">
              {v.recent_avg_score != null ? `${v.recent_avg_score}%` : '-'}
            </span>
            <span className="w-14 text-right">
              <DeltaBadge delta={v.recent_delta_score} />
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
