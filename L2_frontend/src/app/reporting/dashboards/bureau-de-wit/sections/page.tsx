'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, Loader2 } from 'lucide-react'
import { useBdwDateRange } from '../bdw-layout'
import { GyrCounts } from '../bdw-components'
import {
  bdwApi,
  type BdwSectionScore,
  type BdwTopicScore,
  type BdwTopicQuestion,
  type BdwQuestionVenueScore,
  type BdwVenueScope,
} from '@/lib/api/client'

const STALE_5M = 5 * 60 * 1000

/* ── Thin color bar ─────────────────────────────────────────────────── */

function MiniBar({ green, yellow, red }: { green: number; yellow: number; red: number }) {
  const total = green + yellow + red
  if (total === 0) return null
  const g = (green / total) * 100
  const y = (yellow / total) * 100
  const r = (red / total) * 100
  return (
    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted/40">
      {g > 0 && <div className="bg-green-500" style={{ width: `${g}%` }} />}
      {y > 0 && <div className="bg-yellow-500" style={{ width: `${y}%` }} />}
      {r > 0 && <div className="bg-red-500" style={{ width: `${r}%` }} />}
    </div>
  )
}

/* ── Venue color dot ────────────────────────────────────────────────── */

function venueColorDot(color: string | null) {
  if (!color) return <span className="inline-block h-2 w-2 rounded-full bg-muted" />
  const cls = color === 'GREEN' ? 'bg-green-500' : color === 'YELLOW' ? 'bg-yellow-500' : color === 'RED' ? 'bg-red-500' : 'bg-muted'
  return <span className={`inline-block h-2 w-2 rounded-full ${cls}`} />
}

/* ── Level 4: Venue scores for a question ───────────────────────────── */

function VenueScoreList({
  questionKey,
  startDate,
  endDate,
  venueScope,
  locationMap,
}: {
  questionKey: string
  startDate: string
  endDate: string
  venueScope: BdwVenueScope
  locationMap: Record<string, { venue_name: string }> | null
}) {
  const { data: scores, isLoading } = useQuery({
    queryKey: ['bdw-question-venues', questionKey, startDate, endDate, venueScope],
    queryFn: () =>
      bdwApi.getQuestionVenueScores({ start_date: startDate, end_date: endDate, question_key: questionKey, venue_scope: venueScope })
        .then((res) => res.items),
    staleTime: STALE_5M,
  })

  if (isLoading) return <div className="py-2 pl-16 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin inline mr-1" />Loading venues...</div>
  if (!scores?.length) return <div className="py-1.5 pl-16 text-xs text-muted-foreground">No venue data</div>

  return (
    <div className="divide-y divide-border/30">
      {scores.map((s, idx) => {
        const name = locationMap?.[String(s.location_id)]?.venue_name || s.location_name || `#${s.location_id}`
        return (
          <div key={`${s.location_id}-${idx}`} className="flex items-center gap-3 py-1 pl-16 pr-4 text-xs text-muted-foreground">
            {venueColorDot(s.score_color)}
            <span className="flex-1 truncate">{name}</span>
            {s.city && <span className="w-24 truncate text-right">{s.city}</span>}
            <span className="w-16 text-right tabular-nums">{s.score_color || '-'}</span>
          </div>
        )
      })}
    </div>
  )
}

/* ── Level 3: Individual question row ───────────────────────────────── */

function QuestionRow({
  question,
  startDate,
  endDate,
  venueScope,
  locationMap,
}: {
  question: BdwTopicQuestion
  startDate: string
  endDate: string
  venueScope: BdwVenueScope
  locationMap: Record<string, { venue_name: string }> | null
}) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div>
      <button
        type="button"
        className="w-full flex items-center gap-2 py-1.5 pl-12 pr-4 text-left text-xs hover:bg-muted/20 transition-colors"
        onClick={() => setExpanded((v) => !v)}
      >
        {expanded
          ? <ChevronDown className="h-3 w-3 text-muted-foreground shrink-0" />
          : <ChevronRight className="h-3 w-3 text-muted-foreground shrink-0" />}
        <span className="flex-1 text-muted-foreground truncate">
          {question.question_nr ? `${question.question_nr}. ` : ''}{question.question_text}
        </span>
        <span className="shrink-0 w-28 text-right">
          <GyrCounts green={question.green_count} yellow={question.yellow_count} red={question.red_count} />
        </span>
      </button>
      {expanded && (
        <VenueScoreList
          questionKey={question.question_key}
          startDate={startDate}
          endDate={endDate}
          venueScope={venueScope}
          locationMap={locationMap}
        />
      )}
    </div>
  )
}

/* ── Level 3 loader: questions for a topic (cached) ─────────────────── */

function QuestionList({
  topicKey,
  startDate,
  endDate,
  venueScope,
  locationMap,
}: {
  topicKey: string
  startDate: string
  endDate: string
  venueScope: BdwVenueScope
  locationMap: Record<string, { venue_name: string }> | null
}) {
  const { data: questions, isLoading } = useQuery({
    queryKey: ['bdw-topic-questions', topicKey, startDate, endDate, venueScope],
    queryFn: () =>
      bdwApi.getTopicQuestions({ start_date: startDate, end_date: endDate, topic_key: topicKey, venue_scope: venueScope })
        .then((res) => res.items),
    staleTime: STALE_5M,
  })

  if (isLoading) return <div className="py-2 pl-12 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin inline mr-1" />Loading questions...</div>
  if (!questions?.length) return <div className="py-1.5 pl-12 text-xs text-muted-foreground">No questions found</div>

  return (
    <div className="divide-y divide-border/30">
      {questions.map((q) => (
        <QuestionRow
          key={q.question_key}
          question={q}
          startDate={startDate}
          endDate={endDate}
          venueScope={venueScope}
          locationMap={locationMap}
        />
      ))}
    </div>
  )
}

/* ── Level 2: Topic row (expandable → questions) ────────────────────── */

function TopicRow({
  topic,
  startDate,
  endDate,
  venueScope,
  locationMap,
}: {
  topic: BdwTopicScore
  startDate: string
  endDate: string
  venueScope: BdwVenueScope
  locationMap: Record<string, { venue_name: string }> | null
}) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div>
      <button
        type="button"
        className="w-full flex items-center gap-2 py-2 pl-8 pr-4 text-left text-sm hover:bg-muted/20 transition-colors"
        onClick={() => setExpanded((v) => !v)}
      >
        {expanded
          ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          : <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
        <span className="flex-1 text-muted-foreground truncate">
          {topic.topic_nr ? `${topic.topic_nr} ` : ''}{topic.topic_name}
        </span>
        <span className="shrink-0 w-28 text-right">
          <GyrCounts green={topic.green_count} yellow={topic.yellow_count} red={topic.red_count} />
        </span>
        <span className="shrink-0 w-20 text-right text-xs text-muted-foreground">{topic.audits_count} audits</span>
      </button>
      <MiniBar green={topic.green_count} yellow={topic.yellow_count} red={topic.red_count} />
      {expanded && (
        <QuestionList
          topicKey={topic.topic_key}
          startDate={startDate}
          endDate={endDate}
          venueScope={venueScope}
          locationMap={locationMap}
        />
      )}
    </div>
  )
}

/* ── Level 1: Chapter card (expandable → topics) ────────────────────── */

function SectionCard({
  section,
  startDate,
  endDate,
  venueScope,
  locationMap,
}: {
  section: BdwSectionScore
  startDate: string
  endDate: string
  venueScope: BdwVenueScope
  locationMap: Record<string, { venue_name: string }> | null
}) {
  const [expanded, setExpanded] = useState(false)
  const topics = section.topics ?? []
  const hasTopics = topics.length > 0

  return (
    <div className="border rounded-lg bg-card overflow-hidden">
      <button
        type="button"
        className="w-full px-4 py-2.5 flex items-center gap-2 text-left hover:bg-muted/30 transition-colors"
        onClick={() => hasTopics && setExpanded((v) => !v)}
        disabled={!hasTopics}
      >
        {hasTopics ? (
          expanded ? <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" /> : <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
        ) : (
          <span className="w-4 shrink-0" />
        )}
        <span className="flex-1 font-semibold text-sm truncate">
          {section.chapter_nr ? `${section.chapter_nr}. ` : ''}{section.chapter_name}
        </span>
        <span className="shrink-0 w-28 text-right">
          <GyrCounts green={section.green_count} yellow={section.yellow_count} red={section.red_count} />
        </span>
        <span className="shrink-0 w-20 text-right text-xs text-muted-foreground">{section.audits_count} audits</span>
      </button>

      <div className="px-4 pb-1.5">
        <MiniBar green={section.green_count} yellow={section.yellow_count} red={section.red_count} />
      </div>

      {expanded && topics.length > 0 && (
        <div className="border-t divide-y divide-border/40">
          {topics.map((t) => (
            <TopicRow
              key={t.topic_key}
              topic={t}
              startDate={startDate}
              endDate={endDate}
              venueScope={venueScope}
              locationMap={locationMap}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/* ── Page ────────────────────────────────────────────────────────────── */

export default function BdwSectionsPage() {
  const { startDate, endDate, venueScope, locationMap } = useBdwDateRange()

  const { data: sections, isLoading, error } = useQuery({
    queryKey: ['bdw-section-scores', startDate, endDate, venueScope],
    queryFn: () =>
      bdwApi.getSectionScores({ start_date: startDate, end_date: endDate, venue_scope: venueScope })
        .then((res) => res.items),
    staleTime: STALE_5M,
  })

  if (isLoading) {
    return (
      <div className="space-y-2 animate-pulse">
        {[...Array(6)].map((_, i) => <div key={i} className="h-14 rounded-lg bg-muted" />)}
      </div>
    )
  }
  if (error) {
    return <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive">{(error as Error).message}</div>
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-medium">Section Scores</h2>
        <p className="text-sm text-muted-foreground">Expand sections to see topics, questions, and per-venue scores</p>
      </div>
      <div className="space-y-2">
        {(sections ?? []).map((s) => (
          <SectionCard
            key={s.chapter_key}
            section={s}
            startDate={startDate}
            endDate={endDate}
            venueScope={venueScope}
            locationMap={locationMap}
          />
        ))}
        {sections?.length === 0 && (
          <p className="text-center text-muted-foreground py-8">No section data for the selected period</p>
        )}
      </div>
    </div>
  )
}
