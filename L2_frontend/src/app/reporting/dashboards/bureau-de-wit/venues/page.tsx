'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, Loader2 } from 'lucide-react'
import { useBdwDateRange } from '../bdw-layout'
import {
  bdwApi,
  type BdwVenueCategoryMatrix,
  type BdwVenueTopicMatrix,
  type BdwVenueQuestionMatrix,
  type BdwMatrixVenue,
} from '@/lib/api/client'

const STALE_5M = 5 * 60 * 1000

type DrillLevel =
  | { level: 'chapters' }
  | { level: 'topics'; chapterKey: string; chapterName: string }
  | { level: 'questions'; chapterKey: string; chapterName: string; topicKey: string; topicName: string }

interface HeatColumn {
  key: string
  label: string
}

interface HeatCell {
  locationId: number
  columnKey: string
  green: number
  yellow: number
  red: number
}

interface HeatVenue {
  locationId: number
  name: string
}

function resolveVenueName(
  venue: BdwMatrixVenue,
  locationMap: Record<string, { venue_name: string }> | null,
): string {
  const mapped = locationMap?.[String(venue.location_id)]?.venue_name
  if (mapped) return mapped
  const name = venue.location_name || `#${venue.location_id}`
  return venue.city ? `${name} (${venue.city})` : name
}

function cellBg(green: number, yellow: number, red: number): string {
  const total = green + yellow + red
  if (total === 0) return 'bg-muted/30'
  const score = (green * 2 + yellow) / (total * 2)
  if (score >= 0.85) return 'bg-green-600/80 dark:bg-green-700/70'
  if (score >= 0.65) return 'bg-green-500/50 dark:bg-green-600/40'
  if (score >= 0.45) return 'bg-yellow-500/60 dark:bg-yellow-600/50'
  if (score >= 0.25) return 'bg-orange-500/60 dark:bg-orange-600/50'
  return 'bg-red-500/60 dark:bg-red-700/50'
}

function cellTitle(green: number, yellow: number, red: number): string {
  return `Green: ${green}, Yellow: ${yellow}, Red: ${red}`
}

/* ── Data transformers ──────────────────────────────────────────────── */

function fromChapterMatrix(
  m: BdwVenueCategoryMatrix,
  locationMap: Record<string, { venue_name: string }> | null,
): { columns: HeatColumn[]; venues: HeatVenue[]; cells: HeatCell[] } {
  return {
    columns: m.chapters.map((c) => ({ key: c.chapter_key, label: c.chapter_name })),
    venues: m.venues.map((v) => ({ locationId: v.location_id, name: resolveVenueName(v, locationMap) })),
    cells: m.cells.map((c) => ({ locationId: c.location_id, columnKey: c.chapter_key, green: c.green, yellow: c.yellow, red: c.red })),
  }
}

function fromTopicMatrix(
  m: BdwVenueTopicMatrix,
  locationMap: Record<string, { venue_name: string }> | null,
): { columns: HeatColumn[]; venues: HeatVenue[]; cells: HeatCell[] } {
  return {
    columns: m.topics.map((t) => ({
      key: t.topic_key,
      label: t.topic_nr ? `${t.topic_nr} ${t.topic_name}` : t.topic_name,
    })),
    venues: m.venues.map((v) => ({ locationId: v.location_id, name: resolveVenueName(v, locationMap) })),
    cells: m.cells.map((c) => ({ locationId: c.location_id, columnKey: c.topic_key, green: c.green, yellow: c.yellow, red: c.red })),
  }
}

function fromQuestionMatrix(
  m: BdwVenueQuestionMatrix,
  locationMap: Record<string, { venue_name: string }> | null,
): { columns: HeatColumn[]; venues: HeatVenue[]; cells: HeatCell[] } {
  return {
    columns: m.questions.map((q) => {
      const label = q.question_nr ? `${q.question_nr}. ${q.question_text}` : q.question_text
      return { key: q.question_key, label: label.length > 50 ? label.slice(0, 47) + '...' : label }
    }),
    venues: m.venues.map((v) => ({ locationId: v.location_id, name: resolveVenueName(v, locationMap) })),
    cells: m.cells.map((c) => ({ locationId: c.location_id, columnKey: c.question_key, green: c.green, yellow: c.yellow, red: c.red })),
  }
}

/* ── Breadcrumb ─────────────────────────────────────────────────────── */

function Breadcrumb({
  drill,
  onNavigate,
}: {
  drill: DrillLevel
  onNavigate: (level: DrillLevel) => void
}) {
  if (drill.level === 'chapters') return null

  return (
    <nav className="flex items-center gap-1 text-sm text-muted-foreground mb-2 flex-wrap">
      <button
        type="button"
        className="hover:text-foreground transition-colors underline-offset-2 hover:underline"
        onClick={() => onNavigate({ level: 'chapters' })}
      >
        All Chapters
      </button>
      <ChevronRight className="h-3 w-3 shrink-0" />
      {drill.level === 'topics' && (
        <span className="text-foreground font-medium">{drill.chapterName}</span>
      )}
      {drill.level === 'questions' && (
        <>
          <button
            type="button"
            className="hover:text-foreground transition-colors underline-offset-2 hover:underline"
            onClick={() =>
              onNavigate({ level: 'topics', chapterKey: drill.chapterKey, chapterName: drill.chapterName })
            }
          >
            {drill.chapterName}
          </button>
          <ChevronRight className="h-3 w-3 shrink-0" />
          <span className="text-foreground font-medium">{drill.topicName}</span>
        </>
      )}
    </nav>
  )
}

/* ── Heatmap Table ──────────────────────────────────────────────────── */

function HeatmapTable({
  columns,
  venues,
  cells,
  canDrillDown,
  onCellClick,
}: {
  columns: HeatColumn[]
  venues: HeatVenue[]
  cells: HeatCell[]
  canDrillDown: boolean
  onCellClick: (columnKey: string) => void
}) {
  const cellMap = useMemo(() => {
    const m = new Map<string, HeatCell>()
    for (const c of cells) m.set(`${c.locationId}|${c.columnKey}`, c)
    return m
  }, [cells])

  if (venues.length === 0 || columns.length === 0) {
    return <div className="text-center text-muted-foreground py-8">No data available</div>
  }

  return (
    <div className="overflow-x-auto">
      <table className="text-xs w-full">
        <thead>
          <tr>
            <th className="px-3 py-2 text-left font-medium sticky left-0 bg-card z-10 min-w-[160px]">
              Venue
            </th>
            {columns.map((col) => (
              <th
                key={col.key}
                className={`px-2 py-2 text-center font-medium whitespace-nowrap max-w-[140px] truncate ${
                  canDrillDown ? 'cursor-pointer hover:text-primary transition-colors' : ''
                }`}
                title={col.label}
                onClick={() => canDrillDown && onCellClick(col.key)}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {venues.map((v) => (
            <tr key={v.locationId} className="border-b last:border-0">
              <td className="px-3 py-2 font-medium whitespace-nowrap sticky left-0 bg-card z-10">
                {v.name}
              </td>
              {columns.map((col) => {
                const cell = cellMap.get(`${v.locationId}|${col.key}`)
                const g = cell?.green ?? 0
                const y = cell?.yellow ?? 0
                const r = cell?.red ?? 0
                const hasData = cell !== undefined
                return (
                  <td
                    key={col.key}
                    className={`px-2 py-2 text-center tabular-nums transition-colors ${
                      hasData ? cellBg(g, y, r) : 'bg-muted/20'
                    } ${canDrillDown ? 'cursor-pointer hover:ring-1 hover:ring-primary/50' : ''}`}
                    title={hasData ? cellTitle(g, y, r) : 'No data'}
                    onClick={() => canDrillDown && onCellClick(col.key)}
                  >
                    {hasData ? (
                      <span className="text-white drop-shadow-sm">
                        {g}/{y}/{r}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/* ── Main Page ──────────────────────────────────────────────────────── */

export default function BdwVenuesPage() {
  const { startDate, endDate, locationMap, venueScope } = useBdwDateRange()

  const [drill, setDrill] = useState<DrillLevel>({ level: 'chapters' })

  const chaptersQuery = useQuery({
    queryKey: ['bdw-venue-chapter-matrix', startDate, endDate, venueScope],
    queryFn: () => bdwApi.getVenueCategoryMatrix({ start_date: startDate, end_date: endDate, venue_scope: venueScope }),
    staleTime: STALE_5M,
  })

  const chapterKey = drill.level !== 'chapters' ? (drill as { chapterKey: string }).chapterKey : null
  const topicsQuery = useQuery({
    queryKey: ['bdw-venue-topic-matrix', startDate, endDate, venueScope, chapterKey],
    queryFn: () =>
      bdwApi.getVenueTopicMatrix({ start_date: startDate, end_date: endDate, venue_scope: venueScope, chapter_key: chapterKey! }),
    enabled: chapterKey !== null,
    staleTime: STALE_5M,
  })

  const topicKey = drill.level === 'questions' ? drill.topicKey : null
  const questionsQuery = useQuery({
    queryKey: ['bdw-venue-question-matrix', startDate, endDate, venueScope, topicKey],
    queryFn: () =>
      bdwApi.getVenueQuestionMatrix({ start_date: startDate, end_date: endDate, venue_scope: venueScope, topic_key: topicKey! }),
    enabled: topicKey !== null,
    staleTime: STALE_5M,
  })

  useEffect(() => {
    setDrill({ level: 'chapters' })
  }, [startDate, endDate, venueScope])

  const { heatData, loading, error, levelLabel } = useMemo(() => {
    if (drill.level === 'chapters') {
      return {
        heatData: chaptersQuery.data ? fromChapterMatrix(chaptersQuery.data, locationMap) : null,
        loading: chaptersQuery.isLoading,
        error: chaptersQuery.error,
        levelLabel: 'Chapters',
      }
    }
    if (drill.level === 'topics') {
      return {
        heatData: topicsQuery.data ? fromTopicMatrix(topicsQuery.data, locationMap) : null,
        loading: topicsQuery.isLoading,
        error: topicsQuery.error,
        levelLabel: 'Topics',
      }
    }
    return {
      heatData: questionsQuery.data ? fromQuestionMatrix(questionsQuery.data, locationMap) : null,
      loading: questionsQuery.isLoading,
      error: questionsQuery.error,
      levelLabel: 'Questions',
    }
  }, [drill, chaptersQuery, topicsQuery, questionsQuery, locationMap])

  const handleCellClick = useCallback(
    (columnKey: string) => {
      if (drill.level === 'chapters') {
        const chapter = chaptersQuery.data?.chapters.find((c) => c.chapter_key === columnKey)
        if (chapter) {
          setDrill({ level: 'topics', chapterKey: chapter.chapter_key, chapterName: chapter.chapter_name })
        }
      } else if (drill.level === 'topics') {
        const topic = topicsQuery.data?.topics.find((t) => t.topic_key === columnKey)
        if (topic) {
          setDrill({
            level: 'questions',
            chapterKey: (drill as { chapterKey: string; chapterName: string }).chapterKey,
            chapterName: (drill as { chapterKey: string; chapterName: string }).chapterName,
            topicKey: topic.topic_key,
            topicName: topic.topic_nr ? `${topic.topic_nr} ${topic.topic_name}` : topic.topic_name,
          })
        }
      }
    },
    [drill, chaptersQuery.data, topicsQuery.data],
  )

  if (loading && !heatData) {
    return (
      <div className="space-y-3 animate-pulse">
        <div className="h-64 rounded-lg bg-muted" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive">
        {(error as Error).message}
      </div>
    )
  }

  if (!heatData || (heatData.venues.length === 0 && !loading)) {
    return <div className="text-center text-muted-foreground py-8">No venue data for the selected period</div>
  }

  const canDrillDown = drill.level !== 'questions'

  return (
    <div className="space-y-4">
      <div className="rounded-lg border bg-card">
        <div className="px-4 py-3 border-b">
          <Breadcrumb drill={drill} onNavigate={setDrill} />
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-medium">Venue / {levelLabel} Heatmap</h2>
              <p className="text-sm text-muted-foreground">
                {canDrillDown
                  ? 'Click a column header or cell to drill down into subsections'
                  : 'Lowest level — individual question assessments per venue'}
              </p>
            </div>
            {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          </div>
        </div>

        <div className="p-4">
          <HeatmapTable
            columns={heatData.columns}
            venues={heatData.venues}
            cells={heatData.cells}
            canDrillDown={canDrillDown}
            onCellClick={handleCellClick}
          />
        </div>
      </div>

      <div className="flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-green-600/80 dark:bg-green-700/70" /> Mostly green</span>
        <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-yellow-500/60 dark:bg-yellow-600/50" /> Mixed</span>
        <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-red-500/60 dark:bg-red-700/50" /> Red dominant</span>
        <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-muted/20" /> No data</span>
      </div>
    </div>
  )
}
