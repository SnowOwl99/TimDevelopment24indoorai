'use client'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AlertTriangle, Factory, Repeat2 } from 'lucide-react'
import { SimpleBar, useFacilitiesIntelligenceData } from '../facilities-intelligence'
import { useTranslation } from 'react-i18next'

export default function AssetIntelligencePage() {
  const { t } = useTranslation()
  const { openTickets, filteredTickets } = useFacilitiesIntelligenceData()

  const topModels = Array.from(
    filteredTickets.reduce((map, t) => map.set(t.assetModel, (map.get(t.assetModel) ?? 0) + 1), new Map<string, number>()).entries()
  )
    .map(([value, tickets]) => ({ value, tickets }))
    .sort((a, b) => b.tickets - a.tickets)
    .slice(0, 8)

  const topCategories = Array.from(
    filteredTickets.reduce((map, t) => map.set(t.category, (map.get(t.category) ?? 0) + 1), new Map<string, number>()).entries()
  )
    .map(([value, tickets]) => ({ value, tickets }))
    .sort((a, b) => b.tickets - a.tickets)

  const cumulative = topModels.reduce<Array<{ value: string; pct: number; cumPct: number }>>((acc, cur, idx) => {
    const total = topModels.reduce((s, x) => s + x.tickets, 0)
    const pct = total ? Math.round((cur.tickets / total) * 100) : 0
    const prev = idx === 0 ? 0 : acc[idx - 1].cumPct
    acc.push({ value: cur.value, pct, cumPct: prev + pct })
    return acc
  }, [])

  const repeatIssueIndex = topModels.length ? topModels[0].tickets : 0
  const highRiskOpen = openTickets.filter((t) => t.impact === 'critical' || t.urgency === 'critical').length

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>
                {t('pages.assetIntelligence.repeatIssueIndex', { defaultValue: 'Repeat Issue Index' })}
              </CardDescription>
              <Repeat2 className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{repeatIssueIndex}</div>
            <p className="text-xs text-muted-foreground mt-1">Top model ticket count in filter range</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>High-Risk Open Tickets</CardDescription>
              <AlertTriangle className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{highRiskOpen}</div>
            <p className="text-xs text-muted-foreground mt-1">Critical urgency or impact currently open</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Distinct Asset Models</CardDescription>
              <Factory className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{new Set(filteredTickets.map((t) => t.assetModel)).size}</div>
            <p className="text-xs text-muted-foreground mt-1">Active in current selection</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Top Failing Asset Models</CardTitle>
            <CardDescription>Ticket count by model (Pareto base)</CardDescription>
          </CardHeader>
          <CardContent>
            <SimpleBar data={topModels} horizontal yKey="value" bars={[{ key: 'tickets', color: '#2563eb' }]} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Category Load</CardTitle>
            <CardDescription>Reactive pressure by issue category</CardDescription>
          </CardHeader>
          <CardContent>
            <SimpleBar data={topCategories} horizontal yKey="value" bars={[{ key: 'tickets', color: '#f97316' }]} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Pareto Readout (80/20)</CardTitle>
          <CardDescription>How quickly top models account for total failures</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground space-y-1">
          {cumulative.map((row) => (
            <p key={row.value}>
              {row.value}: {row.pct}% contribution, {row.cumPct}% cumulative
            </p>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

