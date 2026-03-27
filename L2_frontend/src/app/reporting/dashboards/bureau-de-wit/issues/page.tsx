'use client'

import { useCallback, useEffect, useState } from 'react'
import { useBdwDateRange } from '../bdw-layout'
import { bdwApi, type BdwProblemQuestion } from '@/lib/api/client'

const PAGE_SIZE = 25

function colorBadge(color: string) {
  const cls =
    color === 'RED'
      ? 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400'
      : color === 'YELLOW'
      ? 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400'
      : 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400'
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{color}</span>
}

export default function BdwIssuesPage() {
  const { startDate, endDate, locationMap, venueScope } = useBdwDateRange()
  const [items, setItems] = useState<BdwProblemQuestion[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [colors, setColors] = useState('RED,YELLOW')

  const fetchPage = useCallback(
    (p: number) => {
      setLoading(true)
      setError(null)
      bdwApi
        .getProblemQuestions({
          start_date: startDate,
          end_date: endDate,
          venue_scope: venueScope,
          colors,
          page: p,
          page_size: PAGE_SIZE,
        })
        .then((res) => {
          setItems(res.items)
          setTotal(res.total)
          setPage(p)
        })
        .catch((e) => setError(e?.message || 'Failed to load'))
        .finally(() => setLoading(false))
    },
    [startDate, endDate, venueScope, colors]
  )

  useEffect(() => {
    fetchPage(1)
  }, [fetchPage])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex items-center gap-3">
        <label className="text-sm font-medium">Show colors:</label>
        {(['RED,YELLOW', 'RED', 'YELLOW', 'RED,YELLOW,GREEN'] as const).map((opt) => (
          <button
            key={opt}
            onClick={() => setColors(opt)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              colors === opt
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:bg-muted/80'
            }`}
          >
            {opt.replace(',', ' + ')}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive">{error}</div>
      )}

      <div className="rounded-lg border bg-card">
        <div className="px-4 py-3 border-b flex items-center justify-between">
          <div>
            <h2 className="text-lg font-medium">Problem Questions</h2>
            <p className="text-sm text-muted-foreground">{total} total issues found</p>
          </div>
          <div className="text-sm text-muted-foreground">
            Page {page} / {totalPages}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="px-3 py-2 text-left font-medium">Venue</th>
                <th className="px-3 py-2 text-left font-medium">Chapter</th>
                <th className="px-3 py-2 text-left font-medium">Question</th>
                <th className="px-3 py-2 text-center font-medium">Color</th>
                <th className="px-3 py-2 text-left font-medium">Finding</th>
                <th className="px-3 py-2 text-left font-medium">Action</th>
                <th className="px-3 py-2 text-left font-medium">Date</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [...Array(5)].map((_, i) => (
                  <tr key={i} className="border-b">
                    <td colSpan={7} className="px-3 py-3">
                      <div className="h-4 rounded bg-muted animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
                    No issues found for the selected filters
                  </td>
                </tr>
              ) : (
                items.map((q, idx) => (
                  <tr key={`${q.audit_id}-${idx}`} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="px-3 py-2 whitespace-nowrap">{locationMap?.[String(q.location_id)]?.venue_name || q.location_name || '-'}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{q.chapter_name}</td>
                    <td className="px-3 py-2 max-w-xs truncate" title={q.question_text}>
                      {q.question_nr ? `${q.question_nr}. ` : ''}{q.question_text}
                    </td>
                    <td className="px-3 py-2 text-center">{colorBadge(q.score_color)}</td>
                    <td className="px-3 py-2 max-w-xs truncate text-muted-foreground" title={q.score_text || ''}>
                      {q.score_text || '-'}
                    </td>
                    <td className="px-3 py-2 max-w-xs truncate text-muted-foreground" title={q.action || ''}>
                      {q.action || '-'}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{q.audit_date || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t">
            <button
              disabled={page <= 1}
              onClick={() => fetchPage(page - 1)}
              className="rounded-md border px-3 py-1.5 text-sm disabled:opacity-50"
            >
              Previous
            </button>
            <span className="text-sm text-muted-foreground">
              {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
            </span>
            <button
              disabled={page >= totalPages}
              onClick={() => fetchPage(page + 1)}
              className="rounded-md border px-3 py-1.5 text-sm disabled:opacity-50"
            >
              Next
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
