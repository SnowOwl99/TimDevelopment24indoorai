'use client'

/**
 * IT & Development Ideas Board
 * Capture, prioritise and track product and tech ideas.
 * Same column/module pattern as Kanban; can be wired to a dedicated ideas API later.
 */

import { useState } from 'react'
import Link from 'next/link'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { ChevronLeft, Lightbulb, Plus, MessageSquare } from 'lucide-react'
import { useTranslation } from 'react-i18next'

const IDEA_COLUMNS = [
  { id: 'ideas', label: 'Ideas', description: 'New suggestions' },
  { id: 'in-review', label: 'In review', description: 'Under evaluation' },
  { id: 'approved', label: 'Approved', description: 'Accepted for roadmap' },
  { id: 'parked', label: 'Parked', description: 'Deferred or closed' },
] as const

/** Placeholder idea type until wired to API */
interface Idea {
  id: string
  title: string
  description: string
  columnId: string
  submittedBy?: string
  createdAt: string
}

const PLACEHOLDER_IDEAS: Idea[] = []

export default function IdeasBoardPage() {
  const { t } = useTranslation()
  const [searchQuery, setSearchQuery] = useState('')
  const [ideas] = useState<Idea[]>(PLACEHOLDER_IDEAS)

  const ideasByColumn = IDEA_COLUMNS.reduce(
    (acc, col) => {
      acc[col.id] = ideas.filter((i) => i.columnId === col.id)
      return acc
    },
    {} as Record<string, Idea[]>
  )

  const filteredBySearch =
    searchQuery.trim()
      ? ideas.filter(
          (i) =>
            i.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (i.description && i.description.toLowerCase().includes(searchQuery.toLowerCase()))
        )
      : ideas

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)] min-h-[420px]">
      <div className="flex items-center gap-2 mb-4">
        <Link
          href="/departments/it-development"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          {t('pages.ideas.backToItDev', { defaultValue: 'Back to IT & Development' })}
        </Link>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div className="flex items-center gap-2">
          <Lightbulb className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold text-foreground">
            {t('pages.ideas.title', { defaultValue: 'Ideas Board' })}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Input
            placeholder={t('pages.ideas.searchPlaceholder', { defaultValue: 'Search ideas...' })}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-48 sm:w-64 h-9"
          />
          <Button size="sm" className="gap-1">
            <Plus className="h-4 w-4" />
            Add idea
          </Button>
        </div>
      </div>

      <p className="text-muted-foreground text-sm mb-4">
        Capture and prioritise product and tech ideas. Move cards through review and approval.
      </p>

      <div className="flex-1 min-h-0 overflow-auto">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 pb-4">
          {IDEA_COLUMNS.map((col) => {
            const columnIdeas = searchQuery.trim()
              ? filteredBySearch.filter((i) => i.columnId === col.id)
              : ideasByColumn[col.id] ?? []
            return (
              <Card key={col.id} className="flex flex-col min-h-[280px]">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{col.label}</CardTitle>
                  <CardDescription className="text-xs">{col.description}</CardDescription>
                </CardHeader>
                <CardContent className="flex-1 flex flex-col gap-2 overflow-y-auto">
                  {columnIdeas.length === 0 ? (
                    <div className="flex-1 rounded border border-dashed border-muted-foreground/30 flex items-center justify-center text-muted-foreground text-sm py-6">
                      No ideas
                    </div>
                  ) : (
                    columnIdeas.map((idea) => (
                      <div
                        key={idea.id}
                        className="rounded-lg border bg-card p-3 text-sm hover:bg-muted/50 transition-colors cursor-pointer"
                      >
                        <p className="font-medium text-foreground">{idea.title}</p>
                        {idea.description && (
                          <p className="text-muted-foreground text-xs mt-1 line-clamp-2">
                            {idea.description}
                          </p>
                        )}
                        <div className="flex items-center gap-1 mt-2">
                          {idea.submittedBy && (
                            <Badge variant="secondary" className="text-xs font-normal">
                              {idea.submittedBy}
                            </Badge>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      </div>

      {ideas.length === 0 && !searchQuery && (
        <Card className="mt-4 border-dashed">
          <CardContent className="py-12 text-center">
            <MessageSquare className="h-12 w-12 mx-auto text-muted-foreground mb-3" />
            <p className="text-muted-foreground font-medium">No ideas yet</p>
            <p className="text-muted-foreground text-sm mt-1">
              Add an idea to get started. You can later wire this board to a dedicated ideas API or
              kanban backend.
            </p>
            <Button className="mt-4 gap-1">
              <Plus className="h-4 w-4" />
              Add first idea
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
