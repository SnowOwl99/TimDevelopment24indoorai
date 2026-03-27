'use client'

import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { AgGridReact } from 'ag-grid-react'
import type { ColDef, SelectionChangedEvent } from 'ag-grid-community'
import '@/lib/ag-grid-setup'
import { DEFAULT_COL_DEF } from '@/lib/ag-grid-setup'
import 'ag-grid-community/styles/ag-grid.css'
import 'ag-grid-community/styles/ag-theme-quartz.css'
import { useTranslation } from 'react-i18next'
import { useIsDark } from '@/hooks/useIsDark'
import { useFinanceContext } from '../finance-layout'
import { exactAnalyticsApi, type OpenInvoice, type PaymentPlanBucket } from '@/lib/api/exact-analytics'
import { formatCurrency, formatDate } from '@/lib/formatting'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Download, Calendar } from 'lucide-react'
import { cn } from '@/lib/utils'

type IntercompanyFilter = 'all' | 'exclude' | 'only'

interface EnrichedInvoice extends OpenInvoice {
  WeekLabel: string
}

export default function PaymentPlanPage() {
  const { t } = useTranslation()
  const isDark = useIsDark()
  const { divisionIds, divisions } = useFinanceContext()
  const gridRef = useRef<AgGridReact>(null)

  const [buckets, setBuckets] = useState<PaymentPlanBucket[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedLines, setSelectedLines] = useState<EnrichedInvoice[]>([])
  const [weeksAhead, setWeeksAhead] = useState(8)
  const [intercompany, setIntercompany] = useState<IntercompanyFilter>('exclude')
  const [grandTotal, setGrandTotal] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    const filters: Record<string, string | number> = { weeks: weeksAhead }
    if (divisionIds) filters.division_ids = divisionIds
    if (intercompany !== 'all') filters.intercompany = intercompany

    exactAnalyticsApi.getPaymentPlan(filters).then((res) => {
      if (cancelled) return
      setBuckets(res.data ?? [])
      setGrandTotal(res.grand_total ?? 0)
      setLoading(false)
    }).catch((err) => {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : 'Failed to load payment plan')
        setLoading(false)
      }
    })
    return () => { cancelled = true }
  }, [divisionIds, weeksAhead, intercompany])

  const flatLines = useMemo<EnrichedInvoice[]>(() => {
    const result: EnrichedInvoice[] = []
    for (const bucket of buckets) {
      for (const inv of bucket.invoices) {
        result.push({ ...inv, WeekLabel: bucket.label })
      }
    }
    return result
  }, [buckets])

  const divisionLookup = useMemo(() => {
    const map = new Map<number, string>()
    for (const d of divisions) map.set(d.DivisionCode, d.DivisionName)
    return map
  }, [divisions])

  const columnDefs = useMemo<ColDef<EnrichedInvoice>[]>(() => [
    {
      headerCheckboxSelection: true,
      checkboxSelection: true,
      minWidth: 50,
      maxWidth: 50,
      sortable: false,
      filter: false,
      floatingFilter: false,
      resizable: false,
    },
    { field: 'WeekLabel', headerName: t('finance.paymentPlan.week', { defaultValue: 'Week' }), minWidth: 200, rowGroup: true, hide: true },
    {
      field: 'DivisionCode',
      headerName: t('finance.columns.division', { defaultValue: 'Division' }),
      minWidth: 140,
      valueFormatter: (p) => {
        if (!p.value) return ''
        const name = divisionLookup.get(p.value)
        return name || String(p.value)
      },
    },
    { field: 'AccountCode', headerName: t('finance.columns.code', { defaultValue: 'Code' }), minWidth: 80 },
    { field: 'AccountName', headerName: t('finance.columns.name', { defaultValue: 'Name' }), minWidth: 180, flex: 1 },
    { field: 'InvoiceNumber', headerName: t('finance.paymentPlan.invoice', { defaultValue: 'Invoice #' }), minWidth: 110 },
    { field: 'Description', headerName: t('finance.paymentPlan.description', { defaultValue: 'Description' }), minWidth: 160 },
    {
      field: 'Amount',
      headerName: t('finance.columns.amount', { defaultValue: 'Amount' }),
      minWidth: 120,
      type: 'rightAligned',
      valueFormatter: (p) => formatCurrency(p.value),
      comparator: (a: number, b: number) => (a || 0) - (b || 0),
      aggFunc: 'sum',
    },
    { field: 'CurrencyCode', headerName: t('finance.columns.currency', { defaultValue: 'Currency' }), minWidth: 70 },
    {
      field: 'DueDate',
      headerName: t('finance.paymentPlan.dueDate', { defaultValue: 'Due Date' }),
      minWidth: 110,
      valueFormatter: (p) => formatDate(p.value),
    },
    {
      field: 'InvoiceDate',
      headerName: t('finance.columns.latestDate', { defaultValue: 'Invoice Date' }),
      minWidth: 110,
      valueFormatter: (p) => formatDate(p.value),
    },
    { field: 'YourRef', headerName: t('finance.paymentPlan.yourRef', { defaultValue: 'Your Ref' }), minWidth: 100 },
  ], [t, divisionLookup])

  const onSelectionChanged = useCallback((event: SelectionChangedEvent) => {
    setSelectedLines(event.api.getSelectedRows() as EnrichedInvoice[])
  }, [])

  const totalSelected = useMemo(
    () => selectedLines.reduce((sum, l) => sum + (l.Amount || 0), 0),
    [selectedLines],
  )

  const handleExport = useCallback(() => {
    gridRef.current?.api?.exportDataAsCsv({
      fileName: 'payment-plan.csv',
      onlySelected: selectedLines.length > 0,
    })
  }, [selectedLines])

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
            {t('finance.paymentPlan.title', { defaultValue: 'Weekly Payment Plan' })}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t('finance.paymentPlan.subtitle', { defaultValue: 'Open creditor invoices grouped by due-date week. Select items to include in a payment run.' })}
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
          <div className="flex items-center gap-1.5 text-sm">
            <Calendar className="h-4 w-4 text-muted-foreground" />
            <select
              value={weeksAhead}
              onChange={(e) => setWeeksAhead(Number(e.target.value))}
              className="h-8 rounded-md border border-input bg-background px-2 text-sm"
            >
              <option value={4}>4 weeks</option>
              <option value={8}>8 weeks</option>
              <option value={12}>12 weeks</option>
              <option value={26}>26 weeks</option>
            </select>
          </div>
          <Button variant="outline" size="sm" onClick={handleExport}>
            <Download className="h-4 w-4 mr-2" />
            {selectedLines.length > 0
              ? t('finance.paymentPlan.exportSelected', { defaultValue: 'Export Selected' })
              : t('common.export', { defaultValue: 'Export CSV' })}
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-800 p-4">
          <p className="text-sm text-red-800 dark:text-red-200">{error}</p>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t('finance.paymentPlan.totalOpen', { defaultValue: 'Total Open Invoices' })}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{loading ? '...' : flatLines.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t('finance.columns.total', { defaultValue: 'Grand Total' })}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{loading ? '...' : formatCurrency(grandTotal)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t('finance.paymentPlan.selected', { defaultValue: 'Selected for Payment' })}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{selectedLines.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t('finance.paymentPlan.selectedTotal', { defaultValue: 'Selected Amount' })}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(totalSelected)}</div>
          </CardContent>
        </Card>
      </div>

      <div className={cn('w-full staff-mix-ag-grid', isDark ? 'ag-theme-quartz-dark' : 'ag-theme-quartz')} style={{ height: 500 }}>
        <AgGridReact
          ref={gridRef}
          rowData={flatLines}
          columnDefs={columnDefs}
          defaultColDef={DEFAULT_COL_DEF}
          getRowId={(p) => `${p.data.DivisionCode}-${p.data.EntryNumber ?? 0}-${p.data.InvoiceNumber ?? 0}`}
          rowSelection={{ mode: 'multiRow' }}
          onSelectionChanged={onSelectionChanged}
          loading={loading}
          animateRows
          groupDisplayType="groupRows"
          theme="legacy"
        />
      </div>
    </div>
  )
}
