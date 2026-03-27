/**
 * Schedule recurrence: time + repeat pattern for job schedules.
 * Converts to/from cron for the API (minute hour day month weekday).
 * Cron: 0 = Sunday, 1 = Monday, ..., 6 = Saturday (standard 5-field).
 */

export type ScheduleRepeatKind = 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly'

/** Weekday for cron: 0 = Sunday, 1 = Monday, ..., 6 = Saturday. */
export const CRON_WEEKDAY = [0, 1, 2, 3, 4, 5, 6] as const // Sun-Sat

export const WEEKDAY_LABELS: Record<number, string> = {
  0: 'Sun', 1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri', 6: 'Sat',
}

export interface ScheduleRecurrence {
  /** Time of day HH:mm (required). */
  time: string
  repeat: ScheduleRepeatKind
  /** For weekly: cron weekdays 0-6 (Sun-Sat). Default [1] = Monday. */
  weeklyDays?: number[]
  /** For monthly: day of month 1-31. */
  monthDay?: number
  /** For yearly: month 1-12. */
  yearMonth?: number
  /** For yearly: day of month 1-31. */
  yearDay?: number
}

const DEFAULT_TIME = '03:00'

export const defaultScheduleRecurrence: ScheduleRecurrence = {
  time: DEFAULT_TIME,
  repeat: 'daily',
  weeklyDays: [1],
  monthDay: 1,
  yearMonth: 1,
  yearDay: 1,
}

/**
 * Build cron expression (minute hour day month weekday) from recurrence.
 * Assumes schedule timezone is applied by the backend.
 */
export function scheduleRecurrenceToCron(r: ScheduleRecurrence): string {
  const [hour, minute] = (r.time || DEFAULT_TIME).split(':').map((x) => parseInt(x, 10) || 0)
  const min = Math.min(59, Math.max(0, minute))
  const hr = Math.min(23, Math.max(0, hour))

  switch (r.repeat) {
    case 'hourly':
      return `${min} * * * *`
    case 'daily':
      return `${min} ${hr} * * *`
    case 'weekly': {
      const days = (r.weeklyDays?.length ? r.weeklyDays : [1]).sort((a, b) => a - b)
      return `${min} ${hr} * * ${days.join(',')}`
    }
    case 'monthly': {
      const d = Math.min(31, Math.max(1, r.monthDay ?? 1))
      return `${min} ${hr} ${d} * *`
    }
    case 'yearly': {
      const mo = Math.min(12, Math.max(1, r.yearMonth ?? 1))
      const d = Math.min(31, Math.max(1, r.yearDay ?? 1))
      return `${min} ${hr} ${d} ${mo} *`
    }
    default:
      return `0 3 * * *`
  }
}

/**
 * Parse a simple cron expression into ScheduleRecurrence, or null if not recognized.
 * Supports: M * * * * (hourly), M H * * * (daily), M H * * d1,d2 (weekly),
 * M H D * * (monthly), M H D M * (yearly).
 */
export function cronToScheduleRecurrence(cron: string): ScheduleRecurrence | null {
  const parts = cron.trim().split(/\s+/)
  if (parts.length < 5) return null
  const [minStr, hourStr, dom, month, dow] = parts
  const minute = parseInt(minStr!, 10)
  if (Number.isNaN(minute)) return null

  // Hourly: M * * * *  (hour field is '*')
  if (hourStr === '*' && dom === '*' && month === '*' && dow === '*') {
    return { time: `00:${String(minute).padStart(2, '0')}`, repeat: 'hourly' }
  }

  const hour = parseInt(hourStr!, 10)
  if (Number.isNaN(hour)) return null
  const time = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`

  // Daily: M H * * *
  if (dom === '*' && month === '*' && dow === '*') {
    return { time, repeat: 'daily' }
  }

  // Weekly: * * * d1,d2,...
  if (dom === '*' && month === '*') {
    const days = dow!.split(',').map((d) => parseInt(d.trim(), 10)).filter((n) => !Number.isNaN(n) && n >= 0 && n <= 6)
    if (days.length > 0) {
      return { time, repeat: 'weekly', weeklyDays: [...new Set(days)].sort((a, b) => a - b) }
    }
  }

  // Monthly: D * *
  if (month === '*' && dow === '*') {
    const d = parseInt(dom!, 10)
    if (!Number.isNaN(d) && d >= 1 && d <= 31) {
      return { time, repeat: 'monthly', monthDay: d }
    }
  }

  // Yearly: D M *
  if (dow === '*') {
    const d = parseInt(dom!, 10)
    const m = parseInt(month!, 10)
    if (!Number.isNaN(d) && d >= 1 && d <= 31 && !Number.isNaN(m) && m >= 1 && m <= 12) {
      return { time, repeat: 'yearly', yearMonth: m, yearDay: d }
    }
  }

  return null
}

/** Run time on a day: hour (0-23) and minute (0-59) in the schedule's timezone. */
export interface RunTimeOnDay {
  hour: number
  minute: number
}

/**
 * Convert a local time (hour, minute) on date (YYYY-MM-DD) in a given timezone to UTC.
 * Returns { hour, minute } in UTC (0-23, 0-59). Uses Intl for timezone offset.
 */
function localTimeInTZToUTC(
  dateYmd: string,
  hour: number,
  minute: number,
  timezone: string
): RunTimeOnDay {
  const [y, mo, day] = dateYmd.split('-').map((x) => parseInt(x, 10))
  if (Number.isNaN(y) || Number.isNaN(mo) || Number.isNaN(day)) return { hour: 0, minute: 0 }
  const utcMidnight = new Date(Date.UTC(y, mo - 1, day, 0, 0))
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const parts = formatter.formatToParts(utcMidnight)
  const tzHour = parseInt(parts.find((p) => p.type === 'hour')?.value ?? '0', 10)
  const tzMin = parseInt(parts.find((p) => p.type === 'minute')?.value ?? '0', 10)
  const offsetMinutes = tzHour * 60 + tzMin
  const localMinutes = hour * 60 + minute
  let utcMinutes = (localMinutes - offsetMinutes + 24 * 60) % (24 * 60)
  if (utcMinutes < 0) utcMinutes += 24 * 60
  return {
    hour: Math.floor(utcMinutes / 60) % 24,
    minute: utcMinutes % 60,
  }
}

/**
 * Get run time(s) for a given date in the schedule's timezone.
 * Returns empty if the cron doesn't run that day (e.g. weekly but wrong weekday).
 * Only supports simple crons (daily, weekly, monthly, yearly); complex crons return [].
 */
export function getRunTimesForDay(
  cron: string,
  timezone: string,
  dateYmd: string,
  inUTC: boolean = false
): RunTimeOnDay[] {
  const r = cronToScheduleRecurrence(cron)
  if (!r) return []

  const [y, m, d] = dateYmd.split('-').map((x) => parseInt(x, 10))
  if (Number.isNaN(y) || Number.isNaN(m) || Number.isNaN(d)) return []

  const date = new Date(Date.UTC(y, m - 1, d))
  const weekday = date.getUTCDay()
  const dayOfMonth = date.getUTCDate()
  const month = date.getUTCMonth() + 1

  let runs = false
  switch (r.repeat) {
    case 'hourly':
    case 'daily':
      runs = true
      break
    case 'weekly': {
      const days = r.weeklyDays ?? [1]
      runs = days.includes(weekday)
      break
    }
    case 'monthly':
      runs = (r.monthDay ?? 1) === dayOfMonth
      break
    case 'yearly':
      runs = (r.yearMonth ?? 1) === month && (r.yearDay ?? 1) === dayOfMonth
      break
    default:
      return []
  }

  if (!runs) return []

  if (r.repeat === 'hourly') {
    const minute = Math.min(59, Math.max(0, parseInt((r.time || '00:00').split(':')[1], 10) || 0))
    const times: RunTimeOnDay[] = []
    for (let h = 0; h < 24; h++) {
      times.push(inUTC ? localTimeInTZToUTC(dateYmd, h, minute, timezone) : { hour: h, minute })
    }
    return times
  }

  const hour = Math.min(23, Math.max(0, parseInt((r.time || '00:00').split(':')[0], 10) || 0))
  const minute = Math.min(59, Math.max(0, parseInt((r.time || '00:00').split(':')[1], 10) || 0))
  if (inUTC) {
    return [localTimeInTZToUTC(dateYmd, hour, minute, timezone)]
  }
  return [{ hour, minute }]
}
