'use client'

import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { AgGridReact } from 'ag-grid-react'
import type { ColDef, ValueFormatterParams, RowClickedEvent } from 'ag-grid-community'
import '@/lib/ag-grid-setup'
import 'ag-grid-community/styles/ag-grid.css'
import 'ag-grid-community/styles/ag-theme-quartz.css'
import { useTranslation } from 'react-i18next'
import { Upload, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { apiClient } from '@/lib/api/client'
import UploadDialog from './components/UploadDialog'
import ContractDetailDrawer from './components/ContractDetailDrawer'

interface Contract {
  contract_id: string
  title: string
  description: string | null
  status: 'processing' | 'active' | 'expired' | 'terminated'
  signed_date: string | null
  expiration_date: string | null
  renewal_type: string | null
  extraction_status: 'pending' | 'running' | 'completed' | 'failed'
  party_names: string
  uploaded_by_user_id: string
  created_at: string
  updated_at: string
}

interface ContractListResponse {
  contracts: Contract[]
  total: number
  limit: number
  offset: number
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

function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  try {
    return new Date(value).toLocaleDateString('nl-NL', { year: 'numeric', month: 'short', day: 'numeric' })
  } catch {
    return value
  }
}

function daysUntilExpiry(expirationDate: string | null | undefined): number | null {
  if (!expirationDate) return null
  const diff = new Date(expirationDate).getTime() - Date.now()
  return Math.ceil(diff / (1000 * 60 * 60 * 24))
}

const STATUS_STYLES: Record<string, string> = {
  processing: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300',
  active: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  expired: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  terminated: 'bg-gray-100 text-gray-800 dark:bg-gray-700/40 dark:text-gray-300',
}

const EXTRACTION_STYLES: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300',
  running: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
  completed: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  failed: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
}

export default function ContractRegisterPage() {
  const { t } = useTranslation()
  const isDark = useIsDark()
  const gridRef = useRef<AgGridReact>(null)

  const [contracts, setContracts] = useState<Contract[]>([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('all')
  const [renewalFilter, setRenewalFilter] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [expiringWithin, setExpiringWithin] = useState('all')
  const [uploadOpen, setUploadOpen] = useState(false)
  const [selectedContract, setSelectedContract] = useState<Contract | null>(null)
  const [detailDrawerOpen, setDetailDrawerOpen] = useState(false)

  const fetchContracts = useCallback(async () => {
    setLoading(true)
    try {
      const params: Record<string, string | number> = { limit: 500 }
      if (statusFilter !== 'all') params.status = statusFilter
      if (renewalFilter !== 'all') params.renewal_type = renewalFilter
      if (searchQuery.trim()) params.search = searchQuery.trim()
      if (expiringWithin !== 'all') {
        const days = parseInt(expiringWithin, 10)
        const d = new Date()
        d.setDate(d.getDate() + days)
        params.expiring_before = d.toISOString().slice(0, 10)
      }
      const res = await apiClient.contracts.list(params as Parameters<typeof apiClient.contracts.list>[0])
      const data = res as unknown as ContractListResponse
      setContracts(data.contracts ?? [])
    } catch (err) {
      console.error('Failed to load contracts', err)
    } finally {
      setLoading(false)
    }
  }, [statusFilter, renewalFilter, searchQuery, expiringWithin])

  useEffect(() => { fetchContracts() }, [fetchContracts])

  useEffect(() => {
    const hasPending = contracts.some(
      (c) => c.extraction_status === 'pending' || c.extraction_status === 'running'
    )
    if (!hasPending) return
    const iv = setInterval(fetchContracts, 5000)
    return () => clearInterval(iv)
  }, [contracts, fetchContracts])

  const handleRowClick = useCallback(async (event: RowClickedEvent) => {
    const contract = event.data as Contract
    if (!contract) return
    try {
      const full = await apiClient.contracts.getById(contract.contract_id) as unknown as Contract
      setSelectedContract(full)
    } catch {
      setSelectedContract(contract)
    }
    setDetailDrawerOpen(true)
  }, [])

  const columnDefs = useMemo<ColDef[]>(() => [
    {
      headerName: t('contracts.columns.title', { defaultValue: 'Title' }),
      field: 'title',
      flex: 2,
      minWidth: 200,
    },
    {
      headerName: t('contracts.columns.parties', { defaultValue: 'Parties' }),
      field: 'party_names',
      flex: 1.5,
      valueFormatter: (params: ValueFormatterParams) => {
        return params.value || '—'
      },
    },
    {
      headerName: t('contracts.columns.status', { defaultValue: 'Status' }),
      field: 'status',
      width: 120,
      cellRenderer: (params: { value: string }) => {
        if (!params.value) return null
        const cls = STATUS_STYLES[params.value] ?? ''
        return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{params.value}</span>
      },
    },
    {
      headerName: t('contracts.columns.signedDate', { defaultValue: 'Signed Date' }),
      field: 'signed_date',
      width: 130,
      valueFormatter: (params: ValueFormatterParams) => formatDate(params.value as string),
    },
    {
      headerName: t('contracts.columns.expirationDate', { defaultValue: 'Expiration Date' }),
      field: 'expiration_date',
      width: 140,
      valueFormatter: (params: ValueFormatterParams) => formatDate(params.value as string),
    },
    {
      headerName: t('contracts.columns.renewalType', { defaultValue: 'Renewal Type' }),
      field: 'renewal_type',
      width: 130,
      valueFormatter: (params: ValueFormatterParams) => (params.value as string) || '—',
    },
    {
      headerName: t('contracts.columns.daysUntilExpiry', { defaultValue: 'Days Until Expiry' }),
      field: 'expiration_date',
      colId: 'days_until_expiry',
      width: 140,
      valueGetter: (params) => daysUntilExpiry(params.data?.expiration_date as string | null),
      cellRenderer: (params: { value: number | null }) => {
        if (params.value === null) return <span className="text-muted-foreground">—</span>
        let cls = 'text-foreground'
        if (params.value < 30) cls = 'text-red-600 font-semibold'
        else if (params.value < 60) cls = 'text-yellow-600 font-semibold'
        return <span className={cls}>{params.value}d</span>
      },
    },
    {
      headerName: t('contracts.columns.extractionStatus', { defaultValue: 'Extraction' }),
      field: 'extraction_status',
      width: 130,
      cellRenderer: (params: { value: string }) => {
        if (!params.value) return null
        const cls = EXTRACTION_STYLES[params.value] ?? ''
        return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{params.value}</span>
      },
    },
  ], [t])

  const defaultColDef = useMemo<ColDef>(() => ({
    sortable: true,
    filter: true,
    floatingFilter: true,
    resizable: true,
    suppressHeaderMenuButton: false,
  }), [])

  const getRowStyle = useCallback((params: { data?: Contract }) => {
    const d = params.data
    if (!d?.expiration_date || d.status === 'expired' || d.status === 'terminated') return undefined
    const days = daysUntilExpiry(d.expiration_date)
    if (days === null) return undefined
    if (days < 30) return { background: isDark ? 'rgba(239,68,68,0.10)' : 'rgba(239,68,68,0.08)' }
    if (days < 60) return { background: isDark ? 'rgba(234,179,8,0.10)' : 'rgba(234,179,8,0.08)' }
    return undefined
  }, [isDark])

  return (
    <div className="flex flex-col h-full gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => setUploadOpen(true)} className="gap-2">
          <Upload className="h-4 w-4" />
          {t('contracts.uploadButton', { defaultValue: 'Upload Contract' })}
        </Button>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[150px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="processing">Processing</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="expired">Expired</SelectItem>
            <SelectItem value="terminated">Terminated</SelectItem>
          </SelectContent>
        </Select>

        <Select value={renewalFilter} onValueChange={setRenewalFilter}>
          <SelectTrigger className="w-[150px]">
            <SelectValue placeholder="Renewal" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Renewals</SelectItem>
            <SelectItem value="silent">Silent</SelectItem>
            <SelectItem value="manual">Manual</SelectItem>
            <SelectItem value="none">None</SelectItem>
            <SelectItem value="unknown">Unknown</SelectItem>
          </SelectContent>
        </Select>

        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={t('contracts.searchPlaceholder', { defaultValue: 'Search contracts...' })}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 w-[220px]"
          />
        </div>

        <Select value={expiringWithin} onValueChange={setExpiringWithin}>
          <SelectTrigger className="w-[170px]">
            <SelectValue placeholder="Expiring within" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Dates</SelectItem>
            <SelectItem value="30">Within 30 days</SelectItem>
            <SelectItem value="60">Within 60 days</SelectItem>
            <SelectItem value="90">Within 90 days</SelectItem>
          </SelectContent>
        </Select>

        {loading && (
          <span className="text-xs text-muted-foreground animate-pulse">Loading…</span>
        )}
      </div>

      <div className="space-y-2">
        <div className={cn('w-full staff-mix-ag-grid', isDark ? 'ag-theme-quartz-dark' : 'ag-theme-quartz')}
             style={{ height: 460 }}>
          <AgGridReact
            ref={gridRef}
            rowData={contracts}
            columnDefs={columnDefs}
            defaultColDef={defaultColDef}
            getRowStyle={getRowStyle}
            getRowId={(params) => params.data.contract_id}
            onRowClicked={handleRowClick}
            theme="legacy"
            animateRows
            suppressRowClickSelection
            pagination={false}
            overlayNoRowsTemplate="No contracts found"
          />
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
          <span>{contracts.length} records</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" className="h-6 text-xs" onClick={() => {
              const api = gridRef.current?.api
              if (!api) return
              api.setFilterModel(null)
              api.onFilterChanged()
            }}>Reset filters</Button>
            <Button variant="outline" size="sm" className="h-6 text-xs" onClick={() => {
              const api = gridRef.current?.api
              if (!api) return
              api.applyColumnState({ defaultState: { sort: null } })
            }}>Clear sorting</Button>
          </div>
        </div>
      </div>

      <UploadDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={fetchContracts}
      />

      {selectedContract && (
        <ContractDetailDrawer
          open={detailDrawerOpen}
          onClose={() => { setDetailDrawerOpen(false); setSelectedContract(null) }}
          contract={selectedContract}
          onContractUpdated={fetchContracts}
        />
      )}
    </div>
  )
}
