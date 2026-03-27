'use client'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { KanbanSquare, List, Calendar, Plus } from 'lucide-react'
import { Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ViewMode } from '../types'

export interface TopBarProps {
  /** Board/department title shown in the header (e.g. "Finance", "IT & Development") */
  boardTitle?: string
  searchQuery: string
  setSearchQuery: (v: string) => void
  selectedStream: string
  setSelectedStream: (v: string) => void
  streamsList: { id: string; label: string }[]
  getStreamLabel: (id: string) => string
  selectedAssignee: string
  setSelectedAssignee: (v: string) => void
  assigneesOnBoard: string[]
  getAssigneeLabel: (assigneeId: string) => string
  viewMode: ViewMode
  setViewMode: (v: ViewMode) => void
  manageStreamsPopover: React.ReactNode
  onAddCard: () => void
}

export function TopBar({
  boardTitle = 'Finance',
  searchQuery,
  setSearchQuery,
  selectedStream,
  setSelectedStream,
  streamsList,
  getStreamLabel,
  selectedAssignee,
  setSelectedAssignee,
  assigneesOnBoard,
  getAssigneeLabel,
  viewMode,
  setViewMode,
  manageStreamsPopover,
  onAddCard,
}: TopBarProps) {
  const viewTabs = [
    { mode: 'board' as ViewMode, label: 'Board', Icon: KanbanSquare },
    { mode: 'list' as ViewMode, label: 'List', Icon: List },
    { mode: 'planning' as ViewMode, label: 'Planning', Icon: Calendar },
  ] as const

  return (
    <div className="flex flex-wrap items-center gap-3 mb-4">
      <h1 className="text-xl font-bold text-foreground shrink-0">{boardTitle}</h1>
      <div className="relative flex-1 min-w-[180px] max-w-sm">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search tasks..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-8 h-9"
        />
      </div>
      <Select value={selectedStream} onValueChange={setSelectedStream}>
        <SelectTrigger className="w-[180px] h-9">
          <SelectValue placeholder="Stream" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{getStreamLabel('all')}</SelectItem>
          {streamsList.map((s) => (
            <SelectItem key={s.id} value={s.id}>
              {s.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={selectedAssignee} onValueChange={setSelectedAssignee}>
        <SelectTrigger className="w-[180px] h-9">
          <SelectValue placeholder="Assignee" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All assignees</SelectItem>
          {assigneesOnBoard.map((id) => (
            <SelectItem key={id} value={id}>
              {getAssigneeLabel(id) || id}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {manageStreamsPopover}
      <div className="flex rounded-md border border-input overflow-hidden">
        {viewTabs.map(({ mode, label, Icon }) => (
          <button
            key={mode}
            type="button"
            onClick={() => setViewMode(mode)}
            className={cn(
              'flex items-center gap-1.5 px-3 py-2 text-sm font-medium transition-colors',
              viewMode === mode
                ? 'bg-primary text-primary-foreground'
                : 'bg-background text-muted-foreground hover:bg-muted'
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>
      <Button onClick={onAddCard} size="sm" className="h-9 shrink-0">
        <Plus className="h-4 w-4 mr-1.5" />
        Add card
      </Button>
    </div>
  )
}
