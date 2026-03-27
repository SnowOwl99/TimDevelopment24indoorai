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
import { formatCurrency, formatDate, formatNumber } from '@/lib/formatting'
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

type IntercompanyFilter = 'all' | 'exclude' | 'only'

export default function CreditorsPage() {
  const { t } = useTranslation()
  const isDark = useIsDark()
  const { divisionIds, divisions } = useFinanceContext()
  const gridRef = useRef<AgGridReact>(null)

  const [creditors, setCreditors] = useState<OpenInvoice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [intercompany, setIntercompany] = useState<IntercompanyFilter>('exclude')
  const [pinnedTotals, setPinnedTotals] = useState<any[] | undefined>(undefined)
  const [filteredCount, setFilteredCount] = useState(0)
  const [totalAmount, setTotalAmount] = useState(0)
  const [icCount, setIcCount] = useState(0)

  const calculateTotals = useCallback(() => {
    if (!gridRef.current?.api) return
    const totals = new Map<string, { amount: number; inTransit: number }>()
    let hasRows = false
    let rowCount = 0
    let sumAmt = 0
    let sumIc = 0

    gridRef.current.api.forEachNodeAfterFilter((node) => {
      if (node.data) {
        hasRows = true
        rowCount++
        const currency = node.data.CurrencyCode || 'EUR'
        const existing = totals.get(currency) ?? { amount: 0, inTransit: 0 }
        const amt = Number(node.data.Amount) || 0
        existing.amount += amt
        sumAmt += amt
        existing.inTransit += Number(node.data.AmountInTransit) || 0
        totals.set(currency, existing)
        if (node.data._isIC) sumIc++
      }
    })

    setFilteredCount(rowCount)
    setTotalAmount(sumAmt)
    setIcCount(sumIc)

    if (!hasRows) {
      setPinnedTotals(undefined)
      return
    }

    const newPinned = Array.from(totals.entries()).map(([currency, sums]) => ({
      DivisionCode: undefined,
      AccountCode: '',
      AccountName: `${t('finance.totalRow', { defaultValue: 'Total' })} (${currency})`,
      InvoiceNumber: null,
      Description: '',
      Amount: sums.amount,
      AmountInTransit: sums.inTransit,
      CurrencyCode: currency,
      InvoiceDate: null,
      DueDate: null,
      DaysOverdue: null,
      YourRef: '',
      EntryNumber: null,
      SnapshotDate: '',
    }))
    setPinnedTotals(newPinned)
  }, [t])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    const filters: Record<string, string> = { limit: '5000' }
    if (divisionIds) filters.division_ids = divisionIds
    if (intercompany !== 'all') filters.intercompany = intercompany
    exactAnalyticsApi.getOpenPayables(filters).then((res) => {
      if (!cancelled) {
        const rows = res.data ?? []
        setCreditors(rows)
        setLoading(false)
      }
    }).catch((err) => {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : 'Failed to load creditors')
        setLoading(false)
      }
    })
    return () => { cancelled = true }
  }, [divisionIds, intercompany])

  const divisionLookup = useMemo(() => {
    const map = new Map<number, string>()
    for (const d of divisions) {
      const n = normalizeDivisionCode(d.DivisionCode)
      if (n != null) map.set(n, d.DivisionName)
    }
    return map
  }, [divisions])

  const canonicalDivisionNames = useMemo(
    () => buildCanonicalDivisionNameMap(creditors, divisions),
    [creditors, divisions],
  )

  const columnDefs = useMemo<ColDef<OpenInvoice>[]>(() => [
    {
      field: '_Country',
      headerName: t('finance.columns.country', { defaultValue: 'Country' }),
      minWidth: 85,
    },
    {
      field: '_DivisionName',
      headerName: t('finance.columns.division', { defaultValue: 'Division' }),
      minWidth: 200,
      filterValueGetter: (p) => {
        const code = normalizeDivisionCode(p.data?.DivisionCode)
        if (code == null) return ''
        const name = canonicalDivisionNames.get(code) ?? String(code)
        return `${name} ${code}`
      },
      filterParams: {
        filterOptions: ['contains', 'notContains', 'equals', 'notEqual', 'startsWith', 'endsWith'],
        defaultOption: 'contains',
        trimInput: true,
        caseSensitive: false,
      },
    },
    { field: 'AccountCode', headerName: t('finance.columns.code', { defaultValue: 'Account' }), minWidth: 120 },
    { field: 'AccountName', headerName: t('finance.columns.name', { defaultValue: 'Name' }), minWidth: 200, flex: 1 },
    {
      field: 'Amount',
      headerName: t('finance.columns.amount', { defaultValue: 'Amount' }),
      minWidth: 130,
      type: 'rightAligned',
      valueFormatter: (p) => formatCurrency(p.value, p.data?.CurrencyCode),
      cellStyle: { fontFamily: 'monospace' },
    },
    { field: 'CurrencyCode', headerName: t('finance.columns.currency', { defaultValue: 'Cur.' }), minWidth: 70 },
    {
      field: 'DueDate',
      headerName: t('finance.paymentPlan.dueDate', { defaultValue: 'Due date' }),
      minWidth: 115,
      valueFormatter: (p) => formatDate(p.value),
    },
    {
      field: 'InvoiceNumber',
      headerName: t('finance.columns.latestInvoice', { defaultValue: 'Invoice' }),
      minWidth: 120,
    },
    {
      field: 'Description',
      headerName: t('finance.paymentPlan.description', { defaultValue: 'Description' }),
      minWidth: 200,
      flex: 1,
    },
    {
      field: '_isIC',
      headerName: t('finance.columns.ic', { defaultValue: 'IC' }),
      minWidth: 60,
      cellStyle: (p) => p.value ? { color: '#ea580c', fontWeight: 'bold' } : null,
      valueFormatter: (p) => p.value ? 'IC' : '',
    },
  ], [t, canonicalDivisionNames])

  const isIC = useMemo(
    () => buildICChecker(Array.from(divisionLookup.values())),
    [divisionLookup],
  )

  const enrichedCreditors = useMemo(() => {
    return creditors.map(c => {
      const code = normalizeDivisionCode(c.DivisionCode)
      const nameForCountry = code != null
        ? (canonicalDivisionNames.get(code) ?? String(code))
        : ''
      const divisionLabel = buildCanonicalDivisionLabel(c.DivisionCode, canonicalDivisionNames)
      return {
        ...c,
        _isIC: isIC(c.AccountName || ''),
        _DivisionName: divisionLabel,
        _Country: detectCountry(nameForCountry),
      }
    })
  }, [creditors, canonicalDivisionNames, isIC])

  // Apply client-side IC filter
  const filteredCreditors = useMemo(() => {
    if (intercompany === 'all') return enrichedCreditors
    if (intercompany === 'exclude') return enrichedCreditors.filter(c => !c._isIC)
    return enrichedCreditors.filter(c => c._isIC)
  }, [enrichedCreditors, intercompany])

  const handleExport = useCallback(() => {
    gridRef.current?.api?.exportDataAsCsv({ fileName: 'open-payables.csv' })
  }, [])

  const icOptions: { value: IntercompanyFilter; label: string }[] = [
    { value: 'all', label: t('finance.intercompany.all', { defaultValue: 'All' }) },
    { value: 'exclude', label: t('finance.intercompany.exclude', { defaultValue: 'Excl. IC' }) },
    { value: 'only', label: t('finance.intercompany.only', { defaultValue: 'IC Only' }) },
  ]

  return (
    <div className="flex flex-col gap-2 min-h-0 w-full max-w-full">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold leading-tight">
            {t('finance.creditors.title', { defaultValue: 'Creditor List' })}
          </h2>
          <p className="text-xs text-muted-foreground leading-snug">
            {t('finance.creditors.subtitle', { defaultValue: 'Open payable invoices from Exact Online.' })}
            {!loading && ` (${creditors.length} invoices)`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <div className="inline-flex rounded-md border border-input bg-background" role="group">
            {icOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setIntercompany(opt.value)}
                className={`px-3 py-1.5 text-xs font-medium first:rounded-l-md last:rounded-r-md transition-colors ${
                  intercompany === opt.value
                    ? 'bg-primary text-primary-foreground'
                    : 'hover:bg-muted'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={handleExport}>
            <Download className="h-4 w-4 mr-2" />
            {t('common.export', { defaultValue: 'Export CSV' })}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <Card className="py-0">
          <CardHeader className="pb-1 pt-3 px-4">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              {t('finance.creditors.shownInvoices', { defaultValue: 'Shown invoices' })}
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-3 pt-0 px-4">
            <div className="text-lg sm:text-xl font-bold tabular-nums">{loading ? '...' : formatNumber(filteredCount)}</div>
            <p className="text-[10px] text-muted-foreground mt-0.5">PayablesList</p>
          </CardContent>
        </Card>
        <Card className="py-0">
          <CardHeader className="pb-1 pt-3 px-4">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              {t('finance.creditors.totalOutstanding', { defaultValue: 'Total outstanding' })}
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-3 pt-0 px-4">
            <div className="text-lg sm:text-xl font-bold tabular-nums">{loading ? '...' : formatCurrency(totalAmount)}</div>
            <p className="text-[10px] text-muted-foreground mt-0.5">EUR</p>
          </CardContent>
        </Card>
        <Card className="py-0">
          <CardHeader className="pb-1 pt-3 px-4">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              {t('finance.creditors.intercompany', { defaultValue: 'Intercompany' })}
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-3 pt-0 px-4">
            <div className="text-lg sm:text-xl font-bold tabular-nums">{loading ? '...' : formatNumber(icCount)}</div>
            <p className="text-[10px] text-muted-foreground mt-0.5">IC entries</p>
          </CardContent>
        </Card>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-800 p-4">
          <p className="text-sm text-red-800 dark:text-red-200">{error}</p>
        </div>
      )}

      <div
        className={cn('w-full staff-mix-ag-grid min-h-0', isDark ? 'ag-theme-quartz-dark' : 'ag-theme-quartz')}
        style={{
          height: 'clamp(220px, calc(100dvh - 19rem), min(68vh, 640px))',
          width: '100%',
        }}
      >
        <AgGridReact
          ref={gridRef}
          rowData={filteredCreditors}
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

