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
import { formatCurrency, formatDate } from '@/lib/formatting'
import { Button } from '@/components/ui/button'
import { Download } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  buildCanonicalDivisionLabel,
  buildCanonicalDivisionNameMap,
  normalizeDivisionCode,
} from '../../creditor-helpers'

type IntercompanyFilter = 'all' | 'exclude' | 'only'

export default function DebtorsPage() {
  const { t } = useTranslation()
  const isDark = useIsDark()
  const { divisionIds, divisions } = useFinanceContext()
  const gridRef = useRef<AgGridReact>(null)

  const [debtors, setDebtors] = useState<OpenInvoice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [intercompany, setIntercompany] = useState<IntercompanyFilter>('all')
  const [pinnedTotals, setPinnedTotals] = useState<any[] | undefined>(undefined)

  const calculateTotals = useCallback(() => {
    if (!gridRef.current?.api) return
    const totals = new Map<string, { amount: number; inTransit: number }>()
    let hasRows = false

    gridRef.current.api.forEachNodeAfterFilter((node) => {
      if (node.data) {
        hasRows = true
        const currency = node.data.CurrencyCode || 'EUR'
        const existing = totals.get(currency) ?? { amount: 0, inTransit: 0 }
        existing.amount += Number(node.data.Amount) || 0
        existing.inTransit += Number(node.data.AmountInTransit) || 0
        totals.set(currency, existing)
      }
    })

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
    exactAnalyticsApi.getOpenReceivables(filters).then((res) => {
      if (!cancelled) {
        setDebtors(res.data ?? [])
        setLoading(false)
      }
    }).catch((err) => {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : 'Failed to load debtors')
        setLoading(false)
      }
    })
    return () => { cancelled = true }
  }, [divisionIds, intercompany])

  const canonicalDivisionNames = useMemo(
    () => buildCanonicalDivisionNameMap(debtors, divisions),
    [debtors, divisions],
  )

  const columnDefs = useMemo<ColDef<OpenInvoice>[]>(() => [
    {
      colId: 'divisionDisplay',
      headerName: t('finance.columns.division', { defaultValue: 'Division' }),
      minWidth: 200,
      flex: 1,
      valueGetter: (p) =>
        buildCanonicalDivisionLabel(p.data?.DivisionCode, canonicalDivisionNames),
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
    { field: 'AccountCode', headerName: t('finance.columns.code', { defaultValue: 'Code' }), minWidth: 100 },
    { field: 'AccountName', headerName: t('finance.columns.name', { defaultValue: 'Name' }), minWidth: 220, flex: 1 },
    {
      field: 'InvoiceNumber',
      headerName: t('finance.columns.latestInvoice', { defaultValue: 'Invoice #' }),
      minWidth: 120,
    },
    {
      field: 'Description',
      headerName: t('finance.paymentPlan.description', { defaultValue: 'Description' }),
      minWidth: 180,
      flex: 1,
    },
    {
      field: 'Amount',
      headerName: t('finance.columns.amount', { defaultValue: 'Amount' }),
      minWidth: 130,
      type: 'rightAligned',
      valueFormatter: (p) => formatCurrency(p.value, p.data?.CurrencyCode),
    },
    { field: 'CurrencyCode', headerName: t('finance.columns.currency', { defaultValue: 'Currency' }), minWidth: 90 },
    {
      field: 'AmountInTransit',
      headerName: t('finance.columns.inTransit', { defaultValue: 'In Transit' }),
      minWidth: 130,
      type: 'rightAligned',
      valueFormatter: (p) => formatCurrency(p.value, p.data?.CurrencyCode),
    },
    {
      field: 'InvoiceDate',
      headerName: t('finance.columns.latestDate', { defaultValue: 'Invoice Date' }),
      minWidth: 120,
      valueFormatter: (p) => formatDate(p.value),
    },
    {
      field: 'DueDate',
      headerName: t('finance.paymentPlan.dueDate', { defaultValue: 'Due Date' }),
      minWidth: 120,
      valueFormatter: (p) => formatDate(p.value),
    },
    {
      field: 'DaysOverdue',
      headerName: t('finance.aging.daysOverdue', { defaultValue: 'Days Overdue' }),
      minWidth: 120,
      type: 'rightAligned',
      cellStyle: (p) => {
        const v = Number(p.value ?? 0)
        if (v > 90) return { color: '#dc2626', fontWeight: '600' }
        if (v > 30) return { color: '#ea580c', fontWeight: '500' }
        if (v > 0) return { color: '#ca8a04' }
        return null
      },
    },
    { field: 'YourRef', headerName: t('finance.paymentPlan.yourRef', { defaultValue: 'Your Ref' }), minWidth: 120 },
  ], [t, canonicalDivisionNames])

  const handleExport = useCallback(() => {
    gridRef.current?.api?.exportDataAsCsv({ fileName: 'open-receivables.csv' })
  }, [])

  const icOptions: { value: IntercompanyFilter; label: string }[] = [
    { value: 'all', label: t('finance.intercompany.all', { defaultValue: 'All' }) },
    { value: 'exclude', label: t('finance.intercompany.exclude', { defaultValue: 'Excl. IC' }) },
    { value: 'only', label: t('finance.intercompany.only', { defaultValue: 'IC Only' }) },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">
            {t('finance.debtors.title', { defaultValue: 'Debtor List' })}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t('finance.debtors.subtitle', { defaultValue: 'Open receivable invoices from Exact Online.' })}
            {!loading && ` (${debtors.length} invoices)`}
          </p>
        </div>
        <div className="flex items-center gap-2">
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

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-800 p-4">
          <p className="text-sm text-red-800 dark:text-red-200">{error}</p>
        </div>
      )}

      <div
        className={cn('w-full staff-mix-ag-grid', isDark ? 'ag-theme-quartz-dark' : 'ag-theme-quartz')}
        style={{ height: 600, width: '100%' }}
      >
        <AgGridReact
          ref={gridRef}
          rowData={debtors}
          pinnedBottomRowData={pinnedTotals}
          columnDefs={columnDefs}
          defaultColDef={DEFAULT_COL_DEF}
          getRowId={(p) => p.data?.EntryNumber != null ? `${p.data.DivisionCode}-${p.data.EntryNumber}` : `pinned-${p.data?.CurrencyCode ?? 'row'}`}
          onFilterChanged={calculateTotals}
          onRowDataUpdated={calculateTotals}
          loading={loading}
          animateRows
          pagination
          paginationPageSize={25}
          paginationPageSizeSelector={[10, 25, 50, 100, 250, 500]}
          theme="legacy"
        />
      </div>
    </div>
  )
}

