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
import type {
  RecurrenceRule,
  RecurrenceFrequency,
  MonthlyAnchor,
  WeekdayCode,
  RecurrenceEndCondition,
} from '../recurrence'
import {
  RECURRENCE_FREQUENCY,
  MONTHLY_ANCHOR,
  WEEKDAY_CODES,
  WEEKDAY_LABELS,
} from '../recurrence'

const FREQUENCY_OPTIONS: { value: RecurrenceFrequency | 'none'; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'DAILY', label: 'Daily' },
  { value: 'WEEKLY', label: 'Weekly' },
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'YEARLY', label: 'Yearly' },
]

const MONTHLY_ANCHOR_OPTIONS: { value: MonthlyAnchor; label: string }[] = [
  { value: 'DAY_OF_MONTH', label: 'On day of month (e.g. 15th)' },
  { value: 'NTH_WEEKDAY_OF_MONTH', label: 'On the nth weekday (e.g. 2nd Tuesday)' },
  { value: 'LAST_WEEKDAY_OF_MONTH', label: 'On the last weekday (e.g. last Friday)' },
  { value: 'END_OF_MONTH', label: 'On the last day of the month' },
  { value: 'LAST_BUSINESS_DAY_OF_MONTH', label: 'On the last business day' },
  { value: 'X_BUSINESS_DAYS_BEFORE_END_OF_MONTH', label: 'X business days before end of month' },
]

const WEEK_ORDINALS = [
  { value: 1, label: 'First' },
  { value: 2, label: 'Second' },
  { value: 3, label: 'Third' },
  { value: 4, label: 'Fourth' },
  { value: 5, label: 'Fifth' },
  { value: -1, label: 'Last' },
]

export interface RecurrenceRuleEditorProps {
  value: RecurrenceRule | null
  onChange: (rule: RecurrenceRule | null) => void
  /** Optional; when provided, show time-of-day field. */
  showTimeOfDay?: boolean
  className?: string
}

function buildDefaultRule(frequency: RecurrenceFrequency): RecurrenceRule {
  const rule: RecurrenceRule = { frequency, interval: 1, end_condition: { type: 'never' } }
  if (frequency === 'WEEKLY') rule.anchor = { by_day: ['MO'] }
  if (frequency === 'MONTHLY') {
    rule.anchor = 'DAY_OF_MONTH'
    rule.day_of_month = 1
  }
  if (frequency === 'YEARLY') rule.anchor = 'MONTH_AND_DAY'
  return rule
}

export function RecurrenceRuleEditor({
  value,
  onChange,
  showTimeOfDay,
  className,
}: RecurrenceRuleEditorProps) {
  const frequency = value?.frequency ?? 'none'
  const isNone = frequency === 'none'

  const setFrequency = (f: RecurrenceFrequency | 'none') => {
    if (f === 'none') {
      onChange(null)
      return
    }
    onChange(buildDefaultRule(f))
  }

  const updateRule = (patch: Partial<RecurrenceRule>) => {
    if (!value) return
    onChange({ ...value, ...patch })
  }

  const monthlyAnchor = (value?.anchor as MonthlyAnchor) ?? 'DAY_OF_MONTH'
  const weeklyByDay = (value?.anchor && typeof value.anchor === 'object' && 'by_day' in value.anchor)
    ? (value.anchor.by_day as WeekdayCode[])
    : (['MO'] as WeekdayCode[])

  const toggleWeekday = (code: WeekdayCode) => {
    const next = weeklyByDay.includes(code)
      ? weeklyByDay.filter((d) => d !== code)
      : [...weeklyByDay, code]
    next.sort((a, b) => WEEKDAY_CODES.indexOf(a) - WEEKDAY_CODES.indexOf(b))
    updateRule({ anchor: { by_day: next.length ? next : ['MO'] } })
  }

  const setEndCondition = (ec: RecurrenceEndCondition) => {
    updateRule({ end_condition: ec })
  }

  return (
    <div className={cn('space-y-4', className)}>
      <div className="grid gap-2">
        <Label>Repeat</Label>
        <Select
          value={frequency}
          onValueChange={(v) => setFrequency(v as RecurrenceFrequency | 'none')}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FREQUENCY_OPTIONS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {!isNone && value && (
        <>
          <div className="grid gap-2">
            <Label>Every</Label>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={1}
                max={99}
                value={value.interval ?? 1}
                onChange={(e) => {
                  const n = parseInt(e.target.value, 10)
                  updateRule({ interval: Number.isFinite(n) && n >= 1 ? n : 1 })
                }}
                className="w-20"
              />
              <span className="text-muted-foreground text-sm">
                {value.frequency === 'DAILY' && 'day(s)'}
                {value.frequency === 'WEEKLY' && 'week(s)'}
                {value.frequency === 'MONTHLY' && 'month(s)'}
                {value.frequency === 'YEARLY' && 'year(s)'}
              </span>
            </div>
          </div>

          {value.frequency === 'WEEKLY' && (
            <div className="grid gap-2">
              <Label>On weekdays</Label>
              <div className="flex flex-wrap gap-1">
                {WEEKDAY_CODES.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => toggleWeekday(code)}
                    className={cn(
                      'rounded-md border px-2 py-1 text-sm transition-colors',
                      weeklyByDay.includes(code)
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-input bg-background hover:bg-muted'
                    )}
                  >
                    {WEEKDAY_LABELS[code]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {value.frequency === 'MONTHLY' && (
            <div className="space-y-3">
              <div className="grid gap-2">
                <Label>Monthly on</Label>
                <Select
                  value={monthlyAnchor}
                  onValueChange={(v) => {
                    const anchor = v as MonthlyAnchor
                    const next: Partial<RecurrenceRule> = { anchor }
                    if (anchor === 'DAY_OF_MONTH') next.day_of_month = value.day_of_month ?? 1
                    if (anchor === 'NTH_WEEKDAY_OF_MONTH') {
                      next.week_of_month = value.week_of_month ?? 1
                      next.weekday = value.weekday ?? 'MO'
                    }
                    if (anchor === 'LAST_WEEKDAY_OF_MONTH') next.weekday = value.weekday ?? 'FR'
                    if (anchor === 'X_BUSINESS_DAYS_BEFORE_END_OF_MONTH')
                      next.business_days_before_eom = value.business_days_before_eom ?? 1
                    updateRule(next)
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MONTHLY_ANCHOR_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {monthlyAnchor === 'DAY_OF_MONTH' && (
                <div className="grid gap-2">
                  <Label>Day of month (1–31)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={31}
                    value={value.day_of_month ?? 1}
                    onChange={(e) => {
                      const n = parseInt(e.target.value, 10)
                      updateRule({ day_of_month: Number.isFinite(n) ? Math.max(1, Math.min(31, n)) : 1 })
                    }}
                    className="w-24"
                  />
                </div>
              )}
              {(monthlyAnchor === 'NTH_WEEKDAY_OF_MONTH' || monthlyAnchor === 'LAST_WEEKDAY_OF_MONTH') && (
                <div className="grid grid-cols-2 gap-3">
                  {monthlyAnchor === 'NTH_WEEKDAY_OF_MONTH' && (
                    <div className="grid gap-2">
                      <Label>Week of month</Label>
                      <Select
                        value={String(value.week_of_month ?? 1)}
                        onValueChange={(v) => updateRule({ week_of_month: parseInt(v, 10) })}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {WEEK_ORDINALS.map((o) => (
                            <SelectItem key={o.value} value={String(o.value)}>
                              {o.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  <div className="grid gap-2">
                    <Label>Weekday</Label>
                    <Select
                      value={value.weekday ?? 'MO'}
                      onValueChange={(v) => updateRule({ weekday: v as WeekdayCode })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {WEEKDAY_CODES.map((code) => (
                          <SelectItem key={code} value={code}>
                            {WEEKDAY_LABELS[code]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}
              {monthlyAnchor === 'X_BUSINESS_DAYS_BEFORE_END_OF_MONTH' && (
                <div className="grid gap-2">
                  <Label>Business days before end of month</Label>
                  <Input
                    type="number"
                    min={1}
                    max={31}
                    value={value.business_days_before_eom ?? 1}
                    onChange={(e) => {
                      const n = parseInt(e.target.value, 10)
                      updateRule({
                        business_days_before_eom: Number.isFinite(n)
                          ? Math.max(1, Math.min(31, n))
                          : 1,
                      })
                    }}
                    className="w-24"
                  />
                </div>
              )}
            </div>
          )}

          <div className="grid gap-2">
            <Label>Ends</Label>
            <Select
              value={value.end_condition?.type ?? 'never'}
              onValueChange={(v) => {
                if (v === 'never') setEndCondition({ type: 'never' })
                else if (v === 'until_date')
                  setEndCondition({
                    type: 'until_date',
                    until_date: value.end_condition?.type === 'until_date'
                      ? value.end_condition.until_date
                      : new Date().toISOString().slice(0, 10),
                  })
                else if (v === 'count')
                  setEndCondition({
                    type: 'count',
                    count: value.end_condition?.type === 'count' ? value.end_condition.count : 10,
                  })
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="never">Never</SelectItem>
                <SelectItem value="until_date">On date</SelectItem>
                <SelectItem value="count">After N occurrences</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {value.end_condition?.type === 'until_date' && (
            <div className="grid gap-2">
              <Label>End date</Label>
              <Input
                type="date"
                value={value.end_condition.until_date}
                onChange={(e) =>
                  setEndCondition({
                    type: 'until_date',
                    until_date:
                      e.target.value ||
                      (value.end_condition?.type === 'until_date'
                        ? value.end_condition.until_date
                        : ''),
                  })
                }
              />
            </div>
          )}
          {value.end_condition?.type === 'count' && (
            <div className="grid gap-2">
              <Label>Number of occurrences</Label>
              <Input
                type="number"
                min={1}
                value={value.end_condition.count}
                onChange={(e) => {
                  const n = parseInt(e.target.value, 10)
                  setEndCondition({ type: 'count', count: Number.isFinite(n) && n >= 1 ? n : 1 })
                }}
                className="w-24"
              />
            </div>
          )}

          {showTimeOfDay && (
            <div className="grid gap-2">
              <Label>Time (optional)</Label>
              <Input
                type="time"
                value={value.time_of_day ?? ''}
                onChange={(e) => updateRule({ time_of_day: e.target.value || undefined })}
              />
            </div>
          )}
        </>
      )}
    </div>
  )
}
