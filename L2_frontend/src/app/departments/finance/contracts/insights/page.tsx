'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { AgCharts } from 'ag-charts-react'
import type { AgChartOptions } from 'ag-charts-community'
import '@/lib/ag-charts-setup'
import {
  FileCheck2, Clock, AlertTriangle, ShieldCheck,
  RefreshCw, TrendingUp, FileX2,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { apiClient } from '@/lib/api/client'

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

function daysUntilExpiry(expirationDate: string | null): number | null {
  if (!expirationDate) return null
  const diff = new Date(expirationDate).getTime() - Date.now()
  return Math.ceil(diff / (1000 * 60 * 60 * 24))
}

interface KpiDef {
  labelKey: string
  defaultLabel: string
  value: number | string
  icon: React.ReactNode
  color: string
  bgColor: string
  suffix?: string
}

export default function InsightsPage() {
  const { t } = useTranslation()
  const isDark = useIsDark()

  const [contracts, setContracts] = useState<Contract[]>([])
  const [loading, setLoading] = useState(true)

  const fetchContracts = useCallback(async () => {
    setLoading(true)
    try {
      const res = await apiClient.contracts.list({ limit: 500 })
      const data = res as unknown as ContractListResponse
      setContracts(data.contracts ?? [])
    } catch (err) {
      console.error('Failed to load contracts', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchContracts() }, [fetchContracts])

  const metrics = useMemo(() => {
    const active = contracts.filter((c) => c.status === 'active')
    const expiringWithin30 = active.filter((c) => {
      const d = daysUntilExpiry(c.expiration_date)
      return d !== null && d >= 0 && d <= 30
    })
    const expiringWithin90 = active.filter((c) => {
      const d = daysUntilExpiry(c.expiration_date)
      return d !== null && d >= 0 && d <= 90
    })
    const extractionCompleted = contracts.filter((c) => c.extraction_status === 'completed').length
    const extractionTotal = contracts.filter((c) => c.extraction_status !== 'pending' && c.extraction_status !== 'running').length
    const extractionRate = extractionTotal > 0 ? Math.round((extractionCompleted / extractionTotal) * 100) : 0
    const silentRenewals = active.filter((c) => c.renewal_type === 'silent')

    return {
      total: contracts.length,
      active: active.length,
      expired: contracts.filter((c) => c.status === 'expired').length,
      terminated: contracts.filter((c) => c.status === 'terminated').length,
      processing: contracts.filter((c) => c.status === 'processing').length,
      expiringWithin30: expiringWithin30.length,
      expiringWithin90: expiringWithin90.length,
      extractionRate,
      extractionFailed: contracts.filter((c) => c.extraction_status === 'failed').length,
      silentRenewals: silentRenewals.length,
    }
  }, [contracts])

  const kpis: KpiDef[] = useMemo(() => [
    {
      labelKey: 'contracts.kpi.activeContracts',
      defaultLabel: 'Active Contracts',
      value: metrics.active,
      icon: <FileCheck2 className="h-5 w-5" />,
      color: 'text-emerald-600 dark:text-emerald-400',
      bgColor: 'bg-emerald-50 dark:bg-emerald-950/30',
    },
    {
      labelKey: 'contracts.kpi.expiring30',
      defaultLabel: 'Expiring in 30 days',
      value: metrics.expiringWithin30,
      icon: <Clock className="h-5 w-5" />,
      color: metrics.expiringWithin30 > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400',
      bgColor: metrics.expiringWithin30 > 0 ? 'bg-red-50 dark:bg-red-950/30' : 'bg-emerald-50 dark:bg-emerald-950/30',
    },
    {
      labelKey: 'contracts.kpi.extractionRate',
      defaultLabel: 'Extraction Success',
      value: metrics.extractionRate,
      suffix: '%',
      icon: <ShieldCheck className="h-5 w-5" />,
      color: metrics.extractionRate >= 80 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400',
      bgColor: metrics.extractionRate >= 80 ? 'bg-emerald-50 dark:bg-emerald-950/30' : 'bg-amber-50 dark:bg-amber-950/30',
    },
    {
      labelKey: 'contracts.kpi.renewalRisk',
      defaultLabel: 'Silent Renewals',
      value: metrics.silentRenewals,
      icon: <TrendingUp className="h-5 w-5" />,
      color: metrics.silentRenewals > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground',
      bgColor: metrics.silentRenewals > 0 ? 'bg-amber-50 dark:bg-amber-950/30' : 'bg-muted/50',
    },
    {
      labelKey: 'contracts.kpi.expiring90',
      defaultLabel: 'Expiring in 90 days',
      value: metrics.expiringWithin90,
      icon: <AlertTriangle className="h-5 w-5" />,
      color: metrics.expiringWithin90 > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground',
      bgColor: metrics.expiringWithin90 > 0 ? 'bg-amber-50 dark:bg-amber-950/30' : 'bg-muted/50',
    },
    {
      labelKey: 'contracts.kpi.extractionFailed',
      defaultLabel: 'Extraction Failed',
      value: metrics.extractionFailed,
      icon: <FileX2 className="h-5 w-5" />,
      color: metrics.extractionFailed > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400',
      bgColor: metrics.extractionFailed > 0 ? 'bg-red-50 dark:bg-red-950/30' : 'bg-emerald-50 dark:bg-emerald-950/30',
    },
  ], [metrics])

  const statusChartOptions = useMemo(() => {
    const data = [
      { label: t('contracts.status_active', 'Active'), value: metrics.active, fill: '#10b981' },
      { label: t('contracts.status_expired', 'Expired'), value: metrics.expired, fill: '#ef4444' },
      { label: t('contracts.status_terminated', 'Terminated'), value: metrics.terminated, fill: '#6b7280' },
      { label: t('contracts.status_processing', 'Processing'), value: metrics.processing, fill: '#6366f1' },
    ].filter((d) => d.value > 0)

    return {
      theme: isDark ? 'ag-default-dark' : 'ag-default',
      background: { fill: 'transparent' },
      data,
      series: [{
        type: 'donut' as const,
        calloutLabelKey: 'label',
        angleKey: 'value',
        innerRadiusRatio: 0.6,
        fills: data.map((d) => d.fill),
        strokeWidth: 0,
        calloutLabel: { enabled: true, fontSize: 11 },
        tooltip: {
          renderer: (params: { datum: { label: string; value: number } }) => ({
            content: `${params.datum.label}: ${params.datum.value}`,
          }),
        },
      }],
      padding: { top: 10, bottom: 10, left: 10, right: 10 },
    }
  }, [metrics, isDark, t])

  const renewalData = useMemo(() => {
    const active = contracts.filter((c) => c.status === 'active')
    const groups: Record<string, number> = {}
    for (const c of active) {
      const key = c.renewal_type || 'unknown'
      groups[key] = (groups[key] || 0) + 1
    }
    return Object.entries(groups).map(([type, count]) => ({ type, count }))
  }, [contracts])

  const renewalChartOptions = useMemo(() => {
    const colorMap: Record<string, string> = {
      silent: '#f59e0b',
      manual: '#3b82f6',
      none: '#6b7280',
      unknown: '#a855f7',
    }
    return {
      theme: isDark ? 'ag-default-dark' : 'ag-default',
      background: { fill: 'transparent' },
      data: renewalData,
      series: [{
        type: 'bar' as const,
        xKey: 'type',
        yKey: 'count',
        cornerRadius: 4,
        formatter: (params: { datum: { type: string } }) => ({
          fill: colorMap[params.datum.type] || '#6b7280',
        }),
        tooltip: {
          renderer: (params: { datum: { type: string; count: number } }) => ({
            content: `${params.datum.type}: ${params.datum.count}`,
          }),
        },
      }],
      axes: [
        { type: 'category' as const, position: 'bottom' as const },
        { type: 'number' as const, position: 'left' as const, title: { text: t('contracts.kpi.count', 'Count') } },
      ],
      padding: { top: 10, bottom: 10, left: 10, right: 10 },
    }
  }, [renewalData, isDark, t])

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {t('contracts.insights.subtitle', 'Key metrics and distributions across your contract portfolio.')}
        </p>
        <Button variant="outline" size="sm" onClick={fetchContracts} disabled={loading} className="gap-2">
          <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
          {t('common.refresh', 'Refresh')}
        </Button>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {[...Array(6)].map((_, i) => (
            <Card key={i}><CardContent className="p-4"><div className="h-20 bg-muted/50 animate-pulse rounded" /></CardContent></Card>
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {kpis.map((kpi) => (
              <Card key={kpi.labelKey}>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between mb-2">
                    <div className={cn('p-1.5 rounded-lg', kpi.bgColor)}>
                      <span className={kpi.color}>{kpi.icon}</span>
                    </div>
                  </div>
                  <p className={cn('text-2xl font-bold tabular-nums', kpi.color)}>
                    {kpi.value}{kpi.suffix ?? ''}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {t(kpi.labelKey, kpi.defaultLabel)}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">
                  {t('contracts.insights.statusDistribution', 'Status Distribution')}
                </CardTitle>
                <CardDescription>
                  {t('contracts.insights.statusDistributionDesc', 'Breakdown of all contracts by current status')}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div style={{ height: 280 }}>
                  <AgCharts options={statusChartOptions as AgChartOptions} />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">
                  {t('contracts.insights.renewalDistribution', 'Renewal Type Distribution')}
                </CardTitle>
                <CardDescription>
                  {t('contracts.insights.renewalDistributionDesc', 'Active contracts grouped by renewal mechanism')}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {renewalData.length > 0 ? (
                  <div style={{ height: 280 }}>
                    <AgCharts options={renewalChartOptions as unknown as AgChartOptions} />
                  </div>
                ) : (
                  <div className="flex items-center justify-center h-[280px] text-sm text-muted-foreground">
                    {t('contracts.insights.noData', 'No data available')}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
