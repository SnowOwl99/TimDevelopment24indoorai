'use client'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import type { ScheduleRecurrence, ScheduleRepeatKind } from './scheduleRecurrence'
import { CRON_WEEKDAY, WEEKDAY_LABELS } from './scheduleRecurrence'

const REPEAT_OPTIONS: { value: ScheduleRepeatKind; label: string }[] = [
  { value: 'hourly', label: 'Hourly' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
]

const MONTHS = [
  { value: 1, label: 'January' }, { value: 2, label: 'February' }, { value: 3, label: 'March' },
  { value: 4, label: 'April' }, { value: 5, label: 'May' }, { value: 6, label: 'June' },
  { value: 7, label: 'July' }, { value: 8, label: 'August' }, { value: 9, label: 'September' },
  { value: 10, label: 'October' }, { value: 11, label: 'November' }, { value: 12, label: 'December' },
]

export interface ScheduleDateTimeRepeatProps {
  value: ScheduleRecurrence
  onChange: (value: ScheduleRecurrence) => void
  disabled?: boolean
  className?: string
}

export function ScheduleDateTimeRepeat({
  value,
  onChange,
  disabled,
  className,
}: ScheduleDateTimeRepeatProps) {
  const update = (patch: Partial<ScheduleRecurrence>) => {
    onChange({ ...value, ...patch })
  }

  const toggleWeekday = (day: number) => {
    const current = value.weeklyDays ?? [1]
    const next = current.includes(day)
      ? current.filter((d) => d !== day)
      : [...current, day].sort((a, b) => a - b)
    update({ weeklyDays: next.length ? next : [1] })
  }

  const weeklyDays = value.weeklyDays ?? [1]

  return (
    <div className={cn('space-y-4', className)}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>{value.repeat === 'hourly' ? 'Minute past the hour *' : 'Time *'}</Label>
          {value.repeat === 'hourly' ? (
            <Input
              type="number"
              min={0}
              max={59}
              value={parseInt((value.time || '00:00').split(':')[1], 10) || 0}
              onChange={(e) => {
                const m = Math.max(0, Math.min(59, parseInt(e.target.value, 10) || 0))
                update({ time: `00:${String(m).padStart(2, '0')}` })
              }}
              disabled={disabled}
              className="w-24"
            />
          ) : (
            <Input
              type="time"
              value={value.time}
              onChange={(e) => update({ time: e.target.value || '03:00' })}
              disabled={disabled}
            />
          )}
          <p className="text-xs text-muted-foreground">
            {value.repeat === 'hourly'
              ? 'Run every hour at this minute (in the schedule timezone below)'
              : 'Run at this time (in the schedule timezone below)'}
          </p>
        </div>
        <div className="space-y-2">
          <Label>Repeat *</Label>
          <Select
            value={value.repeat}
            onValueChange={(v) => update({ repeat: v as ScheduleRepeatKind })}
            disabled={disabled}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {REPEAT_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {value.repeat === 'weekly' && (
        <div className="space-y-2">
          <Label>On weekdays</Label>
          <div className="flex flex-wrap gap-1">
            {CRON_WEEKDAY.map((day) => (
              <button
                key={day}
                type="button"
                onClick={() => toggleWeekday(day)}
                disabled={disabled}
                className={cn(
                  'rounded-md border px-2 py-1 text-sm transition-colors',
                  weeklyDays.includes(day)
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-input bg-background hover:bg-muted'
                )}
              >
                {WEEKDAY_LABELS[day]}
              </button>
            ))}
          </div>
        </div>
      )}

      {value.repeat === 'monthly' && (
        <div className="space-y-2">
          <Label>Day of month (1–31)</Label>
          <Input
            type="number"
            min={1}
            max={31}
            value={value.monthDay ?? 1}
            onChange={(e) => {
              const n = parseInt(e.target.value, 10)
              update({ monthDay: Number.isFinite(n) ? Math.max(1, Math.min(31, n)) : 1 })
            }}
            disabled={disabled}
            className="w-24"
          />
        </div>
      )}

      {value.repeat === 'yearly' && (
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Month</Label>
            <Select
              value={String(value.yearMonth ?? 1)}
              onValueChange={(v) => update({ yearMonth: parseInt(v, 10) })}
              disabled={disabled}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTHS.map((m) => (
                  <SelectItem key={m.value} value={String(m.value)}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Day (1–31)</Label>
            <Input
              type="number"
              min={1}
              max={31}
              value={value.yearDay ?? 1}
              onChange={(e) => {
                const n = parseInt(e.target.value, 10)
                update({ yearDay: Number.isFinite(n) ? Math.max(1, Math.min(31, n)) : 1 })
              }}
              disabled={disabled}
              className="w-24"
            />
          </div>
        </div>
      )}
    </div>
  )
}
