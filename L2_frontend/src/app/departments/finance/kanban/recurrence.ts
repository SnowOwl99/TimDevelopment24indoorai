/**
 * Recurrence module – rule model, anchors, roll policy, and human-readable labels.
 * Aligns with the recurrence logic spec (anchors, business-day rules, exceptions).
 *
 * MVP: Daily / Weekly (by weekday) / Monthly (day-of-month, nth weekday, EOM, last business day);
 * end condition never | until_date; exceptions cancel/reschedule one.
 */

// ---------------------------------------------------------------------------
// Frequency & interval
// ---------------------------------------------------------------------------

export const RECURRENCE_FREQUENCY = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] as const
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCY)[number]

/** Every `interval` units (e.g. every 2 weeks). Default 1. */
export type RecurrenceInterval = number

// ---------------------------------------------------------------------------
// Anchors (how to choose the day inside a period)
// ---------------------------------------------------------------------------

/** Weekday codes (week_start typically MO). */
export const WEEKDAY_CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const
export type WeekdayCode = (typeof WEEKDAY_CODES)[number]

/** Monthly: how to pick the day in the month. */
export const MONTHLY_ANCHOR = [
  'DAY_OF_MONTH',           // e.g. 15th
  'NTH_WEEKDAY_OF_MONTH',  // e.g. 2nd Tuesday
  'LAST_WEEKDAY_OF_MONTH', // e.g. last Friday
  'END_OF_MONTH',          // last calendar day (28/29/30/31)
  'LAST_BUSINESS_DAY_OF_MONTH',
  'X_BUSINESS_DAYS_BEFORE_END_OF_MONTH',
] as const
export type MonthlyAnchor = (typeof MONTHLY_ANCHOR)[number]

/** Weekly: by one or more weekdays. */
export type WeeklyAnchor = { by_day: WeekdayCode[] }

/** Yearly: day/month or nth weekday in a month. */
export const YEARLY_ANCHOR = [
  'MONTH_AND_DAY',
  'NTH_WEEKDAY_OF_MONTH',
  'END_OF_YEAR',
  'LAST_BUSINESS_DAY_OF_YEAR',
] as const
export type YearlyAnchorType = (typeof YEARLY_ANCHOR)[number]

// ---------------------------------------------------------------------------
// Roll policy (when anchor points to invalid date)
// ---------------------------------------------------------------------------

export const ROLL_POLICY = [
  'SKIP',              // no occurrence that period
  'ROLL_FORWARD',      // next valid day
  'ROLL_BACKWARD',     // previous valid day
  'CLAMP_TO_END',      // e.g. 31st in Feb → 28/29
  'NEXT_BUSINESS_DAY',
  'PREVIOUS_BUSINESS_DAY',
] as const
export type RollPolicy = (typeof ROLL_POLICY)[number]

// ---------------------------------------------------------------------------
// End condition
// ---------------------------------------------------------------------------

export const END_CONDITION = ['never', 'until_date', 'count'] as const
export type EndConditionType = (typeof END_CONDITION)[number]

export type RecurrenceEndCondition =
  | { type: 'never' }
  | { type: 'until_date'; until_date: string }  // YYYY-MM-DD
  | { type: 'count'; count: number }

// ---------------------------------------------------------------------------
// RecurrenceRule (JSON-schema-friendly)
// ---------------------------------------------------------------------------

export interface RecurrenceRule {
  frequency: RecurrenceFrequency
  interval?: number  // default 1
  /** For MONTHLY: which day in the month. */
  anchor?: MonthlyAnchor | WeeklyAnchor | YearlyAnchorType
  /** For DAY_OF_MONTH: 1–31. For NTH_WEEKDAY: 1–5 (-1 = last). For X_BUSINESS_DAYS: positive int. */
  day_of_month?: number
  /** For NTH_WEEKDAY_OF_MONTH: 1=first .. 5=fifth, -1=last. */
  week_of_month?: number
  /** For NTH_WEEKDAY: which weekday. */
  weekday?: WeekdayCode
  /** For X_BUSINESS_DAYS_BEFORE_END_OF_MONTH. */
  business_days_before_eom?: number
  time_of_day?: string   // HH:mm (optional; else from start_datetime)
  end_condition?: RecurrenceEndCondition
  week_start?: WeekdayCode  // default MO
  roll_policy?: RollPolicy  // default CLAMP_TO_END for day-of-month
  business_calendar_id?: string | null  // for business-day rules
}

// ---------------------------------------------------------------------------
// Human-readable string
// ---------------------------------------------------------------------------

/** Short labels for weekday chips (Mo, Tu, …). */
export const WEEKDAY_LABELS: Record<WeekdayCode, string> = {
  MO: 'Mon', TU: 'Tue', WE: 'Wed', TH: 'Thu',
  FR: 'Fri', SA: 'Sat', SU: 'Sun',
}

const WEEKDAY_LABELS_FULL: Record<WeekdayCode, string> = {
  MO: 'Monday', TU: 'Tuesday', WE: 'Wednesday', TH: 'Thursday',
  FR: 'Friday', SA: 'Saturday', SU: 'Sunday',
}

const MONTHLY_ANCHOR_LABELS: Record<MonthlyAnchor, string> = {
  DAY_OF_MONTH: 'on day',
  NTH_WEEKDAY_OF_MONTH: 'on the',
  LAST_WEEKDAY_OF_MONTH: 'on the last',
  END_OF_MONTH: 'on the last day of the month',
  LAST_BUSINESS_DAY_OF_MONTH: 'on the last business day',
  X_BUSINESS_DAYS_BEFORE_END_OF_MONTH: 'business days before end of month',
}

const ORDINALS = ['', 'first', 'second', 'third', 'fourth', 'fifth']

/**
 * Generate a short human-readable label for a recurrence rule.
 * e.g. "Every month on the last business day at 09:00"
 */
export function recurrenceRuleToLabel(rule: RecurrenceRule, timeOfDay?: string): string {
  const interval = rule.interval ?? 1
  const every = interval === 1 ? 'Every' : `Every ${interval}`
  const time = rule.time_of_day ?? timeOfDay ?? ''

  switch (rule.frequency) {
    case 'DAILY':
      return `${every} day${interval > 1 ? 's' : ''}${time ? ` at ${time}` : ''}`.trim()
    case 'WEEKLY': {
      const anchor = rule.anchor as WeeklyAnchor | undefined
      const days = anchor?.by_day?.length
        ? anchor.by_day.map((d) => WEEKDAY_LABELS_FULL[d]).join(', ')
        : 'week'
      return `${every} week on ${days}${time ? ` at ${time}` : ''}`.trim()
    }
    case 'MONTHLY': {
      const anchor = (rule.anchor as MonthlyAnchor) ?? 'DAY_OF_MONTH'
      let on: string
      switch (anchor) {
        case 'DAY_OF_MONTH':
          on = rule.day_of_month != null
            ? `on the ${rule.day_of_month}${getOrdinalSuffix(rule.day_of_month)}`
            : 'each month'
          break
        case 'NTH_WEEKDAY_OF_MONTH':
          on = rule.week_of_month != null && rule.weekday
            ? rule.week_of_month === -1
              ? `last ${WEEKDAY_LABELS_FULL[rule.weekday]} of the month`
              : `${ORDINALS[rule.week_of_month] ?? rule.week_of_month} ${WEEKDAY_LABELS_FULL[rule.weekday]} of the month`
            : MONTHLY_ANCHOR_LABELS[anchor]
          break
        case 'LAST_WEEKDAY_OF_MONTH':
          on = rule.weekday ? `last ${WEEKDAY_LABELS_FULL[rule.weekday]} of the month` : MONTHLY_ANCHOR_LABELS[anchor]
          break
        case 'END_OF_MONTH':
          on = 'on the last day of the month'
          break
        case 'LAST_BUSINESS_DAY_OF_MONTH':
          on = 'on the last business day of the month'
          break
        case 'X_BUSINESS_DAYS_BEFORE_END_OF_MONTH':
          const n = rule.business_days_before_eom ?? 1
          on = `${n} business day${n !== 1 ? 's' : ''} before end of month`
          break
        default:
          on = MONTHLY_ANCHOR_LABELS[anchor] ?? 'each month'
      }
      return `${every} month ${on}${time ? ` at ${time}` : ''}`.trim()
    }
    case 'YEARLY':
      return `${every} year${time ? ` at ${time}` : ''}`.trim()
    default:
      return 'Recurring'
  }
}

function getOrdinalSuffix(n: number): string {
  if (n >= 11 && n <= 13) return 'th'
  switch (n % 10) {
    case 1: return 'st'
    case 2: return 'nd'
    case 3: return 'rd'
    default: return 'th'
  }
}

// ---------------------------------------------------------------------------
// Occurrence dates in a month (for planning calendar)
// ---------------------------------------------------------------------------

/** Parse YYYY-MM-DD to year, month (1–12), day. */
function parseIso(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split('-').map(Number)
  return { y: y!, m: m!, d: d! }
}

/** Format date to YYYY-MM-DD. */
function toIso(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** Last day of month (1–31). */
function lastDayOfMonth(y: number, m: number): number {
  return new Date(y, m, 0).getDate()
}

/** Weekday 0–6 (Sun–Sat) for a given YYYY-MM-DD; MO=1 in our codes. */
function getWeekday(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y!, m! - 1, d!).getDay()
}

const ISO_WEEKDAY_TO_CODE: WeekdayCode[] = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

/** Get occurrence dates for a recurrence rule in a given calendar month. */
export function getOccurrenceDatesInMonth(
  rule: RecurrenceRule,
  startDateIso: string,
  year: number,
  month: number
): string[] {
  const start = parseIso(startDateIso)
  const interval = rule.interval ?? 1
  const endCond = rule.end_condition
  const untilIso = endCond?.type === 'until_date' ? endCond.until_date : null
  const firstOfMonth = toIso(year, month, 1)
  const lastDay = lastDayOfMonth(year, month)
  const lastOfMonth = toIso(year, month, lastDay)
  const out: string[] = []

  const addIfInRange = (iso: string) => {
    if (iso < firstOfMonth || iso > lastOfMonth) return
    if (untilIso && iso > untilIso) return
    if (iso >= startDateIso) out.push(iso)
  }

  switch (rule.frequency) {
    case 'DAILY': {
      const startD = new Date(start.y, start.m - 1, start.d).getTime()
      const firstD = new Date(year, month - 1, 1).getTime()
      const lastD = new Date(year, month - 1, lastDay).getTime()
      let t = Math.max(startD, firstD)
      while (t <= lastD) {
        const d = new Date(t)
        const iso = toIso(d.getFullYear(), d.getMonth() + 1, d.getDate())
        addIfInRange(iso)
        t += interval * 24 * 60 * 60 * 1000
      }
      break
    }
    case 'WEEKLY': {
      const anchor = rule.anchor as WeeklyAnchor | undefined
      const byDay = anchor?.by_day?.length ? anchor.by_day : (['MO'] as WeekdayCode[])
      for (let day = 1; day <= lastDay; day++) {
        const iso = toIso(year, month, day)
        const wd = getWeekday(iso)
        const code = ISO_WEEKDAY_TO_CODE[wd]
        if (byDay.includes(code)) addIfInRange(iso)
      }
      break
    }
    case 'MONTHLY': {
      const anchor = (rule.anchor as MonthlyAnchor) ?? 'DAY_OF_MONTH'
      let day = 1
      if (anchor === 'DAY_OF_MONTH') {
        const dom = rule.day_of_month ?? start.d
        day = Math.min(dom, lastDay)
      } else if (anchor === 'END_OF_MONTH') {
        day = lastDay
      } else if (anchor === 'NTH_WEEKDAY_OF_MONTH' && rule.week_of_month != null && rule.weekday) {
        const target = rule.weekday
        const n = rule.week_of_month
        let count = 0
        if (n === -1) {
          for (let d = lastDay; d >= 1; d--) {
            const iso = toIso(year, month, d)
            if (ISO_WEEKDAY_TO_CODE[getWeekday(iso)] === target) {
              day = d
              break
            }
          }
        } else {
          for (let d = 1; d <= lastDay; d++) {
            const iso = toIso(year, month, d)
            if (ISO_WEEKDAY_TO_CODE[getWeekday(iso)] === target) {
              count++
              if (count === n) {
                day = d
                break
              }
            }
          }
        }
      } else if (anchor === 'LAST_WEEKDAY_OF_MONTH' && rule.weekday) {
        const target = rule.weekday
        for (let d = lastDay; d >= 1; d--) {
          const iso = toIso(year, month, d)
          if (ISO_WEEKDAY_TO_CODE[getWeekday(iso)] === target) {
            day = d
            break
          }
        }
      } else {
        day = Math.min(start.d, lastDay)
      }
      const iso = toIso(year, month, day)
      addIfInRange(iso)
      break
    }
    case 'YEARLY': {
      if (start.m !== month) break
      const day = Math.min(start.d, lastDay)
      const iso = toIso(year, month, day)
      addIfInRange(iso)
      break
    }
    default:
      addIfInRange(toIso(year, month, Math.min(start.d, lastDay)))
  }

  return out
}

/**
 * Whether the task is recurring (has a rule or simple recurrence).
 * Used to decide if we expand by occurrence dates on the planning calendar.
 */
export function isRecurringTask(
  recurrence: string,
  recurrenceRule: RecurrenceRule | null | undefined
): boolean {
  if (recurrenceRule != null) return true
  return recurrence === 'daily' || recurrence === 'weekly' || recurrence === 'monthly' || recurrence === 'yearly'
}

/**
 * Build a minimal RecurrenceRule from simple recurrence string (for tasks without full rule).
 */
export function simpleRecurrenceToRule(recurrence: string): RecurrenceRule | null {
  switch (recurrence) {
    case 'daily':
      return { frequency: 'DAILY', interval: 1 }
    case 'weekly':
      return { frequency: 'WEEKLY', interval: 1, anchor: { by_day: ['MO'] } }
    case 'monthly':
      return { frequency: 'MONTHLY', interval: 1, anchor: 'DAY_OF_MONTH' }
    case 'yearly':
      return { frequency: 'YEARLY', interval: 1 }
    default:
      return null
  }
}

// ---------------------------------------------------------------------------
// JSON Schema (for validation / API docs)
// ---------------------------------------------------------------------------

export const RECURRENCE_RULE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    frequency: { type: 'string', enum: RECURRENCE_FREQUENCY },
    interval: { type: 'integer', minimum: 1, default: 1 },
    anchor: { type: ['string', 'object'] },
    day_of_month: { type: 'integer', minimum: 1, maximum: 31 },
    week_of_month: { type: 'integer', minimum: -1, maximum: 5 },
    weekday: { type: 'string', enum: WEEKDAY_CODES },
    business_days_before_eom: { type: 'integer', minimum: 1 },
    time_of_day: { type: 'string', pattern: '^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$' },
    end_condition: {
      type: 'object',
      oneOf: [
        { properties: { type: { const: 'never' } } },
        { properties: { type: { const: 'until_date' }, until_date: { type: 'string', format: 'date' } } },
        { properties: { type: { const: 'count' }, count: { type: 'integer', minimum: 1 } } },
      ],
    },
    week_start: { type: 'string', enum: WEEKDAY_CODES, default: 'MO' },
    roll_policy: { type: 'string', enum: ROLL_POLICY },
    business_calendar_id: { type: ['string', 'null'] },
  },
  required: ['frequency'],
} as const
