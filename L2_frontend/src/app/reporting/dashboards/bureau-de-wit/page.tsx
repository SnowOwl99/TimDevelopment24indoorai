'use client'

import { Fragment, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ExternalLink } from 'lucide-react'
import { useBdwDateRange } from './bdw-layout'
import { colorDot, scoreColor, GyrCounts, KpiCard } from './bdw-components'
import { bdwApi, type BdwLatestAuditPerVenue, type BdwSectionScore } from '@/lib/api/client'

const STALE_5M = 5 * 60 * 1000

export default function BdwOverviewPage() {
  const { startDate, endDate, venueScope, locationMap } = useBdwDateRange()

  const venuesQuery = useQuery({
    queryKey: ['bdw-latest-audit', startDate, endDate, venueScope],
    queryFn: () =>
      bdwApi.getLatestAuditPerVenue({ start_date: startDate, end_date: endDate, venue_scope: venueScope })
        .then((res) => res.items),
    staleTime: STALE_5M,
  })

  const sectionsQuery = useQuery({
    queryKey: ['bdw-section-scores', startDate, endDate, venueScope],
    queryFn: () =>
      bdwApi.getSectionScores({ start_date: startDate, end_date: endDate, venue_scope: venueScope })
        .then((res) => res.items),
    staleTime: STALE_5M,
  })

  const venues = venuesQuery.data ?? []
  const sections = sectionsQuery.data ?? []
  const loading = venuesQuery.isLoading || sectionsQuery.isLoading
  const error = venuesQuery.error || sectionsQuery.error

  const resolveVenueName = (v: BdwLatestAuditPerVenue) =>
    locationMap?.[String(v.location_id)]?.venue_name || v.location_name || `#${v.location_id}`

  const stats = useMemo(() => {
    const total = venues.length
    const avgScore = total > 0
      ? Math.round(venues.reduce((sum, v) => sum + (v.score_perc ?? 0), 0) / total)
      : 0
    const greenVenues = venues.filter((v) => v.red_count === 0 && v.yellow_count === 0).length
    const redVenues = venues.filter((v) => v.red_count > 0).length
    return { total, avgScore, greenVenues, redVenues }
  }, [venues])

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 animate-pulse">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-24 rounded-lg bg-muted" />
        ))}
      </div>
    )
  }

  if (error) {
    return <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive">{(error as Error).message}</div>
  }

  return (
    <div className="space-y-6">
      <KpiRow stats={stats} />
      <LatestAuditTable venues={venues} resolveVenueName={resolveVenueName} />
      <SectionScoresTable sections={sections} />
    </div>
  )
}

/* ---------- KPI Row ---------- */

function KpiRow({ stats }: { stats: { total: number; avgScore: number; greenVenues: number; redVenues: number } }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <KpiCard title="Venues Audited" value={String(stats.total)} />
      <KpiCard title="Avg Score %" value={`${stats.avgScore}%`} />
      <KpiCard title="All Green" value={String(stats.greenVenues)} subtitle={`of ${stats.total}`} />
      <KpiCard
        title="Red Items"
        value={String(stats.redVenues)}
        subtitle="venues with red"
        variant={stats.redVenues > 0 ? 'destructive' : 'default'}
      />
    </div>
  )
}

/* ---------- Latest Audit per Venue ---------- */

function LatestAuditTable({
  venues,
  resolveVenueName,
}: {
  venues: BdwLatestAuditPerVenue[]
  resolveVenueName: (v: BdwLatestAuditPerVenue) => string
}) {
  return (
    <div className="rounded-lg border bg-card">
      <div className="px-4 py-3 border-b">
        <h2 className="text-lg font-medium">Latest Audit per Venue</h2>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/50">
              <th className="px-4 py-2 text-left font-medium">Venue</th>
              <th className="px-4 py-2 text-left font-medium">City</th>
              <th className="px-4 py-2 text-left font-medium">Type</th>
              <th className="px-4 py-2 text-left font-medium">Audit Date</th>
              <th className="px-4 py-2 text-right font-medium">Score %</th>
              <th className="px-4 py-2 text-center font-medium">G / Y / R</th>
              <th className="px-4 py-2 text-left font-medium">Auditor</th>
              <th className="px-4 py-2 text-center font-medium">Report</th>
            </tr>
          </thead>
          <tbody>
            {venues.map((v) => (
              <tr key={v.location_id} className="border-b last:border-0 hover:bg-muted/30">
                <td className="px-4 py-2 font-medium">{resolveVenueName(v)}</td>
                <td className="px-4 py-2 text-muted-foreground">{v.city || '-'}</td>
                <td className="px-4 py-2 text-muted-foreground text-xs">{v.audit_type || '-'}</td>
                <td className="px-4 py-2">{v.audit_date || '-'}</td>
                <td className="px-4 py-2 text-right tabular-nums text-xs">
                  <span className="flex items-center justify-end gap-1">
                    {v.score_perc != null && colorDot(v.score_perc >= 80 ? 'GREEN' : 'RED')}
                    {v.score_perc != null ? `${v.score_perc}%` : '-'}
                  </span>
                </td>
                <td className="px-4 py-2 text-center">
                  <GyrCounts green={v.green_count} yellow={v.yellow_count} red={v.red_count} />
                </td>
                <td className="px-4 py-2 text-muted-foreground">{v.auditor || '-'}</td>
                <td className="px-4 py-2 text-center">
                  {v.link_to_report ? (
                    <a
                      href={v.link_to_report}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                      title="Open audit report"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : (
                    <span className="text-muted-foreground">-</span>
                  )}
                </td>
              </tr>
            ))}
            {venues.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                  No audit data for the selected period
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/* ---------- Section Scores Summary ---------- */

function SectionScoresTable({ sections }: { sections: BdwSectionScore[] }) {
  return (
    <div className="rounded-lg border bg-card">
      <div className="px-4 py-3 border-b">
        <h2 className="text-lg font-medium">Section Scores Summary</h2>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/50">
              <th className="px-4 py-2 text-left font-medium">Section</th>
              <th className="px-4 py-2 text-center font-medium">G / Y / R</th>
              <th className="px-4 py-2 text-right font-medium">Assessed</th>
              <th className="px-4 py-2 text-right font-medium">Audits</th>
            </tr>
          </thead>
          <tbody>
            {sections.map((s) => (
              <Fragment key={s.chapter_key}>
                <tr className="border-b bg-muted/30 hover:bg-muted/50">
                  <td className="px-4 py-2 font-semibold">
                    {s.chapter_nr ? `${s.chapter_nr}. ` : ''}{s.chapter_name}
                  </td>
                  <td className="px-4 py-2 text-center font-semibold">
                    <GyrCounts green={s.green_count} yellow={s.yellow_count} red={s.red_count} />
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-xs font-semibold">{s.total_assessed}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-xs font-semibold">{s.audits_count}</td>
                </tr>
                {(s.topics ?? []).map((t) => (
                  <tr key={t.topic_key} className="border-b last:border-0 hover:bg-muted/20">
                    <td className="px-4 py-1.5 pl-8 text-muted-foreground">
                      {t.topic_nr ? `${t.topic_nr} ` : ''}{t.topic_name}
                    </td>
                    <td className="px-4 py-1.5 text-center text-muted-foreground">
                      <GyrCounts green={t.green_count} yellow={t.yellow_count} red={t.red_count} />
                    </td>
                    <td className="px-4 py-1.5 text-right tabular-nums text-xs text-muted-foreground">{t.total_assessed}</td>
                    <td className="px-4 py-1.5 text-right tabular-nums text-xs text-muted-foreground">{t.audits_count}</td>
                  </tr>
                ))}
              </Fragment>
            ))}
            {sections.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">
                  No section data for the selected period
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
