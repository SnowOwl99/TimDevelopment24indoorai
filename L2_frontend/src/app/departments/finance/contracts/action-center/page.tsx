'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Clock, AlertTriangle, FileWarning, Eye,
  ChevronRight, CheckCircle2, RefreshCw,
} from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { apiClient } from '@/lib/api/client'
import ContractDetailDrawer from '../components/ContractDetailDrawer'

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

type QueueId = 'expiring' | 'extraction_failed' | 'missing_fields' | 'needs_review'

interface QueueDef {
  id: QueueId
  labelKey: string
  defaultLabel: string
  descKey: string
  defaultDesc: string
  icon: React.ReactNode
  color: string
  bgColor: string
  filter: (c: Contract) => boolean
}

function daysUntilExpiry(expirationDate: string | null): number | null {
  if (!expirationDate) return null
  const diff = new Date(expirationDate).getTime() - Date.now()
  return Math.ceil(diff / (1000 * 60 * 60 * 24))
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  try {
    return new Date(value).toLocaleDateString('nl-NL', { year: 'numeric', month: 'short', day: 'numeric' })
  } catch {
    return value
  }
}

const STATUS_STYLES: Record<string, string> = {
  processing: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300',
  active: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  expired: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  terminated: 'bg-gray-100 text-gray-800 dark:bg-gray-700/40 dark:text-gray-300',
}

export default function ActionCenterPage() {
  const { t } = useTranslation()

  const [contracts, setContracts] = useState<Contract[]>([])
  const [loading, setLoading] = useState(true)
  const [activeQueue, setActiveQueue] = useState<QueueId>('expiring')
  const [selectedContract, setSelectedContract] = useState<Contract | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)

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

  const queues: QueueDef[] = useMemo(() => [
    {
      id: 'expiring',
      labelKey: 'contracts.queue.expiring',
      defaultLabel: 'Expiring Soon',
      descKey: 'contracts.queue.expiringDesc',
      defaultDesc: 'Active contracts expiring within 90 days',
      icon: <Clock className="h-5 w-5" />,
      color: 'text-amber-600 dark:text-amber-400',
      bgColor: 'bg-amber-50 dark:bg-amber-950/30',
      filter: (c) => {
        if (c.status !== 'active') return false
        const days = daysUntilExpiry(c.expiration_date)
        return days !== null && days >= 0 && days <= 90
      },
    },
    {
      id: 'extraction_failed',
      labelKey: 'contracts.queue.extractionFailed',
      defaultLabel: 'Extraction Failed',
      descKey: 'contracts.queue.extractionFailedDesc',
      defaultDesc: 'Contracts where AI extraction did not succeed',
      icon: <AlertTriangle className="h-5 w-5" />,
      color: 'text-red-600 dark:text-red-400',
      bgColor: 'bg-red-50 dark:bg-red-950/30',
      filter: (c) => c.extraction_status === 'failed',
    },
    {
      id: 'missing_fields',
      labelKey: 'contracts.queue.missingFields',
      defaultLabel: 'Missing Key Fields',
      descKey: 'contracts.queue.missingFieldsDesc',
      defaultDesc: 'Contracts missing signed date, expiration date, or renewal type',
      icon: <FileWarning className="h-5 w-5" />,
      color: 'text-orange-600 dark:text-orange-400',
      bgColor: 'bg-orange-50 dark:bg-orange-950/30',
      filter: (c) =>
        c.status === 'active' &&
        c.extraction_status === 'completed' &&
        (!c.signed_date || !c.expiration_date || !c.renewal_type),
    },
    {
      id: 'needs_review',
      labelKey: 'contracts.queue.needsReview',
      defaultLabel: 'Needs Review',
      descKey: 'contracts.queue.needsReviewDesc',
      defaultDesc: 'Contracts still being processed or awaiting extraction',
      icon: <Eye className="h-5 w-5" />,
      color: 'text-indigo-600 dark:text-indigo-400',
      bgColor: 'bg-indigo-50 dark:bg-indigo-950/30',
      filter: (c) =>
        c.status === 'processing' ||
        c.extraction_status === 'pending' ||
        c.extraction_status === 'running',
    },
  ], [])

  const queueCounts = useMemo(() => {
    const counts: Record<QueueId, number> = { expiring: 0, extraction_failed: 0, missing_fields: 0, needs_review: 0 }
    for (const q of queues) {
      counts[q.id] = contracts.filter(q.filter).length
    }
    return counts
  }, [contracts, queues])

  const activeQueueDef = queues.find((q) => q.id === activeQueue)!
  const queueContracts = useMemo(
    () => contracts.filter(activeQueueDef.filter),
    [contracts, activeQueueDef],
  )

  const totalIssues = Object.values(queueCounts).reduce((a, b) => a + b, 0)

  const handleOpenContract = useCallback(async (contract: Contract) => {
    try {
      const full = await apiClient.contracts.getById(contract.contract_id) as unknown as Contract
      setSelectedContract(full)
    } catch {
      setSelectedContract(contract)
    }
    setDetailOpen(true)
  }, [])

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-muted-foreground">
            {totalIssues === 0
              ? t('contracts.queue.allClear', 'All contracts are in good shape — nothing needs attention.')
              : t('contracts.queue.summary', { defaultValue: '{{count}} contract(s) need attention', count: totalIssues })}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={fetchContracts} disabled={loading} className="gap-2">
          <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
          {t('common.refresh', 'Refresh')}
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {queues.map((q) => {
          const count = queueCounts[q.id]
          const isActive = activeQueue === q.id
          return (
            <Card
              key={q.id}
              className={cn(
                'cursor-pointer transition-all hover:shadow-md',
                isActive && 'ring-2 ring-primary shadow-md',
              )}
              onClick={() => setActiveQueue(q.id)}
            >
              <CardContent className="p-4">
                <div className="flex items-start justify-between mb-3">
                  <div className={cn('p-2 rounded-lg', q.bgColor)}>
                    <span className={q.color}>{q.icon}</span>
                  </div>
                  <span className={cn(
                    'text-2xl font-bold tabular-nums',
                    count > 0 ? q.color : 'text-muted-foreground',
                  )}>
                    {count}
                  </span>
                </div>
                <p className="text-sm font-medium text-foreground">
                  {t(q.labelKey, q.defaultLabel)}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {t(q.descKey, q.defaultDesc)}
                </p>
              </CardContent>
            </Card>
          )
        })}
      </div>

      <div>
        <div className="flex items-center gap-2 mb-3">
          <span className={activeQueueDef.color}>{activeQueueDef.icon}</span>
          <h2 className="text-lg font-semibold text-foreground">
            {t(activeQueueDef.labelKey, activeQueueDef.defaultLabel)}
          </h2>
          <Badge variant="secondary" className="ml-1">{queueContracts.length}</Badge>
        </div>

        {loading ? (
          <div className="space-y-2">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-16 rounded-lg bg-muted/50 animate-pulse" />
            ))}
          </div>
        ) : queueContracts.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12">
              <CheckCircle2 className="h-10 w-10 text-emerald-500 mb-3" />
              <p className="text-sm font-medium text-foreground">
                {t('contracts.queue.emptyTitle', 'All clear')}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {t('contracts.queue.emptyDesc', 'No contracts in this queue right now.')}
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2">
            {queueContracts.map((c) => {
              const days = daysUntilExpiry(c.expiration_date)
              return (
                <Card
                  key={c.contract_id}
                  className="cursor-pointer hover:shadow-md transition-shadow"
                  onClick={() => handleOpenContract(c)}
                >
                  <CardContent className="flex items-center gap-4 p-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-sm font-medium text-foreground truncate">
                          {c.title}
                        </span>
                        <Badge className={cn('text-[10px] shrink-0', STATUS_STYLES[c.status])}>
                          {c.status}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground">
                        {c.party_names && <span>{c.party_names}</span>}
                        {c.expiration_date && (
                          <span>
                            {t('contracts.col_expiration_date', 'Expires')}: {formatDate(c.expiration_date)}
                            {days !== null && days >= 0 && (
                              <span className={cn('ml-1 font-semibold', days < 30 ? 'text-red-600' : days < 60 ? 'text-amber-600' : '')}>
                                ({days}d)
                              </span>
                            )}
                          </span>
                        )}
                        {c.extraction_status === 'failed' && (
                          <span className="text-red-500 font-medium">
                            {t('contracts.extraction_failed', 'Extraction failed')}
                          </span>
                        )}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}
      </div>

      {selectedContract && (
        <ContractDetailDrawer
          open={detailOpen}
          onClose={() => { setDetailOpen(false); setSelectedContract(null) }}
          contract={selectedContract}
          onContractUpdated={fetchContracts}
        />
      )}
    </div>
  )
}
