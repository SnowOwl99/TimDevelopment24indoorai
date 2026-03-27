'use client'

import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { AgGridReact } from 'ag-grid-react'
import type { ColDef } from 'ag-grid-community'
import '@/lib/ag-grid-setup'
import { DEFAULT_COL_DEF } from '@/lib/ag-grid-setup'
import 'ag-grid-community/styles/ag-grid.css'
import 'ag-grid-community/styles/ag-theme-quartz.css'
import { useTranslation } from 'react-i18next'
import { useIsDark } from '@/hooks/useIsDark'
import { useFinanceContext } from '../../finance-layout'
import { exactAnalyticsApi, type OpenInvoice } from '@/lib/api/exact-analytics'
import { formatCurrency, formatDate, formatNumber, formatPercentage } from '@/lib/formatting'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Download } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  buildICChecker,
  buildCanonicalDivisionLabel,
  buildCanonicalDivisionNameMap,
  detectCountry,
  normalizeDivisionCode,
} from '../../creditor-helpers'

// --- Bucket Definitions ---
const ARREARS_BUCKETS = [
  { key: '>90', label: '>90', min: 91, max: Infinity },
  { key: '61-90', label: '61-90', min: 61, max: 90 },
  { key: '31-60', label: '31-60', min: 31, max: 60 },
  { key: '8-30', label: '8-30', min: 8, max: 30 },
  { key: '1-7', label: '1-7', min: 1, max: 7 },
]

const FUTURE_BUCKETS = [
  { key: '0-6', label: '0-6', min: 0, max: 6 },
  { key: '7-13', label: '7-13', min: 7, max: 13 },
  { key: '14-20', label: '14-20', min: 14, max: 20 },
  { key: '21-27', label: '21-27', min: 21, max: 27 },
  { key: '28-34', label: '28-34', min: 28, max: 34 },
  { key: '35-41', label: '35-41', min: 35, max: 41 },
  { key: '42-48', label: '42-48', min: 42, max: 48 },
  { key: '49-55', label: '49-55', min: 49, max: 55 },
  { key: '56-62', label: '56-62', min: 56, max: 62 },
  { key: '63-69', label: '63-69', min: 63, max: 69 },
  { key: '70-76', label: '70-76', min: 70, max: 76 },
  { key: '77-83', label: '77-83', min: 77, max: 83 },
  { key: '84-90', label: '84-90', min: 84, max: 90 },
  { key: '>90_future', label: '>90', min: 91, max: Infinity },
]

export default function CreditorsAgingPage() {
  const { t } = useTranslation()
  const isDark = useIsDark()
  const { divisionIds, divisions } = useFinanceContext()
  const gridRef = useRef<AgGridReact>(null)

  const [invoices, setInvoices] = useState<OpenInvoice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pinnedTotals, setPinnedTotals] = useState<any[] | undefined>(undefined)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    const filters: Record<string, string> = { limit: '5000' }
    if (divisionIds) filters.division_ids = divisionIds
    // Fetch all payables, no IC filter at API level
    exactAnalyticsApi.getOpenPayables(filters).then((res) => {
      if (!cancelled) {
        setInvoices(res.data ?? [])
        setLoading(false)
      }
    }).catch((err) => {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : 'Failed to load aging data')
        setLoading(false)
      }
    })
    return () => { cancelled = true }
  }, [divisionIds])

  const divisionLookup = useMemo(() => {
    const map = new Map<number, string>()
    for (const d of divisions) {
      const n = normalizeDivisionCode(d.DivisionCode)
      if (n != null) map.set(n, d.DivisionName)
    }
    return map
  }, [divisions])

  const checkIC = useMemo(
    () => buildICChecker(Array.from(divisionLookup.values())),
    [divisionLookup],
  )

  const canonicalDivisionNames = useMemo(
    () => buildCanonicalDivisionNameMap(invoices, divisions),
    [invoices, divisions],
  )

  const enrichedData = useMemo(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    return invoices.map(inv => {
      const ic = checkIC(inv.AccountName || '')
      const code = normalizeDivisionCode(inv.DivisionCode)
      const divName = code != null ? (canonicalDivisionNames.get(code) ?? String(code)) : ''
      const divisionLabel = buildCanonicalDivisionLabel(inv.DivisionCode, canonicalDivisionNames)

      let daysToDue = 0
      let bucketKey = ''
      let bucketLabel = ''

      if (inv.DueDate) {
        const due = new Date(inv.DueDate)
        due.setHours(0, 0, 0, 0)
        daysToDue = Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
        
        if (daysToDue < 0) {
          const overdue = Math.abs(daysToDue)
          const b = ARREARS_BUCKETS.find(b => overdue >= b.min && overdue <= b.max)
          bucketKey = b?.key || ''
          bucketLabel = b ? `Arrears ${b.label}` : ''
        } else {
          const b = FUTURE_BUCKETS.find(b => daysToDue >= b.min && daysToDue <= b.max)
          bucketKey = b?.key || ''
          bucketLabel = b ? `Due ${b.label}` : ''
        }
      }

      return {
        ...inv,
        _isIC: ic,
        _category: ic ? 'IC' : 'Trade',
        _DivisionName: divisionLabel,
        _Country: detectCountry(divName),
        _daysToDue: daysToDue,
        _bucketKey: bucketKey,
        _agingBucket: bucketLabel,
      }
    })
  }, [invoices, checkIC, canonicalDivisionNames])

  // --- KPIs ---
  const kpis = useMemo(() => {
    let totalAmt = 0
    let overdueAmt = 0
    let dueThisWeekAmt = 0
    let dueThisWeekCount = 0
    let under3kCount = 0
    const creditorsMap = new Map<string, number>()

    for (const row of enrichedData) {
      const amt = Number(row.Amount) || 0
      totalAmt += amt
      
      if (row._daysToDue < 0) overdueAmt += amt
      if (row._daysToDue >= 0 && row._daysToDue <= 7) {
        dueThisWeekAmt += amt
        dueThisWeekCount++
      }
      if (Math.abs(amt) < 3000) under3kCount++

      creditorsMap.set(row.AccountCode, (creditorsMap.get(row.AccountCode) || 0) + amt)
    }

    const uniqueCreditors = creditorsMap.size
    const overduePct = totalAmt ? (overdueAmt / totalAmt) * 100 : 0
    const under3kPct = enrichedData.length ? (under3kCount / enrichedData.length) * 100 : 0

    const sortedCreditors = Array.from(creditorsMap.values()).sort((a, b) => b - a)
    const top10Amt = sortedCreditors.slice(0, 10).reduce((s, a) => s + a, 0)
    const top10Pct = totalAmt ? (top10Amt / totalAmt) * 100 : 0

    return {
      totalAmt,
      uniqueCreditors,
      invoiceCount: enrichedData.length,
      overdueAmt,
      overduePct,
      dueThisWeekAmt,
      dueThisWeekCount,
      under3kCount,
      under3kPct,
      top10Pct,
    }
  }, [enrichedData])

  // --- Pivot Table Data ---
  const pivotData = useMemo(() => {
    const trade: Record<string, number> = {}
    const ic: Record<string, number> = {}
    let tradeTotal = 0
    let icTotal = 0

    for (const row of enrichedData) {
      const amt = Number(row.Amount) || 0
      const key = row._bucketKey
      if (!key) continue

      if (row._isIC) {
        ic[key] = (ic[key] || 0) + amt
        icTotal += amt
      } else {
        trade[key] = (trade[key] || 0) + amt
        tradeTotal += amt
      }
    }

    return { trade, ic, tradeTotal, icTotal }
  }, [enrichedData])

  const fmtSummary = (val: number) => {
    if (!val || Math.abs(val) < 0.5) return '-'
    const formatted = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 0 }).format(Math.abs(val))
    return val < 0 ? `(${formatted})` : formatted
  }

  // --- AG Grid ---
  const calculateTotals = useCallback(() => {
    if (!gridRef.current?.api) return
    const totals = new Map<string, number>()
    let hasRows = false

    gridRef.current.api.forEachNodeAfterFilter((node) => {
      if (node.data) {
        hasRows = true
        const currency = node.data.CurrencyCode || 'EUR'
        totals.set(currency, (totals.get(currency) || 0) + (Number(node.data.Amount) || 0))
      }
    })

    if (!hasRows) {
      setPinnedTotals(undefined)
      return
    }

    const newPinned = Array.from(totals.entries()).map(([currency, amount]) => ({
      AccountName: `Subtotal (${currency})`,
      Amount: amount,
      CurrencyCode: currency,
    }))
    setPinnedTotals(newPinned)
  }, [])

  const columnDefs = useMemo<ColDef<any>[]>(() => [
    { field: '_Country', headerName: 'Country', minWidth: 85 },
    { field: '_DivisionName', headerName: 'Division', minWidth: 180 },
    { field: 'AccountCode', headerName: 'Account', minWidth: 110 },
    { field: 'AccountName', headerName: 'Name', minWidth: 160, flex: 1 },
    {
      field: 'Amount',
      headerName: 'Amount',
      minWidth: 130,
      type: 'rightAligned',
      valueFormatter: (p) => formatCurrency(p.value, p.data?.CurrencyCode),
      cellStyle: { fontFamily: 'monospace' },
    },
    { field: 'CurrencyCode', headerName: 'Cur.', minWidth: 65 },
    {
      field: 'DueDate',
      headerName: 'Due date',
      minWidth: 110,
      valueFormatter: (p) => formatDate(p.value),
    },
    {
      field: '_daysToDue',
      headerName: 'Days',
      minWidth: 80,
      type: 'rightAligned',
      cellStyle: (p) => {
        const v = Number(p.value)
        if (v < 0) return { color: '#dc2626', fontWeight: 'bold' }
        if (v > 0) return { color: '#16a34a' }
        return null
      }
    },
    { field: '_agingBucket', headerName: 'Bucket', minWidth: 130 },
    { field: '_category', headerName: 'Type', minWidth: 80 },
    { field: 'InvoiceNumber', headerName: 'Invoice', minWidth: 115 },
    { field: 'Description', headerName: 'Description', minWidth: 160, flex: 1 },
    {
      field: '_isIC',
      headerName: 'IC',
      minWidth: 60,
      cellStyle: (p) => p.value ? { color: '#ea580c', fontWeight: 'bold' } : null,
      valueFormatter: (p) => p.value ? 'IC' : '',
    },
  ], [])

  const handleExport = useCallback(() => {
    gridRef.current?.api?.exportDataAsCsv({ fileName: 'creditors-aging.csv' })
  }, [])

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Creditors Aging Buckets</h2>
          <p className="text-sm text-muted-foreground">
            Aging analysis of open payables across all divisions.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={handleExport}>
          <Download className="h-4 w-4 mr-2" />
          Export CSV
        </Button>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-800 p-4">
          <p className="text-sm text-red-800 dark:text-red-200">{error}</p>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
        <Card className="border-l-4 border-l-primary">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total outstanding</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{loading ? '...' : formatCurrency(kpis.totalAmt)}</div>
            <p className="text-xs text-muted-foreground mt-1">{kpis.invoiceCount} invoices · {kpis.uniqueCreditors} creditors</p>
          </CardContent>
        </Card>
        <Card className="border-l-4 border-l-destructive">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Overdue</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">{loading ? '...' : formatCurrency(kpis.overdueAmt)}</div>
            <p className="text-xs text-muted-foreground mt-1">{formatPercentage(kpis.overduePct)} of total</p>
          </CardContent>
        </Card>
        <Card className="border-l-4 border-l-blue-500">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Due this week</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{loading ? '...' : formatCurrency(kpis.dueThisWeekAmt)}</div>
            <p className="text-xs text-muted-foreground mt-1">{kpis.dueThisWeekCount} invoices</p>
          </CardContent>
        </Card>
        <Card className="border-l-4 border-l-primary">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">&lt; €3K invoices</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{loading ? '...' : formatNumber(kpis.under3kCount)}</div>
            <p className="text-xs text-muted-foreground mt-1">{formatPercentage(kpis.under3kPct)} of all invoices</p>
          </CardContent>
        </Card>
        <Card className={`border-l-4 ${kpis.top10Pct > 80 ? 'border-l-destructive' : 'border-l-muted'}`}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Top 10 concentration</CardTitle>
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold ${kpis.top10Pct > 80 ? 'text-destructive' : ''}`}>
              {loading ? '...' : formatPercentage(kpis.top10Pct)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">of total by top 10 creditors</p>
          </CardContent>
        </Card>
      </div>

      {/* HTML Pivot Table */}
      <div className="rounded-md border overflow-x-auto bg-card">
        <table className="w-full text-sm text-right whitespace-nowrap">
          <thead>
            <tr className="border-b">
              <th className="sticky left-0 z-10 bg-card p-2 text-left font-medium border-r"></th>
              <th className="p-2 font-medium border-r">Total</th>
              <th colSpan={5} className="p-2 font-medium bg-red-50 dark:bg-red-950/30 text-center border-r">In arrears</th>
              <th colSpan={14} className="p-2 font-medium bg-green-50 dark:bg-green-950/30 text-center">Time to due date</th>
            </tr>
            <tr className="border-b bg-muted/50">
              <th className="sticky left-0 z-10 bg-muted/50 p-2 text-left font-medium border-r">Category</th>
              <th className="p-2 font-medium border-r">EUR</th>
              {ARREARS_BUCKETS.map(b => (
                <th key={b.key} className="p-2 font-medium text-red-600 dark:text-red-400">{b.label}</th>
              ))}
              <th className="border-r"></th>
              {FUTURE_BUCKETS.map(b => (
                <th key={b.key} className="p-2 font-medium text-green-600 dark:text-green-400">{b.label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {/* Trade Row */}
            <tr className="hover:bg-muted/50">
              <td className="sticky left-0 z-10 bg-card p-2 text-left border-r">Trade creditors</td>
              <td className="p-2 border-r font-medium">{fmtSummary(pivotData.tradeTotal)}</td>
              {ARREARS_BUCKETS.map(b => {
                const val = pivotData.trade[b.key] || 0
                return <td key={b.key} className={`p-2 ${val > 0 ? 'text-red-600' : val < 0 ? 'text-green-600' : ''}`}>{fmtSummary(val)}</td>
              })}
              <td className="border-r"></td>
              {FUTURE_BUCKETS.map(b => {
                const val = pivotData.trade[b.key] || 0
                return <td key={b.key} className={`p-2 ${val < 0 ? 'text-red-600' : ''}`}>{fmtSummary(val)}</td>
              })}
            </tr>
            {/* IC Row */}
            <tr className="hover:bg-muted/50">
              <td className="sticky left-0 z-10 bg-card p-2 text-left border-r">IC (Intercompany)</td>
              <td className="p-2 border-r font-medium">{fmtSummary(pivotData.icTotal)}</td>
              {ARREARS_BUCKETS.map(b => {
                const val = pivotData.ic[b.key] || 0
                return <td key={b.key} className={`p-2 ${val > 0 ? 'text-red-600' : val < 0 ? 'text-green-600' : ''}`}>{fmtSummary(val)}</td>
              })}
              <td className="border-r"></td>
              {FUTURE_BUCKETS.map(b => {
                const val = pivotData.ic[b.key] || 0
                return <td key={b.key} className={`p-2 ${val < 0 ? 'text-red-600' : ''}`}>{fmtSummary(val)}</td>
              })}
            </tr>
            {/* Total Row */}
            <tr className="hover:bg-muted/50 font-bold border-t-2">
              <td className="sticky left-0 z-10 bg-card p-2 text-left border-r">Total</td>
              <td className="p-2 border-r">{fmtSummary(pivotData.tradeTotal + pivotData.icTotal)}</td>
              {ARREARS_BUCKETS.map(b => {
                const val = (pivotData.trade[b.key] || 0) + (pivotData.ic[b.key] || 0)
                return <td key={b.key} className={`p-2 ${val > 0 ? 'text-red-600' : val < 0 ? 'text-green-600' : ''}`}>{fmtSummary(val)}</td>
              })}
              <td className="border-r"></td>
              {FUTURE_BUCKETS.map(b => {
                const val = (pivotData.trade[b.key] || 0) + (pivotData.ic[b.key] || 0)
                return <td key={b.key} className={`p-2 ${val < 0 ? 'text-red-600' : ''}`}>{fmtSummary(val)}</td>
              })}
            </tr>
          </tbody>
        </table>
      </div>

      {/* AG Grid Detail */}
      <div
        className={cn('w-full staff-mix-ag-grid', isDark ? 'ag-theme-quartz-dark' : 'ag-theme-quartz')}
        style={{ height: 500, width: '100%' }}
      >
        <AgGridReact
          ref={gridRef}
          rowData={enrichedData}
          pinnedBottomRowData={pinnedTotals}
          columnDefs={columnDefs}
          defaultColDef={DEFAULT_COL_DEF}
          getRowId={(p) => p.data?.EntryNumber != null ? `${p.data.DivisionCode}-${p.data.EntryNumber}` : `pinned-${p.data?.CurrencyCode ?? 'row'}`}
          onFilterChanged={calculateTotals}
          onRowDataUpdated={calculateTotals}
          loading={loading}
          pagination
          paginationPageSize={50}
          paginationPageSizeSelector={[50, 100, 250, 500]}
          theme="legacy"
        />
      </div>
    </div>
  )
}
