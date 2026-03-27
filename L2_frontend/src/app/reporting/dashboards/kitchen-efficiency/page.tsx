'use client'

/**
 * Kitchen Efficiency Dashboard
 * Sample dashboard with chart/table toggle
 */

import { useState } from 'react'
import { DashboardFilters } from '@/components/reporting/DashboardFilters'
import { ChartView } from '@/components/reporting/ChartView'
import { DataTableView } from '@/components/reporting/DataTableView'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { BarChart3, Table2, Clock, TrendingUp, Package, CheckCircle2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

// Mock data - will be replaced with API calls later
const mockHourlyData = [
  { label: '08:00', orderCount: 45, avgServiceTime: 320 },
  { label: '09:00', orderCount: 78, avgServiceTime: 310 },
  { label: '10:00', orderCount: 120, avgServiceTime: 340 },
  { label: '11:00', orderCount: 145, avgServiceTime: 350 },
  { label: '12:00', orderCount: 198, avgServiceTime: 380 },
  { label: '13:00', orderCount: 165, avgServiceTime: 365 },
  { label: '14:00', orderCount: 132, avgServiceTime: 330 },
  { label: '15:00', orderCount: 98, avgServiceTime: 315 },
  { label: '16:00', orderCount: 87, avgServiceTime: 305 },
  { label: '17:00', orderCount: 112, avgServiceTime: 325 },
]

const mockStationData = [
  { station: 'Friet', orders: 450, percentage: 35 },
  { station: 'Snack', orders: 320, percentage: 25 },
  { station: 'Drank', orders: 280, percentage: 22 },
  { station: 'IJs', orders: 230, percentage: 18 },
]

const mockKPIs = [
  { label: 'Gem. Service Tijd', value: '5m 32s', icon: Clock },
  { label: 'Eerste Response', value: '1m 15s', icon: TrendingUp },
  { label: 'Voltooide Orders', value: '1,245', icon: CheckCircle2 },
  { label: 'Producten per Order', value: '3.2', icon: Package },
]

export default function KitchenEfficiencyDashboard() {
  const { t } = useTranslation()
  const [selectedVenue, setSelectedVenue] = useState('all')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [viewMode, setViewMode] = useState<'chart' | 'table'>('chart')

  const mockVenues = [
    { id: '1', name: 'Beestenboel Amsterdam' },
    { id: '2', name: 'Monkey Town Rotterdam' },
    { id: '3', name: 'Candy Castle Utrecht' },
  ]

  const tableColumns = [
    { key: 'label', label: 'Tijd', sortable: true },
    { key: 'orderCount', label: 'Orders', sortable: true, align: 'right' as const },
    { key: 'avgServiceTime', label: 'Gem. Service (s)', sortable: true, align: 'right' as const },
  ]

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-3xl font-bold text-foreground">
          {t('pages.kitchenEfficiency.title', { defaultValue: 'Kitchen Efficiency Dashboard' })}
        </h1>
        <p className="text-muted-foreground mt-2">
          {t('pages.kitchenEfficiency.subtitle', {
            defaultValue: 'Monitor service times, order throughput, and kitchen performance metrics',
          })}
        </p>
      </div>

      {/* Filters */}
      <DashboardFilters
        venues={mockVenues}
        selectedVenue={selectedVenue}
        onVenueChange={setSelectedVenue}
        startDate={startDate}
        onStartDateChange={setStartDate}
        endDate={endDate}
        onEndDateChange={setEndDate}
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {mockKPIs.map((kpi) => {
          const Icon = kpi.icon
          return (
            <Card key={kpi.label}>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    {kpi.label}
                  </CardTitle>
                  <Icon className="h-5 w-5 text-muted-foreground" />
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold">{kpi.value}</p>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {/* Chart/Table Toggle */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Orders per Uur</CardTitle>
              <CardDescription>Ordervolume gedurende de dag</CardDescription>
            </div>
            <div className="flex gap-2">
              <Button
                variant={viewMode === 'chart' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setViewMode('chart')}
              >
                <BarChart3 className="h-4 w-4 mr-2" />
                Chart
              </Button>
              <Button
                variant={viewMode === 'table' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setViewMode('table')}
              >
                <Table2 className="h-4 w-4 mr-2" />
                Table
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {viewMode === 'chart' ? (
            <ChartView
              data={mockHourlyData}
              chartType="bar"
              title=""
              dataKey="orderCount"
              xAxisKey="label"
            />
          ) : (
            <DataTableView
              data={mockHourlyData}
              columns={tableColumns}
              title=""
            />
          )}
        </CardContent>
      </Card>

      {/* Station Distribution */}
      <ChartView
        data={mockStationData}
        chartType="pie"
        title="Verdeling per Station"
        description="Orders verdeeld over bereidingsstations"
        dataKey="orders"
        xAxisKey="station"
        height={300}
      />
    </div>
  )
}

