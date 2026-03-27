'use client'

import { createContext, useContext, useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

export type ImpactLevel = 'low' | 'medium' | 'high' | 'critical'
export type UrgencyLevel = 'low' | 'medium' | 'high' | 'critical'
export type TicketStatus = 'new' | 'in_progress' | 'awaiting_materials' | 'under_review' | 'done'

export type TicketRecord = {
  id: string
  venue: string
  region: string
  createdAt: string
  acknowledgedAt: string
  closedAt: string | null
  dueAt: string
  impact: ImpactLevel
  urgency: UrgencyLevel
  status: TicketStatus
  hasComplication: boolean
  materialsOrdered: boolean
  preventive: boolean
  preventiveRejected: boolean
  preventiveCompletedBeforeDue: boolean
  category: string
  assetModel: string
  estimatedCostEur: number
}

export type FiltersState = {
  startDate: string
  endDate: string
  asOfDate: string
  selectedRegion: string
  selectedVenue: string
}

type FiltersContextValue = FiltersState & {
  setStartDate: (v: string) => void
  setEndDate: (v: string) => void
  setAsOfDate: (v: string) => void
  setSelectedRegion: (v: string) => void
  setSelectedVenue: (v: string) => void
}

export const IMPACT_ORDER: ImpactLevel[] = ['critical', 'high', 'medium', 'low']
export const URGENCY_ORDER: UrgencyLevel[] = ['critical', 'high', 'medium', 'low']
export const PIE_COLORS = ['#ef4444', '#f97316', '#facc15', '#22c55e']
const CHART_TOOLTIP_CONTENT_STYLE: React.CSSProperties = {
  backgroundColor: 'hsl(var(--popover))',
  borderColor: 'hsl(var(--border))',
  borderRadius: '8px',
  color: 'hsl(var(--popover-foreground))',
}
const CHART_TOOLTIP_LABEL_STYLE: React.CSSProperties = {
  color: 'hsl(var(--popover-foreground))',
}
const CHART_TOOLTIP_ITEM_STYLE: React.CSSProperties = {
  color: 'hsl(var(--popover-foreground))',
}
const CHART_TOOLTIP_CURSOR_STYLE = {
  fill: 'hsl(var(--muted))',
  opacity: 0.22,
}

export const VENUES = [
  { venue: 'Amsterdam Noord', region: 'North' },
  { venue: 'Amsterdam Zuid', region: 'North' },
  { venue: 'Rotterdam Centrum', region: 'West' },
  { venue: 'Utrecht Leidsche Rijn', region: 'Central' },
  { venue: 'Eindhoven Woensel', region: 'South' },
  { venue: 'Breda Centrum', region: 'South' },
  { venue: 'Zwolle Stadshagen', region: 'East' },
  { venue: 'Groningen Europapark', region: 'North' },
]

const MODELS = ['Electrolux Hob 500', 'Merrychef E2S', 'Hobart FX', 'Daikin RTU-40', 'Franke A600']
const CATEGORIES = ['Electrical', 'HVAC', 'Kitchen Equipment', 'Plumbing', 'Safety']

function addDays(isoDate: string, days: number): string {
  const d = new Date(isoDate)
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

function getDefaultDates(): { start: string; end: string } {
  const now = new Date()
  const lastWeek = new Date(now)
  lastWeek.setDate(lastWeek.getDate() - 7)
  const getMonday = (d: Date) => {
    const day = d.getDay()
    const diff = d.getDate() - day + (day === 0 ? -6 : 1)
    return new Date(d.setDate(diff))
  }
  const mon = getMonday(new Date(lastWeek))
  const sun = new Date(mon)
  sun.setDate(sun.getDate() + 6)
  const fmt = (d: Date) => d.toISOString().slice(0, 10)
  return { start: fmt(mon), end: fmt(sun) }
}

export function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function monthLabel(date: Date): string {
  return date.toLocaleString('en-US', { month: 'short', year: '2-digit' })
}

export function daysBetween(start: string, end: string): number {
  const startMs = new Date(start).getTime()
  const endMs = new Date(end).getTime()
  return Math.max(0, Math.floor((endMs - startMs) / 86400000))
}

function slaTargetDays(urgency: UrgencyLevel): number {
  if (urgency === 'critical') return 2
  if (urgency === 'high') return 5
  if (urgency === 'medium') return 10
  return 20
}

export const MOCK_TICKETS: TicketRecord[] = (() => {
  const records: TicketRecord[] = []
  let id = 1
  for (let month = 0; month < 12; month += 1) {
    for (let v = 0; v < VENUES.length; v += 1) {
      for (let n = 0; n < 2; n += 1) {
        const day = (v % 5) + 2 + n * 9
        const createdAt = new Date(2025, month, day).toISOString().slice(0, 10)
        const urgency = URGENCY_ORDER[(month + v + n) % URGENCY_ORDER.length]
        const impact = IMPACT_ORDER[(month + v + n + 1) % IMPACT_ORDER.length]
        const targetDays = slaTargetDays(urgency)
        const closeLag = [2, 6, 14, 33][(month + v + n) % 4]
        const closedAt = (month + v + n) % 4 === 0 ? null : addDays(createdAt, closeLag)
        const status: TicketStatus = closedAt
          ? 'done'
          : (month + v + n) % 3 === 0
          ? 'awaiting_materials'
          : (month + v + n) % 2 === 0
          ? 'in_progress'
          : 'under_review'

        records.push({
          id: `FT-${String(id).padStart(4, '0')}`,
          venue: VENUES[v].venue,
          region: VENUES[v].region,
          createdAt,
          acknowledgedAt: addDays(createdAt, (month + v + n) % 3),
          closedAt,
          dueAt: addDays(createdAt, targetDays),
          impact,
          urgency,
          status,
          hasComplication: (month + v + n) % 6 === 0,
          materialsOrdered: (month + v + n) % 5 === 0,
          preventive: (month + v + n) % 4 === 0,
          preventiveRejected: (month + v + n) % 11 === 0,
          preventiveCompletedBeforeDue: (month + v + n) % 4 === 0 ? (month + v + n) % 3 !== 0 : false,
          category: CATEGORIES[(month + v + n) % CATEGORIES.length],
          assetModel: MODELS[(month + v + n) % MODELS.length],
          estimatedCostEur: 120 + ((month * 37 + v * 19 + n * 73) % 1250),
        })
        id += 1
      }
    }
  }
  return records
})()

const FiltersContext = createContext<FiltersContextValue | null>(null)

export function FacilitiesIntelligenceProvider({ children }: { children: React.ReactNode }) {
  const defaultDates = useMemo(getDefaultDates, [])
  const [startDate, setStartDate] = useState(defaultDates.start)
  const [endDate, setEndDate] = useState(defaultDates.end)
  const [asOfDate, setAsOfDate] = useState(defaultDates.end)
  const [selectedRegion, setSelectedRegion] = useState('all')
  const [selectedVenue, setSelectedVenue] = useState('all')

  const value = useMemo(
    () => ({
      startDate,
      endDate,
      asOfDate,
      selectedRegion,
      selectedVenue,
      setStartDate,
      setEndDate,
      setAsOfDate,
      setSelectedRegion,
      setSelectedVenue,
    }),
    [asOfDate, endDate, selectedRegion, selectedVenue, startDate]
  )

  return <FiltersContext.Provider value={value}>{children}</FiltersContext.Provider>
}

export function useFacilitiesFilters(): FiltersContextValue {
  const ctx = useContext(FiltersContext)
  if (!ctx) throw new Error('useFacilitiesFilters must be used within FacilitiesIntelligenceProvider')
  return ctx
}

export function useFacilitiesIntelligenceData() {
  const filters = useFacilitiesFilters()
  const regions = useMemo(() => Array.from(new Set(VENUES.map((v) => v.region))), [])
  const venuesByRegion = useMemo(
    () => VENUES.filter((v) => filters.selectedRegion === 'all' || v.region === filters.selectedRegion).map((v) => v.venue),
    [filters.selectedRegion]
  )

  const filteredTickets = useMemo(() => {
    return MOCK_TICKETS.filter((ticket) => {
      if (filters.selectedRegion !== 'all' && ticket.region !== filters.selectedRegion) return false
      if (filters.selectedVenue !== 'all' && ticket.venue !== filters.selectedVenue) return false
      if (filters.startDate && ticket.createdAt < filters.startDate) return false
      if (filters.endDate && ticket.createdAt > filters.endDate) return false
      return true
    })
  }, [filters.endDate, filters.selectedRegion, filters.selectedVenue, filters.startDate])

  const openTickets = useMemo(
    () =>
      filteredTickets.filter(
        (ticket) => ticket.createdAt <= filters.asOfDate && (!ticket.closedAt || ticket.closedAt > filters.asOfDate)
      ),
    [filteredTickets, filters.asOfDate]
  )

  const closedTickets = useMemo(
    () => filteredTickets.filter((ticket) => !!ticket.closedAt && ticket.closedAt <= filters.asOfDate),
    [filteredTickets, filters.asOfDate]
  )

  return {
    ...filters,
    regions,
    venuesByRegion,
    filteredTickets,
    openTickets,
    closedTickets,
  }
}

export function FacilitiesGlobalFilters() {
  const {
    startDate,
    endDate,
    asOfDate,
    selectedRegion,
    selectedVenue,
    setStartDate,
    setEndDate,
    setAsOfDate,
    setSelectedRegion,
    setSelectedVenue,
  } = useFacilitiesFilters()

  const regions = useMemo(() => Array.from(new Set(VENUES.map((v) => v.region))), [])
  const venuesByRegion = useMemo(
    () => VENUES.filter((v) => selectedRegion === 'all' || v.region === selectedRegion).map((v) => v.venue),
    [selectedRegion]
  )

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div>
          <h3 className="text-lg font-semibold">Global Filters</h3>
          <p className="text-xs text-muted-foreground">Applies to all Facilities Intelligence pages</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          <div className="space-y-2">
            <label htmlFor="fi-start-date" className="text-sm font-medium">
              Created from
            </label>
            <Input id="fi-start-date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          <div className="space-y-2">
            <label htmlFor="fi-end-date" className="text-sm font-medium">
              Created to
            </label>
            <Input id="fi-end-date" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
          <div className="space-y-2">
            <label htmlFor="fi-as-of-date" className="text-sm font-medium">
              Snapshot date
            </label>
            <Input id="fi-as-of-date" type="date" value={asOfDate} onChange={(e) => setAsOfDate(e.target.value)} />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Regions</label>
            <Select
              value={selectedRegion}
              onValueChange={(value) => {
                setSelectedRegion(value)
                setSelectedVenue('all')
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="All regions" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All regions</SelectItem>
                {regions.map((region) => (
                  <SelectItem key={region} value={region}>
                    {region}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Venue</label>
            <Select value={selectedVenue} onValueChange={setSelectedVenue}>
              <SelectTrigger>
                <SelectValue placeholder="All venues" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All venues</SelectItem>
                {venuesByRegion.map((venue) => (
                  <SelectItem key={venue} value={venue}>
                    {venue}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

export function SimplePie({
  data,
  height = 280,
}: {
  data: Array<{ name: string; value: number }>
  height?: number
}) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" outerRadius={95} label>
            {data.map((_, idx) => (
              <Cell key={`pie-${idx}`} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={CHART_TOOLTIP_CONTENT_STYLE}
            labelStyle={CHART_TOOLTIP_LABEL_STYLE}
            itemStyle={CHART_TOOLTIP_ITEM_STYLE}
          />
          <Legend />
        </PieChart>
      </ResponsiveContainer>
    </div>
  )
}

export function SimpleLine({
  data,
  lines,
  height = 320,
}: {
  data: Array<Record<string, string | number>>
  lines: Array<{
    key: string
    color: string
    strokeWidth?: number
    opacity?: number
    dot?: boolean
  }>
  height?: number
}) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="month" />
          <YAxis allowDecimals={false} />
          <Tooltip
            cursor={CHART_TOOLTIP_CURSOR_STYLE}
            contentStyle={CHART_TOOLTIP_CONTENT_STYLE}
            labelStyle={CHART_TOOLTIP_LABEL_STYLE}
            itemStyle={CHART_TOOLTIP_ITEM_STYLE}
          />
          <Legend />
          {lines.map((line) => (
            <Line
              key={line.key}
              type="monotone"
              dataKey={line.key}
              stroke={line.color}
              strokeWidth={line.strokeWidth ?? 2}
              strokeOpacity={line.opacity ?? 1}
              dot={line.dot ?? false}
              activeDot={{ r: 4 }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

export function SimpleBar({
  data,
  bars,
  height = 320,
  horizontal = false,
  xKey = 'month',
  yKey = 'value',
}: {
  data: Array<Record<string, string | number>>
  bars: Array<{ key: string; color: string; stackId?: string }>
  height?: number
  horizontal?: boolean
  xKey?: string
  yKey?: string
}) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={horizontal ? { left: 40 } : undefined}>
          <CartesianGrid strokeDasharray="3 3" />
          {horizontal ? (
            <>
              <XAxis type="number" allowDecimals={false} />
              <YAxis type="category" dataKey={yKey} width={160} />
            </>
          ) : (
            <>
              <XAxis dataKey={xKey} />
              <YAxis allowDecimals={false} />
            </>
          )}
          <Tooltip
            cursor={CHART_TOOLTIP_CURSOR_STYLE}
            contentStyle={CHART_TOOLTIP_CONTENT_STYLE}
            labelStyle={CHART_TOOLTIP_LABEL_STYLE}
            itemStyle={CHART_TOOLTIP_ITEM_STYLE}
          />
          <Legend />
          {bars.map((bar) => (
            <Bar key={bar.key} dataKey={bar.key} fill={bar.color} stackId={bar.stackId} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

