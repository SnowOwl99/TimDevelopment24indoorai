'use client'

/**
 * Dashboard Filters Component
 * Based on Kitchen Analyzer filter patterns
 */

import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Calendar, MapPin, RefreshCw, X } from 'lucide-react'
import { useState } from 'react'

interface DashboardFiltersProps {
  venues?: Array<{ id: string; name: string }>
  selectedVenue: string
  onVenueChange: (venueId: string) => void
  startDate: string
  onStartDateChange: (date: string) => void
  endDate: string
  onEndDateChange: (date: string) => void
  onRefresh?: () => void
  isRefreshing?: boolean
}

export function DashboardFilters({
  venues = [],
  selectedVenue,
  onVenueChange,
  startDate,
  onStartDateChange,
  endDate,
  onEndDateChange,
  onRefresh,
  isRefreshing = false,
}: DashboardFiltersProps) {
  const dateError = startDate && endDate && startDate > endDate
    ? 'Einddatum moet na startdatum liggen'
    : null

  const setRelativeDateRange = (range: 'this_week' | 'last_week' | 'this_month' | 'last_month') => {
    const today = new Date()
    let start: Date
    let end: Date

    switch (range) {
      case 'this_week': {
        const dayOfWeek = today.getDay()
        const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1
        start = new Date(today)
        start.setDate(today.getDate() - daysToMonday)
        end = today
        break
      }
      case 'last_week': {
        const dayOfWeek = today.getDay()
        const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1
        end = new Date(today)
        end.setDate(today.getDate() - daysToMonday - 1)
        start = new Date(end)
        start.setDate(end.getDate() - 6)
        break
      }
      case 'this_month': {
        start = new Date(today.getFullYear(), today.getMonth(), 1)
        end = today
        break
      }
      case 'last_month': {
        start = new Date(today.getFullYear(), today.getMonth() - 1, 1)
        end = new Date(today.getFullYear(), today.getMonth(), 0)
        break
      }
    }

    const formatLocalDate = (date: Date) => {
      const year = date.getFullYear()
      const month = String(date.getMonth() + 1).padStart(2, '0')
      const day = String(date.getDate()).padStart(2, '0')
      return `${year}-${month}-${day}`
    }
    onStartDateChange(formatLocalDate(start))
    onEndDateChange(formatLocalDate(end))
  }

  const clearDateFilter = () => {
    onStartDateChange('')
    onEndDateChange('')
  }

  return (
    <Card>
      <CardContent className="pt-4">
        <div className="flex flex-wrap items-center gap-4">
          {/* Venue Selector */}
          <div className="flex items-center gap-2 h-9">
            <MapPin className="h-4 w-4 text-muted-foreground" />
            <Select value={selectedVenue} onValueChange={onVenueChange}>
              <SelectTrigger className="w-40 md:w-48 h-9">
                <SelectValue placeholder="Selecteer locatie" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Alle Locaties</SelectItem>
                {venues.map((venue) => (
                  <SelectItem key={venue.id} value={venue.id}>
                    {venue.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Date Range Quick Buttons */}
          <div className="flex items-center gap-2 h-9">
            <Calendar className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Datumfilter:</span>
          </div>
          <div className="flex flex-wrap gap-2 items-center h-9">
            <Button variant="outline" size="sm" onClick={() => setRelativeDateRange('this_week')} className="h-9">
              Deze week
            </Button>
            <Button variant="outline" size="sm" onClick={() => setRelativeDateRange('last_week')} className="h-9">
              Vorige week
            </Button>
            <Button variant="outline" size="sm" onClick={() => setRelativeDateRange('this_month')} className="h-9">
              Deze maand
            </Button>
            <Button variant="outline" size="sm" onClick={() => setRelativeDateRange('last_month')} className="h-9">
              Vorige maand
            </Button>
          </div>

          {/* Custom Date Range */}
          <div className="flex items-center gap-2 h-9">
            <Label htmlFor="startDate" className="text-sm whitespace-nowrap">
              Van
            </Label>
            <Input
              id="startDate"
              type="date"
              value={startDate}
              onChange={(e) => onStartDateChange(e.target.value)}
              className="w-40 h-9"
            />
          </div>
          <div className="flex items-center gap-2 h-9">
            <Label htmlFor="endDate" className="text-sm whitespace-nowrap">
              Tot
            </Label>
            <Input
              id="endDate"
              type="date"
              value={endDate}
              onChange={(e) => onEndDateChange(e.target.value)}
              className="w-40 h-9"
            />
          </div>

          {/* Clear Dates */}
          {(startDate || endDate) && (
            <Button variant="ghost" size="sm" onClick={clearDateFilter} className="h-9">
              <X className="h-4 w-4 mr-1" />
              Wissen
            </Button>
          )}

          {/* Refresh Button */}
          {onRefresh && (
            <Button
              variant="outline"
              size="icon"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="h-9 w-9"
            >
              <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            </Button>
          )}

          {/* Date Error */}
          {dateError && (
            <span className="text-xs text-destructive ml-auto h-9 flex items-center">{dateError}</span>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

