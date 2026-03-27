'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { apiClient, type InvoiceHistoryResponse } from '@/lib/api/client'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Loader2, Inbox } from 'lucide-react'

const PROCESSING_COLORS: Record<string, string> = {
  discovered: 'bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-300',
  ingested: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  extracted: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-300',
  classified: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300',
  routed: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
  closed: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
  skipped: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300',
  failed: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
}

export default function InvoiceRouterHistoryPage() {
  const { t } = useTranslation()
  const [data, setData] = useState<InvoiceHistoryResponse | null>(null)
  const [loading, setLoading] = useState(true)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const result = await apiClient.invoiceRouter.getHistory({ limit: 100 })
      setData(result)
    } catch (err) {
      console.error('Failed to load invoice history:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadData() }, [loadData])

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('invoiceRouter.history.title', 'Ticket History')}</CardTitle>
        <CardDescription>{t('invoiceRouter.history.subtitle', 'All processed Zoho Desk tickets.')}</CardDescription>
      </CardHeader>
      <CardContent>
        {!data?.items.length ? (
          <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
            <Inbox className="h-12 w-12 mb-3" />
            <p>{t('invoiceRouter.history.empty', 'No tickets processed yet.')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('invoiceRouter.history.columns.zohoId', 'Zoho ID')}</TableHead>
                  <TableHead>{t('invoiceRouter.history.columns.subject', 'Subject')}</TableHead>
                  <TableHead>{t('invoiceRouter.history.columns.sender', 'Sender')}</TableHead>
                  <TableHead>{t('invoiceRouter.history.columns.status', 'Status')}</TableHead>
                  <TableHead className="text-center">{t('invoiceRouter.history.columns.attachments', 'Attachments')}</TableHead>
                  <TableHead className="text-center">{t('invoiceRouter.history.columns.threads', 'Threads')}</TableHead>
                  <TableHead>{t('invoiceRouter.history.columns.created', 'Created')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((item) => (
                  <TableRow key={item.ticket_id}>
                    <TableCell className="font-mono text-xs">{item.zoho_ticket_id}</TableCell>
                    <TableCell className="max-w-[300px] truncate" title={item.subject ?? ''}>
                      {item.subject ?? '—'}
                    </TableCell>
                    <TableCell className="text-sm">{item.sender_email ?? '—'}</TableCell>
                    <TableCell>
                      <Badge variant="secondary" className={PROCESSING_COLORS[item.processing_status] ?? ''}>
                        {item.processing_status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-center">{item.attachment_count}</TableCell>
                    <TableCell className="text-center">{item.thread_count}</TableCell>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                      {new Date(item.created_at).toLocaleDateString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {data && data.total > data.limit && (
          <div className="text-sm text-muted-foreground mt-3">
            Showing {data.items.length} of {data.total}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
