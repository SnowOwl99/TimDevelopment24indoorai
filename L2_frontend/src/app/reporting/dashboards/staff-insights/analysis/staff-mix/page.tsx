'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AgCharts } from 'ag-charts-react'
import type { AgChartOptions } from 'ag-charts-community'
import { AgGridReact } from 'ag-grid-react'
import type { ColDef, ValueFormatterParams } from 'ag-grid-community'
import '@/lib/ag-charts-setup'
import '@/lib/ag-grid-setup'
import 'ag-grid-community/styles/ag-grid.css'
import 'ag-grid-community/styles/ag-theme-quartz.css'
import {
  ArrowLeft, Shield, DollarSign, Users, AlertTriangle, TrendingUp,
  ChevronDown, ChevronRight, Sliders as SlidersIcon,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import {
  apiClient,
  type StaffMixSummaryResponse,
  type StaffMixComplianceResponse,
  type StaffMixRetentionResponse,
  type StaffMixEmployeesResponse,
  type StaffMixGranularity,
  type AgeBand,
  type StaffMixPeriod,
  type CompliancePeriod,
  type AbsenceByAgeBand,
  type HiringMixEntry,
} from '@/lib/api/client'

const STALE = 5 * 60_000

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

const AGE_BAND_LABELS: Record<AgeBand, string> = {
  '14_15': '≤15', '16': '16', '17': '17', '18': '18', '19': '19', '20': '20', '21_plus': '21+',
}
const AGE_BANDS: AgeBand[] = ['14_15', '16', '17', '18', '19', '20', '21_plus']
const AGE_BAND_COLORS = ['#8b5cf6', '#6366f1', '#3b82f6', '#06b6d4', '#10b981', '#f59e0b', '#ef4444']
const AGE_BAND_MIDPOINTS: Record<AgeBand, number> = {
  '14_15': 14.5, '16': 16, '17': 17, '18': 18, '19': 19, '20': 20, '21_plus': 23,
}

function fmt(n: number, d = 0) { return n.toLocaleString('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d }) }
function fmtPct(n: number) { return `${n.toFixed(1)}%` }
function fmtEuro(n: number) { return `€${n.toLocaleString('nl-NL', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}` }

// ── Props ──────────────────────────────────────────────────────────

interface StaffMixPageProps {
  onBack: () => void
  startDate: string
  endDate: string
  onDateChange?: (start: string, end: string) => void
}

export function StaffMixPage({ onBack, startDate, endDate }: StaffMixPageProps) {
  const isDark = useIsDark()
  const [granularity, setGranularity] = useState<StaffMixGranularity>('monthly')
  const [metricMode, setMetricMode] = useState<'hours' | 'cost' | 'headcount'>('hours')
  const [costChartView, setCostChartView] = useState<'trend' | 'distribution' | 'boxplot' | 'venues'>('trend')
  const [showEmployees, setShowEmployees] = useState(false)

  // Simulator state
  const [simSliders, setSimSliders] = useState<Record<string, number>>({
    '14_15_16_17': 30, '18_19': 35, '20': 15, '21_plus': 20,
  })
  const [simConstraint16, setSimConstraint16] = useState(true)
  const [simConstraint21, setSimConstraint21] = useState(true)

  const { data: summaryData, isLoading: summaryLoading } = useQuery({
    queryKey: ['staff-mix-summary', startDate, endDate, granularity],
    queryFn: () => apiClient.staffMix.getSummary({ start_date: startDate, end_date: endDate, granularity }),
    staleTime: STALE,
  })

  const { data: complianceData, isLoading: complianceLoading } = useQuery({
    queryKey: ['staff-mix-compliance', startDate, endDate, granularity],
    queryFn: () => apiClient.staffMix.getCompliance({ start_date: startDate, end_date: endDate, granularity }),
    staleTime: STALE,
  })

  const { data: retentionData, isLoading: retentionLoading } = useQuery({
    queryKey: ['staff-mix-retention', startDate, endDate],
    queryFn: () => apiClient.staffMix.getRetention({ start_date: startDate, end_date: endDate }),
    staleTime: STALE,
  })

  const { data: employeesData, isLoading: employeesLoading } = useQuery({
    queryKey: ['staff-mix-employees', startDate, endDate],
    queryFn: async () => {
      const batchSize = 500
      let offset = 0
      let total = 0
      const allRows: StaffMixEmployeesResponse['data']['rows'] = []
      let firstResponse: StaffMixEmployeesResponse | null = null

      while (true) {
        const response = await apiClient.staffMix.getEmployees({
          start_date: startDate,
          end_date: endDate,
          limit: batchSize,
          offset,
        })
        if (!firstResponse) firstResponse = response
        const rows = response.data?.rows ?? []
        total = response.data?.total ?? rows.length
        allRows.push(...rows)
        offset += rows.length
        if (rows.length === 0 || allRows.length >= total) break
      }

      if (!firstResponse) {
        return { meta: { venue_ids: [], start_date: startDate, end_date: endDate }, data: { rows: [], total: 0, limit: batchSize, offset: 0 } }
      }
      return {
        ...firstResponse,
        data: {
          ...firstResponse.data,
          rows: allRows,
          total: total || allRows.length,
          limit: allRows.length,
          offset: 0,
        },
      }
    },
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    enabled: showEmployees,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    placeholderData: (previousData) => previousData,
  })

  const periods = summaryData?.data?.periods ?? []
  const officePeriods = summaryData?.data?.office_periods ?? []
  const activeSnapshot = summaryData?.data?.active_snapshot
  const compPeriods = complianceData?.data?.periods ?? []
  const simAgg = complianceData?.data?.simulator_aggregates ?? { total_shift_blocks: 0, total_till_shift_blocks: 0 }
  const riskFlags = complianceData?.data?.upcoming_risk_flags ?? []
  const hiringMix = retentionData?.data?.hiring_mix ?? []
  const absenceByAge = retentionData?.data?.absence_by_age_band ?? []

  // ── KPI calculations ──────────────────────────────────────────

  const kpis = useMemo(() => {
    if (!periods.length) return null
    let totalHoursActual = 0, totalHoursPlanned = 0, totalCostActual = 0, totalCostPlanned = 0
    let weightedAgeSum = 0
    const lastPeriod = periods[periods.length - 1]

    for (const p of periods) {
      totalHoursActual += p.totals.hours_actual
      totalHoursPlanned += p.totals.hours_planned
      totalCostActual += p.totals.cost_actual
      totalCostPlanned += p.totals.cost_planned
      for (const b of p.age_bands) {
        weightedAgeSum += AGE_BAND_MIDPOINTS[b.age_band as AgeBand] * b.hours_actual
      }
    }

    const avgHourlyCost = totalHoursActual > 0 ? totalCostActual / totalHoursActual : 0
    const deploymentAgeIndex = totalHoursActual > 0 ? weightedAgeSum / totalHoursActual : 0

    let totalCompliant = 0, totalChecks = 0, totalRisk = 0
    for (const c of compPeriods) {
      totalCompliant += c.compliant
      totalChecks += c.total_checks
      totalRisk += c.near_breach + c.breach
    }
    const compliancePct = totalChecks > 0 ? (totalCompliant / totalChecks) * 100 : 100

    const headcount = activeSnapshot?.active_headcount ?? (lastPeriod?.totals.headcount_eop ?? 0)
    const hc21Plus = activeSnapshot?.active_21_plus ?? (lastPeriod?.age_bands.find(b => b.age_band === '21_plus')?.headcount_eop ?? 0)
    const pct21Plus = headcount > 0 ? (hc21Plus / headcount) * 100 : 0

    return {
      avgHourlyCost, deploymentAgeIndex, compliancePct, totalRisk,
      headcount, fte: lastPeriod?.totals.fte ?? 0,
      pct21Plus, hc21Plus,
    }
  }, [periods, compPeriods, activeSnapshot])

  const isLoading = summaryLoading || complianceLoading

  // ── Chart theme (consistent with BdW trends page) ──────────

  const chartTheme = isDark ? 'ag-default-dark' : 'ag-default'

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack}><ArrowLeft className="h-4 w-4" /></Button>
          <div>
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <SlidersIcon className="h-5 w-5" /> Staff Mix Optimizer
            </h2>
            <p className="text-sm text-muted-foreground">Wage-tier deployment, compliance coverage, and cost analysis</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Select value={granularity} onValueChange={(v) => setGranularity(v as StaffMixGranularity)}>
            <SelectTrigger className="w-[130px] h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="monthly">Monthly</SelectItem>
              <SelectItem value="weekly">Weekly</SelectItem>
              <SelectItem value="quarterly">Quarterly</SelectItem>
            </SelectContent>
          </Select>
          <Select value={metricMode} onValueChange={(v) => setMetricMode(v as 'hours' | 'cost' | 'headcount')}>
            <SelectTrigger className="w-[130px] h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="hours">Hours</SelectItem>
              <SelectItem value="cost">Cost (€)</SelectItem>
              <SelectItem value="headcount">Headcount</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Row 1: KPI Tiles */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <KpiTile icon={DollarSign} label="Avg Hourly Cost" value={kpis ? `€${kpis.avgHourlyCost.toFixed(2)}` : '—'} sub="Weighted avg SalaryRate (weighted by hours deployed)" loading={isLoading} />
        <KpiTile icon={Users} label="Age Index" value={kpis ? kpis.deploymentAgeIndex.toFixed(1) : '—'} sub="Weighted by hours deployed" loading={isLoading} />
        <KpiTile icon={Users} label="21+ Coverage" value={kpis ? fmtPct(kpis.pct21Plus) : '—'} sub={kpis ? `${kpis.hc21Plus}/${kpis.headcount} active employees are 21+` : ''} color={kpis && kpis.pct21Plus >= 30 ? 'green' : kpis && kpis.pct21Plus >= 15 ? 'amber' : 'red'} loading={isLoading} />
        <KpiTile icon={Shield} label="Compliance" value={kpis ? fmtPct(kpis.compliancePct) : '—'} sub="Compliant = shift has both 16+ and 21+ coverage" color={kpis && kpis.compliancePct >= 95 ? 'green' : kpis && kpis.compliancePct >= 80 ? 'amber' : 'red'} loading={isLoading} />
        <KpiTile icon={AlertTriangle} label="Risk Shifts" value={kpis ? String(kpis.totalRisk) : '—'} sub={riskFlags.length > 0 ? `${riskFlags.length} upcoming • missing 16+ or 21+` : 'Missing 16+ or 21+ coverage'} color={kpis && kpis.totalRisk > 0 ? 'red' : 'green'} loading={isLoading} />
      </div>

      {/* Row 1: Compliance Timeline + Hourly Cost Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Compliance & Safety Coverage Timeline</CardTitle>
          </CardHeader>
          <CardContent className="h-[300px]">
            {complianceLoading ? <Skeleton className="h-full w-full" /> :
              <ComplianceTimelineChart periods={compPeriods} chartTheme={chartTheme} />
            }
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-sm font-medium">Venue Metric Distribution Trend</CardTitle>
                <p className="text-xs text-muted-foreground">
                  {costChartView === 'trend'
                    ? '21+ share (%) of selected metric — network + venue mean by period'
                    : costChartView === 'distribution'
                      ? 'IQR band of 21+ share (%) across venues'
                      : costChartView === 'boxplot'
                        ? 'Full venue distribution of 21+ share (%) per period'
                        : 'Individual venue 21+ share (%) lines + network average'}
                </p>
              </div>
              <div className="flex gap-1">
                {([
                  ['trend', 'Trend'],
                  ['distribution', 'IQR Band'],
                  ['boxplot', 'Box Plot'],
                  ['venues', 'All Venues'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCostChartView(key)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      costChartView === key
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground hover:bg-muted/80'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent className="h-[300px]">
            {summaryLoading ? <Skeleton className="h-full w-full" /> :
              <VenueMetricViewChart
                periods={periods}
                officePeriods={officePeriods}
                chartTheme={chartTheme}
                metricMode={metricMode}
                view={costChartView}
              />
            }
          </CardContent>
        </Card>
      </div>

      {/* Row 2: Wage-Tier Mix + Deployment Share + Cost Exposure */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Wage-Tier Deployment Mix</CardTitle>
          </CardHeader>
          <CardContent className="h-[300px]">
            {summaryLoading ? <Skeleton className="h-full w-full" /> :
              <WageTierMixChart periods={periods} mode={metricMode} chartTheme={chartTheme} />
            }
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Deployment Share Index</CardTitle>
            <p className="text-xs text-muted-foreground">(%Hours - %Headcount), centered at 0</p>
          </CardHeader>
          <CardContent className="h-[300px]">
            {summaryLoading ? <Skeleton className="h-full w-full" /> :
              <DeploymentShareChart periods={periods} chartTheme={chartTheme} />
            }
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Cost Exposure by Wage Tier</CardTitle>
          </CardHeader>
          <CardContent className="h-[300px]">
            {summaryLoading ? <Skeleton className="h-full w-full" /> :
              <CostExposureChart periods={periods} chartTheme={chartTheme} />
            }
          </CardContent>
        </Card>
      </div>

      {/* Venue Outlier Detection */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            <CardTitle className="text-sm font-medium">Venue Outlier Detection</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          {summaryLoading ? <Skeleton className="h-[200px] w-full" /> :
            <VenueOutliersTable officePeriods={officePeriods as OfficePeriodEntry[]} chartTheme={chartTheme} />
          }
        </CardContent>
      </Card>

      {/* Row 3: Absence + Hiring/Retention + Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Absence per FTE by Age Band</CardTitle>
            <p className="text-xs text-muted-foreground">FTE = ContractHours / 40h &middot; Employees with contract hours only</p>
          </CardHeader>
          <CardContent className="h-[420px]">
            {retentionLoading ? <Skeleton className="h-full w-full" /> :
              <AbsenceNightingaleChart data={absenceByAge} chartTheme={chartTheme} />
            }
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">New Starters by Age Band</CardTitle>
            <p className="text-xs text-muted-foreground">Based on employee StartDate</p>
          </CardHeader>
          <CardContent className="h-[420px]">
            {retentionLoading ? <Skeleton className="h-full w-full" /> :
              <NewStartersNightingaleChart hiringMix={hiringMix} chartTheme={chartTheme} />
            }
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <CardTitle className="text-sm font-medium">What-If Mix Simulator</CardTitle>
              <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-500">
                WIP
              </span>
            </div>
            <p className="text-xs text-muted-foreground">Work in progress - preview only, not operational yet</p>
          </CardHeader>
          <CardContent>
            <SimulatorPanel
              simSliders={simSliders}
              setSimSliders={setSimSliders}
              constraint16={simConstraint16}
              setConstraint16={setSimConstraint16}
              constraint21={simConstraint21}
              setConstraint21={setSimConstraint21}
              periods={periods}
              simAgg={simAgg}
            />
          </CardContent>
        </Card>
      </div>

      {/* Employee Detail Grid (expandable) */}
      <Card>
        <CardHeader className="pb-2 cursor-pointer" onClick={() => setShowEmployees(!showEmployees)}>
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-medium">Employee Detail Grid</CardTitle>
            {showEmployees ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </div>
        </CardHeader>
        {showEmployees && (
          <CardContent>
            <EmployeeGrid
              data={employeesData}
              loading={employeesLoading}
            />
          </CardContent>
        )}
      </Card>
    </div>
  )
}

// ── KPI Tile ──────────────────────────────────────────────────

function KpiTile({ icon: Icon, label, value, sub, color, loading }: {
  icon: React.ElementType; label: string; value: string; sub?: string;
  color?: 'green' | 'amber' | 'red'; loading?: boolean;
}) {
  if (loading) return <Card><CardContent className="p-3"><Skeleton className="h-12 w-full" /></CardContent></Card>
  const colorCls = color === 'green' ? 'text-emerald-600 dark:text-emerald-400'
    : color === 'red' ? 'text-red-600 dark:text-red-400'
    : color === 'amber' ? 'text-amber-600 dark:text-amber-400' : ''
  return (
    <Card>
      <CardContent className="p-3">
        <div className="flex items-center gap-2 mb-1">
          <Icon className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-xs text-muted-foreground">{label}</span>
        </div>
        <p className={cn('text-lg font-bold', colorCls)}>{value}</p>
        {sub && <p className="text-[10px] text-muted-foreground mt-0.5">{sub}</p>}
      </CardContent>
    </Card>
  )
}

// ── Compliance Timeline (Stacked Column) ──────────────────────

function ComplianceTimelineChart({ periods, chartTheme }: {
  periods: CompliancePeriod[]; chartTheme: string;
}) {
  const options = useMemo(() => ({
    theme: chartTheme,
    background: { fill: 'transparent' },
    height: 280,
    padding: { top: 10, right: 20, bottom: 0, left: 0 },
    data: periods.map(p => ({
      period: p.period,
      Compliant: p.compliant,
      'Near Breach': p.near_breach,
      Breach: p.breach,
    })),
    series: [
      { type: 'bar', xKey: 'period', yKey: 'Compliant', yName: 'Compliant', stacked: true, fill: '#10b981' },
      { type: 'bar', xKey: 'period', yKey: 'Near Breach', yName: 'Near Breach', stacked: true, fill: '#f59e0b' },
      { type: 'bar', xKey: 'period', yKey: 'Breach', yName: 'Breach', stacked: true, fill: '#ef4444' },
    ],
    legend: { position: 'bottom' as const },
  }), [periods, chartTheme])

  if (!periods.length) return <div className="flex items-center justify-center h-full text-muted-foreground text-sm">No compliance data</div>
  return <AgCharts options={options as AgChartOptions} />
}

// ── Venue Metric View (Trend / IQR / Box / Venues) ─────────────

type VenueDistRow = { period: string; mean: number; p25: number; p50: number; p75: number; min: number; max: number; venues: number }

function VenueMetricViewChart({
  periods,
  officePeriods,
  chartTheme,
  metricMode,
  view,
}: {
  periods: StaffMixPeriod[];
  officePeriods: Array<{
    period: string;
    office_id: string;
    office_name: string;
    age_bands: Array<{ age_band: AgeBand; hours_actual: number; cost_actual: number; headcount_eop: number }>;
    totals: { hours_actual: number; cost_actual: number; headcount_eop: number };
  }>;
  chartTheme: string;
  metricMode: 'hours' | 'cost' | 'headcount';
  view: 'trend' | 'distribution' | 'boxplot' | 'venues';
}) {
  const metricLabel = metricMode === 'hours' ? 'Hours' : metricMode === 'cost' ? 'Cost' : 'Headcount'
  const metricValueFromBand = (b: { hours_actual: number; cost_actual: number; headcount_eop: number }) =>
    metricMode === 'hours' ? b.hours_actual : metricMode === 'cost' ? b.cost_actual : b.headcount_eop
  const metricValueFromTotals = (t: { hours_actual: number; cost_actual: number; headcount_eop: number }) =>
    metricMode === 'hours' ? t.hours_actual : metricMode === 'cost' ? t.cost_actual : t.headcount_eop
  const sharePct = (num: number, den: number) => (den > 0 ? +(((num / den) * 100).toFixed(2)) : null)
  const round2 = (n: number) => +n.toFixed(2)
  const fmtShare = (value: unknown) => {
    const n = Number(value)
    return Number.isFinite(n) ? `${n.toFixed(2)}%` : 'No data'
  }

  const networkTrend = useMemo(() => periods.map((p) => {
    const band21 = p.age_bands.find((b) => b.age_band === '21_plus')
    const num = band21 ? metricValueFromBand(band21) : 0
    const den = metricValueFromTotals(p.totals)
    return { period: p.period, network: sharePct(num, den) }
  }), [periods, metricMode])

  const distData = useMemo<VenueDistRow[]>(() => {
    const byPeriod = new Map<string, number[]>()
    for (const o of officePeriods) {
      const band21 = o.age_bands.find((b) => b.age_band === '21_plus')
      const num = band21 ? metricValueFromBand(band21) : 0
      const den = metricValueFromTotals(o.totals)
      const v = sharePct(num, den)
      if (v == null) continue
      if (!byPeriod.has(o.period)) byPeriod.set(o.period, [])
      byPeriod.get(o.period)!.push(v)
    }
    const percentile = (sorted: number[], p: number) => {
      if (!sorted.length) return 0
      const idx = (p / 100) * (sorted.length - 1)
      const lo = Math.floor(idx)
      const hi = Math.ceil(idx)
      if (lo === hi) return sorted[lo]
      return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo)
    }
    return [...byPeriod.entries()].map(([period, vals]) => {
      const sorted = [...vals].sort((a, b) => a - b)
      const n = sorted.length
      const mean = n > 0 ? vals.reduce((s, v) => s + v, 0) / n : 0
      return {
        period,
        mean: round2(mean),
        p25: round2(percentile(sorted, 25)),
        p50: round2(percentile(sorted, 50)),
        p75: round2(percentile(sorted, 75)),
        min: round2(sorted[0] ?? 0),
        max: round2(sorted[n - 1] ?? 0),
        venues: n,
      }
    }).sort((a, b) => a.period.localeCompare(b.period))
  }, [officePeriods, metricMode])

  const venueLines = useMemo(() => {
    const periods = [...new Set(officePeriods.map((o) => o.period))].sort()
    const venueMap = new Map<string, string>()
    for (const o of officePeriods) {
      const key = `v${o.office_id}`
      venueMap.set(key, o.office_name || o.office_id)
    }
    const lookup = new Map<string, number>()
    for (const o of officePeriods) {
      const band21 = o.age_bands.find((b) => b.age_band === '21_plus')
      const num = band21 ? metricValueFromBand(band21) : 0
      const den = metricValueFromTotals(o.totals)
      const v = sharePct(num, den)
      if (v != null) lookup.set(`${o.period}|${o.office_id}`, v)
    }
    const rows = periods.map((period) => {
      const row: Record<string, unknown> = { period }
      let sum = 0, cnt = 0
      for (const key of venueMap.keys()) {
        const officeId = key.slice(1)
        const val = lookup.get(`${period}|${officeId}`) ?? null
        row[key] = val
        if (val != null) { sum += val; cnt += 1 }
      }
      row.networkAvg = cnt > 0 ? (sum / cnt) : null
      return row
    })
    const keys = [...venueMap.entries()].map(([key, name]) => ({ key, name }))
    return { rows, keys }
  }, [officePeriods, metricMode])

  const options = useMemo(() => {
    if (view === 'venues') {
      const palette = ['#60a5fa', '#f97316', '#a78bfa', '#f472b6', '#34d399', '#fbbf24', '#e879f9', '#2dd4bf', '#fb923c', '#818cf8']
      return {
        theme: chartTheme,
        background: { fill: 'transparent' },
        height: 280,
        padding: { top: 10, right: 20, bottom: 0, left: 0 },
        data: venueLines.rows,
        series: [
          ...venueLines.keys.map((v, i) => ({
            type: 'line' as const,
            xKey: 'period',
            yKey: v.key,
            yName: v.name,
            stroke: palette[i % palette.length],
            strokeWidth: 1.2,
            strokeOpacity: 0.7,
            marker: { size: 3, fill: palette[i % palette.length] },
            connectMissingData: true,
            tooltip: {
              renderer: ({ datum }: { datum: Record<string, unknown> }) =>
                `<div class="ag-chart-tooltip-title">${String(datum.period)}</div><div class="ag-chart-tooltip-content">${v.name}: ${fmtShare(datum[v.key])}</div>`,
            },
          })),
          {
            type: 'line' as const,
            xKey: 'period',
            yKey: 'networkAvg',
            yName: 'Venue Mean 21+ Share (%)',
            stroke: '#ffffff',
            strokeWidth: 2.5,
            marker: { size: 5, fill: '#ffffff' },
            connectMissingData: true,
            tooltip: {
              renderer: ({ datum }: { datum: Record<string, unknown> }) =>
                `<div class="ag-chart-tooltip-title">${String(datum.period)}</div><div class="ag-chart-tooltip-content">Venue Mean 21+ Share: ${fmtShare(datum.networkAvg)}</div>`,
            },
          },
        ],
        legend: { position: 'bottom' as const },
      }
    }

    if (view === 'boxplot') {
      return {
        theme: chartTheme,
        background: { fill: 'transparent' },
        height: 280,
        padding: { top: 10, right: 20, bottom: 0, left: 0 },
        data: distData,
        series: [
          {
            type: 'box-plot',
            xKey: 'period',
            minKey: 'min',
            q1Key: 'p25',
            medianKey: 'p50',
            q3Key: 'p75',
            maxKey: 'max',
            yName: `21+ Share of ${metricLabel} (%)`,
            fill: 'rgba(96,165,250,0.28)',
            stroke: '#60a5fa',
            tooltip: {
              renderer: ({ datum }: { datum: Record<string, unknown> }) =>
                `<div class="ag-chart-tooltip-title">${String(datum.period)}</div><div class="ag-chart-tooltip-content">Min: ${fmtShare(datum.min)}<br/>P25: ${fmtShare(datum.p25)}<br/>Median: ${fmtShare(datum.p50)}<br/>P75: ${fmtShare(datum.p75)}<br/>Max: ${fmtShare(datum.max)}</div>`,
            },
          },
          {
            type: 'line',
            xKey: 'period',
            yKey: 'mean',
            yName: 'Mean 21+ Share (%)',
            stroke: '#f59e0b',
            strokeWidth: 2,
            marker: { size: 4, fill: '#f59e0b' },
            tooltip: {
              renderer: ({ datum }: { datum: Record<string, unknown> }) =>
                `<div class="ag-chart-tooltip-title">${String(datum.period)}</div><div class="ag-chart-tooltip-content">Mean 21+ Share: ${fmtShare(datum.mean)}</div>`,
            },
          },
        ],
        legend: { position: 'bottom' as const },
      }
    }

    if (view === 'distribution') {
      return {
        theme: chartTheme,
        background: { fill: 'transparent' },
        height: 280,
        padding: { top: 10, right: 20, bottom: 0, left: 0 },
        data: distData,
        series: [
          {
            type: 'range-area',
            xKey: 'period',
            yLowKey: 'min',
            yHighKey: 'max',
            yName: 'Min-Max 21+ Share (%)',
            fill: 'rgba(96,165,250,0.08)',
            strokeWidth: 0,
            marker: { enabled: false },
            tooltip: {
              renderer: ({ datum }: { datum: Record<string, unknown> }) =>
                `<div class="ag-chart-tooltip-title">${String(datum.period)}</div><div class="ag-chart-tooltip-content">Min-Max: ${fmtShare(datum.min)} to ${fmtShare(datum.max)}</div>`,
            },
          },
          {
            type: 'range-area',
            xKey: 'period',
            yLowKey: 'p25',
            yHighKey: 'p75',
            yName: 'IQR (P25-P75)',
            fill: 'rgba(96,165,250,0.22)',
            strokeWidth: 0,
            marker: { enabled: false },
            tooltip: {
              renderer: ({ datum }: { datum: Record<string, unknown> }) =>
                `<div class="ag-chart-tooltip-title">${String(datum.period)}</div><div class="ag-chart-tooltip-content">IQR: ${fmtShare(datum.p25)} to ${fmtShare(datum.p75)}</div>`,
            },
          },
          {
            type: 'line',
            xKey: 'period',
            yKey: 'p50',
            yName: 'Median 21+ Share (%)',
            stroke: '#a78bfa',
            strokeWidth: 2,
            lineDash: [6, 3],
            marker: { size: 4, fill: '#a78bfa' },
            tooltip: {
              renderer: ({ datum }: { datum: Record<string, unknown> }) =>
                `<div class="ag-chart-tooltip-title">${String(datum.period)}</div><div class="ag-chart-tooltip-content">Median 21+ Share: ${fmtShare(datum.p50)}</div>`,
            },
          },
          {
            type: 'line',
            xKey: 'period',
            yKey: 'mean',
            yName: 'Mean 21+ Share (%)',
            stroke: '#60a5fa',
            strokeWidth: 2.5,
            marker: { size: 5, fill: '#60a5fa' },
            tooltip: {
              renderer: ({ datum }: { datum: Record<string, unknown> }) =>
                `<div class="ag-chart-tooltip-title">${String(datum.period)}</div><div class="ag-chart-tooltip-content">Mean 21+ Share: ${fmtShare(datum.mean)}</div>`,
            },
          },
        ],
        legend: { position: 'bottom' as const },
      }
    }

    // trend
    const meanByPeriod = new Map(distData.map((d) => [d.period, d.mean]))
    return {
      theme: chartTheme,
      background: { fill: 'transparent' },
      height: 280,
      padding: { top: 10, right: 20, bottom: 0, left: 0 },
      data: networkTrend.map((r) => ({ ...r, venueMean: meanByPeriod.get(r.period) ?? null })),
      series: [
        {
          type: 'line',
          xKey: 'period',
          yKey: 'network',
          yName: `Network 21+ Share of ${metricLabel} (%)`,
          stroke: '#60a5fa',
          strokeWidth: 2.5,
          marker: { size: 5, fill: '#60a5fa' },
          connectMissingData: true,
          tooltip: {
            renderer: ({ datum }: { datum: Record<string, unknown> }) =>
              `<div class="ag-chart-tooltip-title">${String(datum.period)}</div><div class="ag-chart-tooltip-content">Network 21+ Share: ${fmtShare(datum.network)}</div>`,
          },
        },
        {
          type: 'line',
          xKey: 'period',
          yKey: 'venueMean',
          yName: 'Venue Mean 21+ Share (%)',
          stroke: '#f59e0b',
          strokeWidth: 2,
          lineDash: [6, 3],
          marker: { size: 4, fill: '#f59e0b' },
          connectMissingData: true,
          tooltip: {
            renderer: ({ datum }: { datum: Record<string, unknown> }) =>
              `<div class="ag-chart-tooltip-title">${String(datum.period)}</div><div class="ag-chart-tooltip-content">Venue Mean 21+ Share: ${fmtShare(datum.venueMean)}</div>`,
          },
        },
      ],
      legend: { position: 'bottom' as const },
    }
  }, [view, chartTheme, distData, networkTrend, metricLabel, venueLines])

  if (!periods.length) return <div className="flex items-center justify-center h-full text-muted-foreground text-sm">No data</div>
  return <AgCharts options={options as AgChartOptions} />
}

// ── Wage-Tier Mix (100% Stacked Column) ───────────────────────

function WageTierMixChart({ periods, mode, chartTheme }: {
  periods: StaffMixPeriod[]; mode: 'hours' | 'cost' | 'headcount'; chartTheme: string;
}) {
  const options = useMemo(() => {
    const data = periods.map(p => {
      const row: Record<string, unknown> = { period: p.period }
      for (const b of p.age_bands) {
        const v = mode === 'hours' ? b.hours_actual : mode === 'cost' ? b.cost_actual : b.headcount_eop
        row[AGE_BAND_LABELS[b.age_band as AgeBand] ?? b.age_band] = v
      }
      return row
    })
    return {
      theme: chartTheme,
      background: { fill: 'transparent' },
      height: 280,
      padding: { top: 10, right: 20, bottom: 0, left: 0 },
      data,
      series: AGE_BANDS.map((ab, i) => ({
        type: 'bar' as const,
        xKey: 'period',
        yKey: AGE_BAND_LABELS[ab],
        yName: AGE_BAND_LABELS[ab],
        stacked: true,
        normalizedTo: 100,
        fill: AGE_BAND_COLORS[i],
      })),
      legend: { position: 'bottom' as const },
    }
  }, [periods, mode, chartTheme])

  if (!periods.length) return <div className="flex items-center justify-center h-full text-muted-foreground text-sm">No data</div>
  return <AgCharts options={options as AgChartOptions} />
}

// ── Deployment Share Index (Diverging Bar) ────────────────────

function DeploymentShareChart({ periods, chartTheme }: {
  periods: StaffMixPeriod[]; chartTheme: string;
}) {
  const data = useMemo(() => {
    let totalHours = 0, totalHeadcount = 0
    const bandHours: Record<string, number> = {}
    const bandHC: Record<string, number> = {}

    for (const p of periods) {
      for (const b of p.age_bands) {
        totalHours += b.hours_actual
        totalHeadcount += b.headcount_eop
        bandHours[b.age_band] = (bandHours[b.age_band] ?? 0) + b.hours_actual
        bandHC[b.age_band] = (bandHC[b.age_band] ?? 0) + b.headcount_eop
      }
    }

    return AGE_BANDS.map(ab => {
      const hoursPct = totalHours > 0 ? +((bandHours[ab] ?? 0) / totalHours * 100).toFixed(1) : 0
      const hcPct = totalHeadcount > 0 ? +((bandHC[ab] ?? 0) / totalHeadcount * 100).toFixed(1) : 0
      return {
        age_band: AGE_BAND_LABELS[ab],
        share: +(hoursPct - hcPct).toFixed(1),
        hours_pct: hoursPct,
        hc_pct: hcPct,
      }
    })
  }, [periods])

  const options = useMemo(() => ({
    theme: chartTheme,
    background: { fill: 'transparent' },
    height: 280,
    padding: { top: 10, right: 20, bottom: 0, left: 0 },
    data,
    series: [{
      type: 'bar',
      direction: 'horizontal',
      xKey: 'age_band',
      yKey: 'share',
      yName: 'Over/Under Utilization (%)',
      formatter: ({ datum }: { datum: Record<string, unknown> }) => ({
        fill: (datum.share as number) >= 0 ? '#10b981' : '#ef4444',
      }),
      tooltip: {
        renderer: ({ datum }: { datum: Record<string, unknown> }) => {
          const share = Number(datum.share)
          const sign = share >= 0 ? '+' : ''
          return `<div class="ag-chart-tooltip-title">${String(datum.age_band)}</div>` +
            `<div class="ag-chart-tooltip-content">` +
            `% of hours worked: <b>${datum.hours_pct}%</b><br/>` +
            `% of headcount: <b>${datum.hc_pct}%</b><br/>` +
            `<hr style="margin:4px 0;border-color:rgba(128,128,128,0.3)"/>` +
            `Index: ${datum.hours_pct}% − ${datum.hc_pct}% = <b>${sign}${share.toFixed(1)}pp</b>` +
            `</div>`
        },
      },
    }],
    legend: { enabled: false },
  }), [data, chartTheme])

  if (!periods.length) return <div className="flex items-center justify-center h-full text-muted-foreground text-sm">No data</div>
  return <AgCharts options={options as AgChartOptions} />
}

// ── Cost Exposure (Donut) ─────────────────────────────────────

function CostExposureChart({ periods, chartTheme }: {
  periods: StaffMixPeriod[]; chartTheme: string;
}) {
  const data = useMemo(() => {
    const bandCost: Record<string, number> = {}
    for (const p of periods) {
      for (const b of p.age_bands) {
        bandCost[b.age_band] = (bandCost[b.age_band] ?? 0) + b.cost_actual
      }
    }
    const totalCost = Object.values(bandCost).reduce((s, v) => s + v, 0)
    return AGE_BANDS
      .map((ab, i) => ({
        age_band: AGE_BAND_LABELS[ab],
        cost: Math.round(bandCost[ab] ?? 0),
        pct: totalCost > 0 ? +((bandCost[ab] ?? 0) / totalCost * 100).toFixed(1) : 0,
        color: AGE_BAND_COLORS[i],
      }))
      .filter(d => d.cost > 0)
  }, [periods])

  const fmtEur = (v: unknown) => {
    const n = Number(v)
    return n >= 1000 ? `€${(n / 1000).toFixed(1)}k` : `€${n}`
  }

  const options = useMemo(() => ({
    theme: chartTheme,
    background: { fill: 'transparent' },
    height: 280,
    padding: { top: 0, right: 0, bottom: 0, left: 0 },
    data,
    series: [{
      type: 'donut',
      angleKey: 'cost',
      calloutLabelKey: 'age_band',
      sectorLabelKey: 'cost',
      sectorLabel: {
        formatter: ({ datum }: { datum: Record<string, unknown> }) => fmtEur(datum.cost),
      },
      fills: data.map(d => d.color),
      innerRadiusRatio: 0.55,
      tooltip: {
        renderer: ({ datum }: { datum: Record<string, unknown> }) =>
          `<div class="ag-chart-tooltip-title">${String(datum.age_band)}</div>` +
          `<div class="ag-chart-tooltip-content">${fmtEur(datum.cost)} (${datum.pct}% of total)</div>`,
      },
    }],
    legend: { position: 'bottom' as const },
  }), [data, chartTheme])

  if (!data.length) return <div className="flex items-center justify-center h-full text-muted-foreground text-sm">No data</div>
  return <AgCharts options={options as AgChartOptions} />
}

// ── Absence per FTE — Nightingale ─────────────────────────────
// Angle axis = metric category (Sick / Leave), series per age band in legend

function AbsenceNightingaleChart({ data, chartTheme }: {
  data: AbsenceByAgeBand[]; chartTheme: string;
}) {
  const chartData = useMemo(() => {
    const sick: Record<string, unknown> = { category: 'Sick days / FTE' }
    const leave: Record<string, unknown> = { category: 'Leave days / FTE' }
    for (const ab of AGE_BANDS) {
      const row = data.find(d => d.age_band === ab)
      const fte = row?.fte || 1
      const label = AGE_BAND_LABELS[ab]
      sick[label] = row ? +(row.sick_days / fte).toFixed(2) : 0
      leave[label] = row ? +(row.leave_days / fte).toFixed(2) : 0
    }
    return [sick, leave]
  }, [data])

  const options = useMemo(() => ({
    theme: chartTheme,
    background: { fill: 'transparent' },
    height: 400,
    data: chartData,
    tooltip: { interaction: { mode: 'exactWithGrouping' as const } },
    axes: {
      angle: { type: 'angle-category', label: { orientation: 'parallel' } },
      radius: { type: 'radius-number' },
    },
    series: AGE_BANDS.map((ab, i) => ({
      type: 'nightingale' as const,
      angleKey: 'category',
      radiusKey: AGE_BAND_LABELS[ab],
      radiusName: AGE_BAND_LABELS[ab],
      fill: AGE_BAND_COLORS[i],
      fillOpacity: 0.8,
    })),
    legend: { position: 'bottom' as const },
  }), [chartData, chartTheme])

  if (!data.length) return <div className="flex items-center justify-center h-full text-muted-foreground text-sm">No absence data</div>
  return <AgCharts options={options as AgChartOptions} />
}

// ── New Starters — Nightingale ────────────────────────────────
// Angle axis = time period (months), series per age band in legend

function NewStartersNightingaleChart({ hiringMix, chartTheme }: {
  hiringMix: HiringMixEntry[]; chartTheme: string;
}) {
  const chartData = useMemo(() => {
    const periodMap: Record<string, Record<string, unknown>> = {}
    for (const h of hiringMix) {
      const mmyy = h.period.length >= 7
        ? `${h.period.slice(5, 7)}/${h.period.slice(2, 4)}`
        : h.period
      if (!periodMap[h.period]) {
        periodMap[h.period] = { period: mmyy, _sort: h.period }
        for (const ab of AGE_BANDS) periodMap[h.period][AGE_BAND_LABELS[ab]] = 0
      }
      periodMap[h.period][AGE_BAND_LABELS[h.age_band] ?? h.age_band] = h.hired
    }
    return Object.values(periodMap).sort((a, b) => String(a._sort).localeCompare(String(b._sort)))
  }, [hiringMix])

  const options = useMemo(() => ({
    theme: chartTheme,
    background: { fill: 'transparent' },
    height: 400,
    data: chartData,
    tooltip: { interaction: { mode: 'exactWithGrouping' as const } },
    axes: {
      angle: { type: 'angle-category', label: { orientation: 'parallel' } },
      radius: { type: 'radius-number' },
    },
    series: AGE_BANDS.map((ab, i) => ({
      type: 'nightingale' as const,
      angleKey: 'period',
      radiusKey: AGE_BAND_LABELS[ab],
      radiusName: AGE_BAND_LABELS[ab],
      fill: AGE_BAND_COLORS[i],
      fillOpacity: 0.8,
    })),
    legend: { position: 'bottom' as const },
  }), [chartData, chartTheme])

  if (!hiringMix.length) return <div className="flex items-center justify-center h-full text-muted-foreground text-sm">No new starters in period</div>
  return <AgCharts options={options as AgChartOptions} />
}

// ── What-If Simulator ─────────────────────────────────────────

function SimulatorPanel({ simSliders, setSimSliders, constraint16, setConstraint16, constraint21, setConstraint21, periods, simAgg }: {
  simSliders: Record<string, number>; setSimSliders: (v: Record<string, number>) => void;
  constraint16: boolean; setConstraint16: (v: boolean) => void;
  constraint21: boolean; setConstraint21: (v: boolean) => void;
  periods: StaffMixPeriod[];
  simAgg: { total_shift_blocks: number; total_till_shift_blocks: number };
}) {
  // Compute actual cost totals by grouped band
  const actual = useMemo(() => {
    const bands: Record<string, { hours: number; cost: number; rate: number }> = {
      '14_15_16_17': { hours: 0, cost: 0, rate: 0 },
      '18_19': { hours: 0, cost: 0, rate: 0 },
      '20': { hours: 0, cost: 0, rate: 0 },
      '21_plus': { hours: 0, cost: 0, rate: 0 },
    }
    let totalHours = 0

    for (const p of periods) {
      for (const b of p.age_bands) {
        const k = ['14_15', '16', '17'].includes(b.age_band) ? '14_15_16_17' : ['18', '19'].includes(b.age_band) ? '18_19' : b.age_band === '20' ? '20' : '21_plus'
        bands[k].hours += b.hours_actual
        bands[k].cost += b.cost_actual
        totalHours += b.hours_actual
      }
    }
    for (const k of Object.keys(bands)) {
      bands[k].rate = bands[k].hours > 0 ? bands[k].cost / bands[k].hours : 0
    }
    return { bands, totalHours }
  }, [periods])

  const simResults = useMemo(() => {
    const totalPct = Object.values(simSliders).reduce((s, v) => s + v, 0)
    if (totalPct === 0 || actual.totalHours === 0) return null

    let projectedCost = 0
    for (const [k, pct] of Object.entries(simSliders)) {
      const bandHours = (pct / 100) * actual.totalHours
      projectedCost += bandHours * actual.bands[k].rate
    }

    const actualTotalCost = Object.values(actual.bands).reduce((s, b) => s + b.cost, 0)
    const costDelta = projectedCost - actualTotalCost

    const pctUnder21 = simSliders['14_15_16_17'] + simSliders['18_19'] + simSliders['20']
    const pctOver21 = simSliders['21_plus']
    let violationCount = 0
    if (constraint21 && pctOver21 < 5) violationCount += simAgg.total_shift_blocks
    if (constraint16 && pctUnder21 + pctOver21 < 10) violationCount += simAgg.total_shift_blocks

    return {
      projectedCost,
      costDelta,
      projectedHourlyCost: actual.totalHours > 0 ? projectedCost / actual.totalHours : 0,
      violationCount,
      totalPctOk: Math.abs(totalPct - 100) < 0.5,
    }
  }, [simSliders, actual, constraint16, constraint21, simAgg])

  const sliderGroups = [
    { key: '14_15_16_17', label: '14-17' },
    { key: '18_19', label: '18-19' },
    { key: '20', label: '20' },
    { key: '21_plus', label: '21+' },
  ]

  const totalPct = Object.values(simSliders).reduce((s, v) => s + v, 0)

  return (
    <div className="space-y-3">
      {sliderGroups.map(g => (
        <div key={g.key} className="flex items-center gap-3">
          <span className="text-xs w-12 text-muted-foreground">{g.label}</span>
          <input
            type="range" min={0} max={100} step={1}
            value={simSliders[g.key]}
            onChange={e => setSimSliders({ ...simSliders, [g.key]: Number(e.target.value) })}
            className="flex-1 h-1.5 accent-blue-500"
          />
          <span className="text-xs font-mono w-10 text-right">{simSliders[g.key]}%</span>
        </div>
      ))}
      <div className="flex items-center gap-4 text-xs">
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={constraint16} onChange={e => setConstraint16(e.target.checked)} className="h-3 w-3" />
          Require 16+ every shift
        </label>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={constraint21} onChange={e => setConstraint21(e.target.checked)} className="h-3 w-3" />
          Require 21+ every shift
        </label>
      </div>
      {!simResults?.totalPctOk && <p className="text-xs text-amber-600">Total: {totalPct}% (should be 100%)</p>}
      {simResults && (
        <div className="grid grid-cols-3 gap-2 text-xs border-t pt-2">
          <div>
            <p className="text-muted-foreground">Projected Cost</p>
            <p className="font-bold">{fmtEuro(simResults.projectedCost)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Cost Delta</p>
            <p className={cn('font-bold', simResults.costDelta > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400')}>
              {simResults.costDelta >= 0 ? '+' : ''}{fmtEuro(simResults.costDelta)}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Violations</p>
            <p className={cn('font-bold', simResults.violationCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400')}>
              {simResults.violationCount}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Venue Outlier Detection ───────────────────────────────────

type OutlierMode = 'deployment' | 'personnel' | 'hours'

type OfficePeriodEntry = {
  period: string;
  office_id: string;
  office_name: string;
  age_bands: Array<{ age_band: AgeBand; hours_actual: number; cost_actual: number; headcount_eop: number }>;
  totals: { hours_actual: number; cost_actual: number; headcount_eop: number };
}

const OUTLIER_MODES: { key: OutlierMode; label: string; desc: string }[] = [
  { key: 'deployment', label: 'Deployment', desc: 'Deployment Share Index = % of actual hours worked − % of active headcount per age band (pp). Green = over-deployed relative to HC share, red = under-deployed.' },
  { key: 'personnel', label: 'Personnel Mix', desc: 'Venue active-headcount composition vs network average per age band (pp). Uses active employees at end of selected period only — excludes terminated staff.' },
  { key: 'hours', label: 'Hours Mix', desc: 'Venue actual-hours distribution vs network average per age band (pp). Based on hours worked (not planned) in the selected date range.' },
]

function DeviationPill({ value }: { value: number }) {
  if (value === 0) return <span className="text-muted-foreground text-[11px]">0.0</span>
  const abs = Math.abs(value)
  const sign = value > 0 ? '+' : ''
  let bg: string, fg: string
  if (value > 0) {
    if (abs >= 6) { bg = '#059669'; fg = '#fff' }
    else if (abs >= 3) { bg = '#34d399'; fg = '#fff' }
    else { bg = '#a7f3d0'; fg = '#065f46' }
  } else {
    if (abs >= 6) { bg = '#e11d48'; fg = '#fff' }
    else if (abs >= 3) { bg = '#fb7185'; fg = '#fff' }
    else { bg = '#fecdd3'; fg = '#9f1239' }
  }
  return (
    <span
      className="inline-flex items-center justify-center rounded-full px-2 py-0.5 text-[11px] font-semibold leading-none whitespace-nowrap"
      style={{ backgroundColor: bg, color: fg, minWidth: 44 }}
    >
      {sign}{value.toFixed(1)}
    </span>
  )
}

function CostPill({ value }: { value: number }) {
  let bg: string | undefined, fg: string | undefined
  if (value >= 60) { bg = '#e11d48'; fg = '#fff' }
  else if (value >= 40) { bg = '#f97316'; fg = '#fff' }
  else if (value >= 25) { bg = '#fbbf24'; fg = '#78350f' }
  if (!bg) return <span className="text-[11px]">{value.toFixed(1)}%</span>
  return (
    <span
      className="inline-flex items-center justify-center rounded-full px-2 py-0.5 text-[11px] font-semibold leading-none whitespace-nowrap"
      style={{ backgroundColor: bg, color: fg, minWidth: 44 }}
    >
      {value.toFixed(1)}%
    </span>
  )
}

function SharePill({ value, invert }: { value: number; invert?: boolean }) {
  let bg: string, fg: string
  if (invert) {
    if (value >= 50) { bg = '#e11d48'; fg = '#fff' }
    else if (value >= 35) { bg = '#f97316'; fg = '#fff' }
    else if (value >= 20) { bg = '#fbbf24'; fg = '#78350f' }
    else { bg = '#a7f3d0'; fg = '#065f46' }
  } else {
    if (value >= 70) { bg = '#0891b2'; fg = '#fff' }
    else if (value >= 55) { bg = '#06b6d4'; fg = '#fff' }
    else if (value >= 40) { bg = '#a5f3fc'; fg = '#164e63' }
    else if (value >= 25) { bg = '#fbbf24'; fg = '#78350f' }
    else { bg = '#e11d48'; fg = '#fff' }
  }
  return (
    <span
      className="inline-flex items-center justify-center rounded-full px-2 py-0.5 text-[11px] font-semibold leading-none whitespace-nowrap"
      style={{ backgroundColor: bg, color: fg, minWidth: 44 }}
    >
      {value.toFixed(1)}%
    </span>
  )
}

function VenueOutliersTable({ officePeriods }: {
  officePeriods: OfficePeriodEntry[];
  chartTheme: string;
}) {
  const gridRef = useRef<AgGridReact | null>(null)
  const isDark = useIsDark()
  const [outlierMode, setOutlierMode] = useState<OutlierMode>('deployment')

  const { rows, pinnedRow } = useMemo(() => {
    const byOffice = new Map<string, {
      name: string;
      bandHours: Record<string, number>;
      bandHC: Record<string, number>;
      bandCost: Record<string, number>;
      totalHours: number;
      totalHC: number;
      totalCost: number;
    }>()

    let netTotalHours = 0, netTotalHC = 0, netTotalCost = 0
    const netBandHours: Record<string, number> = {}
    const netBandHC: Record<string, number> = {}
    const netBandCost: Record<string, number> = {}

    // headcount_eop is a point-in-time snapshot, not additive —
    // use only the LAST period's headcount per venue (active employees at period end)
    const lastPeriodByVenue = new Map<string, string>()
    for (const op of officePeriods) {
      const cur = lastPeriodByVenue.get(op.office_id)
      if (!cur || op.period > cur) lastPeriodByVenue.set(op.office_id, op.period)
    }
    const networkLastPeriod = officePeriods.reduce((max, op) => op.period > max ? op.period : max, '')

    for (const op of officePeriods) {
      let entry = byOffice.get(op.office_id)
      if (!entry) {
        entry = { name: op.office_name || op.office_id, bandHours: {}, bandHC: {}, bandCost: {}, totalHours: 0, totalHC: 0, totalCost: 0 }
        byOffice.set(op.office_id, entry)
      }
      const isVenueLastPeriod = op.period === lastPeriodByVenue.get(op.office_id)
      const isNetLastPeriod = op.period === networkLastPeriod
      for (const b of op.age_bands) {
        entry.bandHours[b.age_band] = (entry.bandHours[b.age_band] ?? 0) + b.hours_actual
        entry.bandCost[b.age_band] = (entry.bandCost[b.age_band] ?? 0) + b.cost_actual
        netBandHours[b.age_band] = (netBandHours[b.age_band] ?? 0) + b.hours_actual
        netBandCost[b.age_band] = (netBandCost[b.age_band] ?? 0) + b.cost_actual
        if (isVenueLastPeriod) {
          entry.bandHC[b.age_band] = (entry.bandHC[b.age_band] ?? 0) + b.headcount_eop
        }
        if (isNetLastPeriod) {
          netBandHC[b.age_band] = (netBandHC[b.age_band] ?? 0) + b.headcount_eop
        }
      }
      entry.totalHours += op.totals.hours_actual
      entry.totalCost += op.totals.cost_actual
      netTotalHours += op.totals.hours_actual
      netTotalCost += op.totals.cost_actual
      if (isVenueLastPeriod) {
        entry.totalHC += op.totals.headcount_eop
      }
      if (isNetLastPeriod) {
        netTotalHC += op.totals.headcount_eop
      }
    }

    const netHoursPct: Record<string, number> = {}
    const netHcPct: Record<string, number> = {}
    for (const ab of AGE_BANDS) {
      netHoursPct[ab] = netTotalHours > 0 ? (netBandHours[ab] ?? 0) / netTotalHours * 100 : 0
      netHcPct[ab] = netTotalHC > 0 ? (netBandHC[ab] ?? 0) / netTotalHC * 100 : 0
    }

    const n = AGE_BANDS.length
    const builtRows = [...byOffice.entries()].map(([id, v]) => {
      const row: Record<string, unknown> = {
        venue: v.name,
        office_id: id,
        total_hours: Math.round(v.totalHours),
        total_hc: Math.round(v.totalHC),
        avg_hourly_cost: v.totalHours > 0 ? +(v.totalCost / v.totalHours).toFixed(2) : 0,
      }

      let dsiAbs = 0, persAbs = 0, hrsAbs = 0
      let dsiSigned = 0, persSigned = 0, hrsSigned = 0

      for (const ab of AGE_BANDS) {
        const hoursPct = v.totalHours > 0 ? (v.bandHours[ab] ?? 0) / v.totalHours * 100 : 0
        const hcPct = v.totalHC > 0 ? (v.bandHC[ab] ?? 0) / v.totalHC * 100 : 0

        const dsi = +(hoursPct - hcPct).toFixed(1)
        row[`dsi_${ab}`] = dsi
        dsiAbs += Math.abs(dsi); dsiSigned += dsi

        const hcDev = +(hcPct - netHcPct[ab]).toFixed(1)
        row[`hc_dev_${ab}`] = hcDev
        row[`hc_pct_${ab}`] = +hcPct.toFixed(1)
        persAbs += Math.abs(hcDev); persSigned += hcDev

        const hrsDev = +(hoursPct - netHoursPct[ab]).toFixed(1)
        row[`hrs_dev_${ab}`] = hrsDev
        row[`hours_pct_${ab}`] = +hoursPct.toFixed(1)
        hrsAbs += Math.abs(hrsDev); hrsSigned += hrsDev
      }

      row.cost_21_pct = v.totalCost > 0
        ? +((v.bandCost['21_plus'] ?? 0) / v.totalCost * 100).toFixed(1)
        : 0

      const o21Hours = v.bandHours['21_plus'] ?? 0
      row.u21_hrs_pct = v.totalHours > 0 ? +((v.totalHours - o21Hours) / v.totalHours * 100).toFixed(1) : 0
      row.o21_hrs_pct = v.totalHours > 0 ? +(o21Hours / v.totalHours * 100).toFixed(1) : 0
      const o21HC = v.bandHC['21_plus'] ?? 0
      row.u21_hc_pct = v.totalHC > 0 ? +((v.totalHC - o21HC) / v.totalHC * 100).toFixed(1) : 0
      row.o21_hc_pct = v.totalHC > 0 ? +(o21HC / v.totalHC * 100).toFixed(1) : 0

      return row
    })

    const avgRow: Record<string, unknown> = {
      venue: '⌀ Network Avg',
      office_id: '__avg__',
      total_hours: byOffice.size > 0 ? Math.round(netTotalHours / byOffice.size) : 0,
      total_hc: byOffice.size > 0 ? Math.round(netTotalHC / byOffice.size) : 0,
      avg_hourly_cost: netTotalHours > 0 ? +(netTotalCost / netTotalHours).toFixed(2) : 0,
    }
    for (const ab of AGE_BANDS) {
      avgRow[`dsi_${ab}`] = +(netHoursPct[ab] - netHcPct[ab]).toFixed(1)
      avgRow[`hc_dev_${ab}`] = 0
      avgRow[`hrs_dev_${ab}`] = 0
      avgRow[`hc_pct_${ab}`] = +netHcPct[ab].toFixed(1)
      avgRow[`hours_pct_${ab}`] = +netHoursPct[ab].toFixed(1)
    }
    avgRow.cost_21_pct = netTotalCost > 0 ? +((netBandCost['21_plus'] ?? 0) / netTotalCost * 100).toFixed(1) : 0
    const netO21Hrs = netBandHours['21_plus'] ?? 0
    avgRow.u21_hrs_pct = netTotalHours > 0 ? +((netTotalHours - netO21Hrs) / netTotalHours * 100).toFixed(1) : 0
    avgRow.o21_hrs_pct = netTotalHours > 0 ? +(netO21Hrs / netTotalHours * 100).toFixed(1) : 0
    const netO21HC = netBandHC['21_plus'] ?? 0
    avgRow.u21_hc_pct = netTotalHC > 0 ? +((netTotalHC - netO21HC) / netTotalHC * 100).toFixed(1) : 0
    avgRow.o21_hc_pct = netTotalHC > 0 ? +(netO21HC / netTotalHC * 100).toFixed(1) : 0

    return { rows: builtRows, pinnedRow: avgRow }
  }, [officePeriods])

  const sortedRows = useMemo(() => {
    const sf = outlierMode === 'personnel' ? 'o21_hc_pct' : 'o21_hrs_pct'
    return [...rows].sort((a, b) => (b[sf] as number) - (a[sf] as number))
  }, [rows, outlierMode])

  const defaultColDef = useMemo<ColDef>(() => ({
    sortable: true,
    filter: true,
    floatingFilter: true,
    resizable: true,
    suppressHeaderMenuButton: false,
  }), [])

  const colDefs = useMemo<ColDef[]>(() => {
    const fp = outlierMode === 'deployment' ? 'dsi' : outlierMode === 'personnel' ? 'hc_dev' : 'hrs_dev'
    const isPersonnel = outlierMode === 'personnel'
    const u21Field = isPersonnel ? 'u21_hc_pct' : 'u21_hrs_pct'
    const o21Field = isPersonnel ? 'o21_hc_pct' : 'o21_hrs_pct'
    const u21Label = isPersonnel ? '<21 HC %' : '<21 Hrs %'
    const o21Label = isPersonnel ? '21+ HC %' : '21+ Hrs %'

    const cellCenter = () => ({ display: 'flex' as const, alignItems: 'center' as const, justifyContent: 'center' as const })

    const bandTooltip = (ab: AgeBand) => {
      const lbl = AGE_BAND_LABELS[ab]
      if (outlierMode === 'deployment')
        return `DSI for age ${lbl}: (% actual hours deployed − % active headcount) in percentage points. Positive (green) = over-deployed vs HC share, negative (red) = under-deployed.`
      if (outlierMode === 'personnel')
        return `HC% deviation for age ${lbl}: (venue active-HC% − network active-HC%) in pp. Positive (green) = higher share than network average, negative (red) = lower.`
      return `Hours% deviation for age ${lbl}: (venue actual-hours% − network actual-hours%) in pp. Positive (green) = higher share than network average, negative (red) = lower.`
    }

    return [
      {
        field: 'venue', headerName: 'Venue', minWidth: 150, pinned: 'left' as const, flex: 1,
        headerTooltip: 'Venue / location name',
        cellStyle: (params: { data?: Record<string, unknown> }) =>
          params.data?.office_id === '__avg__' ? { fontWeight: '700', fontStyle: 'italic' } : undefined,
      },
      ...AGE_BANDS.map(ab => ({
        field: `${fp}_${ab}`,
        headerName: AGE_BAND_LABELS[ab],
        width: 88,
        filter: 'agNumberColumnFilter' as const,
        headerTooltip: bandTooltip(ab),
        cellRenderer: (params: { value: unknown; data?: Record<string, unknown> }) => {
          if (params.data?.office_id === '__avg__') {
            if (outlierMode === 'deployment') {
              const v = Number(params.value ?? 0)
              return <span className="text-[11px] font-semibold italic text-muted-foreground">{v > 0 ? '+' : ''}{v.toFixed(1)}</span>
            }
            const refField = outlierMode === 'personnel' ? `hc_pct_${ab}` : `hours_pct_${ab}`
            const refVal = Number(params.data?.[refField] ?? 0)
            return <span className="text-[11px] font-semibold italic text-muted-foreground">{refVal.toFixed(1)}%</span>
          }
          return <DeviationPill value={Number(params.value ?? 0)} />
        },
        cellStyle: cellCenter,
      })),
      {
        field: u21Field, headerName: u21Label, width: 100,
        filter: 'agNumberColumnFilter' as const,
        headerTooltip: isPersonnel
          ? 'Percentage of active headcount aged under 21. Higher = younger (and cheaper) workforce composition.'
          : 'Percentage of actual hours worked by employees aged under 21. Higher = more hours from cheaper wage tiers.',
        cellRenderer: (params: { value: unknown; data?: Record<string, unknown> }) => {
          if (params.data?.office_id === '__avg__') return <span className="text-[11px] font-semibold italic text-muted-foreground">{Number(params.value ?? 0).toFixed(1)}%</span>
          return <SharePill value={Number(params.value ?? 0)} />
        },
        cellStyle: cellCenter,
      },
      {
        field: o21Field, headerName: o21Label, width: 100,
        sort: 'desc' as const,
        filter: 'agNumberColumnFilter' as const,
        headerTooltip: isPersonnel
          ? 'Percentage of active headcount aged 21+. Higher = more senior (and expensive) workforce. This is the key cost driver — the 21+ wage tier is significantly higher than under-21.'
          : 'Percentage of actual hours worked by employees aged 21+. Higher = more hours at the expensive wage tier. This is the primary cost driver — sorted descending.',
        cellRenderer: (params: { value: unknown; data?: Record<string, unknown> }) => {
          if (params.data?.office_id === '__avg__') return <span className="text-[11px] font-semibold italic text-muted-foreground">{Number(params.value ?? 0).toFixed(1)}%</span>
          return <SharePill value={Number(params.value ?? 0)} invert />
        },
        cellStyle: cellCenter,
      },
      {
        field: 'total_hours', headerName: 'Total Hrs', width: 95,
        filter: 'agNumberColumnFilter' as const,
        headerTooltip: 'Total actual hours worked across all periods in the selected date range (from workforce.Hours, past data only).',
        valueFormatter: (p: ValueFormatterParams) => fmt(Number(p.value ?? 0)),
      },
      {
        field: 'total_hc', headerName: 'Active HC', width: 95,
        filter: 'agNumberColumnFilter' as const,
        headerTooltip: 'Active headcount at end of the latest period — only employees with StartDate ≤ period end and EndDate null or ≥ period end. Excludes terminated/inactive staff.',
        valueFormatter: (p: ValueFormatterParams) => fmt(Number(p.value ?? 0)),
      },
      {
        field: 'avg_hourly_cost', headerName: 'Avg €/hr', width: 95,
        filter: 'agNumberColumnFilter' as const,
        headerTooltip: 'Average hourly labor cost for this venue = Total Actual Cost ÷ Total Actual Hours. Based on employee SalaryRate × hours worked.',
        valueFormatter: (p: ValueFormatterParams) => `€${Number(p.value ?? 0).toFixed(2)}`,
      },
      {
        field: 'cost_21_pct', headerName: '21+ Cost %', width: 105,
        filter: 'agNumberColumnFilter' as const,
        headerTooltip: 'Percentage of total venue labor cost from employees aged 21+. Higher % = more expensive wage-tier mix. Based on SalaryRate × hours for 21+ vs all employees.',
        cellRenderer: (params: { value: unknown; data?: Record<string, unknown> }) => {
          if (params.data?.office_id === '__avg__') return <span className="text-[11px] font-semibold italic text-muted-foreground">{Number(params.value ?? 0).toFixed(1)}%</span>
          return <CostPill value={Number(params.value ?? 0)} />
        },
        cellStyle: cellCenter,
      },
    ]
  }, [outlierMode])

  if (!officePeriods.length) return <div className="flex items-center justify-center h-full text-muted-foreground text-sm">No venue data</div>

  const resetFilters = () => {
    const api = gridRef.current?.api
    if (!api) return
    api.setFilterModel(null)
    api.onFilterChanged()
  }

  const clearSorting = () => {
    const api = gridRef.current?.api
    if (!api) return
    api.applyColumnState({ defaultState: { sort: null } })
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex gap-1">
          {OUTLIER_MODES.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => setOutlierMode(key)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                outlierMode === key
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground hover:bg-muted/80'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground max-w-lg text-right">
          {OUTLIER_MODES.find(m => m.key === outlierMode)!.desc}
        </p>
      </div>
      <div className={cn('w-full staff-mix-ag-grid', isDark ? 'ag-theme-quartz-dark' : 'ag-theme-quartz')} style={{ height: 380 }}>
        <AgGridReact
          ref={gridRef}
          rowData={sortedRows}
          columnDefs={colDefs}
          defaultColDef={defaultColDef}
          pinnedBottomRowData={[pinnedRow]}
          getRowId={(params) => String(params.data.office_id)}
          theme="legacy"
          animateRows
          tooltipShowDelay={300}
          suppressRowClickSelection
          pagination={false}
          overlayNoRowsTemplate="No venue data available"
        />
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
        <span>{rows.length} venues &middot; sorted by 21+ {outlierMode === 'personnel' ? 'headcount' : 'hours'} share</span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="h-6 text-xs" onClick={resetFilters}>Reset filters</Button>
          <Button variant="outline" size="sm" className="h-6 text-xs" onClick={clearSorting}>Clear sorting</Button>
        </div>
      </div>
    </div>
  )
}

// ── Employee Grid ─────────────────────────────────────────────

function EmployeeGrid({ data, loading }: {
  data: StaffMixEmployeesResponse | undefined; loading: boolean;
}) {
  const rows = data?.data?.rows ?? []
  const total = data?.data?.total ?? 0
  const isDark = useIsDark()
  const gridRef = useRef<AgGridReact | null>(null)

  const defaultColDef = useMemo<ColDef>(() => ({
    sortable: true,
    filter: true,
    floatingFilter: true,
    resizable: true,
    suppressHeaderMenuButton: false,
  }), [])

  const colDefs = useMemo<ColDef[]>(() => ([
    {
      field: 'employee_id',
      headerName: 'Employee #',
      minWidth: 130,
      flex: 1,
      valueFormatter: (p: ValueFormatterParams) => {
        const row = p.data as { employee_display_name?: string; employee_id?: string } | undefined
        return row?.employee_display_name || row?.employee_id || 'Employee'
      },
    },
    { field: 'age_at_period_end', headerName: 'Age (period end)', width: 130, filter: 'agNumberColumnFilter' },
    {
      field: 'age_band',
      headerName: 'Age bucket',
      width: 100,
      valueFormatter: (p: ValueFormatterParams) => AGE_BAND_LABELS[p.value as AgeBand] ?? p.value ?? '',
      cellRenderer: (p: { value: AgeBand | string }) => {
        const band = String(p.value ?? '')
        const label = AGE_BAND_LABELS[band as AgeBand] ?? band
        return (
          <span className={`staff-mix-band-pill staff-mix-band-${band}`}>
            {label}
          </span>
        )
      },
    },
    { field: 'function_name', headerName: 'Job function', minWidth: 140, flex: 1, valueFormatter: (p: ValueFormatterParams) => p.value || '—' },
    { field: 'department_name', headerName: 'Department', minWidth: 120, flex: 1, valueFormatter: (p: ValueFormatterParams) => p.value || '—' },
    { field: 'contract_hours', headerName: 'Contract hours/week', width: 150, filter: 'agNumberColumnFilter', valueFormatter: (p: ValueFormatterParams) => fmt(Number(p.value ?? 0), 1) },
    { field: 'hours_planned', headerName: 'Planned hours', width: 125, filter: 'agNumberColumnFilter', valueFormatter: (p: ValueFormatterParams) => fmt(Number(p.value ?? 0), 1) },
    { field: 'hours_actual', headerName: 'Actual hours', width: 120, filter: 'agNumberColumnFilter', valueFormatter: (p: ValueFormatterParams) => fmt(Number(p.value ?? 0), 1) },
    {
      field: 'salary_rate',
      headerName: 'SalaryRate (€/h)',
      width: 140,
      filter: 'agNumberColumnFilter',
      valueFormatter: (p: ValueFormatterParams) => Number(p.value ?? 0) > 0 ? `€${Number(p.value).toFixed(2)}` : '—',
    },
    { field: 'sick_days', headerName: 'Sick (days)', width: 110, filter: 'agNumberColumnFilter', valueFormatter: (p: ValueFormatterParams) => Number(p.value ?? 0) > 0 ? fmt(Number(p.value), 1) : '—' },
    { field: 'leave_days', headerName: 'Leave (days)', width: 115, filter: 'agNumberColumnFilter', valueFormatter: (p: ValueFormatterParams) => Number(p.value ?? 0) > 0 ? fmt(Number(p.value), 1) : '—' },
    { field: 'has_vog', headerName: 'VOG certified', width: 110, valueFormatter: (p: ValueFormatterParams) => p.value ? '✓' : '—' },
    { field: 'has_bhv', headerName: 'BHV certified', width: 110, valueFormatter: (p: ValueFormatterParams) => p.value ? '✓' : '—' },
    { field: 'has_sociale_hygiene', headerName: 'Sociale Hygiene', width: 130, valueFormatter: (p: ValueFormatterParams) => p.value ? '✓' : '—' },
    { field: 'is_sleutelhouder', headerName: 'Keyholder', width: 95, valueFormatter: (p: ValueFormatterParams) => p.value ? '✓' : '—' },
  ]), [])

  if (loading) return <Skeleton className="h-[300px] w-full" />

  const resetFilters = () => {
    const api = gridRef.current?.api
    if (!api) return
    api.setFilterModel(null)
    api.onFilterChanged()
  }

  const clearSorting = () => {
    const api = gridRef.current?.api
    if (!api) return
    api.applyColumnState({ defaultState: { sort: null } })
  }

  return (
    <div className="space-y-2">
      <div className={cn('w-full staff-mix-ag-grid', isDark ? 'ag-theme-quartz-dark' : 'ag-theme-quartz')} style={{ height: 460 }}>
        <AgGridReact
          ref={gridRef}
          rowData={rows}
          columnDefs={colDefs}
          defaultColDef={defaultColDef}
          getRowId={(params) => String(params.data.employee_id)}
          theme="legacy"
          animateRows
          rowSelection={{ mode: 'multiRow' }}
          suppressRowClickSelection
          pagination={false}
          overlayNoRowsTemplate="No employees found"
        />
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
        <span>{total} employees total</span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="h-6 text-xs" onClick={resetFilters}>Reset filters</Button>
          <Button variant="outline" size="sm" className="h-6 text-xs" onClick={clearSorting}>Clear sorting</Button>
        </div>
      </div>
    </div>
  )
}

// ── Next.js page wrapper ──────────────────────────────────────

import { StaffInsightsView } from '../../page'

export default function StaffInsightsAnalysisStaffMixRoutePage() {
  return <StaffInsightsView />
}
