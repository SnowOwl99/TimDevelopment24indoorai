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
import { formatCurrency } from '@/lib/formatting'
import { Button } from '@/components/ui/button'
import { Download } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  buildICChecker,
  buildCanonicalDivisionLabel,
  buildCanonicalDivisionNameMap,
  detectCountry,
  classifyCreditor,
  CATEGORY_ORDER,
  type CreditorCategory,
  normalizeDivisionCode,
} from '../../creditor-helpers'

type IntercompanyFilter = 'all' | 'exclude' | 'only'

interface EntityRow {
  entity: string
  country: string
  divisionCode: number
  Rent: number
  Critical: number
  Operations: number
  'CAPEX Other': number
  Total: number
  invoiceCount: number
  isIC: boolean
  // IC-only amounts tracked separately so the filter can exclude them
  _icRent: number
  _icCritical: number
  _icOperations: number
  '_icCAPEX Other': number
  _icTotal: number
  _icInvoiceCount: number
}

export default function CreditorsByEntityPage() {
  const { t } = useTranslation()
  const isDark = useIsDark()
  const { divisionIds, divisions } = useFinanceContext()
  const gridRef = useRef<AgGridReact>(null)

  const [invoices, setInvoices] = useState<OpenInvoice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [intercompany, setIntercompany] = useState<IntercompanyFilter>('all')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    const filters: Record<string, string> = { limit: '5000' }
    if (divisionIds) filters.division_ids = divisionIds
    exactAnalyticsApi.getOpenPayables(filters).then((res) => {
      if (!cancelled) {
        const rows = res.data ?? []
        setInvoices(rows)
        setLoading(false)
      }
    }).catch((err) => {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : 'Failed to load payables')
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

  const isIC = useMemo(
    () => buildICChecker(Array.from(divisionLookup.values())),
    [divisionLookup],
  )

  const canonicalDivisionNames = useMemo(
    () => buildCanonicalDivisionNameMap(invoices, divisions),
    [invoices, divisions],
  )

  const entityRows = useMemo<EntityRow[]>(() => {
    const byEntity = new Map<number, EntityRow>()

    for (const inv of invoices) {
      const codeKey = normalizeDivisionCode(inv.DivisionCode)
      if (codeKey == null) continue
      const divName = canonicalDivisionNames.get(codeKey) ?? String(codeKey)
      let row = byEntity.get(codeKey)
      if (!row) {
        row = {
          entity: buildCanonicalDivisionLabel(codeKey, canonicalDivisionNames),
          country: detectCountry(divName),
          divisionCode: codeKey,
          Rent: 0,
          Critical: 0,
          Operations: 0,
          'CAPEX Other': 0,
          Total: 0,
          invoiceCount: 0,
          isIC: false,
          _icRent: 0,
          _icCritical: 0,
          _icOperations: 0,
          '_icCAPEX Other': 0,
          _icTotal: 0,
          _icInvoiceCount: 0,
        }
        byEntity.set(codeKey, row)
      }

      const amt = Number(inv.Amount) || 0
      const cat = classifyCreditor(inv.AccountName || '', inv.Description)
      const invIsIC = isIC(inv.AccountName || '')

      // Always accumulate into totals
      row[cat] += amt
      row.Total += amt
      row.invoiceCount++

      // Track IC portion separately
      if (invIsIC) {
        row[`_ic${cat}` as '_icRent'] += amt
        row._icTotal += amt
        row._icInvoiceCount++
        if (!row.isIC) row.isIC = true
      }
    }

    return Array.from(byEntity.values()).sort((a, b) => b.Total - a.Total)
  }, [invoices, canonicalDivisionNames, isIC])

  /**
   * Effective rows for the current IC mode.
   * When "Excl. IC": entities that ARE entirely IC are hidden; mixed entities keep non-IC amounts.
   * When "IC Only": show only entities that have at least one IC invoice, using IC amounts.
   * When "All": show raw totals.
   */
  const filteredRows = useMemo(() => {
    if (intercompany === 'all') return entityRows
    if (intercompany === 'exclude') {
      return entityRows
        .filter(r => r.invoiceCount - r._icInvoiceCount > 0)
        .map(r => ({
          ...r,
          Rent: r.Rent - r._icRent,
          Critical: r.Critical - r._icCritical,
          Operations: r.Operations - r._icOperations,
          'CAPEX Other': r['CAPEX Other'] - r['_icCAPEX Other'],
          Total: r.Total - r._icTotal,
          invoiceCount: r.invoiceCount - r._icInvoiceCount,
        }))
    }
    // IC Only — show only entities with IC invoices, using IC amounts
    return entityRows
      .filter(r => r._icInvoiceCount > 0)
      .map(r => ({
        ...r,
        Rent: r._icRent,
        Critical: r._icCritical,
        Operations: r._icOperations,
        'CAPEX Other': r['_icCAPEX Other'],
        Total: r._icTotal,
        invoiceCount: r._icInvoiceCount,
      }))
  }, [entityRows, intercompany])

  const totalRow = useMemo(() => {
    if (filteredRows.length === 0) return undefined
    const totals: EntityRow = {
      entity: t('finance.totalRow', { defaultValue: 'Total' }),
      country: '',
      divisionCode: 0,
      Rent: 0,
      Critical: 0,
      Operations: 0,
      'CAPEX Other': 0,
      Total: 0,
      invoiceCount: 0,
      isIC: false,
      _icRent: 0,
      _icCritical: 0,
      _icOperations: 0,
      '_icCAPEX Other': 0,
      _icTotal: 0,
      _icInvoiceCount: 0,
    }
    for (const row of filteredRows) {
      for (const cat of CATEGORY_ORDER) totals[cat] += row[cat]
      totals.Total += row.Total
      totals.invoiceCount += row.invoiceCount
    }
    return [totals]
  }, [filteredRows, t])

  const columnDefs = useMemo<ColDef<EntityRow>[]>(() => [
    { field: 'country', headerName: t('finance.columns.country', { defaultValue: 'Country' }), minWidth: 85 },
    { field: 'entity', headerName: t('finance.columns.entity', { defaultValue: 'Entity' }), minWidth: 250, flex: 1 },
    {
      field: 'Rent',
      headerName: 'Rent',
      minWidth: 130,
      type: 'rightAligned',
      valueFormatter: (p) => formatCurrency(p.value),
      cellStyle: { fontFamily: 'monospace' },
    },
    {
      field: 'Critical',
      headerName: 'Critical',
      minWidth: 130,
      type: 'rightAligned',
      valueFormatter: (p) => formatCurrency(p.value),
      cellStyle: { fontFamily: 'monospace' },
    },
    {
      field: 'Operations',
      headerName: 'Operations',
      minWidth: 130,
      type: 'rightAligned',
      valueFormatter: (p) => formatCurrency(p.value),
      cellStyle: { fontFamily: 'monospace' },
    },
    {
      field: 'CAPEX Other',
      headerName: 'CAPEX Other',
      minWidth: 130,
      type: 'rightAligned',
      valueFormatter: (p) => formatCurrency(p.value),
      cellStyle: { fontFamily: 'monospace' },
    },
    {
      field: 'Total',
      headerName: t('finance.columns.total', { defaultValue: 'Total' }),
      minWidth: 140,
      type: 'rightAligned',
      valueFormatter: (p) => formatCurrency(p.value),
      cellStyle: { fontFamily: 'monospace', fontWeight: 'bold' },
    },
    {
      field: 'invoiceCount',
      headerName: t('finance.columns.invoices', { defaultValue: 'Invoices' }),
      minWidth: 90,
      type: 'rightAligned',
    },
  ], [t])

  const handleExport = useCallback(() => {
    gridRef.current?.api?.exportDataAsCsv({ fileName: 'creditors-by-entity.csv' })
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
            {t('finance.creditors.byEntityTitle', { defaultValue: 'Creditors by Entity' })}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t('finance.creditors.byEntitySubtitle', { defaultValue: 'Open payables aggregated per entity with category breakdown.' })}
            {!loading && ` (${filteredRows.length} entities)`}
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
        style={{ height: 500, width: '100%' }}
      >
        <AgGridReact
          ref={gridRef}
          rowData={filteredRows}
          pinnedBottomRowData={totalRow}
          columnDefs={columnDefs}
          defaultColDef={DEFAULT_COL_DEF}
          getRowId={(p) => p.data?.divisionCode ? String(p.data.divisionCode) : 'pinned-total'}
          loading={loading}
          pagination
          paginationPageSize={50}
          paginationPageSizeSelector={[50, 100, 250]}
          theme="legacy"
        />
      </div>
    </div>
  )
}
