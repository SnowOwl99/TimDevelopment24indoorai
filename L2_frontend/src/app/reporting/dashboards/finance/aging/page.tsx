'use client'

import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { AgGridReact } from 'ag-grid-react'
import type { ColDef } from 'ag-grid-community'
import '@/lib/ag-grid-setup'
import { DEFAULT_COL_DEF } from '@/lib/ag-grid-setup'
import 'ag-grid-community/styles/ag-grid.css'
import 'ag-grid-community/styles/ag-theme-quartz.css'
import { useTranslation } from 'react-i18next'
import { useIsDark } from '@/hooks/useIsDark'
import { useFinanceContext } from '../finance-layout'
import { exactAnalyticsApi, type OpenInvoice } from '@/lib/api/exact-analytics'
import { formatCurrency, formatDate } from '@/lib/formatting'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { Download } from 'lucide-react'
import { cn } from '@/lib/utils'

type IntercompanyFilter = 'all' | 'exclude' | 'only'

export default function AgingPage() {
  const { t } = useTranslation()
  const isDark = useIsDark()
  const { divisionIds, divisions } = useFinanceContext()
  const payablesGridRef = useRef<AgGridReact>(null)
  const receivablesGridRef = useRef<AgGridReact>(null)

  const [payables, setPayables] = useState<OpenInvoice[]>([])
  const [receivables, setReceivables] = useState<OpenInvoice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [intercompany, setIntercompany] = useState<IntercompanyFilter>('all')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    const filters: Record<string, string> = { limit: '5000' }
    if (divisionIds) filters.division_ids = divisionIds
    if (intercompany !== 'all') filters.intercompany = intercompany

    Promise.all([
      exactAnalyticsApi.getOpenPayables(filters),
      exactAnalyticsApi.getOpenReceivables(filters),
    ]).then(([payRes, recRes]) => {
      if (cancelled) return
      setPayables(payRes.data ?? [])
      setReceivables(recRes.data ?? [])
      setLoading(false)
    }).catch((err) => {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : 'Failed to load aging data')
        setLoading(false)
      }
    })

    return () => { cancelled = true }
  }, [divisionIds, intercompany])

  const divisionLookup = useMemo(() => {
    const map = new Map<number, string>()
    for (const d of divisions) map.set(d.DivisionCode, d.DivisionName)
    return map
  }, [divisions])

  const columnDefs = useMemo<ColDef<OpenInvoice>[]>(() => [
    {
      field: 'DivisionCode',
      headerName: t('finance.columns.division', { defaultValue: 'Division' }),
      minWidth: 160,
      valueFormatter: (p) => {
        if (!p.value) return ''
        const name = divisionLookup.get(p.value)
        return name ? `${name} (${p.value})` : String(p.value)
      },
    },
    { field: 'AccountCode', headerName: t('finance.columns.code', { defaultValue: 'Code' }), minWidth: 90 },
    { field: 'AccountName', headerName: t('finance.columns.name', { defaultValue: 'Name' }), minWidth: 200, flex: 1 },
    { field: 'InvoiceNumber', headerName: t('finance.columns.latestInvoice', { defaultValue: 'Invoice #' }), minWidth: 100 },
    { field: 'Description', headerName: t('finance.paymentPlan.description', { defaultValue: 'Description' }), minWidth: 160 },
    {
      field: 'Amount',
      headerName: t('finance.columns.amount', { defaultValue: 'Amount' }),
      minWidth: 120,
      type: 'rightAligned',
      valueFormatter: (p) => formatCurrency(p.value),
      comparator: (a: number, b: number) => (a || 0) - (b || 0),
    },
    { field: 'CurrencyCode', headerName: t('finance.columns.currency', { defaultValue: 'Currency' }), minWidth: 80 },
    {
      field: 'InvoiceDate',
      headerName: t('finance.columns.latestDate', { defaultValue: 'Invoice Date' }),
      minWidth: 110,
      valueFormatter: (p) => formatDate(p.value),
    },
    {
      field: 'DueDate',
      headerName: t('finance.paymentPlan.dueDate', { defaultValue: 'Due Date' }),
      minWidth: 110,
      valueFormatter: (p) => formatDate(p.value),
    },
    {
      field: 'DaysOverdue',
      headerName: t('finance.aging.daysOverdue', { defaultValue: 'Days Overdue' }),
      minWidth: 110,
      type: 'rightAligned',
      cellStyle: (p) => {
        const v = p.value as number
        if (v > 90) return { color: '#dc2626', fontWeight: '600' }
        if (v > 30) return { color: '#ea580c', fontWeight: '500' }
        if (v > 0) return { color: '#ca8a04' }
        return null
      },
    },
    { field: 'YourRef', headerName: t('finance.paymentPlan.yourRef', { defaultValue: 'Your Ref' }), minWidth: 100 },
  ], [t, divisionLookup])

  const [payableTotals, setPayableTotals] = useState<any[] | undefined>(undefined)
  const [receivableTotals, setReceivableTotals] = useState<any[] | undefined>(undefined)

  const calculatePayableTotals = useCallback(() => {
    if (!payablesGridRef.current?.api) return
    const totals = new Map<string, number>()
    let hasRows = false
    payablesGridRef.current.api.forEachNodeAfterFilter((node) => {
      if (node.data) {
        hasRows = true
        const currency = node.data.CurrencyCode || 'EUR'
        totals.set(currency, (totals.get(currency) || 0) + (Number(node.data.Amount) || 0))
      }
    })
    if (!hasRows) {
      setPayableTotals(undefined)
      return
    }
    setPayableTotals(Array.from(totals.entries()).map(([currency, amount]) => ({
      AccountName: `${t('finance.totalRow', { defaultValue: 'Total' })} (${currency})`,
      Amount: amount,
      CurrencyCode: currency,
    })))
  }, [t])

  const calculateReceivableTotals = useCallback(() => {
    if (!receivablesGridRef.current?.api) return
    const totals = new Map<string, number>()
    let hasRows = false
    receivablesGridRef.current.api.forEachNodeAfterFilter((node) => {
      if (node.data) {
        hasRows = true
        const currency = node.data.CurrencyCode || 'EUR'
        totals.set(currency, (totals.get(currency) || 0) + (Number(node.data.Amount) || 0))
      }
    })
    if (!hasRows) {
      setReceivableTotals(undefined)
      return
    }
    setReceivableTotals(Array.from(totals.entries()).map(([currency, amount]) => ({
      AccountName: `${t('finance.totalRow', { defaultValue: 'Total' })} (${currency})`,
      Amount: amount,
      CurrencyCode: currency,
    })))
  }, [t])

  const handleExportPayables = useCallback(() => {
    payablesGridRef.current?.api?.exportDataAsCsv({ fileName: 'aging-payables.csv' })
  }, [])

  const handleExportReceivables = useCallback(() => {
    receivablesGridRef.current?.api?.exportDataAsCsv({ fileName: 'aging-receivables.csv' })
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
            {t('finance.aging.title', { defaultValue: 'Aging Analysis' })}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t('finance.aging.subtitle', { defaultValue: 'Open invoices with due dates and days overdue.' })}
          </p>
        </div>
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
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-800 p-4">
          <p className="text-sm text-red-800 dark:text-red-200">{error}</p>
        </div>
      )}

      <Tabs defaultValue="payables">
        <TabsList>
          <TabsTrigger value="payables">
            {t('finance.aging.payables', { defaultValue: 'Payables (Creditors)' })}
            {!loading && ` (${payables.length})`}
          </TabsTrigger>
          <TabsTrigger value="receivables">
            {t('finance.aging.receivables', { defaultValue: 'Receivables (Debtors)' })}
            {!loading && ` (${receivables.length})`}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="payables" className="space-y-3">
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={handleExportPayables}>
              <Download className="h-4 w-4 mr-2" />
              {t('common.export', { defaultValue: 'Export CSV' })}
            </Button>
          </div>
          <div className={cn('w-full staff-mix-ag-grid', isDark ? 'ag-theme-quartz-dark' : 'ag-theme-quartz')} style={{ height: 500 }}>
            <AgGridReact
              ref={payablesGridRef}
              rowData={payables}
              pinnedBottomRowData={payableTotals}
              columnDefs={columnDefs}
              defaultColDef={DEFAULT_COL_DEF}
              getRowId={(p) => p.data?.EntryNumber != null ? `${p.data.DivisionCode}-${p.data.EntryNumber}` : `pinned-${p.data?.CurrencyCode ?? 'row'}`}
              onFilterChanged={calculatePayableTotals}
              onRowDataUpdated={calculatePayableTotals}
              loading={loading}
              animateRows
              pagination
              paginationPageSize={25}
              paginationPageSizeSelector={[10, 25, 50, 100, 250, 500]}
              theme="legacy"
            />
          </div>
        </TabsContent>

        <TabsContent value="receivables" className="space-y-3">
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={handleExportReceivables}>
              <Download className="h-4 w-4 mr-2" />
              {t('common.export', { defaultValue: 'Export CSV' })}
            </Button>
          </div>
          <div className={cn('w-full staff-mix-ag-grid', isDark ? 'ag-theme-quartz-dark' : 'ag-theme-quartz')} style={{ height: 500 }}>
            <AgGridReact
              ref={receivablesGridRef}
              rowData={receivables}
              pinnedBottomRowData={receivableTotals}
              columnDefs={columnDefs}
              defaultColDef={DEFAULT_COL_DEF}
              getRowId={(p) => p.data?.EntryNumber != null ? `${p.data.DivisionCode}-${p.data.EntryNumber}` : `pinned-${p.data?.CurrencyCode ?? 'row'}`}
              onFilterChanged={calculateReceivableTotals}
              onRowDataUpdated={calculateReceivableTotals}
              loading={loading}
              animateRows
              pagination
              paginationPageSize={25}
              paginationPageSizeSelector={[10, 25, 50, 100, 250, 500]}
              theme="legacy"
            />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}
