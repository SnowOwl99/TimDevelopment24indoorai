'use client'

/**
 * Date Range Filter Component
 * Based on Staff Insights V2 mockup
 */

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Calendar, ChevronDown } from 'lucide-react'

interface DateRangeFilterProps {
  startDate: string
  endDate: string
  onDateChange: (start: string, end: string) => void
}

// Helper functions for date calculations
function formatDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function getStartOfWeek(date: Date): Date {
  const d = new Date(date)
  const day = d.getDay()
  const diff = d.getDate() - day + (day === 0 ? -6 : 1)
  return new Date(d.setDate(diff))
}

function getEndOfWeek(date: Date): Date {
  const start = getStartOfWeek(date)
  const end = new Date(start)
  end.setDate(start.getDate() + 6)
  return end
}

function subtractDays(date: Date, days: number): Date {
  const result = new Date(date)
  result.setDate(result.getDate() - days)
  return result
}

function subtractWeeks(date: Date, weeks: number): Date {
  return subtractDays(date, weeks * 7)
}

function subtractMonths(date: Date, months: number): Date {
  const result = new Date(date)
  result.setMonth(result.getMonth() - months)
  return result
}

function getStartOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

function getEndOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0)
}

const presets = [
  {
    label: 'Last 7 days',
    getValue: () => {
      const now = new Date()
      const sevenDaysAgo = subtractDays(now, 6)
      return { start: formatDate(sevenDaysAgo), end: formatDate(now) }
    },
  },
  {
    label: 'Last 30 days',
    getValue: () => {
      const now = new Date()
      const thirtyDaysAgo = subtractDays(now, 29)
      return { start: formatDate(thirtyDaysAgo), end: formatDate(now) }
    },
  },
  {
    label: 'This week',
    getValue: () => {
      const now = new Date()
      return {
        start: formatDate(getStartOfWeek(now)),
        end: formatDate(getEndOfWeek(now)),
      }
    },
  },
  {
    label: 'Last week',
    getValue: () => {
      const lastWeek = subtractWeeks(new Date(), 1)
      return {
        start: formatDate(getStartOfWeek(lastWeek)),
        end: formatDate(getEndOfWeek(lastWeek)),
      }
    },
  },
  {
    label: 'This month',
    getValue: () => {
      const now = new Date()
      return {
        start: formatDate(getStartOfMonth(now)),
        end: formatDate(now),
      }
    },
  },
  {
    label: 'Last month',
    getValue: () => {
      const lastMonth = subtractMonths(new Date(), 1)
      return {
        start: formatDate(getStartOfMonth(lastMonth)),
        end: formatDate(getEndOfMonth(lastMonth)),
      }
    },
  },
  {
    label: 'Last 3 months',
    getValue: () => {
      const now = new Date()
      const threeMonthsAgo = subtractMonths(now, 3)
      return {
        start: formatDate(getStartOfMonth(threeMonthsAgo)),
        end: formatDate(getEndOfMonth(now)),
      }
    },
  },
  {
    label: 'Last year',
    getValue: () => {
      const now = new Date()
      const oneYearAgo = subtractMonths(now, 12)
      return {
        start: formatDate(getStartOfMonth(oneYearAgo)),
        end: formatDate(now),
      }
    },
  },
  {
    label: 'All time',
    getValue: () => {
      const now = new Date()
      return {
        start: '2000-01-01',
        end: formatDate(now),
      }
    },
  },
]

export function DateRangeFilter({
  startDate,
  endDate,
  onDateChange,
}: DateRangeFilterProps) {
  const [open, setOpen] = useState(false)
  const [tempStart, setTempStart] = useState(startDate)
  const [tempEnd, setTempEnd] = useState(endDate)

  const handleApply = () => {
    onDateChange(tempStart, tempEnd)
    setOpen(false)
  }

  const handlePreset = (preset: (typeof presets)[0]) => {
    const { start, end } = preset.getValue()
    setTempStart(start)
    setTempEnd(end)
    onDateChange(start, end)
    setOpen(false)
  }

  const formatDisplayDate = (start: string, end: string) => {
    try {
      const startD = new Date(start)
      const endD = new Date(end)
      const startFormatted = startD.toLocaleDateString('en-US', {
        day: 'numeric',
        month: 'short',
      })
      const endFormatted = endD.toLocaleDateString('en-US', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
      return `${startFormatted} - ${endFormatted}`
    } catch {
      return 'Select period'
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="gap-2">
          <Calendar className="h-4 w-4" />
          <span>{formatDisplayDate(startDate, endDate)}</span>
          <ChevronDown className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80" align="end">
        <div className="space-y-4">
          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">Quick Select</Label>
            <div className="flex flex-wrap gap-1">
              {presets.map((preset) => (
                <Button
                  key={preset.label}
                  variant="secondary"
                  size="sm"
                  onClick={() => handlePreset(preset)}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="start-date" className="text-xs">
                From
              </Label>
              <Input
                id="start-date"
                type="date"
                value={tempStart}
                onChange={(e) => setTempStart(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="end-date" className="text-xs">
                To
              </Label>
              <Input
                id="end-date"
                type="date"
                value={tempEnd}
                onChange={(e) => setTempEnd(e.target.value)}
              />
            </div>
          </div>
          <Button onClick={handleApply} className="w-full">
            Apply
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

