'use client'

/**
 * TvT (Tijd-voor-Tijd) — Over & Under Hours Analysis
 *
 * HR dashboard for cumulative overtime, holiday, and compensation hour balances.
 * Data: workforce.CumulativeBalances (synced from Nostradamus element=cumulative).
 *
 * Sanity checks applied to source data:
 *  - cumm_over_hours can be negative (employee owes time) or positive (employer owes time)
 *  - cumm_holiday_hours / cumm_compensation_hours should be >= 0; negatives are treated as 0
 *  - Employees missing from the current period are excluded (stale/terminated)
 *  - period_change is null when only one period exists (no delta possible)
 *  - Risk thresholds: >+40 hrs = high risk, <-10 hrs = negative risk
 *
 * Derived analytics:
 *  - z_score: (balance - mean) / stddev — surfaces statistical outliers even within "safe" range
 *  - time_to_risk: months until +40 based on avg growth — predictive HR intervention signal
 *  - system drift: avg change per period + % outside safe range — structural trend detection
 */

import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import * as XLSX from 'xlsx'
import { AgCharts } from 'ag-charts-react'
import type { AgChartOptions } from 'ag-charts-community'
import { AgGridReact } from 'ag-grid-react'
import type { ColDef, ValueFormatterParams } from 'ag-grid-community'
import '@/lib/ag-charts-setup'
import '@/lib/ag-grid-setup'
import 'ag-grid-community/styles/ag-grid.css'
import 'ag-grid-community/styles/ag-theme-quartz.css'
import {
  ArrowLeft,
  Clock,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Users,
  FileDown,
  Loader2,
  ShieldCheck,
  Activity,
  Zap,
  Target,
  BarChart3,
  Lightbulb,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { Button } from '@/components/ui/button'
import { apiClient } from '@/lib/api/client'
import { cn } from '@/lib/utils'
import { StaffInsightsView } from '../../page'

const SAFE_UPPER = 40
const SAFE_LOWER = -10
const STALE = 5 * 60_000

type RiskStatus = 'high' | 'normal' | 'negative'

function getRiskStatus(balance: number): RiskStatus {
  if (balance > SAFE_UPPER) return 'high'
  if (balance < SAFE_LOWER) return 'negative'
  return 'normal'
}

function formatHours(v: number | null | undefined): string {
  if (v == null) return '0.0'
  return v >= 0 ? `+${v.toFixed(1)}` : v.toFixed(1)
}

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

interface CumulativeRecord {
  id: string
  employee_id: string
  office_id: string
  period: string
  cumm_over_hours: number
  cumm_holiday_hours: number
  cumm_compensation_hours: number
  office_name: string
  accountant_id: string | null
  personnel_number: string | null
}

interface EmployeeTvT {
  employee_id: string
  personnel_number: string
  office_name: string
  office_id: string
  current_balance: number
  previous_balance: number | null
  period_change: number | null
  current_period: string
  previous_period: string | null
  risk_status: RiskStatus
  cumm_holiday_hours: number
  cumm_compensation_hours: number
  all_balances: { period: string; balance: number }[]
  avg_monthly_change: number | null
  trend: 'up' | 'down' | 'stable' | null
  z_score: number | null
  time_to_risk: number | null
}

function parsePeriod(p: string): number {
  const [y, m] = p.split('-').map(Number)
  return (y || 0) * 100 + (m || 0)
}

function computeEmployeeTvT(records: CumulativeRecord[]): EmployeeTvT[] {
  const deduped = new Map<string, CumulativeRecord>()
  for (const r of records) {
    const key = `${r.employee_id}::${r.period}`
    if (!deduped.has(key)) deduped.set(key, r)
  }

  const byEmployee = new Map<string, CumulativeRecord[]>()
  for (const r of deduped.values()) {
    if (!byEmployee.has(r.employee_id)) byEmployee.set(r.employee_id, [])
    byEmployee.get(r.employee_id)!.push(r)
  }

  const result: EmployeeTvT[] = []
  for (const [empId, recs] of byEmployee) {
    recs.sort((a, b) => parsePeriod(b.period) - parsePeriod(a.period))
    const current = recs[0]
    const previous = recs.length > 1 ? recs[1] : null
    const balance = current.cumm_over_hours
    const prevBalance = previous?.cumm_over_hours ?? null
    const change = prevBalance !== null ? balance - prevBalance : null

    const allBalances = recs
      .slice()
      .sort((a, b) => parsePeriod(a.period) - parsePeriod(b.period))
      .map((r) => ({ period: r.period, balance: r.cumm_over_hours }))

    let avgMonthlyChange: number | null = null
    let trend: 'up' | 'down' | 'stable' | null = null

    if (allBalances.length >= 2) {
      const changes: number[] = []
      for (let i = 1; i < allBalances.length; i++) {
        changes.push(allBalances[i].balance - allBalances[i - 1].balance)
      }
      avgMonthlyChange = changes.reduce((s, c) => s + c, 0) / changes.length

      const recentChanges = changes.slice(-3)
      const avgRecent = recentChanges.reduce((s, c) => s + c, 0) / recentChanges.length
      if (avgRecent > 2) trend = 'up'
      else if (avgRecent < -2) trend = 'down'
      else trend = 'stable'
    }

    result.push({
      employee_id: empId,
      personnel_number: current.personnel_number || empId.slice(0, 8),
      office_name: current.office_name,
      office_id: current.office_id,
      current_balance: balance,
      previous_balance: prevBalance,
      period_change: change,
      current_period: current.period,
      previous_period: previous?.period ?? null,
      risk_status: getRiskStatus(balance),
      cumm_holiday_hours: Math.max(0, current.cumm_holiday_hours ?? 0),
      cumm_compensation_hours: Math.max(0, current.cumm_compensation_hours ?? 0),
      all_balances: allBalances,
      avg_monthly_change: avgMonthlyChange !== null ? Math.round(avgMonthlyChange * 10) / 10 : null,
      trend,
      z_score: null,
      time_to_risk: null,
    })
  }

  // Population-level z-score + time-to-risk
  if (result.length > 1) {
    const mean = result.reduce((s, e) => s + e.current_balance, 0) / result.length
    const variance = result.reduce((s, e) => s + (e.current_balance - mean) ** 2, 0) / result.length
    const stdDev = Math.sqrt(variance)
    for (const e of result) {
      e.z_score = stdDev > 0 ? Math.round(((e.current_balance - mean) / stdDev) * 100) / 100 : null
      if (e.avg_monthly_change && e.avg_monthly_change > 0 && e.current_balance < SAFE_UPPER) {
        e.time_to_risk = Math.ceil((SAFE_UPPER - e.current_balance) / e.avg_monthly_change)
      }
    }
  }

  return result
}

interface SystemDriftPoint {
  period: string
  avgChange: number
  pctOutside: number
  totalBalance: number
}

function computeSystemDrift(records: CumulativeRecord[]): SystemDriftPoint[] {
  const deduped = new Map<string, CumulativeRecord>()
  for (const r of records) {
    const key = `${r.employee_id}::${r.period}`
    if (!deduped.has(key)) deduped.set(key, r)
  }

  const byPeriod = new Map<string, Map<string, number>>()
  for (const r of deduped.values()) {
    if (!byPeriod.has(r.period)) byPeriod.set(r.period, new Map())
    byPeriod.get(r.period)!.set(r.employee_id, r.cumm_over_hours)
  }

  const periods = Array.from(byPeriod.keys()).sort((a, b) => parsePeriod(a) - parsePeriod(b))
  if (periods.length < 2) return []

  const result: SystemDriftPoint[] = []
  for (let i = 1; i < periods.length; i++) {
    const curr = byPeriod.get(periods[i])!
    const prev = byPeriod.get(periods[i - 1])!
    const changes: number[] = []
    let outsideCount = 0
    const totalEmp = curr.size

    for (const [empId, balance] of curr) {
      const prevBal = prev.get(empId)
      if (prevBal !== undefined) changes.push(balance - prevBal)
      if (balance > SAFE_UPPER || balance < SAFE_LOWER) outsideCount++
    }

    const avgChange = changes.length > 0 ? changes.reduce((s, c) => s + c, 0) / changes.length : 0
    const totalBalance = Array.from(curr.values()).reduce((s, v) => s + v, 0)

    result.push({
      period: periods[i],
      avgChange: Math.round(avgChange * 10) / 10,
      pctOutside: totalEmp > 0 ? Math.round((outsideCount / totalEmp) * 1000) / 10 : 0,
      totalBalance: Math.round(totalBalance * 10) / 10,
    })
  }
  return result
}

// ── KPI Card ────────────────────────────────────────────────────

function KPICard({ title, value, subtitle, icon: Icon, variant }: {
  title: string; value: string | number; subtitle?: string; icon: React.ElementType; variant?: 'default' | 'warning' | 'danger'
}) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="flex items-center gap-2 mb-1">
        <Icon className={cn('h-4 w-4', {
          'text-muted-foreground': !variant,
          'text-red-500': variant === 'danger',
          'text-orange-500': variant === 'warning',
        })} />
        <p className="text-sm text-muted-foreground">{title}</p>
      </div>
      <p className={cn('text-2xl font-bold tabular-nums', {
        'text-red-600': variant === 'danger',
        'text-orange-600': variant === 'warning',
      })}>{value}</p>
      {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
    </div>
  )
}

// ── HR Risk Matrix: Balance (Y) vs Change (X) scatter ───────────

function RiskMatrixChart({ data, chartTheme }: {
  data: { name: string; balance: number; change: number; absBalance: number; venue: string }[]
  chartTheme: string
}) {
  const options = useMemo(() => {
    const balances = data.map(d => d.balance)
    const changes = data.map(d => d.change)
    const yMin = Math.min(...balances, SAFE_LOWER - 5) - 5
    const yMax = Math.max(...balances, SAFE_UPPER + 5) + 5
    const xMin = Math.min(...changes, -15) - 2
    const xMax = Math.max(...changes, 15) + 2

    return {
      theme: chartTheme,
      background: { fill: 'transparent' },
      height: 440,
      padding: { top: 10, right: 20, bottom: 0, left: 0 },
      data,
      series: [
        {
          type: 'bubble',
          xKey: 'change',
          yKey: 'balance',
          sizeKey: 'absBalance',
          labelKey: 'name',
          xName: 'Period Change',
          yName: 'Current Balance',
          sizeName: 'Abs Balance',
          maxSize: 22,
          itemStyler: ({ datum }: any) => {
            const b = datum.balance
            const c = datum.change
            if (b > SAFE_UPPER && c > 0) return { fill: 'rgba(239, 68, 68, 0.7)', stroke: '#ef4444' }
            if (b > SAFE_UPPER && c <= 0) return { fill: 'rgba(34, 197, 94, 0.5)', stroke: '#22c55e' }
            if (b > 0 && c > 5) return { fill: 'rgba(249, 115, 22, 0.6)', stroke: '#f97316' }
            if (b < SAFE_LOWER && c < 0) return { fill: 'rgba(239, 68, 68, 0.6)', stroke: '#ef4444' }
            if (b < SAFE_LOWER && c >= 0) return { fill: 'rgba(34, 197, 94, 0.5)', stroke: '#22c55e' }
            return { fill: 'rgba(99, 102, 241, 0.35)', stroke: '#6366f1' }
          },
          tooltip: {
            renderer: ({ datum }: any) =>
              `<div class="ag-chart-tooltip-title">#${datum.name} — ${datum.venue}</div>` +
              `<div class="ag-chart-tooltip-content">Balance: ${formatHours(datum.balance)}<br/>Change: ${formatHours(datum.change)}</div>`,
          },
        },
        {
          type: 'line', xKey: 'rx', yKey: 'ry', yName: '+40 threshold',
          stroke: '#ef4444', strokeWidth: 1, lineDash: [6, 3], marker: { enabled: false }, tooltip: { enabled: false },
          data: [{ rx: xMin, ry: SAFE_UPPER }, { rx: xMax, ry: SAFE_UPPER }],
        },
        {
          type: 'line', xKey: 'rx', yKey: 'ry', yName: '-10 threshold',
          stroke: '#f97316', strokeWidth: 1, lineDash: [6, 3], marker: { enabled: false }, tooltip: { enabled: false },
          data: [{ rx: xMin, ry: SAFE_LOWER }, { rx: xMax, ry: SAFE_LOWER }],
        },
        {
          type: 'line', xKey: 'rx', yKey: 'ry', yName: 'Zero change',
          stroke: '#a3a3a3', strokeWidth: 1, lineDash: [4, 4], marker: { enabled: false }, tooltip: { enabled: false },
          data: [{ rx: 0, ry: yMin }, { rx: 0, ry: yMax }],
        },
      ],
      axes: [
        { type: 'number', position: 'bottom', title: { text: 'Period Change (hrs)' } },
        { type: 'number', position: 'left', title: { text: 'Current TvT Balance (hrs)' } },
      ],
      legend: { enabled: false },
    }
  }, [data, chartTheme])

  if (!data.length) return <div className="flex items-center justify-center h-[440px] text-muted-foreground text-sm">No data (need 2+ periods)</div>
  return <AgCharts options={options as unknown as AgChartOptions} />
}

// ── Period Change: Top gainers & losers bar chart ───────────────

function ChangeAnalysisChart({ data, chartTheme }: {
  data: { name: string; change: number }[]
  chartTheme: string
}) {
  const options = useMemo(() => ({
    theme: chartTheme,
    background: { fill: 'transparent' },
    height: Math.max(200, 36 * data.length + 60),
    padding: { top: 10, right: 20, bottom: 0, left: 0 },
    data,
    series: [{
      type: 'bar',
      direction: 'horizontal',
      xKey: 'name',
      yKey: 'change',
      yName: 'Period Change (hrs)',
      cornerRadius: 3,
      itemStyler: ({ datum }: any) => {
        const ch = datum.change
        if (ch > 10) return { fill: '#ef4444' }
        if (ch > 5) return { fill: '#f97316' }
        if (ch > 0) return { fill: '#a3a3a3' }
        if (ch < -10) return { fill: '#22c55e' }
        if (ch < -5) return { fill: '#10b981' }
        return { fill: '#6b7280' }
      },
      tooltip: {
        renderer: ({ datum }: any) =>
          `<div class="ag-chart-tooltip-title">#${datum.name}</div>` +
          `<div class="ag-chart-tooltip-content">Change: ${formatHours(datum.change)}</div>`,
      },
    }],
    axes: [
      { type: 'category', position: 'left', label: { formatter: ({ value }: any) => `#${value}` } },
      { type: 'number', position: 'bottom', title: { text: 'Period Change (hrs)' } },
    ],
    legend: { enabled: false },
  }), [data, chartTheme])

  if (!data.length) return <div className="flex items-center justify-center h-[200px] text-muted-foreground text-sm">No change data (need 2+ periods)</div>
  return <AgCharts options={options as unknown as AgChartOptions} />
}

// ── Distribution Histogram ──────────────────────────────────────

function DistributionChart({ data, chartTheme }: {
  data: { bucket: string; count: number; fill: string }[]
  chartTheme: string
}) {
  const maxCount = Math.max(...data.map(d => d.count), 1)
  const nonZeroCounts = data.filter(d => d.count > 0).map(d => d.count)
  const useLog = maxCount > 50 && nonZeroCounts.length > 1 && maxCount / Math.min(...nonZeroCounts) > 10

  const options = useMemo(() => ({
    theme: chartTheme,
    background: { fill: 'transparent' },
    height: 300,
    padding: { top: 10, right: 20, bottom: 0, left: 0 },
    data,
    series: [{
      type: 'bar',
      xKey: 'bucket',
      yKey: 'count',
      yName: 'Employees',
      cornerRadius: 4,
      itemStyler: ({ datum }: any) => ({ fill: datum.fill }),
      label: {
        enabled: true,
        formatter: ({ value }: any) => value > 0 ? String(value) : '',
      },
      tooltip: {
        renderer: ({ datum }: any) =>
          `<div class="ag-chart-tooltip-content">${datum.bucket}: ${datum.count} employees</div>`,
      },
    }],
    axes: [
      { type: 'category', position: 'bottom', title: { text: 'TvT Balance Range (hrs)' } },
      {
        type: useLog ? 'log' : 'number',
        position: 'left',
        title: { text: 'Employees' },
        ...(useLog ? { base: 10, min: 1 } : {}),
      },
    ],
  }), [data, chartTheme, useLog])

  return <AgCharts options={options as unknown as AgChartOptions} />
}

// ── System Drift: Avg change per period + % outside safe ────────

function SystemDriftChart({ data, chartTheme }: {
  data: SystemDriftPoint[]
  chartTheme: string
}) {
  const options = useMemo(() => ({
    theme: chartTheme,
    background: { fill: 'transparent' },
    height: 280,
    padding: { top: 10, right: 20, bottom: 0, left: 0 },
    data,
    series: [
      {
        type: 'bar',
        xKey: 'period',
        yKey: 'avgChange',
        yName: 'Avg Change/Employee',
        cornerRadius: 3,
        itemStyler: ({ datum }: any) => ({
          fill: datum.avgChange > 0 ? 'rgba(239, 68, 68, 0.6)' : 'rgba(34, 197, 94, 0.6)',
        }),
        tooltip: {
          renderer: ({ datum }: any) =>
            `<div class="ag-chart-tooltip-title">${datum.period}</div>` +
            `<div class="ag-chart-tooltip-content">Avg change: ${formatHours(datum.avgChange)}/emp</div>`,
        },
      },
      {
        type: 'line',
        xKey: 'period',
        yKey: 'pctOutside',
        yName: '% Outside Safe Range',
        stroke: '#f97316',
        strokeWidth: 2.5,
        marker: { size: 6, fill: '#f97316' },
        tooltip: {
          renderer: ({ datum }: any) =>
            `<div class="ag-chart-tooltip-title">${datum.period}</div>` +
            `<div class="ag-chart-tooltip-content">${datum.pctOutside}% outside safe range</div>`,
        },
      },
    ],
    axes: [
      { type: 'category', position: 'bottom', title: { text: 'Period' } },
      { type: 'number', position: 'left', title: { text: 'Avg Change (hrs)' }, keys: ['avgChange'] },
      { type: 'number', position: 'right', title: { text: '% Outside Safe' }, keys: ['pctOutside'], min: 0 },
    ],
  }), [data, chartTheme])

  if (data.length < 2) return <div className="flex items-center justify-center h-[280px] text-muted-foreground text-sm">Need 3+ periods for drift analysis</div>
  return <AgCharts options={options as unknown as AgChartOptions} />
}

// ── Insight Box: Auto-generated narrative ────────────────────────

function InsightBox({ insights }: { insights: string[] }) {
  if (!insights.length) return null
  return (
    <div className="rounded-lg border bg-card">
      <div className="px-4 py-3 border-b">
        <div className="flex items-center gap-2">
          <Lightbulb className="h-4 w-4 text-amber-500" />
          <h3 className="text-base font-medium">Insights This Period</h3>
        </div>
      </div>
      <div className="px-4 py-3">
        <ul className="space-y-1.5">
          {insights.map((text, i) => (
            <li key={i} className="flex items-start gap-2 text-sm">
              <span className="text-muted-foreground mt-0.5">•</span>
              <span>{text}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

// ── Time-to-Risk Prediction Grid ────────────────────────────────

function TimeToRiskGrid({ data, isDark }: {
  data: EmployeeTvT[]
  isDark: boolean
}) {
  const gridRef = useRef<AgGridReact | null>(null)
  const defaultColDef = useMemo<ColDef>(() => ({ sortable: true, resizable: true, suppressHeaderMenuButton: false }), [])
  const colDefs = useMemo<ColDef[]>(() => [
    { field: 'personnel_number', headerName: 'Employee #', width: 110 },
    { field: 'office_name', headerName: 'Venue', flex: 1, minWidth: 100 },
    {
      field: 'current_balance', headerName: 'Balance', width: 90, type: 'numericColumn',
      valueFormatter: (p: ValueFormatterParams) => formatHours(p.value),
    },
    {
      field: 'avg_monthly_change', headerName: 'Avg Growth', width: 100, type: 'numericColumn',
      valueFormatter: (p: ValueFormatterParams) => p.value != null ? `+${Number(p.value).toFixed(1)}/mo` : '—',
      cellStyle: (p: any) => {
        const v = Number(p.value ?? 0)
        if (v > 5) return { color: '#ef4444', fontWeight: '600' }
        if (v > 2) return { color: '#f97316', fontWeight: '600' }
        return undefined
      },
    },
    {
      field: 'time_to_risk', headerName: 'Months to +40', width: 120, type: 'numericColumn',
      sort: 'asc',
      cellStyle: (p: any) => {
        const v = Number(p.value ?? 999)
        if (v <= 3) return { backgroundColor: 'rgba(239, 68, 68, 0.2)', fontWeight: '600' }
        if (v <= 6) return { backgroundColor: 'rgba(249, 115, 22, 0.15)', fontWeight: '600' }
        return undefined
      },
    },
    {
      field: 'trend', headerName: 'Trend', width: 70,
      cellRenderer: (p: any) => {
        if (p.value === 'up') return <span className="text-red-500 font-semibold">↑</span>
        if (p.value === 'down') return <span className="text-emerald-500 font-semibold">↓</span>
        if (p.value === 'stable') return <span className="text-muted-foreground">→</span>
        return <span className="text-muted-foreground">—</span>
      },
    },
  ], [])

  if (!data.length) return <p className="text-sm text-muted-foreground py-4 text-center">No employees approaching risk threshold</p>

  return (
    <div className={cn('w-full staff-mix-ag-grid', isDark ? 'ag-theme-quartz-dark' : 'ag-theme-quartz')} style={{ height: Math.min(300, 48 + data.length * 42) }}>
      <AgGridReact
        ref={gridRef}
        rowData={data}
        columnDefs={colDefs}
        defaultColDef={defaultColDef}
        getRowId={(p) => p.data.employee_id}
        theme="legacy"
        animateRows
        suppressRowClickSelection
      />
    </div>
  )
}

// ── Venue Pressure Grid ─────────────────────────────────────────

function VenueGrid({ data, isDark }: {
  data: { venue: string; avg: number; total: number; count: number; avgChange: number | null; pctOutside: number }[]
  isDark: boolean
}) {
  const gridRef = useRef<AgGridReact | null>(null)
  const defaultColDef = useMemo<ColDef>(() => ({ sortable: true, filter: true, resizable: true, suppressHeaderMenuButton: false }), [])
  const colDefs = useMemo<ColDef[]>(() => [
    { field: 'venue', headerName: 'Venue', flex: 2, minWidth: 150 },
    {
      field: 'avg', headerName: 'Avg TvT', width: 100, type: 'numericColumn',
      sort: 'asc',
      valueFormatter: (p: ValueFormatterParams) => formatHours(p.value),
      cellStyle: (p: any) => {
        const v = Number(p.value ?? 0)
        const intensity = Math.min(Math.abs(v) / 60, 1)
        if (v < SAFE_LOWER) return { backgroundColor: `rgba(245, 158, 11, ${0.12 + intensity * 0.38})`, fontWeight: '600' }
        if (v > SAFE_UPPER) return { backgroundColor: `rgba(239, 68, 68, ${0.12 + intensity * 0.38})`, fontWeight: '600' }
        if (v < 0) return { backgroundColor: `rgba(245, 158, 11, ${0.08 + intensity * 0.2})`, fontWeight: 'normal' }
        return undefined
      },
    },
    {
      field: 'avgChange', headerName: 'Pressure', width: 100, type: 'numericColumn',
      valueFormatter: (p: ValueFormatterParams) => p.value != null ? `${Number(p.value) > 0 ? '+' : ''}${Number(p.value).toFixed(1)}/mo` : '—',
      cellStyle: (p: any) => {
        const v = Number(p.value ?? 0)
        if (p.value == null) return undefined
        const intensity = Math.min(Math.abs(v) / 6, 1)
        if (v > 1) return { backgroundColor: `rgba(239, 68, 68, ${0.10 + intensity * 0.30})`, fontWeight: Math.abs(v) >= 3 ? '600' : 'normal' }
        if (v < -1) return { backgroundColor: `rgba(16, 185, 129, ${0.10 + intensity * 0.30})`, fontWeight: Math.abs(v) >= 3 ? '600' : 'normal' }
        return undefined
      },
    },
    {
      field: 'pctOutside', headerName: '% Risk', width: 85, type: 'numericColumn',
      valueFormatter: (p: ValueFormatterParams) => `${p.value}%`,
      cellStyle: (p: any) => {
        const v = Number(p.value ?? 0)
        if (v > 20) return { backgroundColor: 'rgba(239, 68, 68, 0.15)', fontWeight: '600' }
        if (v > 10) return { backgroundColor: 'rgba(249, 115, 22, 0.12)', fontWeight: 'normal' }
        return undefined
      },
    },
    {
      field: 'total', headerName: 'Total TvT', width: 110, type: 'numericColumn',
      valueFormatter: (p: ValueFormatterParams) => formatHours(p.value),
    },
    { field: 'count', headerName: 'Emps', width: 80, type: 'numericColumn' },
  ], [])

  return (
    <div className={cn('w-full staff-mix-ag-grid', isDark ? 'ag-theme-quartz-dark' : 'ag-theme-quartz')} style={{ height: 380 }}>
      <AgGridReact
        ref={gridRef}
        rowData={data}
        columnDefs={colDefs}
        defaultColDef={defaultColDef}
        getRowId={(p) => p.data.venue}
        theme="legacy"
        animateRows
        suppressRowClickSelection
        overlayNoRowsTemplate="No venue data available"
      />
    </div>
  )
}

// ── Outlier Table (AG Grid) ─────────────────────────────────────

function OutlierGrid({ data, isDark, label }: {
  data: EmployeeTvT[]
  isDark: boolean
  label: string
}) {
  const gridRef = useRef<AgGridReact | null>(null)
  const defaultColDef = useMemo<ColDef>(() => ({ sortable: true, resizable: true, suppressHeaderMenuButton: false }), [])
  const colDefs = useMemo<ColDef[]>(() => [
    { field: 'personnel_number', headerName: '#', width: 80 },
    { field: 'office_name', headerName: 'Venue', flex: 1, minWidth: 90 },
    {
      field: 'current_balance', headerName: 'Balance', width: 85, type: 'numericColumn',
      valueFormatter: (p: ValueFormatterParams) => formatHours(p.value),
      cellStyle: (p: any) => {
        const v = Number(p.value ?? 0)
        if (v > SAFE_UPPER) return { backgroundColor: 'rgba(239, 68, 68, 0.18)', fontWeight: '600' }
        if (v < SAFE_LOWER) return { backgroundColor: 'rgba(245, 158, 11, 0.15)', fontWeight: '600' }
        return undefined
      },
    },
    {
      field: 'period_change', headerName: 'Change', width: 75, type: 'numericColumn',
      valueFormatter: (p: ValueFormatterParams) => p.value != null ? formatHours(p.value) : '—',
      cellStyle: (p: any) => {
        const v = Number(p.value ?? 0)
        if (p.value == null) return undefined
        if (v > 0) return { color: '#ef4444', fontWeight: Math.abs(v) >= 4 ? '600' : 'normal' }
        if (v < 0) return { color: '#22c55e', fontWeight: Math.abs(v) >= 4 ? '600' : 'normal' }
        return undefined
      },
    },
    {
      field: 'avg_monthly_change', headerName: 'Growth', width: 85, type: 'numericColumn',
      valueFormatter: (p: ValueFormatterParams) => p.value != null ? `${p.value > 0 ? '+' : ''}${Number(p.value).toFixed(1)}/mo` : '—',
      cellStyle: (p: any) => {
        const v = Number(p.value ?? 0)
        if (p.value == null) return undefined
        if (v > 2) return { color: '#ef4444', fontWeight: '600' }
        if (v < -2) return { color: '#22c55e', fontWeight: '600' }
        return undefined
      },
    },
  ], [])

  if (!data.length) return <p className="text-sm text-muted-foreground py-4 text-center">No employees {label}</p>

  return (
    <div className={cn('w-full staff-mix-ag-grid', isDark ? 'ag-theme-quartz-dark' : 'ag-theme-quartz')} style={{ height: 300 }}>
      <AgGridReact
        ref={gridRef}
        rowData={data}
        columnDefs={colDefs}
        defaultColDef={defaultColDef}
        getRowId={(p) => p.data.employee_id}
        theme="legacy"
        animateRows
        suppressRowClickSelection
        overlayNoRowsTemplate={`No employees ${label}`}
      />
    </div>
  )
}

// ── Employee Explorer Grid (AG Grid) ────────────────────────────

function EmployeeExplorerGrid({ data, isDark }: {
  data: EmployeeTvT[]
  isDark: boolean
}) {
  const gridRef = useRef<AgGridReact | null>(null)
  const defaultColDef = useMemo<ColDef>(() => ({
    sortable: true,
    filter: true,
    floatingFilter: true,
    resizable: true,
    suppressHeaderMenuButton: false,
  }), [])
  const colDefs = useMemo<ColDef[]>(() => [
    { field: 'personnel_number', headerName: 'Employee #', width: 110, filter: 'agTextColumnFilter' },
    { field: 'office_name', headerName: 'Venue', flex: 1, filter: 'agTextColumnFilter' },
    {
      field: 'current_balance', headerName: 'Balance', width: 100, type: 'numericColumn',
      filter: 'agNumberColumnFilter',
      valueFormatter: (p: ValueFormatterParams) => formatHours(p.value),
      cellStyle: (p: any) => {
        const v = Number(p.value ?? 0)
        if (v > SAFE_UPPER) return { backgroundColor: 'rgba(239, 68, 68, 0.18)', fontWeight: '600' }
        if (v < SAFE_LOWER) return { backgroundColor: 'rgba(245, 158, 11, 0.15)', fontWeight: '600' }
        return undefined
      },
    },
    {
      field: 'period_change', headerName: 'Change', width: 85, type: 'numericColumn',
      filter: 'agNumberColumnFilter',
      valueFormatter: (p: ValueFormatterParams) => p.value != null ? formatHours(p.value) : '—',
      cellStyle: (p: any) => {
        const v = Number(p.value ?? 0)
        if (p.value == null) return undefined
        const intensity = Math.min(Math.abs(v) / 8, 1)
        if (v > 0) return { backgroundColor: `rgba(239, 68, 68, ${0.12 + intensity * 0.38})`, fontWeight: Math.abs(v) >= 4 ? '600' : 'normal' }
        if (v < 0) return { backgroundColor: `rgba(16, 185, 129, ${0.12 + intensity * 0.38})`, fontWeight: Math.abs(v) >= 4 ? '600' : 'normal' }
        return undefined
      },
    },
    {
      field: 'avg_monthly_change', headerName: 'Avg Δ/mo', width: 95, type: 'numericColumn',
      filter: 'agNumberColumnFilter',
      valueFormatter: (p: ValueFormatterParams) => p.value != null ? `${p.value > 0 ? '+' : ''}${Number(p.value).toFixed(1)}` : '—',
    },
    {
      field: 'z_score', headerName: 'Z-Score', width: 85, type: 'numericColumn',
      headerTooltip: 'Z-Score = (balance − mean) / std dev. Measures how far an employee deviates from the company average. |z| > 2 = statistical outlier.',
      filter: 'agNumberColumnFilter',
      valueFormatter: (p: ValueFormatterParams) => p.value != null ? Number(p.value).toFixed(2) : '—',
      cellStyle: (p: any) => {
        const v = Math.abs(Number(p.value ?? 0))
        if (v > 2) return { backgroundColor: 'rgba(168, 85, 247, 0.18)', fontWeight: '600' }
        return undefined
      },
    },
    {
      field: 'time_to_risk', headerName: 'TTR', width: 70, type: 'numericColumn',
      headerTooltip: 'Time-to-Risk: estimated months until balance exceeds +40 hours, based on average monthly growth.',
      filter: 'agNumberColumnFilter',
      valueFormatter: (p: ValueFormatterParams) => p.value != null ? `${p.value}mo` : '—',
      cellStyle: (p: any) => {
        const v = Number(p.value ?? 999)
        if (v <= 3) return { backgroundColor: 'rgba(239, 68, 68, 0.18)', fontWeight: '600' }
        if (v <= 6) return { backgroundColor: 'rgba(249, 115, 22, 0.12)', fontWeight: 'normal' }
        return undefined
      },
    },
    {
      field: 'trend', headerName: 'Trend', width: 70,
      filter: 'agTextColumnFilter',
      cellRenderer: (p: any) => {
        const v = p.value
        if (v === 'up') return <span className="text-red-500 font-semibold">↑</span>
        if (v === 'down') return <span className="text-emerald-500 font-semibold">↓</span>
        if (v === 'stable') return <span className="text-muted-foreground">→</span>
        return <span className="text-muted-foreground">—</span>
      },
    },
    {
      field: 'risk_status', headerName: 'Status', width: 95,
      filter: 'agTextColumnFilter',
      cellRenderer: (p: any) => {
        const v = p.value as RiskStatus
        if (v === 'high') return <span className="inline-flex items-center rounded-full bg-red-100 dark:bg-red-900/30 px-2 py-0.5 text-xs font-medium text-red-700 dark:text-red-300">High</span>
        if (v === 'negative') return <span className="inline-flex items-center rounded-full bg-amber-100 dark:bg-amber-900/30 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">Negative</span>
        return <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">Normal</span>
      },
    },
  ], [])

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
          rowData={data}
          columnDefs={colDefs}
          defaultColDef={defaultColDef}
          getRowId={(p) => p.data.employee_id}
          theme="legacy"
          animateRows
          suppressRowClickSelection
          pagination={false}
          enableCellTextSelection
          overlayNoRowsTemplate="No data available"
        />
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
        <span>{data.length} records</span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="h-6 text-xs" onClick={resetFilters}>Reset filters</Button>
          <Button variant="outline" size="sm" className="h-6 text-xs" onClick={clearSorting}>Clear sorting</Button>
        </div>
      </div>
    </div>
  )
}

// ── Compact metric pill for secondary KPI strip ─────────────────

function MetricPill({ icon: Icon, label, value, danger, warn, tip }: {
  icon: React.ElementType; label: string; value: string | number; danger?: boolean; warn?: boolean; tip?: string
}) {
  const inner = (
    <span className={cn('inline-flex items-center gap-1.5', tip && 'cursor-help')}>
      <Icon className={cn('h-3.5 w-3.5', {
        'text-muted-foreground': !danger && !warn,
        'text-red-500': danger,
        'text-orange-500': warn && !danger,
      })} />
      <span className="text-muted-foreground">{label}</span>
      <span className={cn('font-semibold tabular-nums', {
        'text-red-500': danger,
        'text-orange-500': warn && !danger,
      })}>{value}</span>
    </span>
  )
  if (!tip) return inner
  return (
    <Tooltip>
      <TooltipTrigger asChild>{inner}</TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-xs text-xs">{tip}</TooltipContent>
    </Tooltip>
  )
}

// ── Main TvT Page ───────────────────────────────────────────────

export function TvTPage({ onBack }: { onBack: () => void }) {
  const isDark = useIsDark()
  const chartTheme = isDark ? 'ag-default-dark' : 'ag-default'
  const [venueFilter, setVenueFilter] = useState<string>('all')
  const [exporting, setExporting] = useState(false)

  const { data: rawData, isLoading, error } = useQuery({
    queryKey: ['cumulative-balances'],
    queryFn: () => apiClient.workforce.getCumulativeBalances(),
    staleTime: STALE,
  })

  const allRecords: CumulativeRecord[] = rawData?.data ?? []
  const employeeTvT = useMemo(() => computeEmployeeTvT(allRecords), [allRecords])
  const systemDrift = useMemo(() => computeSystemDrift(allRecords), [allRecords])

  const venues = useMemo(() => {
    const set = new Set(employeeTvT.map((e) => e.office_name))
    return Array.from(set).sort()
  }, [employeeTvT])

  const filtered = useMemo(() => {
    if (venueFilter === 'all') return employeeTvT
    return employeeTvT.filter((e) => e.office_name === venueFilter)
  }, [employeeTvT, venueFilter])

  // ── KPI computations ──
  const totalBalance = useMemo(() => filtered.reduce((s, e) => s + e.current_balance, 0), [filtered])
  const avgBalance = filtered.length > 0 ? totalBalance / filtered.length : 0
  const highRiskCount = useMemo(() => filtered.filter((e) => e.risk_status === 'high').length, [filtered])
  const negativeCount = useMemo(() => filtered.filter((e) => e.risk_status === 'negative').length, [filtered])
  const rapidGainCount = useMemo(() => filtered.filter((e) => (e.period_change ?? 0) > 10).length, [filtered])
  const safePercentage = filtered.length > 0
    ? ((filtered.length - highRiskCount - negativeCount) / filtered.length * 100).toFixed(0)
    : '—'
  const negativeBalancePct = filtered.length > 0
    ? (filtered.filter((e) => e.current_balance < 0).length / filtered.length * 100).toFixed(0)
    : '—'

  const statisticalOutlierCount = useMemo(
    () => filtered.filter((e) => e.z_score !== null && Math.abs(e.z_score) > 2).length,
    [filtered]
  )
  const volatility = useMemo(() => {
    const changes = filtered.filter((e) => e.period_change !== null).map((e) => e.period_change!)
    if (changes.length < 2) return null
    const mean = changes.reduce((s, c) => s + c, 0) / changes.length
    const variance = changes.reduce((s, c) => s + (c - mean) ** 2, 0) / changes.length
    return Math.round(Math.sqrt(variance) * 10) / 10
  }, [filtered])
  const totalNegativeBalance = useMemo(
    () => Math.round(filtered.filter((e) => e.current_balance < 0).reduce((s, e) => s + e.current_balance, 0) * 10) / 10,
    [filtered]
  )
  const deepNegativeCount = useMemo(() => filtered.filter((e) => e.current_balance < -40).length, [filtered])

  // ── HR Risk Matrix data ──
  const riskMatrixData = useMemo(() => {
    return filtered
      .filter((e) => e.period_change !== null)
      .map((e) => ({
        name: e.personnel_number,
        balance: e.current_balance,
        change: e.period_change!,
        absBalance: Math.max(Math.abs(e.current_balance), 3),
        venue: e.office_name,
      }))
  }, [filtered])

  // ── Change bar chart: top 12 biggest movers by absolute change ──
  const changeBarData = useMemo(() => {
    const withChange = filtered.filter((e) => e.period_change !== null && e.period_change !== 0)
    return [...withChange]
      .sort((a, b) => Math.abs(b.period_change!) - Math.abs(a.period_change!))
      .slice(0, 12)
      .sort((a, b) => b.period_change! - a.period_change!)
      .map((e) => ({ name: e.personnel_number, change: Math.round(e.period_change! * 10) / 10 }))
  }, [filtered])

  // ── Distribution data (zero-balance excluded) ──
  const nonZeroFiltered = useMemo(() => filtered.filter((e) => e.current_balance !== 0), [filtered])
  const zeroBalanceCount = filtered.length - nonZeroFiltered.length

  const distributionData = useMemo(() => {
    const buckets = [
      { label: '< -40', min: -Infinity, max: -40 },
      { label: '-40 to -20', min: -40, max: -20 },
      { label: '-20 to -10', min: -20, max: -10 },
      { label: '-10 to 0', min: -10, max: 0 },
      { label: '0 to 10', min: 0, max: 10 },
      { label: '10 to 20', min: 10, max: 20 },
      { label: '20 to 40', min: 20, max: 40 },
      { label: '> 40', min: 40, max: Infinity },
    ]
    return buckets.map((b) => ({
      bucket: b.label,
      count: nonZeroFiltered.filter((e) => e.current_balance >= b.min && e.current_balance < b.max).length,
      fill: b.min >= 40 ? '#ef4444' : b.max <= -10 ? '#f97316' : '#6366f1',
    }))
  }, [nonZeroFiltered])

  // ── Venue data ──
  const venueData = useMemo(() => {
    const byVenue = new Map<string, EmployeeTvT[]>()
    for (const e of employeeTvT) {
      if (!byVenue.has(e.office_name)) byVenue.set(e.office_name, [])
      byVenue.get(e.office_name)!.push(e)
    }
    return Array.from(byVenue.entries())
      .map(([venue, emps]) => {
        const balances = emps.map((e) => e.current_balance)
        const changes = emps.filter((e) => e.period_change !== null).map((e) => e.period_change!)
        const outside = emps.filter((e) => e.risk_status !== 'normal').length
        return {
          venue,
          avg: Math.round((balances.reduce((s, v) => s + v, 0) / balances.length) * 10) / 10,
          total: Math.round(balances.reduce((s, v) => s + v, 0) * 10) / 10,
          count: balances.length,
          avgChange: changes.length > 0 ? Math.round((changes.reduce((s, v) => s + v, 0) / changes.length) * 10) / 10 : null,
          pctOutside: emps.length > 0 ? Math.round((outside / emps.length) * 100) : 0,
        }
      })
      .sort((a, b) => a.avg - b.avg)
  }, [employeeTvT])

  // ── Time-to-risk employees ──
  const timeToRiskEmployees = useMemo(
    () => filtered
      .filter((e) => e.time_to_risk !== null && e.time_to_risk <= 12)
      .sort((a, b) => (a.time_to_risk ?? 999) - (b.time_to_risk ?? 999))
      .slice(0, 15),
    [filtered]
  )

  // ── Outlier lists ──
  const highRiskEmployees = useMemo(
    () => filtered.filter((e) => e.risk_status === 'high').sort((a, b) => b.current_balance - a.current_balance).slice(0, 20),
    [filtered]
  )
  const negativeEmployees = useMemo(
    () => filtered.filter((e) => e.risk_status === 'negative').sort((a, b) => a.current_balance - b.current_balance).slice(0, 20),
    [filtered]
  )

  // ── Auto-generated insights ──
  const insights = useMemo(() => {
    const items: string[] = []
    if (negativeCount > 0) items.push(`${negativeCount} employees below ${SAFE_LOWER} hours (negative balance risk)`)
    if (highRiskCount > 0) items.push(`${highRiskCount} employees above +${SAFE_UPPER} hours (high TvT risk)`)
    if (deepNegativeCount > 0) items.push(`${deepNegativeCount} employees below -40 hours — possible contract/scheduling issues`)

    const latestDrift = systemDrift.length > 0 ? systemDrift[systemDrift.length - 1] : null
    if (latestDrift) {
      if (latestDrift.avgChange > 1) items.push(`System accumulating: avg ${formatHours(latestDrift.avgChange)} change per employee this period`)
      else if (latestDrift.avgChange < -1) items.push(`System reducing: avg ${formatHours(latestDrift.avgChange)} change per employee this period`)
      items.push(`${latestDrift.pctOutside}% of employees currently outside safe range (${SAFE_LOWER} to +${SAFE_UPPER})`)
    }

    const ttr3 = filtered.filter((e) => e.time_to_risk !== null && e.time_to_risk <= 3).length
    if (ttr3 > 0) items.push(`${ttr3} employee${ttr3 > 1 ? 's' : ''} projected to exceed +${SAFE_UPPER} within 3 months`)

    if (statisticalOutlierCount > 0) items.push(`${statisticalOutlierCount} statistical outlier${statisticalOutlierCount > 1 ? 's' : ''} detected (|z-score| > 2)`)

    const worstVenue = venueData.length > 0 ? venueData[venueData.length - 1] : null
    if (worstVenue && worstVenue.avg > 10) items.push(`${worstVenue.venue} has highest avg TvT: ${formatHours(worstVenue.avg)} per employee`)

    if (totalNegativeBalance < -1000) items.push(`Total negative balance: ${formatHours(totalNegativeBalance)} — write-off risk if employees leave`)

    return items
  }, [filtered, negativeCount, highRiskCount, deepNegativeCount, systemDrift, statisticalOutlierCount, venueData, totalNegativeBalance])

  // ── Excel export ──
  const handleExportExcel = useCallback(async () => {
    setExporting(true)
    try {
      const personnelNumbers = filtered.map((e) => e.personnel_number).filter(Boolean)
      let nameMap: Record<string, { first_name?: string; insertion?: string; last_name?: string }> = {}
      if (personnelNumbers.length > 0) {
        try {
          const resolved = await apiClient.workforce.resolveEmployeeExportNames(personnelNumbers)
          nameMap = resolved.names ?? {}
        } catch { /* proceed without names */ }
      }

      const formatName = (pn: string): string => {
        const entry = nameMap[pn]
        if (!entry) return ''
        return [entry.first_name, entry.insertion, entry.last_name].filter(Boolean).join(' ')
      }

      const headers = ['Vestiging', 'Personeelsnummer', 'Naam', 'TvT Saldo (uren)', 'Vorige periode', 'Verandering', 'Gem. Δ/maand', 'Trend', 'Z-Score', 'Maanden tot +40', 'Verlofuren', 'Compensatieuren', 'Periode', 'Status']
      const rows = filtered.map((e) => [
        e.office_name,
        e.personnel_number,
        formatName(e.personnel_number) || '',
        e.current_balance,
        e.previous_balance ?? '',
        e.period_change ?? '',
        e.avg_monthly_change ?? '',
        e.trend === 'up' ? '↑' : e.trend === 'down' ? '↓' : e.trend === 'stable' ? '→' : '',
        e.z_score ?? '',
        e.time_to_risk ?? '',
        e.cumm_holiday_hours,
        e.cumm_compensation_hours,
        e.current_period,
        e.risk_status === 'high' ? 'Hoog risico' : e.risk_status === 'negative' ? 'Negatief' : 'Normaal',
      ])

      const ws = XLSX.utils.aoa_to_sheet([headers, ...rows])
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'TvT Analyse')
      XLSX.writeFile(wb, `tvt-export-${new Date().toISOString().slice(0, 10)}.xlsx`)
    } finally {
      setExporting(false)
    }
  }, [filtered])

  if (isLoading) {
    return (
      <div className="space-y-8">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack}><ArrowLeft className="h-4 w-4" /></Button>
          <div>
            <h2 className="text-lg font-semibold">TvT — Over & Under Hours Analysis</h2>
            <p className="text-sm text-muted-foreground">Loading cumulative balances...</p>
          </div>
        </div>
        <div className="space-y-4 animate-pulse">
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
            {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-24 rounded-lg bg-muted" />)}
          </div>
          <div className="h-64 rounded-lg bg-muted" />
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="space-y-8">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack}><ArrowLeft className="h-4 w-4" /></Button>
          <div>
            <h2 className="text-lg font-semibold">TvT — Over & Under Hours Analysis</h2>
          </div>
        </div>
        <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive">
          Failed to load cumulative balance data. Please try again.
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-8">
      {/* ── Header ── */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack}><ArrowLeft className="h-4 w-4" /></Button>
          <div>
            <h2 className="text-lg font-semibold">TvT — Over & Under Hours Analysis</h2>
            <p className="text-sm text-muted-foreground">
              Cumulative overtime, holiday, and compensation balances &middot; {employeeTvT.length} employees
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Select value={venueFilter} onValueChange={setVenueFilter}>
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="All venues" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All venues</SelectItem>
              {venues.map((v) => <SelectItem key={v} value={v}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={handleExportExcel} disabled={exporting}>
            {exporting ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <FileDown className="h-4 w-4 mr-1" />}
            Export Excel
          </Button>
        </div>
      </div>

      {/* ── 1. KPIs: Primary cards + compact secondary strip ── */}
      <div className="space-y-3">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KPICard title="Total TvT Balance" value={formatHours(totalBalance)} subtitle="All employees combined" icon={Clock} />
          <KPICard title="Average TvT" value={formatHours(avgBalance)} subtitle="Per employee" icon={Users} />
          <KPICard title="% Safe Range" value={`${safePercentage}%`} subtitle={`${SAFE_LOWER} to +${SAFE_UPPER} hrs`} icon={ShieldCheck} />
          <KPICard title="Total Negative" value={formatHours(totalNegativeBalance)} subtitle="Write-off risk" icon={BarChart3} variant={totalNegativeBalance < -500 ? 'danger' : undefined} />
        </div>

        <TooltipProvider delayDuration={200}>
          <div className="rounded-lg border bg-card px-4 py-2.5 flex flex-wrap items-center gap-x-6 gap-y-1.5 text-sm">
            <MetricPill icon={AlertTriangle} label={`>${SAFE_UPPER}h`} value={highRiskCount} danger={highRiskCount > 0} tip={`Employees with balance above +${SAFE_UPPER} hours (policy high-risk threshold)`} />
            <MetricPill icon={TrendingDown} label={`<${SAFE_LOWER}h`} value={negativeCount} warn={negativeCount > 0} tip={`Employees with balance below ${SAFE_LOWER} hours (negative risk threshold)`} />
            <MetricPill icon={AlertTriangle} label="<-40h" value={deepNegativeCount} danger={deepNegativeCount > 0} tip="Employees below -40 hours — often indicates contract or scheduling issues" />
            <MetricPill icon={TrendingUp} label="Rapid gain" value={rapidGainCount} warn={rapidGainCount > 0} tip="Employees gaining more than +10 hours this period" />
            <span className="hidden lg:inline text-border">|</span>
            <MetricPill icon={Zap} label="Outliers" value={statisticalOutlierCount} warn={statisticalOutlierCount > 0} tip="Statistical outliers: employees with |z-score| > 2. Z-score = (balance − mean) / std dev. Detects unusual balances even within the safe range." />
            <MetricPill icon={Target} label="Approaching +40" value={timeToRiskEmployees.length} warn={timeToRiskEmployees.length > 0} tip={`Employees projected to exceed +${SAFE_UPPER} within 12 months based on avg monthly growth rate`} />
            <MetricPill icon={Activity} label="Volatility" value={volatility !== null ? volatility.toFixed(1) : '—'} tip="Standard deviation of period-over-period changes across all employees. High volatility suggests inconsistent scheduling." />
            <MetricPill icon={Users} label="% Negative" value={`${negativeBalancePct}%`} tip="Percentage of employees with a negative TvT balance (owe hours)" />
          </div>
        </TooltipProvider>
      </div>

      {/* ── 2. HR Risk Matrix (main analytical chart) ── */}
      <div className="rounded-lg border bg-card">
        <div className="px-4 py-3 border-b">
          <h3 className="text-base font-medium">HR Risk Matrix — Balance vs Change</h3>
          <p className="text-sm text-muted-foreground">
            X = period change, Y = current balance &middot; Quadrants: <span className="text-red-400">dangerous</span> (high + growing),
            <span className="text-orange-400"> emerging</span> (low + growing fast),
            <span className="text-emerald-400"> recovering</span> (high + shrinking),
            <span className="text-indigo-400"> safe</span> (low + stable)
          </p>
        </div>
        <div className="p-4">
          <RiskMatrixChart data={riskMatrixData} chartTheme={chartTheme} />
        </div>
      </div>

      {/* ── 3. Change Analysis + Distribution ── */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 rounded-lg border bg-card">
          <div className="px-4 py-3 border-b">
            <h3 className="text-base font-medium">Biggest Movers This Period</h3>
            <p className="text-sm text-muted-foreground">
              Top 12 by absolute change
              &middot; <span className="text-red-400">red</span> gaining &gt;+10
              &middot; <span className="text-orange-400">orange</span> +5–10
              &middot; <span className="text-emerald-400">green</span> reducing
            </p>
          </div>
          <div className="p-4">
            <ChangeAnalysisChart data={changeBarData} chartTheme={chartTheme} />
          </div>
        </div>

        <div className="lg:col-span-2 rounded-lg border bg-card">
          <div className="px-4 py-3 border-b">
            <h3 className="text-base font-medium">Balance Distribution</h3>
            <p className="text-sm text-muted-foreground">
              <span className="text-orange-400">■</span> &lt;-10
              &middot; <span className="text-indigo-400">■</span> safe zone
              &middot; <span className="text-red-400">■</span> &gt;+40
              {zeroBalanceCount > 0 && <> &middot; {zeroBalanceCount} with 0 excluded</>}
            </p>
          </div>
          <div className="p-4">
            <DistributionChart data={distributionData} chartTheme={chartTheme} />
          </div>
        </div>
      </div>

      {/* ── 4. System Drift: Structural trend detection ── */}
      <div className="rounded-lg border bg-card">
        <div className="px-4 py-3 border-b">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-base font-medium">System Drift</h3>
          </div>
          <p className="text-sm text-muted-foreground">
            <span className="text-red-400/70">Bars</span> = avg change per employee per period &middot;
            <span className="text-orange-400"> Line</span> = % employees outside safe range
          </p>
        </div>
        <div className="p-4">
          <SystemDriftChart data={systemDrift} chartTheme={chartTheme} />
        </div>
      </div>

      {/* ── 5. Insight Box ── */}
      <InsightBox insights={insights} />

      {/* ── 6. Venue Pressure Analysis ── */}
      <div className="rounded-lg border bg-card">
        <div className="px-4 py-3 border-b">
          <h3 className="text-base font-medium">Venue Pressure Analysis</h3>
          <p className="text-sm text-muted-foreground">
            Avg balance, accumulation pressure (avg change), and % employees at risk per location
          </p>
        </div>
        <div className="p-4">
          <VenueGrid data={venueData} isDark={isDark} />
        </div>
      </div>

      {/* ── 7. Time-to-Risk Prediction ── */}
      {timeToRiskEmployees.length > 0 && (
        <div className="rounded-lg border bg-card">
          <div className="px-4 py-3 border-b">
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-orange-500" />
              <h3 className="text-base font-medium">Time-to-Risk — Approaching +{SAFE_UPPER} Hours</h3>
            </div>
            <p className="text-sm text-muted-foreground">
              Employees projected to exceed +{SAFE_UPPER} within 12 months based on avg monthly growth
            </p>
          </div>
          <div className="p-4">
            <TimeToRiskGrid data={timeToRiskEmployees} isDark={isDark} />
          </div>
        </div>
      )}

      {/* ── 8. Outlier Tables ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-lg border bg-card">
          <div className="px-4 py-3 border-b">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-red-500" />
              <h3 className="text-base font-medium">High Balance (&gt; +{SAFE_UPPER} hrs)</h3>
            </div>
            <p className="text-sm text-muted-foreground">{highRiskEmployees.length} employees</p>
          </div>
          <div className="p-4">
            <OutlierGrid data={highRiskEmployees} isDark={isDark} label="above threshold" />
          </div>
        </div>

        <div className="rounded-lg border bg-card">
          <div className="px-4 py-3 border-b">
            <div className="flex items-center gap-2">
              <TrendingDown className="h-4 w-4 text-orange-500" />
              <h3 className="text-base font-medium">Negative Balance (&lt; {SAFE_LOWER} hrs)</h3>
            </div>
            <p className="text-sm text-muted-foreground">{negativeEmployees.length} employees</p>
          </div>
          <div className="p-4">
            <OutlierGrid data={negativeEmployees} isDark={isDark} label="below threshold" />
          </div>
        </div>
      </div>

      {/* ── 9. Employee Explorer ── */}
      <div className="rounded-lg border bg-card">
        <div className="px-4 py-3 border-b">
          <h3 className="text-base font-medium">Employee Explorer</h3>
          <p className="text-sm text-muted-foreground">Full filterable overview &middot; {filtered.length} employees &middot; Use column filters to search</p>
        </div>
        <div className="p-4">
          <EmployeeExplorerGrid data={filtered} isDark={isDark} />
        </div>
      </div>
    </div>
  )
}

export default function StaffInsightsAnalysisTvTPage() {
  return <StaffInsightsView />
}
