'use client'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Coins, PackageOpen, TrendingUp } from 'lucide-react'
import { SimpleBar, SimpleLine, monthKey, monthLabel, useFacilitiesIntelligenceData } from '../facilities-intelligence'
import { useTranslation } from 'react-i18next'

export default function FinancialsPage() {
  const { t } = useTranslation()
  const { filteredTickets, openTickets } = useFacilitiesIntelligenceData()

  const avgCostPerTicket = filteredTickets.length
    ? Math.round(filteredTickets.reduce((acc, t) => acc + t.estimatedCostEur, 0) / filteredTickets.length)
    : 0

  const materialsOpenCount = openTickets.filter((t) => t.materialsOrdered).length
  const materialsOpenAvgCost = materialsOpenCount
    ? Math.round(
        openTickets.filter((t) => t.materialsOrdered).reduce((acc, t) => acc + t.estimatedCostEur, 0) / materialsOpenCount
      )
    : 0

  const costByImpact = ['critical', 'high', 'medium', 'low'].map((impact) => {
    const subset = filteredTickets.filter((t) => t.impact === impact)
    return {
      value: impact,
      avgCost: subset.length ? Math.round(subset.reduce((acc, t) => acc + t.estimatedCostEur, 0) / subset.length) : 0,
    }
  })

  const monthlyCostTrend = Array.from({ length: 12 }, (_, month) => {
    const key = monthKey(new Date(2025, month, 1))
    const monthTickets = filteredTickets.filter((t) => monthKey(new Date(t.createdAt)) === key)
    const monthCost = monthTickets.reduce((acc, t) => acc + t.estimatedCostEur, 0)
    const planned = 10000
    return {
      month: monthLabel(new Date(2025, month, 1)),
      actual: monthCost,
      planned,
    }
  })

  const materialsLeadTimeByRegion = Array.from(
    filteredTickets.reduce((map, t) => {
      if (!t.materialsOrdered) return map
      const values = map.get(t.region) ?? []
      values.push((t.urgency === 'critical' ? 3 : 7) + (t.impact === 'high' ? 1 : 4))
      map.set(t.region, values)
      return map
    }, new Map<string, number[]>()).entries()
  ).map(([region, values]) => ({
    value: region,
    leadDays: Number((values.reduce((a, b) => a + b, 0) / Math.max(1, values.length)).toFixed(1)),
  }))

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>
                {t('pages.financials.averageCostPerTicket', { defaultValue: 'Average Cost per Ticket' })}
              </CardDescription>
              <Coins className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">EUR {avgCostPerTicket}</div>
            <p className="text-xs text-muted-foreground mt-1">Mock cost estimate per ticket</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Open Materials Orders</CardDescription>
              <PackageOpen className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{materialsOpenCount}</div>
            <p className="text-xs text-muted-foreground mt-1">Avg EUR {materialsOpenAvgCost} per open materials ticket</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Forecast Signal</CardDescription>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {monthlyCostTrend.reduce((acc, r) => acc + Number(r.actual), 0) >
              monthlyCostTrend.reduce((acc, r) => acc + Number(r.planned), 0)
                ? 'Over'
                : 'Within'}
            </div>
            <p className="text-xs text-muted-foreground mt-1">Mock actual vs planned annual spend</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Average Cost by Impact</CardTitle>
            <CardDescription>Cost intensity by impact tier</CardDescription>
          </CardHeader>
          <CardContent>
            <SimpleBar data={costByImpact} horizontal yKey="value" bars={[{ key: 'avgCost', color: '#2563eb' }]} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Monthly Budget Burn vs Plan</CardTitle>
            <CardDescription>Mock planning baseline versus monthly ticket cost</CardDescription>
          </CardHeader>
          <CardContent>
            <SimpleLine
              data={monthlyCostTrend}
              lines={[
                { key: 'actual', color: '#f97316' },
                { key: 'planned', color: '#16a34a' },
              ]}
            />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Materials Lead Time by Region</CardTitle>
          <CardDescription>Placeholder lead-time proxy until supplier feed is integrated</CardDescription>
        </CardHeader>
        <CardContent>
          <SimpleBar data={materialsLeadTimeByRegion} horizontal yKey="value" bars={[{ key: 'leadDays', color: '#f59e0b' }]} />
        </CardContent>
      </Card>
    </div>
  )
}

