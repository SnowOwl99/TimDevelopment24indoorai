'use client'

/**
 * Staff Insights Dashboard
 * Workforce analytics, employee metrics, and staff performance dashboard
 * Based on Staff Insights V2 mockup
 * Uses sub-routes: /overview, /employees, /departments, /sickness-leave, /analysis, /analysis/descriptives, etc.
 */

import { useState, useEffect, useMemo, Fragment } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useStaffInsightsDateRange } from './staff-insights-layout'
import {
  Users,
  User,
  UserPlus,
  Building2,
  CalendarX,
  CalendarDays,
  TrendingUp,
  TrendingDown,
  Clock,
  FileCheck,
  ArrowLeft,
  AlertTriangle,
  Calendar,
  UserCheck,
  Shield,
  ArrowRight,
  ArrowUpRight,
  ArrowDownRight,
  CheckCircle,
  XCircle,
  HeartPulse,
  Utensils,
  ListChecks,
  FileDown,
  Euro,
  UserMinus,
  FileText,
  Filter,
  AlertCircle,
  Info,
  ClipboardList,
  ChevronDown,
  ChevronRight,
  Sliders,
  Loader2,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import * as XLSX from 'xlsx'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell, ScatterChart, Scatter, ReferenceLine } from 'recharts'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { DateRangeFilter } from '@/components/date-range-filter'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { apiClient } from '@/lib/api/client'
import { cn } from '@/lib/utils'
import { StaffMixPage } from './analysis/staff-mix/page'
import { TvTPage } from './analysis/tvt/page'
import type {
  Employee,
  Department,
  Sickness,
  Leave,
  PlanningRecord,
  WorkforceOfficeWithRegion,
  PlanningDeploymentOffice,
  OfficeAnalyticsDescriptives,
  OutOfHoursRecord,
  EmployeeHoursAnalytics,
  ShiftsSummary,
  StabilityResponse,
  HRDataIssue,
  HRControlSummary,
} from '@/lib/api/types'

type StaffInsightsTab = 'overview' | 'futurePast' | 'employees' | 'departments' | 'sicknessLeave' | 'analysis'
type AnalysisSubView =
  | 'overview'
  | 'compliance'
  | 'planning'
  | 'productivity'
  | 'stability'
  | 'descriptives'
  | 'administration'
  | 'hr'
  | 'staff-mix'
  | 'tvt'

// Types
interface DashboardStats {
  totalEmployees: number
  activeEmployees: number
  newHiresThisMonth: number
  sickLeaveCount: number
  sickLeavePercentage: number
  totalDepartments: number
  totalTeams: number
  pendingLeaveRequests: number
  averageContractHours: number
}

interface KPICardProps {
  title: string
  value: string | number
  subtitle?: string
  icon: React.ElementType
  trend?: 'up' | 'down' | 'neutral'
  trendValue?: string
  isLoading?: boolean
}

function KPICard({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  trendValue,
  isLoading,
}: KPICardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {title}
        </CardTitle>
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-muted">
          <Icon className="h-4 w-4 text-muted-foreground" />
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-8 w-24" />
        ) : (
          <div className="flex flex-col gap-1">
            <div className="text-2xl font-semibold">{value}</div>
            {(subtitle || trendValue) && (
              <div className="flex items-center gap-2">
                {trend && trendValue && (
                  <div
                    className={`flex items-center gap-1 text-xs ${
                      trend === 'up'
                        ? 'text-green-600 dark:text-green-400'
                        : trend === 'down'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-muted-foreground'
                    }`}
                  >
                    {trend === 'up' ? (
                      <TrendingUp className="h-3 w-3" />
                    ) : trend === 'down' ? (
                      <TrendingDown className="h-3 w-3" />
                    ) : null}
                    {trendValue}
                  </div>
                )}
                {subtitle && (
                  <span className="text-xs text-muted-foreground">{subtitle}</span>
                )}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function RecentEmployeesList({
  employees,
  isLoading,
}: {
  employees: Employee[]
  isLoading: boolean
}) {
  const { t } = useTranslation()

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="h-8 w-8 rounded-full" />
            <div className="flex-1 space-y-1">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (employees.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-center">
        <Users className="h-10 w-10 text-muted-foreground/50 mb-2" />
        <p className="text-sm text-muted-foreground">{t('dashboard.messages.noRecentEmployees')}</p>
      </div>
    )
  }

  return (
    <div className="max-h-[320px] overflow-y-auto space-y-3 pr-1 scrollbar-dark">
      {employees.map((employee) => (
        <div
          key={employee.id}
          className="flex items-center gap-3 rounded-md p-2 hover:bg-muted/50 transition-colors"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            {employee.first_name || employee.last_name ? (
              <span className="text-sm font-medium">
                {(employee.first_name || '')[0]}
                {(employee.last_name || '')[0]}
              </span>
            ) : (
              <User className="h-4 w-4" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">
              {employee.first_name || employee.last_name
                ? `${employee.first_name ?? ''} ${employee.insertion ? `${employee.insertion} ` : ''}${employee.last_name ?? ''}`.trim()
                : (employee.department_name || t('dashboard.messages.employee', 'Employee'))}
            </p>
            <div className="text-xs text-muted-foreground space-y-0.5">
              {employee.department_name && (employee.first_name || employee.last_name) && (
                <p className="truncate">{employee.department_name}</p>
              )}
              {employee.function && (
                <p className="truncate">{employee.function}</p>
              )}
              {employee.start_date && (
                <p>{t('dashboard.messages.started')}: {employee.start_date}</p>
              )}
              {employee.personnel_number && (
                <p>{t('dashboard.messages.personnelNumber', 'Personnel no.')}: {employee.personnel_number}</p>
              )}
            </div>
          </div>
          <div
            className={`px-2 py-0.5 rounded-full text-xs shrink-0 ${
              employee.status === 'active'
                ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
            }`}
          >
            {employee.status === 'active' ? t('dashboard.messages.active') : t('dashboard.messages.inactive')}
          </div>
        </div>
      ))}
    </div>
  )
}

function DepartmentDistribution({
  departments,
  isLoading,
}: {
  departments: Array<{ id: string; name: string; employee_count: number }>
  isLoading: boolean
}) {
  const { t } = useTranslation()

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="space-y-2">
            <div className="flex justify-between">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-8" />
            </div>
            <Skeleton className="h-2 w-full rounded-full" />
          </div>
        ))}
      </div>
    )
  }

  if (departments.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-center">
        <Building2 className="h-10 w-10 text-muted-foreground/50 mb-2" />
        <p className="text-sm text-muted-foreground">{t('dashboard.messages.noDepartments')}</p>
      </div>
    )
  }

  const colors = [
    'bg-blue-500',
    'bg-green-500',
    'bg-yellow-500',
    'bg-purple-500',
    'bg-pink-500',
  ]

  // Note: Using standard Tailwind colors instead of bg-chart-* from mockup
  // as those require custom theme configuration

  // Calculate max for percentage; show all departments in a scrollable list
  const maxCount = Math.max(...departments.map((d) => d.employee_count || 0), 1)

  return (
    <div className="max-h-[320px] overflow-y-auto pr-1 space-y-4 scrollbar-dark">
      {departments.map((dept, index) => {
        const percentage = ((dept.employee_count || 0) / maxCount) * 100
        return (
          <div key={dept.id} className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">{dept.name}</span>
              <span className="text-muted-foreground">{dept.employee_count || 0}</span>
            </div>
            <div className="h-2 w-full rounded-full bg-muted">
              <div
                className={`h-2 rounded-full ${colors[index % colors.length]}`}
                style={{ width: `${Math.min(percentage, 100)}%` }}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}

function SicknessOverview({
  sickness,
  isLoading,
  getDepartmentName,
}: {
  sickness: Sickness[]
  isLoading: boolean
  getDepartmentName?: (departmentId: string | undefined) => string
}) {
  const { t } = useTranslation()

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="h-8 w-8 rounded-md" />
            <div className="flex-1 space-y-1">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-20" />
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (sickness.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-center">
        <CalendarX className="h-10 w-10 text-muted-foreground/50 mb-2" />
        <p className="text-sm text-muted-foreground">{t('dashboard.messages.noSickness')}</p>
      </div>
    )
  }

  return (
    <div className="max-h-[240px] overflow-y-auto space-y-3 pr-1 scrollbar-dark">
      {sickness.map((sick) => (
        <div
          key={sick.id}
          className="flex items-center gap-3 rounded-md p-2 bg-red-50 dark:bg-red-900/10"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-red-100 dark:bg-red-900/30">
            <CalendarX className="h-4 w-4 text-red-600 dark:text-red-400" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium">
              {sick.type_name || t('dashboard.messages.sickness')}
              {getDepartmentName && sick.department_id ? (
                <span className="ml-1 text-muted-foreground font-normal">
                  · {getDepartmentName(sick.department_id)}
                </span>
              ) : null}
            </p>
            <p className="text-xs text-muted-foreground">
              {sick.start_date}
              {sick.end_date ? ` - ${sick.end_date}` : ` (${t('dashboard.messages.ongoing')})`}
            </p>
          </div>
          {sick.days != null && (
            <span className="text-xs text-muted-foreground">{sick.days}d</span>
          )}
        </div>
      ))}
    </div>
  )
}

// Helper function to format date as YYYY-MM-DD
function formatDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const todayStr = () => formatDate(new Date())

// Sickness is "currently sick" if no end date or end date is in the future
function isCurrentlySick(s: Sickness): boolean {
  if (!s.end_date) return true
  return s.end_date >= todayStr()
}

// Leave is "currently on leave" if not rejected and today is within [start_date, end_date]
// (Source may not provide status; backend defaults to "pending", so we include pending + approved)
function isCurrentlyOnLeave(l: Leave): boolean {
  if (l.status === 'rejected') return false
  const today = todayStr()
  return l.start_date <= today && l.end_date >= today
}

// On leave on a specific date (e.g. filter end date): leave spanning that date, excluding rejected only
function isOnLeaveOnDate(l: Leave, dateStr: string): boolean {
  if (l.status === 'rejected') return false
  return l.start_date <= dateStr && l.end_date >= dateStr
}

// Sickness spans a specific date (e.g. filter end date): start <= date and (no end or end >= date)
function isSickOnDate(s: Sickness, dateStr: string): boolean {
  if (s.start_date > dateStr) return false
  return !s.end_date || s.end_date >= dateStr
}

// Compute calendar days (inclusive) from start/end when API does not provide days
function leaveDays(startDate: string, endDate: string): number | null {
  try {
    const start = new Date(startDate + 'T00:00:00Z')
    const end = new Date(endDate + 'T00:00:00Z')
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null
    const diffMs = end.getTime() - start.getTime()
    const days = Math.round(diffMs / 86400000) + 1
    return days >= 1 ? days : null
  } catch {
    return null
  }
}

// Format days and optional hours for leave row
function formatLeaveDaysHours(l: Leave): string {
  const days = l.days != null ? l.days : leaveDays(l.start_date, l.end_date)
  const daysStr = days != null ? `${days}d` : '—'
  const hoursStr = l.hours != null && l.hours > 0 ? ` ${l.hours}h` : ''
  return hoursStr ? `${daysStr} (${l.hours}h)` : daysStr
}

// Helper function to get start of week (Monday)
function getStartOfWeek(date: Date): Date {
  const d = new Date(date)
  const day = d.getDay()
  const diff = d.getDate() - day + (day === 0 ? -6 : 1) // Adjust when day is Sunday
  return new Date(d.setDate(diff))
}

// Helper function to get end of week (Sunday)
function getEndOfWeek(date: Date): Date {
  const start = getStartOfWeek(date)
  const end = new Date(start)
  end.setDate(start.getDate() + 6)
  return end
}

// Helper function to subtract weeks
function subtractWeeks(date: Date, weeks: number): Date {
  const result = new Date(date)
  result.setDate(result.getDate() - weeks * 7)
  return result
}

// --- Compliance dashboard (mockup: analyse/compliance.tsx) ---
type ComplianceStatus = 'good' | 'warning' | 'critical'

interface ComplianceCheck {
  name: string
  status: ComplianceStatus
  count: number
  total: number
  percentage: number
}

interface OfficeCompliance {
  officeId: string
  officeName: string
  overallStatus: ComplianceStatus
  checks: ComplianceCheck[]
  score: number
}

function getComplianceStatus(percentage: number): ComplianceStatus {
  if (percentage >= 95) return 'good'
  if (percentage >= 80) return 'warning'
  return 'critical'
}

function hasValidCertification(value: string | null | undefined): boolean {
  if (!value) return false
  const v = String(value).toLowerCase().trim()
  return v === 'ja' || v === '1' || v === 'yes' || v === 'true' || v.length >= 8 // date string
}

function getMonthsEmployed(startDateStr: string | undefined): number {
  if (!startDateStr) return 0
  try {
    const start = new Date(startDateStr + 'T00:00:00Z')
    const today = new Date()
    if (Number.isNaN(start.getTime())) return 0
    const months = (today.getFullYear() - start.getFullYear()) * 12 + (today.getMonth() - start.getMonth())
    return Math.max(0, months)
  } catch {
    return 0
  }
}

function isInternFunction(value: string | null | undefined): boolean {
  if (!value) return false
  const normalized = value.toLowerCase().trim()
  return /\bstagiair(e)?\b/.test(normalized)
}

function ComplianceDashboard({
  employees,
  departments,
  startDate,
  endDate,
  onBack,
  onDateChange,
  t,
}: {
  employees: Employee[]
  departments: Department[]
  startDate: string
  endDate: string
  onBack: () => void
  onDateChange?: (start: string, end: string) => void
  t: (key: string, fallbackOrOptions?: string | Record<string, unknown>) => string
}) {
  const activeEmployees = useMemo(() => employees.filter((e) => e.status === 'active'), [employees])
  const [excludeInterns, setExcludeInterns] = useState(false)
  const complianceEmployees = useMemo(
    () => (excludeInterns ? activeEmployees.filter((e) => !isInternFunction(e.function)) : activeEmployees),
    [activeEmployees, excludeInterns]
  )
  const [planningRows, setPlanningRows] = useState<PlanningRecord[]>([])
  const [planningLoading, setPlanningLoading] = useState(false)
  const [planningError, setPlanningError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setPlanningLoading(true)
    setPlanningError(null)
    apiClient.workforce.getPlanning(startDate, endDate)
      .then((res) => {
        if (!cancelled) setPlanningRows(res.planning ?? [])
      })
      .catch((e) => {
        if (!cancelled) {
          setPlanningRows([])
          setPlanningError(e instanceof Error ? e.message : 'Failed to load planning')
        }
      })
      .finally(() => {
        if (!cancelled) setPlanningLoading(false)
      })
    return () => { cancelled = true }
  }, [startDate, endDate])

  type TenureFilter = 'all' | 'over2' | 'under2'
  const [tenureFilter, setTenureFilter] = useState<TenureFilter>('all')
  const filteredActiveEmployees = useMemo(() => {
    if (tenureFilter === 'all') return complianceEmployees
    if (tenureFilter === 'over2') return complianceEmployees.filter((e) => getMonthsEmployed(e.start_date) >= 2)
    return complianceEmployees.filter((e) => getMonthsEmployed(e.start_date) < 2)
  }, [complianceEmployees, tenureFilter])

  const officeList = useMemo(() => {
    const map = new Map<string, string>()
    for (const e of filteredActiveEmployees) {
      if (e.office_id && !map.has(e.office_id)) {
        map.set(e.office_id, e.office_name ?? departments.find((d) => d.office_id === e.office_id)?.office_name ?? e.office_id)
      }
    }
    return Array.from(map.entries()).map(([officeId, officeName]) => ({ officeId, officeName }))
  }, [filteredActiveEmployees, departments])

  const officeCompliance = useMemo((): OfficeCompliance[] => {
    return officeList.map(({ officeId, officeName }) => {
      const officeEmployees = filteredActiveEmployees.filter((e) => e.office_id === officeId)
      const total = officeEmployees.length
      if (total === 0) {
        return { officeId, officeName, overallStatus: 'good' as ComplianceStatus, checks: [], score: 100 }
      }
      const withVOG = officeEmployees.filter((e) => hasValidCertification(e.vog ?? e.vog_date)).length
      const withBhv = officeEmployees.filter((e) => hasValidCertification(e.bhv)).length
      const withSH = officeEmployees.filter((e) => hasValidCertification(e.sociale_hygiene)).length
      const checks: ComplianceCheck[] = [
        { name: 'VOG aanwezig', status: getComplianceStatus((withVOG / total) * 100), count: withVOG, total, percentage: (withVOG / total) * 100 },
        { name: 'BHV gecertificeerd', status: getComplianceStatus((withBhv / total) * 100), count: withBhv, total, percentage: (withBhv / total) * 100 },
        { name: 'Sociale Hygiene', status: getComplianceStatus((withSH / total) * 100), count: withSH, total, percentage: (withSH / total) * 100 },
      ]
      const avg = checks.reduce((s, c) => s + c.percentage, 0) / checks.length
      return { officeId, officeName, overallStatus: getComplianceStatus(avg), checks, score: avg }
    }).sort((a, b) => a.score - b.score)
  }, [filteredActiveEmployees, officeList])

  const stats = useMemo(() => {
    const total = complianceEmployees.length
    if (total === 0) return null
    const withVOG = complianceEmployees.filter((e) => hasValidCertification(e.vog ?? e.vog_date)).length
    const longer2M = complianceEmployees.filter((e) => getMonthsEmployed(e.start_date) >= 2)
    const shorter2M = complianceEmployees.filter((e) => getMonthsEmployed(e.start_date) < 2)
    const vogLonger2M = longer2M.filter((e) => hasValidCertification(e.vog ?? e.vog_date)).length
    const vogShorter2M = shorter2M.filter((e) => hasValidCertification(e.vog ?? e.vog_date)).length
    const withBhv = complianceEmployees.filter((e) => hasValidCertification(e.bhv)).length
    const withSH = complianceEmployees.filter((e) => hasValidCertification(e.sociale_hygiene)).length
    return {
      vog: { count: withVOG, percentage: (withVOG / total) * 100 },
      vogLonger2M: { count: vogLonger2M, total: longer2M.length, percentage: longer2M.length > 0 ? (vogLonger2M / longer2M.length) * 100 : 100 },
      vogShorter2M: { count: vogShorter2M, total: shorter2M.length, percentage: shorter2M.length > 0 ? (vogShorter2M / shorter2M.length) * 100 : 100 },
      bhv: { count: withBhv, percentage: (withBhv / total) * 100 },
      socialeHygiene: { count: withSH, percentage: (withSH / total) * 100 },
      total,
    }
  }, [complianceEmployees])

  const parseHourFromTime = (timeValue?: string | null): number | null => {
    if (!timeValue) return null
    const m = String(timeValue).match(/^(\d{1,2}):(\d{2})/)
    if (!m) return null
    const h = Number(m[1])
    return Number.isFinite(h) ? h : null
  }

  const rosterCoverage = useMemo(() => {
    if (!planningRows.length) {
      return {
        daysWithoutBhv: 0,
        daysWithoutSH: 0,
        outliersTotal: 0,
        outliersHigh: 0,
        hasPlanning: false,
      }
    }
    const bhvCertified = new Set(
      complianceEmployees
        .filter((e) => hasValidCertification(e.bhv))
        .map((e) => String(e.id))
    )
    const shCertified = new Set(
      complianceEmployees
        .filter((e) => hasValidCertification(e.sociale_hygiene))
        .map((e) => String(e.id))
    )
    const byOfficeDay = new Map<string, PlanningRecord[]>()
    for (const row of planningRows) {
      if (!row.office_id || !row.date) continue
      const key = `${row.office_id}|${row.date}`
      const arr = byOfficeDay.get(key) ?? []
      arr.push(row)
      byOfficeDay.set(key, arr)
    }
    let daysWithoutBhv = 0
    let daysWithoutSH = 0
    for (const shifts of byOfficeDay.values()) {
      const hasBhv = shifts.some((s) => bhvCertified.has(String(s.employee_id)))
      const hasSH = shifts.some((s) => shCertified.has(String(s.employee_id)))
      if (!hasBhv) daysWithoutBhv += 1
      if (!hasSH) daysWithoutSH += 1
    }

    // Mockup-style afwijkingen/outliers:
    // - early start (before 09:00; high before 07:00)
    // - late end (after 18:00; high from 21:00)
    // - very long shift (warning >10h, high >12h)
    let outliersTotal = 0
    let outliersHigh = 0
    for (const r of planningRows) {
      const startHour = parseHourFromTime(r.start_time)
      const endHour = parseHourFromTime(r.end_time)
      const hours = r.hours ?? null
      if (startHour != null && startHour < 9) {
        outliersTotal += 1
        if (startHour < 7) outliersHigh += 1
      }
      if (endHour != null && endHour >= 19) {
        outliersTotal += 1
        if (endHour >= 21) outliersHigh += 1
      }
      if (hours != null && Number.isFinite(hours) && hours > 10) {
        outliersTotal += 1
        if (hours > 12) outliersHigh += 1
      }
    }

    return {
      daysWithoutBhv,
      daysWithoutSH,
      outliersTotal,
      outliersHigh,
      hasPlanning: true,
    }
  }, [planningRows, complianceEmployees])

  const criticalIssues = officeCompliance.filter((o) => o.overallStatus === 'critical')
  const warningIssues = officeCompliance.filter((o) => o.overallStatus === 'warning')

  const [expandedComplianceOfficeIds, setExpandedComplianceOfficeIds] = useState<Set<string>>(new Set())
  const toggleComplianceOffice = (officeId: string) => {
    setExpandedComplianceOfficeIds((prev) => {
      const next = new Set(prev)
      if (next.has(officeId)) next.delete(officeId)
      else next.add(officeId)
      return next
    })
  }

  const [showAsNumbers, setShowAsNumbers] = useState(false)
  const [exporting, setExporting] = useState(false)
  const handleExportExcel = async () => {
    setExporting(true)
    try {
      const sourceKeys = complianceEmployees.map((e) => e.id).filter(Boolean)
      let nameMap: Record<string, { first_name?: string; insertion?: string; last_name?: string }> = {}
      if (sourceKeys.length > 0) {
        try {
          const resolved = await apiClient.workforce.resolveEmployeeExportNames(sourceKeys)
          nameMap = resolved.names ?? {}
        } catch {
          // Name resolution failed — export proceeds without names (no PII logged)
        }
      }

      const formatName = (e: Employee): string => {
        const entry = nameMap[e.id]
        if (!entry) return ''
        const parts = [entry.first_name, entry.insertion, entry.last_name].filter(Boolean)
        return parts.join(' ')
      }
      const val = (v: unknown): string => {
        if (v === null || v === undefined) return 'No'
        const s = String(v).trim()
        return s === '' ? 'No' : s
      }

      const headers = [
        t('dashboard.compliance.export.office', 'Vestiging'),
        t('dashboard.compliance.export.department', 'Afdeling'),
        t('dashboard.compliance.export.employeeName', 'Naam'),
        t('dashboard.compliance.export.employeeNumber', 'Personeelsnummer'),
        t('dashboard.compliance.export.employeeStatus', 'Medewerker status'),
        t('dashboard.compliance.export.vogStatus', 'VOG status'),
        t('dashboard.compliance.export.bhvStatus', 'BHV status'),
        t('dashboard.compliance.export.socHygieneStatus', 'Sociale hygiëne status'),
        t('dashboard.compliance.export.indienstdatum', 'Indienstdatum'),
      ]
      const rows = complianceEmployees.map((e) => [
        val(e.office_name ?? e.office_id),
        val(e.department_name ?? e.department_id),
        formatName(e) || 'No',
        val(e.personnel_number),
        val(e.status),
        val(e.vog ?? e.vog_date),
        val(e.bhv),
        val(e.sociale_hygiene),
        val(e.start_date),
      ])
      const data = [headers, ...rows]
      const ws = XLSX.utils.aoa_to_sheet(data)
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, t('dashboard.compliance.export.sheetName', 'Compliance'))
      const filename = `compliance-export-${startDate}-${endDate}.xlsx`
      XLSX.writeFile(wb, filename)
    } finally {
      setExporting(false)
    }
  }
  const formatValue = (percentage: number, count?: number, total?: number): string => {
    if (!showAsNumbers) return `${percentage.toFixed(0)}%`
    if (count != null && total != null && total > 0) return `${count}/${total}`
    return `${Math.round(percentage / 10)}/10`
  }

  const StatusIcon = ({ status }: { status: ComplianceStatus }) => {
    switch (status) {
      case 'good':
        return <CheckCircle className="h-4 w-4 text-green-600 dark:text-green-400" />
      case 'warning':
        return <AlertTriangle className="h-4 w-4 text-yellow-600 dark:text-yellow-400" />
      case 'critical':
        return <XCircle className="h-4 w-4 text-red-600 dark:text-red-400" />
    }
  }

  return (
    <div className="space-y-6" data-testid="compliance-dashboard">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack} className="shrink-0" aria-label={t('dashboard.analysis.back', 'Back')}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h2 className="text-xl font-semibold">{t('dashboard.compliance.title', 'Compliance')}</h2>
            <p className="text-sm text-muted-foreground">{t('dashboard.compliance.subtitle', 'Certificering en naleving')}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportExcel}
            disabled={exporting}
            title={t('dashboard.compliance.export.title', 'Exporteer compliance naar Excel')}
          >
            {exporting ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <FileDown className="h-4 w-4 mr-1.5" />}
            {exporting ? t('dashboard.compliance.export.loading', 'Laden...') : t('dashboard.compliance.export.button', 'Export Excel')}
          </Button>
          <Button
            variant={showAsNumbers ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setShowAsNumbers((v) => !v)}
            aria-pressed={showAsNumbers}
            title={showAsNumbers ? t('dashboard.compliance.showAsPercent', 'Toon als percentage') : t('dashboard.compliance.showAsNumbers', 'Toon als getal (5/10)')}
          >
            {showAsNumbers ? '%' : '5/10'}
          </Button>
          <Button
            variant={excludeInterns ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setExcludeInterns((v) => !v)}
            aria-pressed={excludeInterns}
            title={
              excludeInterns
                ? t('dashboard.compliance.includeInterns', 'Include interns')
                : t('dashboard.compliance.excludeInterns', 'Exclude interns (stagiair/stagiaire)')
            }
          >
            {excludeInterns
              ? t('dashboard.compliance.internsExcluded', 'Interns excluded')
              : t('dashboard.compliance.excludeInterns', 'Exclude interns')}
          </Button>
          <DateRangeFilter startDate={startDate} endDate={endDate} onDateChange={onDateChange ?? (() => {})} />
          <Badge
            variant={criticalIssues.length > 0 ? 'destructive' : warningIssues.length > 0 ? 'secondary' : 'default'}
            className="text-sm"
          >
            {criticalIssues.length > 0
              ? t('dashboard.compliance.criticalCount', { count: criticalIssues.length, defaultValue: `${criticalIssues.length} kritiek` })
              : warningIssues.length > 0
                ? t('dashboard.compliance.warningCount', { count: warningIssues.length, defaultValue: `${warningIssues.length} waarschuwingen` })
                : t('dashboard.compliance.allOk', 'Alles in orde')}
          </Badge>
        </div>
      </div>

      <div className="space-y-4">
        <h3 className="text-lg font-medium flex items-center gap-2">
          <Shield className="h-5 w-5" />
          {t('dashboard.compliance.certification', 'Certificering')}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
          <Card data-testid="card-vog-compliance">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span title={t('dashboard.compliance.vogTooltip', 'VOG aanwezig')}><Shield className="h-4 w-4 text-muted-foreground" /></span>
                  <p className="text-sm text-muted-foreground">{t('dashboard.compliance.vog', 'VOG Aanwezig')}</p>
                </div>
                <StatusIcon status={getComplianceStatus(stats?.vog.percentage ?? 0)} />
              </div>
              <p className="text-2xl font-semibold">{stats ? formatValue(stats.vog.percentage, stats.vog.count, stats.total) : '—'}</p>
              {!showAsNumbers && <p className="text-xs text-muted-foreground">{stats ? `${stats.vog.count} van ${stats.total}` : '—'}</p>}
            </CardContent>
          </Card>
          <Card data-testid="card-vog-longer-2m">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">{t('dashboard.compliance.vogLonger2M', 'VOG >2 maanden')}</p>
                </div>
                <StatusIcon status={getComplianceStatus(stats?.vogLonger2M.percentage ?? 0)} />
              </div>
              <p className="text-2xl font-semibold">{stats ? formatValue(stats.vogLonger2M.percentage, stats.vogLonger2M.count, stats.vogLonger2M.total ?? 0) : '—'}</p>
              {!showAsNumbers && <p className="text-xs text-muted-foreground">{stats?.vogLonger2M.total != null ? `${stats.vogLonger2M.count} van ${stats.vogLonger2M.total}` : '—'}</p>}
            </CardContent>
          </Card>
          <Card data-testid="card-vog-shorter-2m">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">{t('dashboard.compliance.vogShorter2M', 'VOG <2 maanden')}</p>
                </div>
                <StatusIcon status={getComplianceStatus(stats?.vogShorter2M.percentage ?? 0)} />
              </div>
              <p className="text-2xl font-semibold">{stats ? formatValue(stats.vogShorter2M.percentage, stats.vogShorter2M.count, stats.vogShorter2M.total ?? 0) : '—'}</p>
              {!showAsNumbers && <p className="text-xs text-muted-foreground">{stats?.vogShorter2M.total != null ? `${stats.vogShorter2M.count} van ${stats.vogShorter2M.total}` : '—'}</p>}
            </CardContent>
          </Card>
          <Card data-testid="card-bhv-compliance">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <HeartPulse className="h-4 w-4 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">{t('dashboard.compliance.bhv', 'BHV Gecertificeerd')}</p>
                </div>
                <StatusIcon status={getComplianceStatus(stats?.bhv.percentage ?? 0)} />
              </div>
              <p className="text-2xl font-semibold">{stats ? formatValue(stats.bhv.percentage, stats.bhv.count, stats.total) : '—'}</p>
              {!showAsNumbers && <p className="text-xs text-muted-foreground">{stats ? `${stats.bhv.count} van ${stats.total}` : '—'}</p>}
            </CardContent>
          </Card>
          <Card data-testid="card-sociale-hygiene-compliance">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Utensils className="h-4 w-4 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">{t('dashboard.compliance.socialeHygiene', 'Sociale Hygiene')}</p>
                </div>
                <StatusIcon status={getComplianceStatus(stats?.socialeHygiene.percentage ?? 0)} />
              </div>
              <p className="text-2xl font-semibold">{stats ? formatValue(stats.socialeHygiene.percentage, stats.socialeHygiene.count, stats.total) : '—'}</p>
              {!showAsNumbers && <p className="text-xs text-muted-foreground">{stats ? `${stats.socialeHygiene.count} van ${stats.total}` : '—'}</p>}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="space-y-4">
        <h3 className="text-lg font-medium flex items-center gap-2">
          <Calendar className="h-5 w-5" />
          {t('dashboard.compliance.rosterCoverage', 'Rooster Dekking')}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <HeartPulse className="h-4 w-4 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">{t('dashboard.compliance.daysWithoutBhv', 'Dagen zonder BHV')}</p>
                </div>
                <StatusIcon
                  status={
                    !rosterCoverage.hasPlanning
                      ? 'good'
                      : rosterCoverage.daysWithoutBhv === 0
                        ? 'good'
                        : rosterCoverage.daysWithoutBhv <= 2
                          ? 'warning'
                          : 'critical'
                  }
                />
              </div>
              <p className="text-2xl font-semibold">{rosterCoverage.daysWithoutBhv}</p>
              <p className="text-xs text-muted-foreground">
                {planningLoading
                  ? t('dashboard.compliance.loadingPlanning', 'Planning laden...')
                  : planningError
                    ? t('dashboard.compliance.daysWithoutBhvHintError', 'Planning kon niet worden geladen')
                    : rosterCoverage.hasPlanning
                      ? t('dashboard.compliance.daysWithoutBhvHintLoaded', 'dagen zonder BHV-er ingeroosterd')
                      : t('dashboard.compliance.daysWithoutBhvHint', 'Geen planning in geselecteerde periode')}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Utensils className="h-4 w-4 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">{t('dashboard.compliance.daysWithoutSH', 'Dagen zonder SH')}</p>
                </div>
                <StatusIcon
                  status={
                    !rosterCoverage.hasPlanning
                      ? 'good'
                      : rosterCoverage.daysWithoutSH === 0
                        ? 'good'
                        : rosterCoverage.daysWithoutSH <= 2
                          ? 'warning'
                          : 'critical'
                  }
                />
              </div>
              <p className="text-2xl font-semibold">{rosterCoverage.daysWithoutSH}</p>
              <p className="text-xs text-muted-foreground">
                {planningLoading
                  ? t('dashboard.compliance.loadingPlanning', 'Planning laden...')
                  : planningError
                    ? t('dashboard.compliance.daysWithoutSHHintError', 'Planning kon niet worden geladen')
                    : rosterCoverage.hasPlanning
                      ? t('dashboard.compliance.daysWithoutSHHintLoaded', 'dagen zonder Sociale Hygiene ingeroosterd')
                      : t('dashboard.compliance.daysWithoutSHHint', 'Geen planning in geselecteerde periode')}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">{t('dashboard.compliance.outliers', 'Afwijkingen')}</p>
                </div>
                <StatusIcon
                  status={
                    rosterCoverage.outliersHigh > 0
                      ? 'critical'
                      : rosterCoverage.outliersTotal > 0
                        ? 'warning'
                        : 'good'
                  }
                />
              </div>
              <p className="text-2xl font-semibold">{rosterCoverage.outliersTotal}</p>
              <p className="text-xs text-muted-foreground">
                {planningLoading
                  ? t('dashboard.compliance.loadingPlanning', 'Planning laden...')
                  : t('dashboard.compliance.outliersHintLoaded', { defaultValue: `${rosterCoverage.outliersHigh} kritiek` })}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card data-testid="card-office-compliance">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Shield className="h-4 w-4" />
              {t('dashboard.compliance.stoplightPerOffice', 'Stoplicht per Vestiging')}
            </CardTitle>
            <CardDescription>{t('dashboard.compliance.stoplightDescription', 'Compliance status overzicht')}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3 overflow-auto max-h-[min(20rem,50vh)] scrollbar-dark">
              {officeCompliance.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4">{t('dashboard.compliance.noOffices', 'Geen vestigingen met personeel')}</p>
              ) : (
                officeCompliance.map((office) => (
                  <div key={office.officeId} className="flex items-center justify-between py-2 border-b last:border-0">
                    <div className="flex items-center gap-3">
                      <StatusIcon status={office.overallStatus} />
                      <span className="text-sm">{office.officeName}</span>
                    </div>
                    <Badge
                      variant={office.overallStatus === 'good' ? 'default' : office.overallStatus === 'warning' ? 'secondary' : 'destructive'}
                      className="text-xs"
                    >
                      {formatValue(office.score)}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
        <Card data-testid="card-compliance-issues">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-yellow-600 dark:text-yellow-400" />
              {t('dashboard.compliance.attentionPoints', 'Aandachtspunten')}
            </CardTitle>
            <CardDescription>{t('dashboard.compliance.attentionDescription', 'Vestigingen die actie vereisen')}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-auto max-h-[min(20rem,50vh)] scrollbar-dark">
            {criticalIssues.length === 0 && warningIssues.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-8 text-muted-foreground">
                <CheckCircle className="h-5 w-5 text-green-600 dark:text-green-400" />
                <span>{t('dashboard.compliance.noIssues', 'Geen aandachtspunten')}</span>
              </div>
            ) : (
              <div className="space-y-4">
                {[...criticalIssues, ...warningIssues].slice(0, 5).map((office) => (
                  <div key={office.officeId} className="p-3 rounded-md bg-muted/50">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <StatusIcon status={office.overallStatus} />
                        <span className="font-medium">{office.officeName}</span>
                      </div>
                      <Badge variant={office.overallStatus === 'critical' ? 'destructive' : 'secondary'} className="text-xs">
                        {formatValue(office.score)}
                      </Badge>
                    </div>
                    <div className="space-y-1">
                      {office.checks
                        .filter((c) => c.status !== 'good')
                        .map((check, idx) => (
                          <div key={idx} className="flex items-center justify-between text-sm text-muted-foreground">
                            <span>{check.name}</span>
                            <span>{check.count}/{check.total}</span>
                          </div>
                        ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card data-testid="card-compliance-details">
        <CardHeader className="border-b border-border">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <ListChecks className="h-4 w-4 text-muted-foreground" />
                {t('dashboard.compliance.detailedOverview', 'Gedetailleerd Overzicht')}
              </CardTitle>
              <CardDescription>{t('dashboard.compliance.detailedDescription', 'Certificering per vestiging')}</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground whitespace-nowrap">
                {t('dashboard.compliance.tenureFilter', 'In dienst')}:
              </span>
              <Select value={tenureFilter} onValueChange={(v) => setTenureFilter(v as TenureFilter)}>
                <SelectTrigger className="w-[11rem]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('dashboard.compliance.tenureAll', 'Alle')}</SelectItem>
                  <SelectItem value="over2">{t('dashboard.compliance.tenureOver2', '>2 maanden')}</SelectItem>
                  <SelectItem value="under2">{t('dashboard.compliance.tenureUnder2', '<2 maanden')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-8 pt-4">
          {/* Header table: always visible, not inside scroll */}
          <div className="rounded-t-md border border-border border-b-0 overflow-hidden bg-card">
            <table className="w-full caption-bottom text-sm border-collapse" style={{ tableLayout: 'fixed' }}>
              <colgroup>
                <col style={{ width: '28%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '14%' }} />
              </colgroup>
              <thead>
                <TableRow className="border-b border-border bg-card hover:bg-card">
                  <TableHead className="py-3 pl-4 pr-2 border-b border-border">{t('dashboard.compliance.office', 'Vestiging')}</TableHead>
                  <TableHead className="py-3 px-2 border-b border-border">{t('dashboard.compliance.status', 'Status')}</TableHead>
                  <TableHead className="text-right py-3 px-2 border-b border-border">VOG</TableHead>
                  <TableHead className="text-right py-3 px-2 border-b border-border">BHV</TableHead>
                  <TableHead className="text-right py-3 px-2 border-b border-border">{t('dashboard.compliance.socHyg', 'Soc. Hyg.')}</TableHead>
                  <TableHead className="text-right py-3 pr-4 pl-2 border-b border-border">{t('dashboard.compliance.score', 'Score')}</TableHead>
                </TableRow>
              </thead>
            </table>
          </div>
          {/* Body: scrollable, same column widths */}
          <div className="overflow-y-auto max-h-[min(24rem,60vh)] scrollbar-dark rounded-b-md border border-border">
            <table className="w-full caption-bottom text-sm border-collapse" style={{ tableLayout: 'fixed' }}>
              <colgroup>
                <col style={{ width: '28%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '14%' }} />
              </colgroup>
              <TableBody>
              {officeCompliance.map((office, idx) => {
                const isExpanded = expandedComplianceOfficeIds.has(office.officeId)
                const officeEmps = filteredActiveEmployees.filter((e) => e.office_id === office.officeId)
                return (
                  <Fragment key={office.officeId}>
                    <TableRow data-testid={`row-compliance-${idx}`}>
                      <TableCell className="font-medium pl-4 pr-2 py-2">
                        <button
                          type="button"
                          onClick={() => toggleComplianceOffice(office.officeId)}
                          className="flex items-center gap-1.5 text-left hover:opacity-80 focus:outline-none focus:ring-2 focus:ring-ring rounded"
                          aria-expanded={isExpanded}
                        >
                          {officeEmps.length > 0 ? (
                            isExpanded ? (
                              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                            ) : (
                              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                            )
                          ) : (
                            <span className="w-4 shrink-0" />
                          )}
                          <span>{office.officeName}</span>
                          {officeEmps.length > 0 && (
                            <span className="text-muted-foreground font-normal">({officeEmps.length})</span>
                          )}
                        </button>
                      </TableCell>
                      <TableCell className="px-2 py-2"><StatusIcon status={office.overallStatus} /></TableCell>
                      {office.checks.length > 0 ? (
                        <>
                          <TableCell className="text-right px-2 py-2">
                            <span className={office.checks[0].status === 'good' ? 'text-green-600 dark:text-green-400' : office.checks[0].status === 'warning' ? 'text-yellow-600 dark:text-yellow-400' : 'text-red-600 dark:text-red-400'}>
                              {formatValue(office.checks[0].percentage, office.checks[0].count, office.checks[0].total)}
                            </span>
                          </TableCell>
                          <TableCell className="text-right px-2 py-2">
                            <span className={office.checks[1].status === 'good' ? 'text-green-600 dark:text-green-400' : office.checks[1].status === 'warning' ? 'text-yellow-600 dark:text-yellow-400' : 'text-red-600 dark:text-red-400'}>
                              {formatValue(office.checks[1].percentage, office.checks[1].count, office.checks[1].total)}
                            </span>
                          </TableCell>
                          <TableCell className="text-right px-2 py-2">
                            <span className={office.checks[2].status === 'good' ? 'text-green-600 dark:text-green-400' : office.checks[2].status === 'warning' ? 'text-yellow-600 dark:text-yellow-400' : 'text-red-600 dark:text-red-400'}>
                              {formatValue(office.checks[2].percentage, office.checks[2].count, office.checks[2].total)}
                            </span>
                          </TableCell>
                        </>
                      ) : (
                        <>
                          <TableCell className="text-right text-muted-foreground px-2 py-2">—</TableCell>
                          <TableCell className="text-right text-muted-foreground px-2 py-2">—</TableCell>
                          <TableCell className="text-right text-muted-foreground px-2 py-2">—</TableCell>
                        </>
                      )}
                      <TableCell className="text-right pr-4 pl-2 py-2">
                        <Badge
                          variant={office.overallStatus === 'good' ? 'default' : office.overallStatus === 'warning' ? 'secondary' : 'destructive'}
                          className="text-xs"
                        >
                          {formatValue(office.score)}
                        </Badge>
                      </TableCell>
                    </TableRow>
                    {isExpanded && officeEmps.length > 0 && officeEmps.map((emp) => {
                      const empV = hasValidCertification(emp.vog ?? emp.vog_date) ? 100 : 0
                      const empB = hasValidCertification(emp.bhv) ? 100 : 0
                      const empS = hasValidCertification(emp.sociale_hygiene) ? 100 : 0
                      const empScore = (empV + empB + empS) / 3
                      const empStatus = getComplianceStatus(empScore)
                      return (
                        <TableRow key={`${office.officeId}-${emp.id}`} className="bg-muted/30 hover:bg-muted/40">
                          <TableCell className="pl-4 pr-2 py-1.5 font-mono text-xs text-muted-foreground" style={{ paddingLeft: '2rem' }}>
                            {emp.personnel_number ?? '—'}
                          </TableCell>
                          <TableCell className="px-2 py-1.5">
                            <StatusIcon status={empStatus} />
                          </TableCell>
                          <TableCell className="px-2 py-1.5 text-right text-sm">
                            {empV === 100 ? (
                              <span className="text-green-600 dark:text-green-400">Ja</span>
                            ) : (
                              <span className="text-red-600 dark:text-red-400">Nee</span>
                            )}
                          </TableCell>
                          <TableCell className="px-2 py-1.5 text-right text-sm">
                            {empB === 100 ? (
                              <span className="text-green-600 dark:text-green-400">Ja</span>
                            ) : (
                              <span className="text-red-600 dark:text-red-400">Nee</span>
                            )}
                          </TableCell>
                          <TableCell className="px-2 py-1.5 text-right text-sm">
                            {empS === 100 ? (
                              <span className="text-green-600 dark:text-green-400">Ja</span>
                            ) : (
                              <span className="text-red-600 dark:text-red-400">Nee</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right pr-4 pl-2 py-1.5">
                            <Badge
                              variant={empStatus === 'good' ? 'default' : empStatus === 'warning' ? 'secondary' : 'destructive'}
                              className="text-xs"
                            >
                              {formatValue(empScore)}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </Fragment>
                )
              })}
            </TableBody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

// Score indicator for analysis overview (matches Mockup/Staff-Insight-V2 analyse/index ScoreIndicator)
type PillarStatus = 'good' | 'warning' | 'critical'
function getPillarScoreStatus(score: number): PillarStatus {
  if (score >= 80) return 'good'
  if (score >= 60) return 'warning'
  return 'critical'
}
function PillarScoreIndicator({ status }: { status: PillarStatus }) {
  const config: Record<PillarStatus, { Icon: typeof CheckCircle; className: string }> = {
    good: { Icon: CheckCircle, className: 'text-green-600 dark:text-green-400' },
    warning: { Icon: AlertTriangle, className: 'text-yellow-600 dark:text-yellow-400' },
    critical: { Icon: XCircle, className: 'text-red-600 dark:text-red-400' },
  }
  const { Icon, className } = config[status]
  return (
    <div
      className={`flex h-12 w-12 shrink-0 items-center justify-center ${className}`}
      title={status === 'good' ? 'Good' : status === 'warning' ? 'Warning' : 'Critical'}
      aria-label={status}
    >
      <Icon className="h-8 w-8" strokeWidth={2.5} />
    </div>
  )
}

// Placeholder for analysis pillars – layout matches Mockup/Staff-Insight-V2 analyse/* pages (no backend yet)
const PILLAR_PLACEHOLDER_VIEWS: AnalysisSubView[] = ['planning', 'descriptives', 'hr']

type PillarViewId = Exclude<AnalysisSubView, 'overview' | 'compliance' | 'futurePast' | 'staff-mix' | 'tvt'>

interface PillarKpiConfig {
  labelKey: string
  subLabelKey?: string
  icon: LucideIcon
  useProgress?: boolean
}

interface PillarPageConfig {
  titleKey: string
  subtitleKey: string
  kpis: PillarKpiConfig[]
  chartCards: 1 | 2
  chartTitleKeys: [string, string][] // [title, description] per card
  tableColumnKeys: string[]
  toolbar: 'dateOnly' | 'dateAndOffice' | 'badgeOnly' | 'none'
}

const PILLAR_PAGE_CONFIG: Record<PillarViewId, PillarPageConfig> = {
  descriptives: {
    titleKey: 'dashboard.analysis.pillarPages.descriptives.title',
    subtitleKey: 'dashboard.analysis.pillarPages.descriptives.subtitle',
    kpis: [
      { labelKey: 'dashboard.analysis.pillarPages.descriptives.kpi1', subLabelKey: 'dashboard.analysis.pillarPages.descriptives.kpi1Sub', icon: Users },
      { labelKey: 'dashboard.analysis.pillarPages.descriptives.kpi2', subLabelKey: 'dashboard.analysis.pillarPages.descriptives.kpi2Sub', icon: Clock },
      { labelKey: 'dashboard.analysis.pillarPages.descriptives.kpi3', subLabelKey: 'dashboard.analysis.pillarPages.descriptives.kpi3Sub', icon: TrendingUp },
      { labelKey: 'dashboard.analysis.pillarPages.descriptives.kpi4', subLabelKey: 'dashboard.analysis.pillarPages.descriptives.kpi4Sub', icon: Clock },
      { labelKey: 'dashboard.analysis.pillarPages.descriptives.kpi5', subLabelKey: 'dashboard.analysis.pillarPages.descriptives.kpi5Sub', icon: TrendingUp },
    ],
    chartCards: 2,
    chartTitleKeys: [
      ['dashboard.analysis.pillarPages.descriptives.chart1Title', 'dashboard.analysis.pillarPages.descriptives.chart1Desc'],
      ['dashboard.analysis.pillarPages.descriptives.chart2Title', 'dashboard.analysis.pillarPages.descriptives.chart2Desc'],
    ],
    tableColumnKeys: ['dashboard.analysis.pillarPages.descriptives.colDate', 'dashboard.analysis.pillarPages.descriptives.colEmployee', 'dashboard.analysis.pillarPages.descriptives.colVenue', 'dashboard.analysis.pillarPages.descriptives.colStart', 'dashboard.analysis.pillarPages.descriptives.colEnd', 'dashboard.analysis.pillarPages.descriptives.colBefore9', 'dashboard.analysis.pillarPages.descriptives.colAfter18', 'dashboard.analysis.pillarPages.descriptives.colTotal'],
    toolbar: 'dateAndOffice',
  },
  productivity: {
    titleKey: 'dashboard.analysis.pillarPages.productivity.title',
    subtitleKey: 'dashboard.analysis.pillarPages.productivity.subtitle',
    kpis: [
      { labelKey: 'dashboard.analysis.pillarPages.productivity.kpi1', icon: Euro },
      { labelKey: 'dashboard.analysis.pillarPages.productivity.kpi2', icon: TrendingUp },
      { labelKey: 'dashboard.analysis.pillarPages.productivity.kpi3', icon: Clock },
      { labelKey: 'dashboard.analysis.pillarPages.productivity.kpi4', icon: Users },
    ],
    chartCards: 2,
    chartTitleKeys: [
      ['dashboard.analysis.pillarPages.productivity.chart1Title', 'dashboard.analysis.pillarPages.productivity.chart1Desc'],
      ['dashboard.analysis.pillarPages.productivity.chart2Title', 'dashboard.analysis.pillarPages.productivity.chart2Desc'],
    ],
    tableColumnKeys: ['dashboard.analysis.pillarPages.productivity.colVenue', 'dashboard.analysis.pillarPages.productivity.colTurnover', 'dashboard.analysis.pillarPages.productivity.colHours', 'dashboard.analysis.pillarPages.productivity.colPerHour', 'dashboard.analysis.pillarPages.productivity.colVsBenchmark', 'dashboard.analysis.pillarPages.productivity.colEfficiency'],
    toolbar: 'dateOnly',
  },
  planning: {
    titleKey: 'dashboard.analysis.pillarPages.planning.title',
    subtitleKey: 'dashboard.analysis.pillarPages.planning.subtitle',
    kpis: [
      { labelKey: 'dashboard.analysis.pillarPages.planning.kpi1', subLabelKey: 'dashboard.analysis.pillarPages.planning.kpi1Sub', icon: Calendar },
      { labelKey: 'dashboard.analysis.pillarPages.planning.kpi2', subLabelKey: 'dashboard.analysis.pillarPages.planning.kpi2Sub', icon: TrendingUp },
      { labelKey: 'dashboard.analysis.pillarPages.planning.kpi3', subLabelKey: 'dashboard.analysis.pillarPages.planning.kpi3Sub', icon: AlertTriangle },
      { labelKey: 'dashboard.analysis.pillarPages.planning.kpi4', subLabelKey: 'dashboard.analysis.pillarPages.planning.kpi4Sub', icon: CheckCircle },
    ],
    chartCards: 1,
    chartTitleKeys: [['dashboard.analysis.pillarPages.planning.chart1Title', 'dashboard.analysis.pillarPages.planning.chart1Desc']],
    tableColumnKeys: ['dashboard.analysis.pillarPages.planning.colVenue', 'dashboard.analysis.pillarPages.planning.colPlanned', 'dashboard.analysis.pillarPages.planning.colWorked', 'dashboard.analysis.pillarPages.planning.colVariance', 'dashboard.analysis.pillarPages.planning.colEfficiency', 'dashboard.analysis.pillarPages.planning.colStatus'],
    toolbar: 'dateAndOffice',
  },
  stability: {
    titleKey: 'dashboard.analysis.pillarPages.stability.title',
    subtitleKey: 'dashboard.analysis.pillarPages.stability.subtitle',
    kpis: [
      { labelKey: 'dashboard.analysis.pillarPages.stability.kpi1', subLabelKey: 'dashboard.analysis.pillarPages.stability.kpi1Sub', icon: UserMinus },
      { labelKey: 'dashboard.analysis.pillarPages.stability.kpi2', subLabelKey: 'dashboard.analysis.pillarPages.stability.kpi2Sub', icon: TrendingDown },
      { labelKey: 'dashboard.analysis.pillarPages.stability.kpi3', subLabelKey: 'dashboard.analysis.pillarPages.stability.kpi3Sub', icon: UserPlus },
      { labelKey: 'dashboard.analysis.pillarPages.stability.kpi4', subLabelKey: 'dashboard.analysis.pillarPages.stability.kpi4Sub', icon: Users },
    ],
    chartCards: 1,
    chartTitleKeys: [['dashboard.analysis.pillarPages.stability.chart1Title', 'dashboard.analysis.pillarPages.stability.chart1Desc']],
    tableColumnKeys: ['dashboard.analysis.pillarPages.stability.colVenue', 'dashboard.analysis.pillarPages.stability.colActive', 'dashboard.analysis.pillarPages.stability.colLeftInPeriod', 'dashboard.analysis.pillarPages.stability.colSick', 'dashboard.analysis.pillarPages.stability.colChurnPct', 'dashboard.analysis.pillarPages.stability.colSickPct', 'dashboard.analysis.pillarPages.stability.colScore'],
    toolbar: 'badgeOnly',
  },
  administration: {
    titleKey: 'dashboard.analysis.pillarPages.administration.title',
    subtitleKey: 'dashboard.analysis.pillarPages.administration.subtitle',
    kpis: [
      { labelKey: 'dashboard.analysis.pillarPages.administration.kpi1', subLabelKey: 'dashboard.analysis.pillarPages.administration.kpi1Sub', icon: FileText, useProgress: true },
      { labelKey: 'dashboard.analysis.pillarPages.administration.kpi2', subLabelKey: 'dashboard.analysis.pillarPages.administration.kpi2Sub', icon: UserCheck },
      { labelKey: 'dashboard.analysis.pillarPages.administration.kpi3', subLabelKey: 'dashboard.analysis.pillarPages.administration.kpi3Sub', icon: Clock },
      { labelKey: 'dashboard.analysis.pillarPages.administration.kpi4', subLabelKey: 'dashboard.analysis.pillarPages.administration.kpi4Sub', icon: AlertTriangle },
    ],
    chartCards: 2,
    chartTitleKeys: [
      ['dashboard.analysis.pillarPages.administration.chart1Title', 'dashboard.analysis.pillarPages.administration.chart1Desc'],
      ['dashboard.analysis.pillarPages.administration.chart2Title', 'dashboard.analysis.pillarPages.administration.chart2Desc'],
    ],
    tableColumnKeys: ['dashboard.analysis.pillarPages.administration.colEmployee', 'dashboard.analysis.pillarPages.administration.colIssues'],
    toolbar: 'badgeOnly',
  },
  hr: {
    titleKey: 'dashboard.analysis.pillarPages.hr.title',
    subtitleKey: 'dashboard.analysis.pillarPages.hr.subtitle',
    kpis: [
      { labelKey: 'dashboard.analysis.pillarPages.hr.kpi1', subLabelKey: 'dashboard.analysis.pillarPages.hr.kpi1Sub', icon: FileText, useProgress: true },
      { labelKey: 'dashboard.analysis.pillarPages.hr.kpi2', subLabelKey: 'dashboard.analysis.pillarPages.hr.kpi2Sub', icon: AlertTriangle },
      { labelKey: 'dashboard.analysis.pillarPages.hr.kpi3', subLabelKey: 'dashboard.analysis.pillarPages.hr.kpi3Sub', icon: AlertCircle },
      { labelKey: 'dashboard.analysis.pillarPages.hr.kpi4', subLabelKey: 'dashboard.analysis.pillarPages.hr.kpi4Sub', icon: Info },
    ],
    chartCards: 2,
    chartTitleKeys: [
      ['dashboard.analysis.pillarPages.hr.chart1Title', 'dashboard.analysis.pillarPages.hr.chart1Desc'],
      ['dashboard.analysis.pillarPages.hr.chart2Title', 'dashboard.analysis.pillarPages.hr.chart2Desc'],
    ],
    tableColumnKeys: ['dashboard.analysis.pillarPages.hr.colEmployee', 'dashboard.analysis.pillarPages.hr.colVenue', 'dashboard.analysis.pillarPages.hr.colSeverity', 'dashboard.analysis.pillarPages.hr.colType', 'dashboard.analysis.pillarPages.hr.colDescription'],
    toolbar: 'badgeOnly',
  },
}

/** Planning & Deployment: real data from workforce.Planning + workforce.Hours */
function PlanningDeploymentView({
  onBack,
  startDate,
  endDate,
  onDateChange,
  t,
}: {
  onBack: () => void
  startDate: string
  endDate: string
  onDateChange?: (start: string, end: string) => void
  t: (key: string, fallback?: string) => string
}) {
  const [offices, setOffices] = useState<PlanningDeploymentOffice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    apiClient.workforce.getPlanningDeployment(startDate, endDate)
      .then((data) => { if (!cancelled) setOffices(Array.isArray(data) ? data : []) })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [startDate, endDate])

  const stats = useMemo(() => {
    if (!offices.length) return null
    const totalPlanned = offices.reduce((s, o) => s + o.total_planned_hours, 0)
    const totalWorked = offices.reduce((s, o) => s + o.total_worked_hours, 0)
    const totalVariance = totalWorked - totalPlanned
    const variancePct = totalPlanned > 0 ? (totalVariance / totalPlanned) * 100 : 0
    const efficiencies = offices.map((o) => o.planning_efficiency).filter((e): e is number => e != null)
    const avgEfficiency = efficiencies.length ? efficiencies.reduce((a, b) => a + b, 0) / efficiencies.length : 0
    // Variance % per venue: outside ±20% is noteworthy (within ±20% is expected, e.g. weather)
    const under20 = offices.filter((o) => {
      const p = o.total_planned_hours > 0 ? ((o.total_worked_hours - o.total_planned_hours) / o.total_planned_hours) * 100 : 0
      return p < -20
    }).length
    const over20 = offices.filter((o) => {
      const p = o.total_planned_hours > 0 ? ((o.total_worked_hours - o.total_planned_hours) / o.total_planned_hours) * 100 : 0
      return p > 20
    }).length
    return { totalPlanned, totalWorked, totalVariance, variancePct, avgEfficiency, under20, over20 }
  }, [offices])

  const chartData = useMemo(
    () => offices.map((o) => ({
      name: o.office_name.length > 12 ? o.office_name.slice(0, 12) + '...' : o.office_name,
      fullName: o.office_name,
      gepland: o.total_planned_hours,
      gewerkt: o.total_worked_hours,
    })),
    [offices],
  )

  const getVarianceStatus = (variancePct: number) => {
    const abs = Math.abs(variancePct)
    // Within ±20% is expected (e.g. weather); over 20% variance is a lot
    if (abs <= 20) return 'good'
    return 'critical'
  }

  return (
    <div className="space-y-6 overflow-auto h-full" data-testid="planning-deployment-view">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack} className="shrink-0" aria-label={t('dashboard.analysis.back', 'Back')}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h2 className="text-xl font-semibold">{t('dashboard.analysis.pillarPages.planning.title', 'Planning & deployment')}</h2>
            <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.planning.subtitle', '')}</p>
          </div>
        </div>
        {onDateChange && <DateRangeFilter startDate={startDate} endDate={endDate} onDateChange={onDateChange} />}
      </div>

      {error && (
        <p className="text-sm text-destructive">{error}</p>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.planning.kpi1', '')}</p>
                    <p className="text-2xl font-semibold">{stats?.avgEfficiency.toFixed(0) ?? '—'}%</p>
                    <p className="text-xs text-muted-foreground">{t('dashboard.analysis.pillarPages.planning.kpi1Sub', '')}</p>
                  </div>
                  <div className={`h-10 w-10 rounded-full flex items-center justify-center ${(stats?.avgEfficiency ?? 0) >= 70 ? 'bg-green-500/20' : (stats?.avgEfficiency ?? 0) >= 50 ? 'bg-yellow-500/20' : 'bg-red-500/20'}`}>
                    <Calendar className={`h-5 w-5 ${(stats?.avgEfficiency ?? 0) >= 70 ? 'text-green-600' : (stats?.avgEfficiency ?? 0) >= 50 ? 'text-yellow-600' : 'text-red-600'}`} />
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.planning.kpi2', '')}</p>
                    <p className="text-2xl font-semibold">{(stats?.totalVariance ?? 0) >= 0 ? '+' : ''}{(stats?.totalVariance ?? 0).toFixed(0)} h</p>
                    <p className="text-xs text-muted-foreground">{(stats?.variancePct ?? 0) >= 0 ? '+' : ''}{(stats?.variancePct ?? 0).toFixed(1)}%</p>
                  </div>
                  <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center">
                    {(stats?.totalVariance ?? 0) >= 0 ? <TrendingUp className="h-5 w-5 text-green-600" /> : <TrendingDown className="h-5 w-5 text-red-600" />}
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.planning.kpi3', 'Under -20%')}</p>
                    <p className="text-2xl font-semibold">{stats?.under20 ?? '—'}</p>
                    <p className="text-xs text-muted-foreground">{t('dashboard.analysis.pillarPages.planning.kpi3Sub', 'venues')}</p>
                  </div>
                  <AlertTriangle className="h-5 w-5 text-amber-600" />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.planning.kpi4', 'Over +20%')}</p>
                    <p className="text-2xl font-semibold">{stats?.over20 ?? '—'}</p>
                    <p className="text-xs text-muted-foreground">{t('dashboard.analysis.pillarPages.planning.kpi4Sub', 'venues')}</p>
                  </div>
                  <AlertTriangle className="h-5 w-5 text-amber-600" />
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t('dashboard.analysis.pillarPages.planning.chart1Title', '')}</CardTitle>
              <CardDescription>{t('dashboard.analysis.pillarPages.planning.chart1Desc', '')}</CardDescription>
            </CardHeader>
            <CardContent>
              {chartData.length === 0 ? (
                <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">No data</div>
              ) : (
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 60 }}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-45} textAnchor="end" height={60} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip
                        formatter={(value: number | undefined) => [value != null ? `${value.toFixed(0)} h` : '—', '']}
                        labelFormatter={(_, p) => p?.[0]?.payload?.fullName ?? ''}
                        contentStyle={{ backgroundColor: 'hsl(var(--popover))', borderColor: 'hsl(var(--border))', borderRadius: '8px', color: 'hsl(var(--popover-foreground))' }}
                        labelStyle={{ color: 'hsl(var(--popover-foreground))' }}
                        itemStyle={{ color: 'hsl(var(--popover-foreground))' }}
                        cursor={{ fill: 'hsl(var(--muted))', opacity: 0.22 }}
                      />
                      <Bar dataKey="gepland" fill="hsl(var(--chart-1))" name={t('dashboard.analysis.pillarPages.planning.colPlanned', 'Planned')} radius={[4, 4, 0, 0]} />
                      <Bar dataKey="gewerkt" fill="hsl(var(--chart-2))" name={t('dashboard.analysis.pillarPages.planning.colWorked', 'Worked')} radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t('dashboard.analysis.pillarPages.planning.colEfficiency', 'Efficiency')} per venue</CardTitle>
              <CardDescription>{t('dashboard.analysis.pillarPages.planning.chart1Desc', '')}</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('dashboard.analysis.pillarPages.planning.colVenue', 'Venue')}</TableHead>
                    <TableHead className="text-right">{t('dashboard.analysis.pillarPages.planning.colPlanned', 'Planned')}</TableHead>
                    <TableHead className="text-right">{t('dashboard.analysis.pillarPages.planning.colWorked', 'Worked')}</TableHead>
                    <TableHead className="text-right">{t('dashboard.analysis.pillarPages.planning.colVariance', 'Variance')}</TableHead>
                    <TableHead className="text-right">{t('dashboard.analysis.pillarPages.planning.colEfficiency', 'Efficiency')}</TableHead>
                    <TableHead>{t('dashboard.analysis.pillarPages.planning.colStatus', 'Status')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {offices.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">No data</TableCell>
                    </TableRow>
                  ) : (
                    offices
                      .sort((a, b) => (a.planning_efficiency ?? 0) - (b.planning_efficiency ?? 0))
                      .map((o) => {
                        const variance = o.variance_hours
                        const variancePct = o.total_planned_hours > 0 ? (variance / o.total_planned_hours) * 100 : 0
                        const status = getVarianceStatus(variancePct)
                        return (
                          <TableRow key={o.office_id}>
                            <TableCell className="font-medium">{o.office_name}</TableCell>
                            <TableCell className="text-right">{o.total_planned_hours.toFixed(0)}</TableCell>
                            <TableCell className="text-right">{o.total_worked_hours.toFixed(0)}</TableCell>
                            <TableCell className="text-right">
                              <span className={variance >= 0 ? 'text-green-600' : 'text-red-600'}>
                                {variance >= 0 ? '+' : ''}{variance.toFixed(0)}
                              </span>
                            </TableCell>
                            <TableCell className="text-right">{o.planning_efficiency != null ? `${o.planning_efficiency.toFixed(0)}%` : '—'}</TableCell>
                            <TableCell>
                              <Badge variant={status === 'good' ? 'default' : 'destructive'} className="text-xs">
                                {status === 'good' ? 'OK' : 'Kritiek'}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        )
                      })
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}

/** Productivity: revenue per hour, prognosis benchmark, planning. */
type ProductivityOfficeRow = {
  office_id: string
  office_name: string
  total_worked_hours: number
  total_planned_hours: number
  planning_efficiency: number | null
  /** Hours worked / planned * 100 when planned > 0 */
  hours_planned_pct: number | null
  turnover_per_hour: number | null
  total_turnover: number | null
  prognosis_turnover: number | null
  /** Actual revenue / prognosis revenue (ratio); null when no prognosis */
  efficiency_revenue_prognosis: number | null
  active_employees: number
}

function ProductivityView({
  onBack,
  startDate,
  endDate,
  onDateChange,
  t,
}: {
  onBack: () => void
  startDate: string
  endDate: string
  onDateChange?: (start: string, end: string) => void
  t: (key: string, fallback?: string) => string
}) {
  const [planning, setPlanning] = useState<PlanningDeploymentOffice[]>([])
  const [officesDescriptives, setOfficesDescriptives] = useState<OfficeAnalyticsDescriptives[]>([])
  const [summaries, setSummaries] = useState<Array<{ office_id: string; total_turnover: number }>>([])
  const [prognosisSummaries, setPrognosisSummaries] = useState<Array<{ office_id: string; total_prognosis_turnover: number }>>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    Promise.all([
      apiClient.workforce.getPlanningDeployment(startDate, endDate),
      apiClient.workforce.getAnalyticsOffices(startDate, endDate),
      apiClient.workforce.getAnalyticsSummaries(startDate, endDate).catch(() => ({ summaries: [] as Array<{ office_id: string; total_turnover: number }> })),
      apiClient.workforce.getAnalyticsPrognosisSummaries(startDate, endDate).catch(() => ({ summaries: [] as Array<{ office_id: string; total_prognosis_turnover: number }> })),
    ])
      .then(([planningRes, officesRes, summariesRes, prognosisRes]) => {
        if (cancelled) return
        setPlanning(Array.isArray(planningRes) ? planningRes : [])
        setOfficesDescriptives(officesRes?.offices ?? [])
        setSummaries(summariesRes?.summaries ?? [])
        setPrognosisSummaries(prognosisRes?.summaries ?? [])
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [startDate, endDate])

  const rows = useMemo((): ProductivityOfficeRow[] => {
    const byOffice = new Map<string, ProductivityOfficeRow>()
    for (const p of planning) {
      byOffice.set(p.office_id, {
        office_id: p.office_id,
        office_name: p.office_name,
        total_worked_hours: p.total_worked_hours,
        total_planned_hours: p.total_planned_hours,
        planning_efficiency: p.planning_efficiency,
        hours_planned_pct: p.total_planned_hours > 0 ? (p.total_worked_hours / p.total_planned_hours) * 100 : null,
        turnover_per_hour: null,
        total_turnover: null,
        prognosis_turnover: null,
        efficiency_revenue_prognosis: null,
        active_employees: 0,
      })
    }
    for (const o of officesDescriptives) {
      const existing = byOffice.get(o.office_id)
      if (existing) {
        existing.active_employees = o.active_employees
      } else {
        byOffice.set(o.office_id, {
          office_id: o.office_id,
          office_name: o.office_name,
          total_worked_hours: o.total_worked_hours,
          total_planned_hours: 0,
          planning_efficiency: null,
          hours_planned_pct: null,
          turnover_per_hour: null,
          total_turnover: null,
          prognosis_turnover: null,
          efficiency_revenue_prognosis: null,
          active_employees: o.active_employees,
        })
      }
    }
    for (const s of summaries) {
      const row = byOffice.get(s.office_id)
      if (row) {
        row.total_turnover = s.total_turnover
        row.turnover_per_hour = row.total_worked_hours > 0 ? s.total_turnover / row.total_worked_hours : null
      }
    }
    for (const pr of prognosisSummaries) {
      const row = byOffice.get(pr.office_id)
      if (row && pr.total_prognosis_turnover > 0) {
        row.prognosis_turnover = pr.total_prognosis_turnover
        row.efficiency_revenue_prognosis = row.total_turnover != null ? row.total_turnover / pr.total_prognosis_turnover : null
      }
    }
    return Array.from(byOffice.values())
  }, [planning, officesDescriptives, summaries, prognosisSummaries])

  const stats = useMemo(() => {
    if (rows.length === 0) return null
    const totalHours = rows.reduce((s, r) => s + r.total_worked_hours, 0)
    const totalTurnover = rows.reduce((s, r) => s + (r.total_turnover ?? 0), 0)
    const totalPrognosisTurnover = rows.reduce((s, r) => s + (r.prognosis_turnover ?? 0), 0)
    const withTurnover = rows.filter((r) => r.turnover_per_hour != null)
    const avgTurnoverPerHour = totalHours > 0 && totalTurnover > 0 ? totalTurnover / totalHours : (withTurnover.length ? withTurnover.reduce((a, r) => a + (r.turnover_per_hour ?? 0), 0) / withTurnover.length : null)
    const effs = rows.map((r) => r.planning_efficiency).filter((e): e is number => e != null)
    const avgEfficiency = effs.length ? effs.reduce((a, b) => a + b, 0) / effs.length : 0
    // Benchmark = total actual revenue / total prognosis revenue (overall target hit), not average of per-venue ratios
    const benchmark =
      totalPrognosisTurnover > 0 && totalTurnover > 0 ? (totalTurnover / totalPrognosisTurnover) * 100 : 0
    return {
      totalTurnover: totalTurnover > 0 ? totalTurnover : null,
      totalHours,
      avgTurnoverPerHour,
      avgEfficiency,
      benchmark,
      topPerformer: rows[0],
      bottomPerformer: rows[rows.length - 1],
    }
  }, [rows])

  type SortByOption = 'total_revenue' | 'avg_productivity' | 'total_hours' | 'hours_planned_pct' | 'revenue_prognosis'
  const [sortBy, setSortBy] = useState<SortByOption>('total_revenue')
  const [rankingSortBy, setRankingSortBy] = useState<SortByOption>('revenue_prognosis')

  const sortedRows = useMemo(() => {
    return [...rows].sort((a, b) => {
      switch (sortBy) {
        case 'total_revenue':
          return (b.total_turnover ?? 0) - (a.total_turnover ?? 0)
        case 'avg_productivity':
          return (b.turnover_per_hour ?? 0) - (a.turnover_per_hour ?? 0)
        case 'total_hours':
          return b.total_worked_hours - a.total_worked_hours
        case 'hours_planned_pct':
          return (b.hours_planned_pct ?? 0) - (a.hours_planned_pct ?? 0)
        case 'revenue_prognosis':
          return (b.efficiency_revenue_prognosis ?? 0) - (a.efficiency_revenue_prognosis ?? 0)
        default:
          return 0
      }
    })
  }, [rows, sortBy])

  const rankingSortedRows = useMemo(() => {
    return [...rows].sort((a, b) => {
      switch (rankingSortBy) {
        case 'total_revenue':
          return (b.total_turnover ?? 0) - (a.total_turnover ?? 0)
        case 'avg_productivity':
          return (b.turnover_per_hour ?? 0) - (a.turnover_per_hour ?? 0)
        case 'total_hours':
          return b.total_worked_hours - a.total_worked_hours
        case 'hours_planned_pct':
          return (b.hours_planned_pct ?? 0) - (a.hours_planned_pct ?? 0)
        case 'revenue_prognosis':
          return (b.efficiency_revenue_prognosis ?? 0) - (a.efficiency_revenue_prognosis ?? 0)
        default:
          return 0
      }
    })
  }, [rows, rankingSortBy])

  const getRankingMetricLabel = (option: SortByOption) => {
    switch (option) {
      case 'total_revenue': return t('dashboard.analysis.pillarPages.productivity.sortTotalRevenue', 'Total revenue')
      case 'avg_productivity': return t('dashboard.analysis.pillarPages.productivity.sortProductivity', 'Avg productivity')
      case 'total_hours': return t('dashboard.analysis.pillarPages.productivity.sortHours', 'Total hours')
      case 'hours_planned_pct': return t('dashboard.analysis.pillarPages.productivity.sortHoursPlannedPct', 'Hours/planned %')
      case 'revenue_prognosis': return t('dashboard.analysis.pillarPages.productivity.sortRevenuePrognosis', 'Actual/Prognosis')
      default: return t('dashboard.analysis.pillarPages.productivity.colEfficiency', 'Efficiency')
    }
  }

  const scatterData = useMemo(
    () =>
      rows.map((r) => ({
        name: r.office_name,
        hours: r.total_worked_hours,
        turnover: r.total_turnover ?? 0,
        productivity: r.turnover_per_hour ?? r.planning_efficiency ?? 0,
      })),
    [rows],
  )

  // Iso-efficiency lines: average revenue per hour + target 120 €/hr (Revenue = rate × Hours through origin).
  const TARGET_REV_PER_HOUR = 120
  const scatterDomain = useMemo(() => {
    const maxHours = scatterData.length > 0 ? Math.max(...scatterData.map((d) => d.hours), 1) : 100
    const maxDataRevenue = scatterData.length > 0 ? Math.max(...scatterData.map((d) => d.turnover), 0) : 0
    const totalScatterHours = scatterData.reduce((s, d) => s + d.hours, 0)
    const totalScatterTurnover = scatterData.reduce((s, d) => s + d.turnover, 0)
    // Keep scatter "avg" aligned with KPI card: weighted overall ratio (total revenue / total hours)
    const avgRevPerHour = totalScatterHours > 0 ? totalScatterTurnover / totalScatterHours : TARGET_REV_PER_HOUR
    const avgRounded = Math.round(avgRevPerHour * 10) / 10
    // Y domain must include the 120 line endpoint so it's visible (maxHours * 120 can exceed data max)
    const maxY = Math.max(maxDataRevenue, maxHours * TARGET_REV_PER_HOUR, maxHours * avgRounded)
    const isoLines: Array<{ rate: number; label: string; isTarget: boolean; stroke: string }> = [
      {
        rate: avgRounded,
        label: `€${avgRounded.toLocaleString('nl-NL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}/hr (avg)`,
        isTarget: false,
        stroke: 'hsl(38, 92%, 50%)',
      },
      { rate: TARGET_REV_PER_HOUR, label: `€${TARGET_REV_PER_HOUR}/hr (target)`, isTarget: true, stroke: 'hsl(var(--chart-2))' },
    ]
    if (Math.abs(avgRounded - TARGET_REV_PER_HOUR) < 1e-9) {
      return { maxHours, maxY, isoLines: [{ rate: TARGET_REV_PER_HOUR, label: `€${TARGET_REV_PER_HOUR}/hr (avg = target)`, isTarget: true, stroke: 'hsl(var(--chart-2))' }] }
    }
    return { maxHours, maxY, isoLines }
  }, [scatterData])

  const formatCurrency = (n: number) =>
    n.toLocaleString('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })

  return (
    <div className="space-y-6 overflow-auto h-full" data-testid="page-productivity">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack} className="shrink-0" aria-label={t('dashboard.analysis.back', 'Back')}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h2 className="text-xl font-semibold">{t('dashboard.analysis.pillarPages.productivity.title', 'Productivity')}</h2>
            <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.productivity.subtitle', 'Revenue per hour and occupancy')}</p>
          </div>
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card data-testid="card-total-turnover">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.productivity.kpi1', 'Total revenue')}</p>
                    <p className="text-2xl font-semibold">{stats?.totalTurnover != null ? formatCurrency(stats.totalTurnover) : '—'}</p>
                  </div>
                  <div className="h-10 w-10 rounded-full bg-green-500/20 flex items-center justify-center">
                    <Euro className="h-5 w-5 text-green-600" />
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card data-testid="card-avg-productivity">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.productivity.kpi2', 'Avg productivity')}</p>
                    <p className="text-2xl font-semibold">
                      {stats?.avgTurnoverPerHour != null
                        ? `${stats.avgTurnoverPerHour.toLocaleString('nl-NL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} / uur`
                        : stats != null
                          ? `${stats.avgEfficiency.toFixed(0)}%`
                          : '—'}
                    </p>
                    <p className="text-xs text-muted-foreground">{stats?.avgTurnoverPerHour == null && stats != null ? t('dashboard.analysis.pillarPages.productivity.efficiencyProxy', 'Efficiency as proxy') : ''}</p>
                  </div>
                  <div className="h-10 w-10 rounded-full bg-blue-500/20 flex items-center justify-center">
                    <TrendingUp className="h-5 w-5 text-blue-600" />
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card data-testid="card-total-hours">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.productivity.kpi3', 'Total hours')}</p>
                    <p className="text-2xl font-semibold">{stats?.totalHours.toLocaleString('nl-NL', { maximumFractionDigits: 0 }) ?? '—'}</p>
                  </div>
                  <div className="h-10 w-10 rounded-full bg-purple-500/20 flex items-center justify-center">
                    <Clock className="h-5 w-5 text-purple-600" />
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card data-testid="card-benchmark">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.productivity.benchmark', 'Actual/Prognosis (overall)')}</p>
                    <p className="text-3xl font-bold tabular-nums tracking-tight text-foreground">{stats != null ? `${stats.benchmark.toFixed(0)}%` : '—'}</p>
                    <p className="text-xs text-muted-foreground">{t('dashboard.analysis.pillarPages.productivity.benchmarkActualPrognosis', 'Total actual revenue ÷ Total prognosis revenue')}</p>
                  </div>
                  <div className="h-10 w-10 rounded-full bg-yellow-500/20 flex items-center justify-center">
                    <Users className="h-5 w-5 text-yellow-600" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card data-testid="card-scatter-chart">
              <CardHeader>
                <CardTitle className="text-base">{t('dashboard.analysis.pillarPages.productivity.chart1Title', 'Hours vs revenue per venue')}</CardTitle>
                <CardDescription>
                  {t('dashboard.analysis.pillarPages.productivity.chart1Desc', 'Relationship between worked hours and revenue')}
                  {' · '}
                  {t('dashboard.analysis.pillarPages.productivity.efficiencyFormula', 'Efficiency = Revenue ÷ Hours')}
                  {' — '}
                  {t('dashboard.analysis.pillarPages.productivity.isoEfficiencyHint', 'Points above a line = higher revenue/hour; below = lower. Steeper = better.')}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-auto max-h-[min(28rem,60vh)] scrollbar-dark rounded-md border border-border">
                  <div className="h-80 min-w-[320px]">
                    {scatterData.length === 0 ? (
                      <div className="flex items-center justify-center h-full text-muted-foreground text-sm">No data</div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <ScatterChart margin={{ top: 20, right: 20, bottom: 20, left: 20 }}>
                          <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                          <XAxis type="number" dataKey="hours" name={t('dashboard.analysis.pillarPages.productivity.colHours', 'Hours')} unit=" uur" tick={{ fontSize: 12 }} tickLine={false} axisLine={false} domain={[0, 'auto']} />
                          <YAxis type="number" dataKey="turnover" name={t('dashboard.analysis.pillarPages.productivity.colTurnover', 'Revenue')} tick={{ fontSize: 12 }} tickLine={false} axisLine={false} domain={[0, scatterDomain.maxY]} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                          {scatterDomain.isoLines.map((line) => (
                            <ReferenceLine
                              key={line.rate}
                              segment={[
                                { x: 0, y: 0 },
                                { x: scatterDomain.maxHours, y: scatterDomain.maxHours * line.rate },
                              ]}
                              stroke={line.stroke}
                              strokeDasharray="4 4"
                              strokeWidth={1.5}
                            />
                          ))}
                          <Tooltip
                            content={({ active, payload }) => {
                              if (!active || !payload?.length) return null
                              const d = payload[0].payload
                              const efficiency = d.hours > 0 ? d.turnover / d.hours : 0
                              return (
                                <div className="rounded-md border bg-card p-3 shadow-md">
                                  <p className="font-medium mb-1">{d.name}</p>
                                  <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.productivity.colHours', 'Hours')}: {d.hours.toFixed(1)}</p>
                                  <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.productivity.colTurnover', 'Revenue')}: {formatCurrency(d.turnover)}</p>
                                  <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.productivity.colPerHour', 'Per hour')}: {formatCurrency(efficiency)}</p>
                                  <p className="text-xs text-muted-foreground/80 mt-1">{t('dashboard.analysis.pillarPages.productivity.efficiencyFormula', 'Efficiency = Revenue ÷ Hours')}</p>
                                </div>
                              )
                            }}
                          />
                          <Scatter data={scatterData} fill="hsl(var(--primary))" />
                        </ScatterChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                  {scatterData.length > 0 && scatterDomain.isoLines.length > 0 && (
                    <div className="flex flex-wrap items-center justify-center gap-6 mt-3 pt-3 border-t border-border">
                      {scatterDomain.isoLines.map((line) => (
                        <div key={line.rate} className="flex items-center gap-2">
                          <svg width={32} height={12} className="shrink-0">
                            <line x1={0} y1={6} x2={32} y2={6} stroke={line.stroke} strokeWidth={1.5} strokeDasharray="4 4" />
                          </svg>
                          <span className="text-sm text-muted-foreground">{line.label}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card data-testid="card-productivity-ranking">
              <CardHeader className="flex flex-row items-center justify-between gap-4 flex-wrap">
                <div>
                  <CardTitle className="text-base">{t('dashboard.analysis.pillarPages.productivity.rankingTitle', 'Productivity ranking')}</CardTitle>
                  <CardDescription>
                    {                    rankingSortBy === 'revenue_prognosis' && stats != null
                      ? t('dashboard.analysis.pillarPages.productivity.rankingDescByActualPrognosis', `By Actual/Prognosis (overall: ${stats.benchmark.toFixed(0)}%)`)
                      : t('dashboard.analysis.pillarPages.productivity.rankingDesc', 'By selected metric')}
                  </CardDescription>
                </div>
                <Select value={rankingSortBy} onValueChange={(v) => setRankingSortBy(v as SortByOption)}>
                  <SelectTrigger className="w-48" data-testid="select-ranking-metric">
                    <SelectValue placeholder={t('dashboard.analysis.pillarPages.productivity.rankingShowBy', 'Show by')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="total_revenue">{t('dashboard.analysis.pillarPages.productivity.sortTotalRevenue', 'Total revenue')}</SelectItem>
                    <SelectItem value="avg_productivity">{t('dashboard.analysis.pillarPages.productivity.sortProductivity', 'Avg productivity')}</SelectItem>
                    <SelectItem value="total_hours">{t('dashboard.analysis.pillarPages.productivity.sortHours', 'Total hours')}</SelectItem>
                    <SelectItem value="hours_planned_pct">{t('dashboard.analysis.pillarPages.productivity.sortHoursPlannedPct', 'Hours/planned %')}</SelectItem>
                    <SelectItem value="revenue_prognosis">{t('dashboard.analysis.pillarPages.productivity.sortRevenuePrognosis', 'Actual/Prognosis')}</SelectItem>
                  </SelectContent>
                </Select>
              </CardHeader>
              <CardContent>
                <div className="overflow-auto max-h-[min(28rem,60vh)] scrollbar-dark rounded-md border border-border">
                  <div className="min-h-80 min-w-[360px]" style={{ width: '100%' }}>
                    {rankingSortedRows.length === 0 ? (
                      <div className="flex items-center justify-center h-80 text-muted-foreground text-sm">No data</div>
                    ) : (
                      <ResponsiveContainer width="100%" height={Math.min(600, Math.max(320, rankingSortedRows.length * 36))}>
                        <BarChart data={rankingSortedRows.map((r) => ({ ...r, _chartValue: rankingSortBy === 'revenue_prognosis' ? (r.efficiency_revenue_prognosis ?? 0) * 100 : rankingSortBy === 'hours_planned_pct' ? (r.hours_planned_pct ?? 0) : rankingSortBy === 'total_revenue' ? (r.total_turnover ?? 0) : rankingSortBy === 'avg_productivity' ? (r.turnover_per_hour ?? 0) : r.total_worked_hours }))} layout="vertical" margin={{ top: 8, right: 24, left: 12, bottom: 8 }}>
                          <CartesianGrid strokeDasharray="3 3" className="stroke-muted" horizontal={false} />
                          <XAxis type="number" domain={[0, 'auto']} tick={{ fontSize: 12 }} tickLine={false} axisLine={false} tickFormatter={(v) => rankingSortBy === 'total_revenue' || rankingSortBy === 'avg_productivity' ? formatCurrency(v) : `${v.toFixed(0)}${rankingSortBy === 'total_hours' ? '' : '%'}`} />
                          <YAxis
                            type="category"
                            dataKey="office_name"
                            tick={{ fontSize: 13, fill: 'hsl(var(--foreground))', fontWeight: 500 }}
                            tickLine={false}
                            axisLine={false}
                            width={160}
                            interval={0}
                            tickMargin={6}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: 'transparent',
                              border: 'none',
                              padding: 0,
                              minWidth: 0,
                              boxShadow: 'none',
                              backdropFilter: 'none',
                            }}
                            content={({ active, payload, label }) => {
                              if (!active || !payload?.length || label == null) return null
                              const value = payload[0]?.value as number | undefined
                              const metricLabel = getRankingMetricLabel(rankingSortBy)
                              const display =
                                rankingSortBy === 'total_revenue' || rankingSortBy === 'avg_productivity'
                                  ? formatCurrency(value ?? 0)
                                  : `${value != null ? value.toFixed(0) : '—'}${rankingSortBy === 'total_hours' ? '' : '%'}`
                              return (
                                <div className="rounded-lg border border-border bg-zinc-50 dark:bg-zinc-900 p-3 shadow-lg min-w-[180px] text-zinc-900 dark:text-zinc-100">
                                  <p className="font-semibold mb-1.5">{label}</p>
                                  <p className="text-sm text-zinc-600 dark:text-zinc-400">{metricLabel}</p>
                                  <p className="text-xl font-bold tabular-nums mt-0.5">{display}</p>
                                </div>
                              )
                            }}
                          />
                          <Bar dataKey="_chartValue" radius={[0, 4, 4, 0]} name={getRankingMetricLabel(rankingSortBy)}>
                            {rankingSortedRows.map((entry, index) => {
                              const val = rankingSortBy === 'revenue_prognosis' ? (entry.efficiency_revenue_prognosis ?? 0) * 100 : rankingSortBy === 'hours_planned_pct' ? (entry.hours_planned_pct ?? 0) : 0
                              // Three-band coloring for Actual/Prognosis and Hours/planned %: green >= 90%, yellow 70–90%, red < 70%
                              const barColor =
                                rankingSortBy === 'revenue_prognosis' || rankingSortBy === 'hours_planned_pct'
                                  ? val >= 90
                                    ? 'hsl(var(--chart-2))'   // green
                                    : val >= 70
                                      ? 'hsl(38, 92%, 50%)'   // amber/yellow
                                      : 'hsl(var(--chart-5))' // red
                                  : 'hsl(var(--chart-2))'
                              return <Cell key={`cell-${index}`} fill={barColor} />
                            })}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card data-testid="card-productivity-table">
            <CardHeader className="flex flex-row items-center justify-between gap-4 flex-wrap">
              <div>
                <CardTitle className="text-base">{t('dashboard.analysis.pillarPages.productivity.tableTitle', 'Venues overview')}</CardTitle>
                <CardDescription>{t('dashboard.analysis.pillarPages.productivity.tableDesc', 'All venues with productivity metrics')}</CardDescription>
              </div>
              <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
                <SelectTrigger className="w-48" data-testid="select-sort-productivity">
                  <SelectValue placeholder={t('dashboard.analysis.pillarPages.productivity.sortBy', 'Sort by')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="total_revenue">{t('dashboard.analysis.pillarPages.productivity.sortTotalRevenue', 'Total revenue')}</SelectItem>
                  <SelectItem value="avg_productivity">{t('dashboard.analysis.pillarPages.productivity.sortProductivity', 'Avg productivity')}</SelectItem>
                  <SelectItem value="total_hours">{t('dashboard.analysis.pillarPages.productivity.sortHours', 'Total hours')}</SelectItem>
                  <SelectItem value="hours_planned_pct">{t('dashboard.analysis.pillarPages.productivity.sortHoursPlannedPct', 'Hours/planned %')}</SelectItem>
                  <SelectItem value="revenue_prognosis">{t('dashboard.analysis.pillarPages.productivity.sortRevenuePrognosis', 'Actual/Prognosis')}</SelectItem>
                </SelectContent>
              </Select>
            </CardHeader>
            <CardContent>
              <div className="overflow-auto max-h-[min(28rem,65vh)] scrollbar-dark rounded-md border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('dashboard.analysis.pillarPages.productivity.colVenue', 'Venue')}</TableHead>
                    <TableHead className="text-right">{t('dashboard.analysis.pillarPages.productivity.colTurnover', 'Revenue')}</TableHead>
                    <TableHead className="text-right">{t('dashboard.analysis.pillarPages.productivity.colPrognosis', 'Prognosis')}</TableHead>
                    <TableHead className="text-right">{t('dashboard.analysis.pillarPages.productivity.colHours', 'Hours')}</TableHead>
                    <TableHead className="text-right">{t('dashboard.analysis.pillarPages.productivity.colPerHour', 'Per hour')}</TableHead>
                    <TableHead className="text-right">{t('dashboard.analysis.pillarPages.productivity.colHoursPlannedPct', 'Hours/planned %')}</TableHead>
                    <TableHead className="text-right">{t('dashboard.analysis.pillarPages.productivity.colActualPrognosis', 'Actual/Prognosis')}</TableHead>
                    <TableHead className="text-right" title={t('dashboard.analysis.pillarPages.productivity.colActualPrognosisVsOverallTitle', 'Difference vs overall Actual/Prognosis')}>
                      {t('dashboard.analysis.pillarPages.productivity.colActualPrognosisVsOverall', 'vs overall')}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedRows.map((row, idx) => {
                    const benchRatio = stats?.benchmark != null ? stats.benchmark / 100 : 0
                    const vsBenchmark = benchRatio > 0 && row.efficiency_revenue_prognosis != null
                      ? ((row.efficiency_revenue_prognosis - benchRatio) / benchRatio) * 100
                      : 0
                    return (
                      <TableRow key={row.office_id} data-testid={`row-productivity-${idx}`}>
                        <TableCell className="font-medium">{row.office_name}</TableCell>
                        <TableCell className="text-right">{row.total_turnover != null ? formatCurrency(row.total_turnover) : '—'}</TableCell>
                        <TableCell className="text-right">{row.prognosis_turnover != null ? formatCurrency(row.prognosis_turnover) : '—'}</TableCell>
                        <TableCell className="text-right">{row.total_worked_hours.toFixed(0)}</TableCell>
                        <TableCell className="text-right font-medium">{row.turnover_per_hour != null ? row.turnover_per_hour.toFixed(0) : '—'}</TableCell>
                        <TableCell className="text-right">{row.hours_planned_pct != null ? `${row.hours_planned_pct.toFixed(0)}%` : '—'}</TableCell>
                        <TableCell className="text-right">
                          <Badge variant={row.efficiency_revenue_prognosis != null && row.efficiency_revenue_prognosis >= 1 ? 'default' : row.efficiency_revenue_prognosis != null && row.efficiency_revenue_prognosis >= 0.8 ? 'secondary' : 'destructive'} className="text-xs">
                            {row.efficiency_revenue_prognosis != null ? `${(row.efficiency_revenue_prognosis * 100).toFixed(0)}%` : '—'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            {row.efficiency_revenue_prognosis == null ? '—' : (
                              <>
                                {vsBenchmark >= 0 ? <ArrowUpRight className="h-3 w-3 text-green-600" /> : <ArrowDownRight className="h-3 w-3 text-red-600" />}
                                <span className={vsBenchmark >= 0 ? 'text-green-600' : 'text-red-600'}>
                                  {vsBenchmark >= 0 ? '+' : ''}{vsBenchmark.toFixed(0)}%
                                </span>
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}

/** Descriptives: sanity checks on hours (out-of-hours, before 09:00, after 18:00). Data from workforce.Hours via L4a/L4b. */
function DescriptivesView({
  onBack,
  startDate,
  endDate,
  onDateChange,
  t,
}: {
  onBack: () => void
  startDate: string
  endDate: string
  onDateChange?: (start: string, end: string) => void
  t: (key: string, fallback?: string) => string
}) {
  const [selectedOffice, setSelectedOffice] = useState<string>('all')
  const [offices, setOffices] = useState<OfficeAnalyticsDescriptives[]>([])
  const [outOfHours, setOutOfHours] = useState<OutOfHoursRecord[]>([])
  const [employeeHours, setEmployeeHours] = useState<EmployeeHoursAnalytics[]>([])
  const [shiftsSummary, setShiftsSummary] = useState<ShiftsSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // Table filters for recent out-of-hours records
  const [tableDateFrom, setTableDateFrom] = useState<string>('')
  const [tableDateTo, setTableDateTo] = useState<string>('')
  const [tableEmployeeNr, setTableEmployeeNr] = useState<string>('')
  const [tableFunction, setTableFunction] = useState<string>('all')
  const [tableVenue, setTableVenue] = useState<string>('all')
  const [tableDepartment, setTableDepartment] = useState<string>('all')
  const [tableStart, setTableStart] = useState<string>('')
  const [tableEnd, setTableEnd] = useState<string>('')
  const [tableBeforeMin, setTableBeforeMin] = useState<string>('')
  const [tableAfterMin, setTableAfterMin] = useState<string>('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    const officeId = selectedOffice === 'all' ? undefined : selectedOffice
    Promise.all([
      apiClient.workforce.getAnalyticsOffices(startDate, endDate, officeId),
      apiClient.workforce.getAnalyticsOutOfHours(startDate, endDate, officeId),
      apiClient.workforce.getAnalyticsEmployeeHours(startDate, endDate, officeId),
      apiClient.workforce.getAnalyticsShiftsSummary(startDate, endDate, officeId),
    ])
      .then(([officesRes, outRes, employeeHoursRes, summaryRes]) => {
        if (cancelled) return
        setOffices(officesRes?.offices ?? [])
        setOutOfHours(outRes?.records ?? [])
        setEmployeeHours(employeeHoursRes?.employees ?? [])
        setShiftsSummary(summaryRes ?? null)
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [startDate, endDate, selectedOffice])

  const filteredOutOfHours = useMemo(
    () => (selectedOffice === 'all' ? outOfHours : outOfHours.filter((r) => r.office_id === selectedOffice)),
    [outOfHours, selectedOffice],
  )

  // Distinct values for table filter dropdowns (from current data)
  const tableDistinct = useMemo(() => {
    const functions = new Set<string>()
    const venues = new Set<string>()
    const departments = new Set<string>()
    filteredOutOfHours.forEach((r) => {
      if (r.function_name) functions.add(r.function_name)
      if (r.office_name) venues.add(r.office_name)
      if (r.department_name) departments.add(r.department_name)
    })
    return {
      functions: Array.from(functions).sort(),
      venues: Array.from(venues).sort(),
      departments: Array.from(departments).sort(),
    }
  }, [filteredOutOfHours])

  const tableFilteredOutOfHours = useMemo(() => {
    return filteredOutOfHours.filter((r) => {
      if (tableDateFrom && r.date < tableDateFrom) return false
      if (tableDateTo && r.date > tableDateTo) return false
      if (tableEmployeeNr) {
        const q = tableEmployeeNr.trim().toLowerCase()
        const nr = (r.personnel_number ?? '').toLowerCase()
        const id = (r.employee_id ?? '').toLowerCase()
        if (!nr.includes(q) && !id.includes(q)) return false
      }
      if (tableFunction !== 'all' && (r.function_name ?? '') !== tableFunction) return false
      if (tableVenue !== 'all' && (r.office_name ?? '') !== tableVenue) return false
      if (tableDepartment !== 'all' && (r.department_name ?? '') !== tableDepartment) return false
      const enterStr = (r.enter_time ?? '').toString()
      if (tableStart && !enterStr.includes(tableStart.trim())) return false
      const exitStr = (r.exit_time ?? '').toString()
      if (tableEnd && !exitStr.includes(tableEnd.trim())) return false
      const beforeMin = parseFloat(tableBeforeMin)
      if (!Number.isNaN(beforeMin) && beforeMin > 0 && (r.hours_before_opening ?? 0) * 60 < beforeMin) return false
      const afterMin = parseFloat(tableAfterMin)
      if (!Number.isNaN(afterMin) && afterMin > 0 && (r.hours_after_closing ?? 0) * 60 < afterMin) return false
      return true
    })
  }, [
    filteredOutOfHours,
    tableDateFrom,
    tableDateTo,
    tableEmployeeNr,
    tableFunction,
    tableVenue,
    tableDepartment,
    tableStart,
    tableEnd,
    tableBeforeMin,
    tableAfterMin,
  ])

  const hoursSummary = useMemo(() => {
    let totalBefore = 0
    let totalAfter = 0
    let earlyRecords = 0
    let lateRecords = 0
    outOfHours.forEach((r) => {
      if (r.hours_before_opening > 0) {
        totalBefore += r.hours_before_opening
        earlyRecords++
      }
      if (r.hours_after_closing > 0) {
        totalAfter += r.hours_after_closing
        lateRecords++
      }
    })
    return { totalHoursBeforeOpening: totalBefore, totalHoursAfterClosing: totalAfter, earlyRecords, lateRecords }
  }, [outOfHours])

  const excessiveThresholds = useMemo(() => {
    const start = new Date(`${startDate}T00:00:00`)
    const end = new Date(`${endDate}T00:00:00`)
    const rawDays = Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())
      ? 30
      : Math.max(1, Math.floor((end.getTime() - start.getTime()) / 86400000) + 1)
    // Baseline full-time threshold: ~40h/week scaled to selected period.
    const highTotalHours = Math.round(((rawDays / 7) * 40) * 10) / 10
    // Frequency threshold for out-of-hours registrations; approximately 10 per month.
    const highOutOfHoursRecords = Math.max(4, Math.round(rawDays / 3))
    return { highTotalHours, highOutOfHoursRecords }
  }, [startDate, endDate])

  const excessiveEmployees = useMemo(() => {
    return employeeHours
      .filter((e) => e.total_hours >= excessiveThresholds.highTotalHours || e.out_of_hours_records >= excessiveThresholds.highOutOfHoursRecords)
      .sort((a, b) => {
        const aLoad = a.total_hours / Math.max(1, excessiveThresholds.highTotalHours)
        const bLoad = b.total_hours / Math.max(1, excessiveThresholds.highTotalHours)
        const aReg = a.out_of_hours_records / Math.max(1, excessiveThresholds.highOutOfHoursRecords)
        const bReg = b.out_of_hours_records / Math.max(1, excessiveThresholds.highOutOfHoursRecords)
        return (bLoad + bReg) - (aLoad + aReg)
      })
      .slice(0, 10)
      .map((e) => ({
        employeeId: e.employee_id,
        name: e.employee_name,
        personnelNumber: e.personnel_number ?? null,
        officeName: e.office_name,
        departmentName: e.department_name ?? null,
        totalHours: e.total_hours,
        records: e.out_of_hours_records,
      }))
  }, [employeeHours, excessiveThresholds])

  const avgHoursPerEmployee = useMemo(() => {
    if (!offices.length) return 0
    const totalWorkedHours = offices.reduce((sum, o) => sum + (o.total_worked_hours ?? 0), 0)
    const totalActiveEmployees = offices.reduce((sum, o) => sum + (o.active_employees ?? 0), 0)
    return totalActiveEmployees > 0 ? totalWorkedHours / totalActiveEmployees : 0
  }, [offices])

  const totalOutOfHoursCount = outOfHours.length
  const pctOutOfHours =
    shiftsSummary?.total_shifts && shiftsSummary.total_shifts > 0
      ? (totalOutOfHoursCount / shiftsSummary.total_shifts) * 100
      : 0

  if (error) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack} aria-label={t('dashboard.analysis.back', 'Back')}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <h2 className="text-xl font-semibold">{t('dashboard.analysis.pillarPages.descriptives.title', 'Descriptives')}</h2>
        </div>
        <p className="text-sm text-destructive">{error}</p>
      </div>
    )
  }

  return (
    <div className="space-y-6 overflow-auto h-full" data-testid="page-descriptives">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack} className="shrink-0" aria-label={t('dashboard.analysis.back', 'Back')}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h2 className="text-xl font-semibold">{t('dashboard.analysis.pillarPages.descriptives.title', 'Descriptives')}</h2>
            <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.descriptives.subtitle', 'Sanity checks on hours')}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {onDateChange && <DateRangeFilter startDate={startDate} endDate={endDate} onDateChange={onDateChange} />}
          <Select value={selectedOffice} onValueChange={setSelectedOffice}>
            <SelectTrigger className="w-48" data-testid="select-office-filter">
              <SelectValue placeholder={t('dashboard.analysis.descriptives.allVenues', 'All venues')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('dashboard.analysis.descriptives.allVenues', 'All venues')}</SelectItem>
              {offices.map((o) => (
                <SelectItem key={o.office_id} value={o.office_id}>
                  {o.office_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
            <Card data-testid="card-total-shifts">
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.descriptives.kpi1', 'Total shifts')}</p>
                    <p className="text-2xl font-semibold">{shiftsSummary?.total_shifts ?? 0}</p>
                    <p className="text-xs text-muted-foreground">{(shiftsSummary?.total_hours ?? 0).toFixed(0)} {t('dashboard.analysis.descriptives.hoursTotal', 'hours total')}</p>
                  </div>
                  <div className="h-10 w-10 rounded-full bg-green-500/20 flex items-center justify-center">
                    <Users className="h-5 w-5 text-green-600" />
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card data-testid="card-total-out-of-hours">
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.descriptives.kpi2', 'Outside opening hours')}</p>
                    <p className="text-2xl font-semibold">{totalOutOfHoursCount}</p>
                    <p className="text-xs text-muted-foreground">
                      {shiftsSummary?.total_shifts ? `${pctOutOfHours.toFixed(1)}% ${t('dashboard.analysis.descriptives.ofShifts', 'of shifts')}` : '0%'}
                    </p>
                  </div>
                  <div className="h-10 w-10 rounded-full bg-yellow-500/20 flex items-center justify-center">
                    <Clock className="h-5 w-5 text-yellow-600" />
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card data-testid="card-early-hours">
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.descriptives.kpi3', 'Before 09:00')}</p>
                    <p className="text-2xl font-semibold">{hoursSummary.totalHoursBeforeOpening.toFixed(1)} h</p>
                    <p className="text-xs text-muted-foreground">{hoursSummary.earlyRecords} shifts</p>
                  </div>
                  <div className="h-10 w-10 rounded-full bg-blue-500/20 flex items-center justify-center">
                    <TrendingUp className="h-5 w-5 text-blue-600" />
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card data-testid="card-late-hours">
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.descriptives.kpi4', 'After 18:00')}</p>
                    <p className="text-2xl font-semibold">{hoursSummary.totalHoursAfterClosing.toFixed(1)} h</p>
                    <p className="text-xs text-muted-foreground">{hoursSummary.lateRecords} shifts</p>
                  </div>
                  <div className="h-10 w-10 rounded-full bg-purple-500/20 flex items-center justify-center">
                    <Clock className="h-5 w-5 text-purple-600" />
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card data-testid="card-avg-hours">
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.descriptives.kpi5', 'Avg hours/employee')}</p>
                    <p className="text-2xl font-semibold">{avgHoursPerEmployee.toFixed(1)}</p>
                    <p className="text-xs text-muted-foreground">{t('dashboard.analysis.descriptives.perEmployee', 'per employee')}</p>
                  </div>
                  <div className="h-10 w-10 rounded-full bg-green-500/20 flex items-center justify-center">
                    <TrendingUp className="h-5 w-5 text-green-600" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card data-testid="card-out-of-hours-by-office">
              <CardHeader>
                <CardTitle className="text-base">{t('dashboard.analysis.pillarPages.descriptives.chart1Title', 'Out of hours by venue')}</CardTitle>
                <CardDescription>{t('dashboard.analysis.pillarPages.descriptives.chart1Desc', 'Percentage of hours outside 09:00–18:00')}</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {[...offices]
                    .sort((a, b) => b.out_of_hours_percentage - a.out_of_hours_percentage)
                    .map((o) => (
                      <div key={o.office_id} className="flex items-center gap-3">
                        <span className="text-sm w-32 truncate">{o.office_name}</span>
                        <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              o.out_of_hours_percentage > 50 ? 'bg-red-500' : o.out_of_hours_percentage > 25 ? 'bg-yellow-500' : 'bg-green-500'
                            }`}
                            style={{ width: `${Math.min(100, o.out_of_hours_percentage)}%` }}
                          />
                        </div>
                        <span className="text-sm text-muted-foreground w-12 text-right">{o.out_of_hours_percentage.toFixed(0)}%</span>
                      </div>
                    ))}
                </div>
              </CardContent>
            </Card>
            <Card data-testid="card-excessive-hours">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-yellow-600" />
                  {t('dashboard.analysis.pillarPages.descriptives.chart2Title', 'Employees with many out-of-hours')}
                </CardTitle>
                <CardDescription>
                  {t(
                    'dashboard.analysis.pillarPages.descriptives.chart2DescDynamic',
                    `At least ${excessiveThresholds.highTotalHours.toFixed(1)}h total in selected period, or ${excessiveThresholds.highOutOfHoursRecords}+ registrations outside opening hours`
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {excessiveEmployees.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4">{t('dashboard.analysis.descriptives.noExcessive', 'None found')}</p>
                ) : (
                  <div className="space-y-2">
                    {excessiveEmployees.map((emp) => (
                      <div key={emp.employeeId} className="flex items-center justify-between gap-2 py-2 border-b last:border-0 flex-wrap">
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <span className="text-sm font-medium">
                            {emp.personnelNumber ?? emp.name}
                            {emp.personnelNumber && emp.name !== emp.personnelNumber && (
                              <span className="text-muted-foreground font-normal ml-1">({emp.name})</span>
                            )}
                          </span>
                          <span className="text-xs text-muted-foreground truncate">
                            {emp.officeName}
                            {emp.departmentName ? ` · ${emp.departmentName}` : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <Badge variant="outline" className="text-xs">{emp.totalHours.toFixed(1)} h</Badge>
                          <Badge variant="secondary" className="text-xs">{emp.records}x</Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <Card data-testid="card-out-of-hours-records">
            <CardHeader>
              <CardTitle className="text-base">{t('dashboard.analysis.pillarPages.descriptives.tableTitle', 'Recent out-of-hours records')}</CardTitle>
              <CardDescription>{t('dashboard.analysis.pillarPages.descriptives.tableDesc', 'Last 50 records before 09:00 or after 18:00')}</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('dashboard.analysis.pillarPages.descriptives.colDate', 'Date')}</TableHead>
                    <TableHead>{t('dashboard.analysis.descriptives.colEmployeeNo', 'No.')}</TableHead>
                    <TableHead>{t('dashboard.analysis.pillarPages.descriptives.colEmployee', 'Employee')}</TableHead>
                    <TableHead>{t('dashboard.analysis.pillarPages.descriptives.colVenue', 'Venue')}</TableHead>
                    <TableHead>{t('dashboard.analysis.descriptives.colDepartment', 'Department')}</TableHead>
                    <TableHead>{t('dashboard.analysis.pillarPages.descriptives.colStart', 'Start')}</TableHead>
                    <TableHead>{t('dashboard.analysis.pillarPages.descriptives.colEnd', 'End')}</TableHead>
                    <TableHead className="text-right">{t('dashboard.analysis.pillarPages.descriptives.colBefore9', 'Before 9:00')}</TableHead>
                    <TableHead className="text-right">{t('dashboard.analysis.pillarPages.descriptives.colAfter18', 'After 18:00')}</TableHead>
                    <TableHead className="text-right">{t('dashboard.analysis.pillarPages.descriptives.colTotal', 'Total')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredOutOfHours.slice(0, 50).map((record, idx) => (
                    <TableRow key={idx} data-testid={`row-out-of-hours-${idx}`}>
                      <TableCell className="text-sm">{new Date(record.date).toLocaleDateString('nl-NL')}</TableCell>
                      <TableCell className="text-sm font-mono">{record.personnel_number ?? '—'}</TableCell>
                      <TableCell className="text-sm">{record.function_name ?? '—'}</TableCell>
                      <TableCell className="text-sm">{record.office_name}</TableCell>
                      <TableCell className="text-sm">{record.department_name ?? '—'}</TableCell>
                      <TableCell>
                        <Badge variant={record.hours_before_opening > 0 ? 'destructive' : 'secondary'} className="text-xs">
                          {record.enter_time?.split(' ').pop()?.slice(0, 5) ?? '—'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={record.hours_after_closing > 0 ? 'destructive' : 'secondary'} className="text-xs">
                          {record.exit_time?.split(' ').pop()?.slice(0, 5) ?? '—'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right text-sm">
                        {record.hours_before_opening > 0 ? `${(record.hours_before_opening * 60).toFixed(0)} min` : '—'}
                      </TableCell>
                      <TableCell className="text-right text-sm">
                        {record.hours_after_closing > 0 ? `${(record.hours_after_closing * 60).toFixed(0)} min` : '—'}
                      </TableCell>
                      <TableCell className="text-right text-sm">{record.hours.toFixed(1)} h</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}

/** Personnel stability: churn %, sickness %, stability score per office (data from L4b via L4a/L3). */
function StabilityView({
  onBack,
  startDate,
  endDate,
  t,
}: {
  onBack: () => void
  startDate: string
  endDate: string
  onDateChange?: (start: string, end: string) => void
  t: (key: string, fallback?: string) => string
}) {
  const [data, setData] = useState<StabilityResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    apiClient.workforce.getAnalyticsStability(startDate, endDate)
      .then((res) => { if (!cancelled) setData(res) })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [startDate, endDate])

  if (loading && !data) {
    return (
      <div className="space-y-6" data-testid="page-stability">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack} aria-label={t('dashboard.analysis.back', 'Back')} />
          <h2 className="text-xl font-semibold">{t('dashboard.analysis.pillarPages.stability.title', 'Personnel stability')}</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      </div>
    )
  }

  if (error && !data) {
    return (
      <div className="space-y-6" data-testid="page-stability">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack} aria-label={t('dashboard.analysis.back', 'Back')} />
          <h2 className="text-xl font-semibold">{t('dashboard.analysis.pillarPages.stability.title', 'Personnel stability')}</h2>
        </div>
        <p className="text-sm text-destructive">{error}</p>
      </div>
    )
  }

  const stats = data!
  const offices = stats.offices ?? []
  const totalSick = offices.reduce((s, o) => s + o.sick, 0)
  const stabilityRows = offices.slice(0, 15)

  return (
    <div className="space-y-6 overflow-auto h-full" data-testid="page-stability">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack} className="shrink-0" aria-label={t('dashboard.analysis.back', 'Back')}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h2 className="text-xl font-semibold">{t('dashboard.analysis.pillarPages.stability.title', 'Personnel stability')}</h2>
            <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.stability.subtitle', 'Churn, sickness and context for productivity')}</p>
          </div>
        </div>
        <Badge variant="outline" className="text-sm">
          {stats.total_active} {t('dashboard.analysis.pillarPages.stability.activeBadge', 'active')}
        </Badge>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card data-testid="card-churn-rate" className="text-foreground">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.stability.churnPeriod', 'Churn in selected period')}</p>
                <p className="text-2xl font-semibold text-foreground">{stats.churn_rate.toFixed(1)}%</p>
                <p className="text-xs text-muted-foreground">
                  {stats.total_inactive} {t('dashboard.analysis.pillarPages.stability.churnLeftInPeriod', 'left in period')}
                  {(stats.period_start && stats.period_end) ? ` (${stats.period_start} – ${stats.period_end})` : ''}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">{t('dashboard.analysis.pillarPages.stability.churnFormula', 'Churn = (left in period / avg employees) × 100')}</p>
              </div>
              <div className={`h-10 w-10 rounded-full flex items-center justify-center ${
                (stats.churn_rate || 0) < 10 ? 'bg-green-500/20' : (stats.churn_rate || 0) < 20 ? 'bg-yellow-500/20' : 'bg-red-500/20'
              }`}>
                <UserMinus className={`h-5 w-5 ${(stats.churn_rate || 0) < 10 ? 'text-green-600' : (stats.churn_rate || 0) < 20 ? 'text-yellow-600' : 'text-red-600'}`} />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card data-testid="card-sickness-rate" className="text-foreground">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.stability.sicknessRate', 'Sickness rate')}</p>
                <p className="text-2xl font-semibold text-foreground">{stats.sickness_rate.toFixed(1)}%</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {totalSick} {t('dashboard.analysis.pillarPages.stability.sickCount', 'sick')}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t('dashboard.analysis.pillarPages.stability.asOf', 'As of')} {endDate}
                </p>
              </div>
              <div className={`h-10 w-10 rounded-full flex items-center justify-center ${
                (stats.sickness_rate || 0) < 3 ? 'bg-green-500/20' : (stats.sickness_rate || 0) < 5 ? 'bg-yellow-500/20' : 'bg-red-500/20'
              }`}>
                <TrendingDown className={`h-5 w-5 ${(stats.sickness_rate || 0) < 3 ? 'text-green-600' : (stats.sickness_rate || 0) < 5 ? 'text-yellow-600' : 'text-red-600'}`} />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card data-testid="card-new-employees" className="text-foreground">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.stability.new3m', 'New (3m)')}</p>
                <p className="text-2xl font-semibold text-foreground">{stats.new_employees_3m}</p>
                <p className="text-xs text-muted-foreground">{t('dashboard.analysis.pillarPages.stability.last3months', 'last 3 months')}</p>
              </div>
              <div className="h-10 w-10 rounded-full bg-blue-500/20 flex items-center justify-center">
                <UserPlus className="h-5 w-5 text-blue-600" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card data-testid="card-active-employees" className="text-foreground">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.stability.active', 'Active')}</p>
                <p className="text-2xl font-semibold text-foreground">{stats.total_active}</p>
                <p className="text-xs text-muted-foreground">{t('dashboard.analysis.pillarPages.stability.employees', 'employees')}</p>
              </div>
              <div className="h-10 w-10 rounded-full bg-green-500/20 flex items-center justify-center">
                <Users className="h-5 w-5 text-green-600" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card data-testid="card-stability-chart" className="text-foreground">
        <CardHeader>
          <div className="flex items-center gap-2">
            <CardTitle className="text-base text-foreground">{t('dashboard.analysis.pillarPages.stability.chart1Title', 'Stability score per venue')}</CardTitle>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0 rounded-full" aria-label={t('dashboard.analysis.pillarPages.stability.scoreExplanation', 'Explain stability score')}>
                  <Info className="h-4 w-4 text-muted-foreground" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="max-w-sm text-sm" align="start">
                <p className="font-medium text-foreground mb-1">{t('dashboard.analysis.pillarPages.stability.scoreTooltipTitle', 'What is the stability score?')}</p>
                <p className="text-muted-foreground mb-2">
                  {t('dashboard.analysis.pillarPages.stability.scoreTooltipBody', 'The score combines churn and sickness into one number per venue. Higher is better (max 100).')}
                </p>
                <p className="font-medium text-foreground mb-1">{t('dashboard.analysis.pillarPages.stability.scoreTooltipFormula', 'How is it calculated?')}</p>
                <p className="text-muted-foreground">
                  {t('dashboard.analysis.pillarPages.stability.scoreTooltipFormulaDesc', 'Score = 100 − Churn% − (Sickness% × 2). Churn = (employees who left in period / average employees) × 100; sickness is the share of active staff with an active sickness record at end of period.')}
                </p>
              </PopoverContent>
            </Popover>
          </div>
          <CardDescription className="text-muted-foreground">{t('dashboard.analysis.pillarPages.stability.chart1Desc', 'Combination of churn and sickness (higher is better)')}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-3 max-h-[min(24rem,50vh)] overflow-y-auto pr-1 scrollbar-dark">
            {stabilityRows.map((o) => (
              <div key={o.office_id} className="flex items-center gap-3 min-w-0">
                <span className="text-sm text-foreground shrink-0 w-40 min-w-[8rem] whitespace-nowrap truncate" title={o.office_name}>{o.office_name}</span>
                <div className="flex-1 min-w-0 h-2 bg-muted rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      o.stability_score >= 80 ? 'bg-green-500' : o.stability_score >= 60 ? 'bg-yellow-500' : 'bg-red-500'
                    }`}
                    style={{ width: `${Math.min(100, o.stability_score)}%` }}
                  />
                </div>
                <span className="text-sm text-muted-foreground w-10 text-right shrink-0">{o.stability_score.toFixed(0)}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card data-testid="card-stability-table" className="text-foreground">
        <CardHeader>
          <CardTitle className="text-base text-foreground">{t('dashboard.analysis.pillarPages.stability.tableTitle', 'Detail per venue')}</CardTitle>
          <CardDescription className="text-muted-foreground">{t('dashboard.analysis.pillarPages.stability.tableDesc', 'Churn and sickness per venue')}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-auto max-h-[min(28rem,65vh)] scrollbar-dark rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-foreground">{t('dashboard.analysis.pillarPages.stability.colVenue', 'Venue')}</TableHead>
                  <TableHead className="text-right text-foreground">{t('dashboard.analysis.pillarPages.stability.colActive', 'Active')}</TableHead>
                  <TableHead className="text-right text-foreground">{t('dashboard.analysis.pillarPages.stability.colLeftInPeriod', 'Left (period)')}</TableHead>
                  <TableHead className="text-right text-foreground">{t('dashboard.analysis.pillarPages.stability.colSick', 'Sick')}</TableHead>
                  <TableHead className="text-right text-foreground">{t('dashboard.analysis.pillarPages.stability.colChurnPct', 'Churn %')}</TableHead>
                  <TableHead className="text-right text-foreground">{t('dashboard.analysis.pillarPages.stability.colSickPct', 'Sick %')}</TableHead>
                  <TableHead className="text-foreground">{t('dashboard.analysis.pillarPages.stability.colScore', 'Score')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {offices.map((office, idx) => (
                  <TableRow key={office.office_id} data-testid={`row-stability-${idx}`}>
                    <TableCell className="font-medium text-foreground">{office.office_name}</TableCell>
                    <TableCell className="text-right text-foreground">{office.active}</TableCell>
                    <TableCell className="text-right text-foreground">{office.inactive}</TableCell>
                    <TableCell className="text-right text-foreground">{office.sick}</TableCell>
                    <TableCell className="text-right">
                      <span className={office.churn_pct < 10 ? 'text-green-600' : office.churn_pct < 20 ? 'text-yellow-600' : 'text-red-600'}>
                        {office.churn_pct.toFixed(1)}%
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <span className={office.sick_pct < 3 ? 'text-green-600' : office.sick_pct < 5 ? 'text-yellow-600' : 'text-red-600'}>
                        {office.sick_pct.toFixed(1)}%
                      </span>
                    </TableCell>
                    <TableCell>
                      <Badge variant={office.stability_score >= 80 ? 'default' : office.stability_score >= 60 ? 'secondary' : 'destructive'} className="text-xs">
                        {office.stability_score.toFixed(0)}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

/** Administration & HR: department/function/contract coverage and data quality (Mockup Staff-Insight-V2). */
function AdministrationView({
  onBack,
  endDate,
  t,
}: {
  onBack: () => void
  startDate: string
  endDate: string
  onDateChange?: (start: string, end: string) => void
  t: (key: string, fallback?: string) => string
}) {
  const [issues, setIssues] = useState<HRDataIssue[] | null>(null)
  const [summary, setSummary] = useState<HRControlSummary[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    Promise.all([
      apiClient.workforce.getAnalyticsHrIssues(endDate),
      apiClient.workforce.getAnalyticsHrControlSummary(endDate),
    ])
      .then(([issuesRes, summaryRes]) => {
        if (!cancelled) {
          setIssues(issuesRes)
          setSummary(summaryRes)
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load')
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [endDate])

  if (loading && !summary) {
    return (
      <div className="space-y-6" data-testid="page-administration">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack} aria-label={t('dashboard.analysis.back', 'Back')} />
          <h2 className="text-xl font-semibold">{t('dashboard.analysis.pillarPages.administration.title', 'Administration & HR')}</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      </div>
    )
  }

  if (error && !summary) {
    return (
      <div className="space-y-6" data-testid="page-administration">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack} aria-label={t('dashboard.analysis.back', 'Back')} />
          <h2 className="text-xl font-semibold">{t('dashboard.analysis.pillarPages.administration.title', 'Administration & HR')}</h2>
        </div>
        <p className="text-sm text-destructive">{error}</p>
      </div>
    )
  }

  const summaries = summary ?? []
  const issueList = issues ?? []
  const totalActive = summaries.reduce((s, o) => s + o.total_employees, 0)
  const withDept = totalActive > 0 ? summaries.reduce((s, o) => s + (o.total_employees - o.missing_department), 0) : 0
  const deptPct = totalActive > 0 ? (withDept / totalActive) * 100 : 100
  const withFunction = totalActive > 0 ? summaries.reduce((s, o) => s + (o.total_employees - o.missing_function), 0) : 0
  const withContractHours = totalActive > 0 ? summaries.reduce((s, o) => s + (o.total_employees - o.missing_contract_hours), 0) : 0
  const criticalCount = issueList.filter((i) => i.severity === 'critical').length
  const warningCount = issueList.filter((i) => i.severity === 'warning').length
  const openIssuesCount = criticalCount + warningCount

  return (
    <div className="space-y-6 overflow-auto h-full scrollbar-dark" data-testid="page-administration">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack} className="shrink-0" aria-label={t('dashboard.analysis.back', 'Back')}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h2 className="text-xl font-semibold">{t('dashboard.analysis.pillarPages.administration.title', 'Administration & HR')}</h2>
            <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.administration.subtitle', 'Departments, functions and administrative issues')}</p>
          </div>
        </div>
        <Badge variant="outline" className="text-sm">
          {totalActive} {t('dashboard.analysis.pillarPages.activeEmployees', 'active employees')}
          {endDate && ` ${t('dashboard.analysis.pillarPages.administration.asOf', 'as of')} ${endDate}`}
        </Badge>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card data-testid="card-department-coverage" className="text-foreground">
          <CardContent className="p-4">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.administration.kpi1', 'Department assigned')}</p>
              <FileText className="h-4 w-4 text-muted-foreground" />
            </div>
            <p className="text-2xl font-semibold text-foreground">{deptPct.toFixed(1)}%</p>
            <div className="mt-2 h-1 w-full rounded-full bg-muted overflow-hidden">
              <div className="h-full bg-primary rounded-full" style={{ width: `${Math.min(100, deptPct)}%` }} />
            </div>
            <p className="text-xs text-muted-foreground mt-1">{withDept} {t('dashboard.analysis.pillarPages.administration.ofTotal', 'of')} {totalActive}</p>
          </CardContent>
        </Card>
        <Card data-testid="card-function-assigned" className="text-foreground">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.administration.kpi2', 'Function assigned')}</p>
                <p className="text-2xl font-semibold text-foreground">{withFunction}</p>
                <p className="text-xs text-muted-foreground">{withFunction} {t('dashboard.analysis.pillarPages.administration.ofTotal', 'of')} {totalActive} {t('dashboard.analysis.pillarPages.administration.kpi2Sub', 'employees')}</p>
              </div>
              <UserCheck className="h-5 w-5 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
        <Card data-testid="card-contract-hours" className="text-foreground">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-1.5">
                  <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.administration.kpi3', 'Contract hours')}</p>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-4 w-4 p-0 shrink-0" aria-label={t('dashboard.analysis.pillarPages.administration.contractHoursTooltipLabel', 'Explain contract hours')}>
                        <Info className="h-3.5 w-3.5 text-muted-foreground" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="max-w-sm text-sm" align="start">
                      <p className="font-medium text-foreground mb-1">{t('dashboard.analysis.pillarPages.administration.contractHoursTooltipTitle', 'What are contract hours?')}</p>
                      <p className="text-muted-foreground">{t('dashboard.analysis.pillarPages.administration.contractHoursTooltipBody', 'Contract hours come from the contracts endpoint (weekly) when available, otherwise from the employees endpoint. Full-time and part-time employees are expected to have hours filled. 0-hour (nul uren) employees are not required to have contract hours.')}</p>
                    </PopoverContent>
                  </Popover>
                </div>
                <p className="text-2xl font-semibold text-foreground">{withContractHours}</p>
                <p className="text-xs text-muted-foreground">{t('dashboard.analysis.pillarPages.administration.kpi3Sub', 'filled')}</p>
              </div>
              <Clock className="h-5 w-5 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
        <Card data-testid="card-open-issues" className="text-foreground">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">{t('dashboard.analysis.pillarPages.administration.kpi4', 'Open issues')}</p>
                <p className="text-2xl font-semibold text-foreground">{openIssuesCount}</p>
                <p className="text-xs text-muted-foreground">{t('dashboard.analysis.pillarPages.administration.kpi4Sub', 'to resolve')}</p>
              </div>
              <div className={`h-10 w-10 rounded-full flex items-center justify-center ${openIssuesCount > 0 ? 'bg-red-500/20' : 'bg-green-500/20'}`}>
                {openIssuesCount > 0 ? <AlertTriangle className="h-5 w-5 text-red-600" /> : <CheckCircle className="h-5 w-5 text-green-600" />}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card data-testid="card-office-scores" className="text-foreground">
          <CardHeader>
            <div className="flex items-center gap-2">
              <CardTitle className="text-base">{t('dashboard.analysis.pillarPages.administration.chart1Title', 'Score per venue')}</CardTitle>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0 rounded-full" aria-label={t('dashboard.analysis.pillarPages.administration.scoreTooltipLabel', 'Explain score')}>
                    <Info className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="max-w-sm text-sm" align="start">
                  <p className="font-medium text-foreground mb-1">{t('dashboard.analysis.pillarPages.administration.scoreTooltipTitle', 'How is the score calculated?')}</p>
                  <p className="text-muted-foreground mb-2">{t('dashboard.analysis.pillarPages.administration.scoreTooltipBody', 'Score = 100 − (critical×15 + warnings×5 + info×2) ÷ total employees × 10, clamped 0–100. Critical: missing department or function. Warnings: missing contract hours (for full/part-time), excessive hours. Info: missing DOB or address. 0-hour employees are not penalised for missing contract hours.')}</p>
                </PopoverContent>
              </Popover>
            </div>
            <CardDescription>{t('dashboard.analysis.pillarPages.administration.chart1Desc', 'Department assignment and administrative completeness')}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4 max-h-[min(20rem,50vh)] overflow-y-auto pr-1 scrollbar-dark">
              {[...summaries].sort((a, b) => a.completeness_score - b.completeness_score).map((s) => (
                <div key={s.office_id} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-foreground">{s.office_name}</span>
                    <div className="flex items-center gap-2">
                      {s.critical_issues > 0 && (
                        <Badge variant="destructive" className="text-xs">{s.critical_issues} {t('dashboard.analysis.pillarPages.administration.critical', 'critical')}</Badge>
                      )}
                      <span className={s.completeness_score >= 90 ? 'text-green-600' : s.completeness_score >= 70 ? 'text-yellow-600' : 'text-red-600'}>
                        {s.completeness_score.toFixed(0)}%
                      </span>
                    </div>
                  </div>
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className={`h-full rounded-full ${s.completeness_score >= 90 ? 'bg-green-500' : s.completeness_score >= 70 ? 'bg-yellow-500' : 'bg-red-500'}`}
                      style={{ width: `${Math.min(100, s.completeness_score)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
        <Card data-testid="card-issue-breakdown" className="text-foreground">
          <CardHeader>
            <CardTitle className="text-base">{t('dashboard.analysis.pillarPages.administration.chart2Title', 'Issue breakdown')}</CardTitle>
            <CardDescription>{t('dashboard.analysis.pillarPages.administration.chart2Desc', 'By type')}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="max-h-[min(20rem,50vh)] overflow-y-auto pr-1 scrollbar-dark">
            {(() => {
              const byType: Record<string, number> = {}
              issueList.forEach((i) => { byType[i.issue_type] = (byType[i.issue_type] ?? 0) + 1 })
              const sorted = Object.entries(byType).sort((a, b) => b[1] - a[1])
              if (sorted.length === 0) {
                return (
                  <div className="flex items-center gap-2 py-8 justify-center text-muted-foreground">
                    <CheckCircle className="h-5 w-5 text-green-600" />
                    <span>{t('dashboard.analysis.pillarPages.administration.noIssues', 'No issues detected')}</span>
                  </div>
                )
              }
              return (
                <div className="space-y-2">
                  {sorted.map(([type, count]) => (
                    <div key={type} className="flex items-center justify-between p-2 rounded-md bg-muted/50">
                      <span className="text-sm text-foreground">{type.replace(/_/g, ' ')}</span>
                      <Badge variant="outline" className="text-xs">{count}</Badge>
                    </div>
                  ))}
                </div>
              )
            })()}
            </div>
          </CardContent>
        </Card>
      </div>

      {issueList.length > 0 && (
        <Card data-testid="card-issues-table" className="text-foreground">
          <CardHeader>
            <CardTitle className="text-base">{t('dashboard.analysis.pillarPages.administration.tableTitle', 'Open issues')}</CardTitle>
            <CardDescription>{t('dashboard.analysis.pillarPages.administration.tableDesc', 'Employees with missing administrative data')}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-y-auto max-h-[min(24rem,60vh)] scrollbar-dark rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-foreground">{t('dashboard.analysis.pillarPages.administration.colEmployee', 'Employee')}</TableHead>
                  <TableHead className="text-foreground">{t('dashboard.analysis.pillarPages.administration.colFunction', 'Function')}</TableHead>
                  <TableHead className="text-foreground">{t('dashboard.analysis.pillarPages.administration.colVenue', 'Venue')}</TableHead>
                  <TableHead className="text-foreground">{t('dashboard.analysis.pillarPages.administration.colSeverity', 'Severity')}</TableHead>
                  <TableHead className="text-foreground">{t('dashboard.analysis.pillarPages.administration.colType', 'Type')}</TableHead>
                  <TableHead className="text-foreground">{t('dashboard.analysis.pillarPages.administration.colDescription', 'Description')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {issueList.slice(0, 50).map((issue, idx) => (
                  <TableRow key={`${issue.employee_id}-${issue.issue_type}-${idx}`} data-testid={`row-issue-${idx}`}>
                    <TableCell className="font-medium text-foreground">{issue.employee_name}</TableCell>
                    <TableCell className="text-foreground text-sm">{issue.function_name || '—'}</TableCell>
                    <TableCell className="text-foreground">{issue.office_name}</TableCell>
                    <TableCell>
                      <Badge variant={issue.severity === 'critical' ? 'destructive' : issue.severity === 'warning' ? 'secondary' : 'outline'} className="text-xs">
                        {issue.severity}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-foreground text-sm">{issue.issue_type.replace(/_/g, ' ')}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{issue.description}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </div>
            {issueList.length > 50 && (
              <p className="text-sm text-muted-foreground mt-4 text-center">
                {t('dashboard.analysis.pillarPages.administration.showingFirst', 'Showing first 50 of')} {issueList.length}
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function AnalysisPillarPlaceholder({
  pillarId,
  onBack,
  startDate,
  endDate,
  onDateChange,
  t,
  activeEmployeesCount,
}: {
  pillarId: PillarViewId
  onBack: () => void
  startDate: string
  endDate: string
  onDateChange?: (start: string, end: string) => void
  t: (key: string, fallback?: string) => string
  activeEmployeesCount?: number
}) {
  const config = PILLAR_PAGE_CONFIG[pillarId]
  if (!config) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" size="icon" onClick={onBack}><ArrowLeft className="h-4 w-4" /></Button>
        <p className="text-muted-foreground">Unknown pillar</p>
      </div>
    )
  }

  const renderToolbar = () => {
    if (config.toolbar === 'none') return null
    return (
      <div className="flex flex-wrap items-center gap-2">
        {(config.toolbar === 'dateOnly' || config.toolbar === 'dateAndOffice') && onDateChange && (
          <DateRangeFilter startDate={startDate} endDate={endDate} onDateChange={onDateChange} />
        )}
        {config.toolbar === 'dateAndOffice' && (
          <>
            <Filter className="h-4 w-4 text-muted-foreground" />
            <Select value="all">
              <SelectTrigger className="w-48" data-testid="select-office-filter">
                <SelectValue placeholder={t('dashboard.analysis.pillarPages.allVenues', 'All venues')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('dashboard.analysis.pillarPages.allVenues', 'All venues')}</SelectItem>
              </SelectContent>
            </Select>
          </>
        )}
        {(config.toolbar === 'badgeOnly') && activeEmployeesCount != null && (
          <Badge variant="outline" className="text-sm">
            {activeEmployeesCount} {t('dashboard.analysis.pillarPages.activeEmployees', 'active employees')}
          </Badge>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-6 overflow-auto h-full" data-testid={`analysis-pillar-placeholder-${pillarId}`}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack} className="shrink-0" aria-label={t('dashboard.analysis.back', 'Back')}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h2 className="text-xl font-semibold">{t(config.titleKey, pillarId)}</h2>
            <p className="text-sm text-muted-foreground">{t(config.subtitleKey, '')}</p>
          </div>
        </div>
        {renderToolbar()}
      </div>

      {/* KPI cards – match mockup count and labels */}
      <div className={`grid grid-cols-1 md:grid-cols-2 ${config.kpis.length === 5 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'} gap-4`}>
        {config.kpis.map((kpi, i) => {
          const Icon = kpi.icon
          return (
            <Card key={i} data-testid={`card-kpi-${i}`}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm text-muted-foreground">{t(kpi.labelKey, '')}</p>
                    <p className="text-2xl font-semibold">—</p>
                    {kpi.subLabelKey && <p className="text-xs text-muted-foreground">{t(kpi.subLabelKey, '')}</p>}
                    {kpi.useProgress && (
                      <div className="mt-2 h-1 w-full rounded-full bg-muted overflow-hidden">
                        <div className="h-full bg-primary rounded-full" style={{ width: '0%' }} />
                      </div>
                    )}
                  </div>
                  <div className="h-10 w-10 shrink-0 rounded-full bg-muted flex items-center justify-center">
                    <Icon className="h-5 w-5 text-muted-foreground" />
                  </div>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {/* Chart section(s) – 1 or 2 cards like mockup */}
      <div className={config.chartCards === 2 ? 'grid grid-cols-1 lg:grid-cols-2 gap-6' : ''}>
        {config.chartTitleKeys.map(([titleKey, descKey], idx) => (
          <Card key={idx} data-testid={`card-chart-${idx}`}>
            <CardHeader>
              <CardTitle className="text-base">{t(titleKey, '')}</CardTitle>
              <CardDescription>{t(descKey, '')}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-center rounded-md border border-dashed border-border bg-muted/30 h-64 text-muted-foreground text-sm">
                {t('dashboard.analysis.chartPlaceholderMessage', 'Chart placeholder')}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Table with correct column headers from mockup */}
      <Card data-testid="card-table">
        <CardHeader>
          <CardTitle className="text-base">{t('dashboard.analysis.tablePlaceholder', 'Table')}</CardTitle>
          <CardDescription>{t('dashboard.analysis.tablePlaceholderDescription', 'Table data will be shown after backend integration')}</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                {config.tableColumnKeys.map((colKey, i) => (
                  <TableHead key={i}>
                    {t(colKey, colKey.split('.').pop() ?? '')}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell colSpan={config.tableColumnKeys.length} className="text-center text-muted-foreground text-sm py-8">
                  {t('dashboard.analysis.tablePlaceholderMessage', 'Table placeholder')}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        {t('dashboard.analysis.backendNotIntegrated', 'Backend integration not yet connected. This view is for layout and navigation only.')}
      </p>
    </div>
  )
}

const STAFF_INSIGHTS_BASE = '/reporting/dashboards/staff-insights'

function FuturePastAnalysisView({
  onBack,
  t,
}: {
  onBack: () => void
  t: (key: string, fallback?: string) => string
}) {
  type FuturePastWeekId = string
  type ViewMode = 'weekly' | 'monthly' | 'daily'

  const [viewMode, setViewMode] = useState<ViewMode>('weekly')
  const [excludeStandby, setExcludeStandby] = useState(false)
  const [rows, setRows] = useState<Array<{ region: string; venue: string; venueId: string }>>([])
  const [officesLoading, setOfficesLoading] = useState(false)
  const [officesError, setOfficesError] = useState<string | null>(null)
  const [weeklyActualRevenueByOffice, setWeeklyActualRevenueByOffice] = useState<
    Record<string, Partial<Record<FuturePastWeekId, number>>>
  >({})
  const [weeklyPrognosisRevenueByOffice, setWeeklyPrognosisRevenueByOffice] = useState<
    Record<string, Partial<Record<FuturePastWeekId, number>>>
  >({})
  const [weeklyRevenueLoading, setWeeklyRevenueLoading] = useState(false)
  const [weeklyBudgetByOffice, setWeeklyBudgetByOffice] = useState<
    Record<string, Partial<Record<FuturePastWeekId, { personnelCosts: number; budgetHours: number }>>>
  >({})
  type PlannedHoursBreakdown = {
    total: number
    stagiaire: number
    sick: number
    leave: number
    standby: number
    adjusted: number
  }
  const [weeklyPlannedHoursByOffice, setWeeklyPlannedHoursByOffice] = useState<
    Record<string, Partial<Record<FuturePastWeekId, PlannedHoursBreakdown>>>
  >({})
  type PlannedCostsBreakdown = { total: number; standby: number }
  const [weeklyPlannedPersonnelCostsByOffice, setWeeklyPlannedPersonnelCostsByOffice] = useState<
    Record<string, Partial<Record<FuturePastWeekId, PlannedCostsBreakdown>>>
  >({})
  const [weeklyActualPersonnelCostsByOffice, setWeeklyActualPersonnelCostsByOffice] = useState<
    Record<string, Partial<Record<FuturePastWeekId, number>>>
  >({})
  type WorkedHoursBreakdown = {
    total: number
    stagiaire: number
    sick: number
    leave: number
    adjusted: number
  }
  const [weeklyActualWorkedHoursByOffice, setWeeklyActualWorkedHoursByOffice] = useState<
    Record<string, Partial<Record<FuturePastWeekId, WorkedHoursBreakdown>>>
  >({})
  const [officeNameBySummaryOfficeId, setOfficeNameBySummaryOfficeId] = useState<Record<string, string>>({})
  const staticAnchorDate = useMemo(() => new Date(), [])

  const weekGroups = useMemo<Array<{ id: FuturePastWeekId; offsetWeeks: number; label: string }>>(() => ([
    { id: 'prev2', offsetWeeks: -2, label: t('dashboard.analysis.futurePast.columns.prev2', 'Two weeks ago (-2)') },
    { id: 'prev1', offsetWeeks: -1, label: t('dashboard.analysis.futurePast.columns.prev1', 'Last week (-1)') },
    { id: 'curr', offsetWeeks: 0, label: t('dashboard.analysis.futurePast.columns.curr', 'This week (0)') },
    { id: 'next1', offsetWeeks: 1, label: t('dashboard.analysis.futurePast.columns.next1', 'Upcoming week (+1)') },
    { id: 'next2', offsetWeeks: 2, label: t('dashboard.analysis.futurePast.columns.next2', 'Week exp (+2)') },
  ]), [t])

  const monthGroups = useMemo<Array<{ id: FuturePastWeekId; offsetMonths: number; label: string }>>(() => {
    const anchor = staticAnchorDate
    const fmt = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    const offsetDate = (months: number) => {
      const d = new Date(anchor.getFullYear(), anchor.getMonth() + months, 1)
      return fmt(d)
    }
    return [
      { id: 'prev2', offsetMonths: -2, label: offsetDate(-2) },
      { id: 'prev1', offsetMonths: -1, label: offsetDate(-1) },
      { id: 'curr', offsetMonths: 0, label: `${offsetDate(0)} (${t('dashboard.analysis.futurePast.columns.currentMonth', 'current')})` },
    ]
  }, [t, staticAnchorDate])

  const dailyGroups = useMemo(() => {
    const toIso = (d: Date) => {
      const y = d.getFullYear()
      const m = String(d.getMonth() + 1).padStart(2, '0')
      const day = String(d.getDate()).padStart(2, '0')
      return `${y}-${m}-${day}`
    }
    const dayOfWeek = staticAnchorDate.getDay()
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek
    const startOfCurrentWeek = new Date(staticAnchorDate)
    startOfCurrentWeek.setDate(staticAnchorDate.getDate() + diffToMonday)
    startOfCurrentWeek.setHours(0, 0, 0, 0)

    const startOfRange = new Date(startOfCurrentWeek)
    startOfRange.setDate(startOfCurrentWeek.getDate() - 14)

    const todayIso = toIso(staticAnchorDate)
    const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

    const groups: Array<{ id: string; label: string; weekLabel: string; isPast: boolean }> = []
    for (let i = 0; i < 21; i++) {
      const d = new Date(startOfRange)
      d.setDate(startOfRange.getDate() + i)
      const iso = toIso(d)
      const weekIdx = Math.floor(i / 7)
      const dayIdx = i % 7
      const weekOffset = weekIdx - 2
      const weekName = weekOffset === -2
        ? t('dashboard.analysis.futurePast.columns.prev2', 'Two weeks ago')
        : weekOffset === -1
          ? t('dashboard.analysis.futurePast.columns.prev1', 'Last week')
          : t('dashboard.analysis.futurePast.columns.curr', 'This week')
      groups.push({
        id: `day-${i}`,
        label: `${dayLabels[dayIdx]} ${d.getDate()}/${d.getMonth() + 1}`,
        weekLabel: weekName,
        isPast: iso < todayIso,
      })
    }
    return groups
  }, [t, staticAnchorDate])

  const officesQuery = useQuery({
    queryKey: ['fp-offices'],
    queryFn: () => apiClient.workforce.getOffices(),
    staleTime: 30 * 60 * 1000,
  })

  useEffect(() => {
    setOfficesLoading(officesQuery.isLoading)
    if (officesQuery.error) {
      setOfficesError(officesQuery.error instanceof Error ? officesQuery.error.message : 'Failed to load offices')
      setRows([])
    } else if (officesQuery.data) {
      setOfficesError(null)
      const nextRows = (officesQuery.data.offices ?? [])
        .map((o) => ({
          region: (o.region ?? '').trim() || t('dashboard.analysis.futurePast.unknownRegion', 'Unknown'),
          venue: (o.name ?? '').trim() || t('dashboard.analysis.futurePast.unknownVenue', 'Unknown venue'),
          venueId: o.office_id,
        }))
        .sort((a, b) => {
          const regionCmp = a.region.localeCompare(b.region)
          if (regionCmp !== 0) return regionCmp
          return a.venue.localeCompare(b.venue)
        })
      setRows(nextRows)
    }
  }, [officesQuery.data, officesQuery.error, officesQuery.isLoading, t])

  const metricColumns = [
    { id: 'turnoverVsBudget', label: t('dashboard.analysis.futurePast.metrics.turnoverVsBudget', 'Revenue'), tooltip: t('dashboard.analysis.futurePast.metrics.turnoverVsBudgetTooltip', 'Actual revenue / prognosis (percentage%)') },
    { id: 'personnelCostsPct', label: t('dashboard.analysis.futurePast.metrics.personnelCostsPct', 'Personnel costs %'), tooltip: t('dashboard.analysis.futurePast.metrics.personnelCostsPctTooltip', 'per week (as a percentage of revenue)') },
    { id: 'plannedHoursVsBudget', label: t('dashboard.analysis.futurePast.metrics.hoursVsBudget', 'Hours vs budget'), tooltip: t('dashboard.analysis.futurePast.metrics.hoursVsBudgetTooltip', 'Past: actual worked hours vs budget. Present: planned hours vs budget.') },
    { id: 'efficiencyGap', label: t('dashboard.analysis.futurePast.metrics.efficiencyGap', 'Eff. Gap'), tooltip: t('dashboard.analysis.futurePast.metrics.efficiencyGapTooltip', 'Revenue deviation % minus hours deviation % (vs budget). Positive = revenue grew faster than hours (efficient). Past weeks only.') },
  ] as const

  const timeGroups: Array<{ id: string; label: string; isPast: boolean; weekLabel?: string }> = useMemo(() => {
    if (viewMode === 'daily') {
      return dailyGroups
    }
    if (viewMode === 'monthly') {
      return monthGroups.map((mg) => ({ id: mg.id, label: mg.label, isPast: mg.offsetMonths < 0 }))
    }
    return weekGroups.map((wg) => ({ id: wg.id, label: wg.label, isPast: wg.offsetWeeks < 0 }))
  }, [viewMode, weekGroups, monthGroups, dailyGroups])

  const pastGroupIds = useMemo(() => new Set(timeGroups.filter((g) => g.isPast).map((g) => g.id)), [timeGroups])
  const verledenGroups = timeGroups.filter((g) => g.isPast)
  const hedenGroups = timeGroups.filter((g) => !g.isPast)
  const presentMetricColumns = metricColumns.filter((m) => m.id !== 'efficiencyGap')
  const metricsForGroup = (isPast: boolean) => isPast ? metricColumns : presentMetricColumns
  const totalMetricColumns = verledenGroups.length * metricColumns.length + hedenGroups.length * presentMetricColumns.length
  const verledenColSpan = verledenGroups.length * metricColumns.length
  const hedenColSpan = hedenGroups.length * presentMetricColumns.length

  const weekDateRanges = useMemo(() => {
    const toIso = (d: Date) => {
      const y = d.getFullYear()
      const m = String(d.getMonth() + 1).padStart(2, '0')
      const day = String(d.getDate()).padStart(2, '0')
      return `${y}-${m}-${day}`
    }

    if (viewMode === 'daily') {
      const dayOfWeek = staticAnchorDate.getDay()
      const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek
      const startOfCurrentWeek = new Date(staticAnchorDate)
      startOfCurrentWeek.setDate(staticAnchorDate.getDate() + diffToMonday)
      startOfCurrentWeek.setHours(0, 0, 0, 0)
      const startOfRange = new Date(startOfCurrentWeek)
      startOfRange.setDate(startOfCurrentWeek.getDate() - 14)
      const todayIso = toIso(staticAnchorDate)

      return Array.from({ length: 21 }, (_, i) => {
        const d = new Date(startOfRange)
        d.setDate(startOfRange.getDate() + i)
        const iso = toIso(d)
        return {
          id: `day-${i}`,
          isPast: iso < todayIso,
          startDate: iso,
          endDate: iso,
        }
      })
    }

    if (viewMode === 'monthly') {
      return monthGroups.map((mg) => {
        const start = new Date(staticAnchorDate.getFullYear(), staticAnchorDate.getMonth() + mg.offsetMonths, 1)
        const end = new Date(staticAnchorDate.getFullYear(), staticAnchorDate.getMonth() + mg.offsetMonths + 1, 0)
        return {
          id: mg.id,
          isPast: mg.offsetMonths < 0,
          startDate: toIso(start),
          endDate: toIso(end),
        }
      })
    }

    const day = staticAnchorDate.getDay()
    const diffToMonday = day === 0 ? -6 : 1 - day
    const startOfAnchorWeek = new Date(staticAnchorDate)
    startOfAnchorWeek.setDate(staticAnchorDate.getDate() + diffToMonday)
    startOfAnchorWeek.setHours(0, 0, 0, 0)
    return weekGroups.map((wg) => {
      const start = new Date(startOfAnchorWeek)
      start.setDate(startOfAnchorWeek.getDate() + (wg.offsetWeeks * 7))
      const end = new Date(start)
      end.setDate(start.getDate() + 6)
      return {
        id: wg.id,
        isPast: wg.offsetWeeks < 0,
        startDate: toIso(start),
        endDate: toIso(end),
      }
    })
  }, [staticAnchorDate, weekGroups, monthGroups, viewMode])

  const officeSpanStart = weekDateRanges[0]?.startDate ?? ''
  const officeSpanEnd = weekDateRanges[weekDateRanges.length - 1]?.endDate ?? ''
  const officeNamesQuery = useQuery({
    queryKey: ['fp-office-names', officeSpanStart, officeSpanEnd],
    queryFn: () => apiClient.workforce.getAnalyticsOffices(officeSpanStart, officeSpanEnd),
    enabled: !!officeSpanStart && !!officeSpanEnd,
    staleTime: 30 * 60 * 1000,
  })

  useEffect(() => {
    if (!officeNamesQuery.data) return
    const map: Record<string, string> = {}
    for (const office of officeNamesQuery.data.offices ?? []) {
      if (!office.office_id || !office.office_name) continue
      map[String(office.office_id)] = office.office_name
    }
    setOfficeNameBySummaryOfficeId(map)
  }, [officeNamesQuery.data])

  const revenueRangeKey = useMemo(() => weekDateRanges.map((w) => `${w.id}:${w.startDate}:${w.endDate}`).join('|'), [weekDateRanges])
  const revenueQuery = useQuery({
    queryKey: ['fp-revenue-raw', revenueRangeKey],
    queryFn: async () => {
      const spanStart = weekDateRanges[0]?.startDate ?? ''
      const spanEnd = weekDateRanges[weekDateRanges.length - 1]?.endDate ?? ''
      const [actualRows, prognosisRows] = await Promise.all([
        apiClient.workforce.getAnalyticsSummariesDaily(spanStart, spanEnd).catch(() => [] as Array<{ date: string; office_id: string; total_turnover: number }>),
        apiClient.workforce.getAnalyticsPrognosisSummariesDaily(spanStart, spanEnd).catch(() => [] as Array<{ date: string; office_id: string; total_prognosis_turnover: number }>),
      ])
      const findBucket = (d: string) => weekDateRanges.find((w) => d >= w.startDate && d <= w.endDate)
      const actualByBucket = new Map<string, Map<string, number>>()
      for (const r of actualRows) {
        const b = findBucket(r.date)
        if (!b) continue
        const m = actualByBucket.get(b.id) ?? new Map<string, number>()
        m.set(r.office_id, (m.get(r.office_id) ?? 0) + r.total_turnover)
        actualByBucket.set(b.id, m)
      }
      const progByBucket = new Map<string, Map<string, number>>()
      for (const r of prognosisRows) {
        const b = findBucket(r.date)
        if (!b) continue
        const m = progByBucket.get(b.id) ?? new Map<string, number>()
        m.set(r.office_id, (m.get(r.office_id) ?? 0) + r.total_prognosis_turnover)
        progByBucket.set(b.id, m)
      }
      return weekDateRanges.map((w) => ({
        id: w.id,
        actualValues: Array.from(actualByBucket.get(w.id) ?? new Map(), ([office_id, value]) => ({ office_id, value })),
        prognosisValues: Array.from(progByBucket.get(w.id) ?? new Map(), ([office_id, value]) => ({ office_id, value })),
      }))
    },
    enabled: weekDateRanges.length > 0 && rows.length > 0,
    staleTime: 5 * 60 * 1000,
  })

  useEffect(() => {
    setWeeklyRevenueLoading(revenueQuery.isLoading || revenueQuery.isFetching)
  }, [revenueQuery.isLoading, revenueQuery.isFetching])

  useEffect(() => {
    if (!revenueQuery.data) return
    const normalize = (value?: string | null) => (value ?? '').trim().toLowerCase()
    const venueIdByName = Object.fromEntries(
      rows.map((r) => [normalize(r.venue), r.venueId])
    ) as Record<string, string>
    const nextActual: Record<string, Partial<Record<FuturePastWeekId, number>>> = {}
    const nextPrognosis: Record<string, Partial<Record<FuturePastWeekId, number>>> = {}
    const assign = (
      target: Record<string, Partial<Record<FuturePastWeekId, number>>>,
      weekId: FuturePastWeekId,
      values: Array<{ office_id: string; value: number }>
    ) => {
      for (const row of values) {
        if (typeof row.value !== 'number') continue
        const directVenueId = rows.find((r) => r.venueId === String(row.office_id))?.venueId
        const mappedName = officeNameBySummaryOfficeId[String(row.office_id)]
        const byNameVenueId = mappedName ? venueIdByName[normalize(mappedName)] : undefined
        const resolvedVenueId = directVenueId ?? byNameVenueId
        if (!resolvedVenueId) continue
        if (!target[resolvedVenueId]) target[resolvedVenueId] = {}
        target[resolvedVenueId][weekId] = row.value
      }
    }
    for (const b of revenueQuery.data) {
      assign(nextActual, b.id, b.actualValues)
      assign(nextPrognosis, b.id, b.prognosisValues)
    }
    setWeeklyActualRevenueByOffice(nextActual)
    setWeeklyPrognosisRevenueByOffice(nextPrognosis)
  }, [revenueQuery.data, rows, officeNameBySummaryOfficeId])

  // Budget prognosis (uploaded Excel): personnel costs and budget hours per venue per week
  const budgetSpanStart = weekDateRanges[0]?.startDate ?? ''
  const budgetSpanEnd = weekDateRanges[weekDateRanges.length - 1]?.endDate ?? ''
  const budgetQuery = useQuery({
    queryKey: ['fp-budget-raw', budgetSpanStart, budgetSpanEnd],
    queryFn: () => apiClient.workforce.getBudgetPrognosis(budgetSpanStart, budgetSpanEnd),
    enabled: !!budgetSpanStart && !!budgetSpanEnd,
    staleTime: 10 * 60 * 1000,
  })

  useEffect(() => {
    if (!budgetQuery.data) return
    const res = budgetQuery.data
    const next: Record<string, Partial<Record<FuturePastWeekId, { personnelCosts: number; budgetHours: number }>>> = {}
    const normalize = (value?: string | null) => (value ?? '').trim().toLowerCase()
    const venueIdByName = Object.fromEntries(rows.map((r) => [normalize(r.venue), r.venueId])) as Record<string, string>
    for (const [officeId, entries] of Object.entries(res.budget_prognosis ?? {})) {
      const resolvedVenueId =
        rows.find((r) => r.venueId === officeId)?.venueId ??
        (officeNameBySummaryOfficeId[officeId] ? venueIdByName[normalize(officeNameBySummaryOfficeId[officeId])] : undefined) ??
        officeId
      if (!entries?.length) continue
      for (const week of weekDateRanges) {
        let personnelCosts = 0
        let budgetHours = 0
        for (const e of entries) {
          const d = e.date
          if (!d || d < week.startDate || d > week.endDate) continue
          personnelCosts += Number(e.personnel_costs) || 0
          budgetHours += Number(e.budget_hours) || 0
        }
        if (personnelCosts > 0 || budgetHours > 0) {
          if (!next[resolvedVenueId]) next[resolvedVenueId] = {}
          next[resolvedVenueId][week.id] = {
            personnelCosts: Math.round(personnelCosts * 100) / 100,
            budgetHours: Math.round(budgetHours * 100) / 100,
          }
        }
      }
    }
    setWeeklyBudgetByOffice(next)
  }, [budgetQuery.data, weekDateRanges, rows, officeNameBySummaryOfficeId])

  // Planned hours per venue per week (from Planning API) with breakdown for planned hours vs budget
  const plannedQuery = useQuery({
    queryKey: ['fp-planned-raw', revenueRangeKey],
    queryFn: async () => {
      const spanStart = weekDateRanges[0]?.startDate ?? ''
      const spanEnd = weekDateRanges[weekDateRanges.length - 1]?.endDate ?? ''
      const dailyRows = await apiClient.workforce
        .getPlanningDeploymentDaily(spanStart, spanEnd)
        .catch(() => [] as Array<{
          date: string; office_id: string; office_name: string; accountant_id?: string;
          total_planned_hours: number; stagiaire_hours: number; sick_hours: number; leave_hours: number;
          standby_hours?: number; adjusted_planned_hours: number; total_worked_hours: number;
          planned_personnel_costs: number; standby_personnel_costs?: number;
        }>)
      const findBucket = (d: string) => weekDateRanges.find((w) => d >= w.startDate && d <= w.endDate)
      type Acc = { total_planned_hours: number; stagiaire_hours: number; sick_hours: number; leave_hours: number; standby_hours: number; adjusted_planned_hours: number; total_worked_hours: number; planned_personnel_costs: number; standby_personnel_costs: number; office_name: string; accountant_id?: string }
      const byBucket = new Map<string, Map<string, Acc>>()
      for (const r of dailyRows) {
        const b = findBucket(r.date)
        if (!b) continue
        const m = byBucket.get(b.id) ?? new Map<string, Acc>()
        const prev = m.get(r.office_id) ?? { total_planned_hours: 0, stagiaire_hours: 0, sick_hours: 0, leave_hours: 0, standby_hours: 0, adjusted_planned_hours: 0, total_worked_hours: 0, planned_personnel_costs: 0, standby_personnel_costs: 0, office_name: r.office_name, accountant_id: r.accountant_id }
        prev.total_planned_hours += r.total_planned_hours
        prev.stagiaire_hours += r.stagiaire_hours
        prev.sick_hours += r.sick_hours
        prev.leave_hours += r.leave_hours
        prev.standby_hours += ((r as Record<string, unknown>).standby_hours as number ?? 0)
        prev.adjusted_planned_hours += r.adjusted_planned_hours
        prev.total_worked_hours += r.total_worked_hours
        prev.planned_personnel_costs += r.planned_personnel_costs
        prev.standby_personnel_costs += ((r as Record<string, unknown>).standby_personnel_costs as number ?? 0)
        m.set(r.office_id, prev)
        byBucket.set(b.id, m)
      }
      return weekDateRanges.map((w) => ({
        id: w.id,
        offices: Array.from(byBucket.get(w.id) ?? new Map(), ([office_id, acc]) => ({
          office_id,
          office_name: acc.office_name,
          accountant_id: acc.accountant_id,
          total_planned_hours: acc.total_planned_hours,
          stagiaire_hours: acc.stagiaire_hours,
          sick_hours: acc.sick_hours,
          leave_hours: acc.leave_hours,
          standby_hours: acc.standby_hours,
          adjusted_planned_hours: acc.adjusted_planned_hours,
          total_worked_hours: acc.total_worked_hours,
          planned_personnel_costs: acc.planned_personnel_costs,
          standby_personnel_costs: acc.standby_personnel_costs,
        })),
      }))
    },
    enabled: weekDateRanges.length > 0 && rows.length > 0,
    staleTime: 5 * 60 * 1000,
  })

  useEffect(() => {
    if (!plannedQuery.data) return
    const normalize = (value?: string | null) => (value ?? '').trim().toLowerCase()
    const venueIdByName = Object.fromEntries(rows.map((r) => [normalize(r.venue), r.venueId])) as Record<string, string>
    const next: Record<string, Partial<Record<FuturePastWeekId, PlannedHoursBreakdown>>> = {}
    const nextCosts: Record<string, Partial<Record<FuturePastWeekId, PlannedCostsBreakdown>>> = {}
    for (const { id, offices } of plannedQuery.data) {
      for (const o of offices) {
        const directVenueId = rows.find((r) => r.venueId === String(o.office_id))?.venueId
        const mappedName = officeNameBySummaryOfficeId[String(o.office_id)]
        const byNameVenueId = mappedName ? venueIdByName[normalize(mappedName)] : undefined
        const resolvedVenueId = directVenueId ?? byNameVenueId
        if (!resolvedVenueId) continue
        if (!next[resolvedVenueId]) next[resolvedVenueId] = {}
        next[resolvedVenueId][id] = {
          total: o.total_planned_hours ?? 0,
          stagiaire: o.stagiaire_hours ?? 0,
          standby: o.standby_hours ?? 0,
          sick: o.sick_hours ?? 0,
          leave: o.leave_hours ?? 0,
          adjusted: o.adjusted_planned_hours ?? o.total_planned_hours ?? 0,
        }
        const costs = o.planned_personnel_costs ?? 0
        const standbyCosts = o.standby_personnel_costs ?? 0
        if (costs > 0 || standbyCosts > 0) {
          if (!nextCosts[resolvedVenueId]) nextCosts[resolvedVenueId] = {}
          nextCosts[resolvedVenueId][id] = { total: costs, standby: standbyCosts }
        }
      }
    }
    setWeeklyPlannedHoursByOffice(next)
    setWeeklyPlannedPersonnelCostsByOffice(nextCosts)
  }, [plannedQuery.data, rows, officeNameBySummaryOfficeId])

  // Actual personnel costs + worked hours for past weeks
  const pastWeeks = useMemo(() => weekDateRanges.filter((w) => w.isPast), [weekDateRanges])
  const pastRangeKey = useMemo(() => pastWeeks.map((w) => `${w.id}:${w.startDate}:${w.endDate}`).join('|'), [pastWeeks])
  const costsQuery = useQuery({
    queryKey: ['fp-actual-costs-raw', pastRangeKey],
    queryFn: async () => {
      if (pastWeeks.length === 0) return []
      const spanStart = pastWeeks[0]?.startDate ?? ''
      const spanEnd = pastWeeks[pastWeeks.length - 1]?.endDate ?? ''
      const dailyRows = await apiClient.workforce
        .getActualPersonnelCostsDaily(spanStart, spanEnd)
        .catch(() => [] as Array<{
          date: string; office_id: string; accountant_id?: string;
          actual_personnel_costs: number; actual_worked_hours: number;
          stagiaire_hours: number; sick_hours: number; leave_hours: number; adjusted_worked_hours: number;
        }>)
      const findBucket = (d: string) => pastWeeks.find((w) => d >= w.startDate && d <= w.endDate)
      type CostAcc = { costs: number; total: number; stagiaire: number; sick: number; leave: number; adjusted: number }
      const byBucket = new Map<string, Map<string, CostAcc>>()
      for (const r of dailyRows) {
        const b = findBucket(r.date)
        if (!b) continue
        const key = r.accountant_id ?? r.office_id
        const m = byBucket.get(b.id) ?? new Map<string, CostAcc>()
        const prev = m.get(key) ?? { costs: 0, total: 0, stagiaire: 0, sick: 0, leave: 0, adjusted: 0 }
        prev.costs += r.actual_personnel_costs
        prev.total += r.actual_worked_hours
        prev.stagiaire += r.stagiaire_hours
        prev.sick += r.sick_hours
        prev.leave += r.leave_hours
        prev.adjusted += r.adjusted_worked_hours
        m.set(key, prev)
        byBucket.set(b.id, m)
      }
      return pastWeeks.map((w) => {
        const m = byBucket.get(w.id) ?? new Map<string, CostAcc>()
        const costs: Record<string, number> = {}
        const hours: Record<string, { total: number; stagiaire: number; sick: number; leave: number; adjusted: number }> = {}
        for (const [key, acc] of m) {
          costs[key] = acc.costs
          hours[key] = { total: acc.total, stagiaire: acc.stagiaire, sick: acc.sick, leave: acc.leave, adjusted: acc.adjusted }
        }
        return { id: w.id, costs, hours }
      })
    },
    enabled: pastWeeks.length > 0 && rows.length > 0,
    staleTime: 5 * 60 * 1000,
  })

  useEffect(() => {
    if (!costsQuery.data) {
      if (!costsQuery.isLoading && pastWeeks.length === 0) {
        setWeeklyActualPersonnelCostsByOffice({})
        setWeeklyActualWorkedHoursByOffice({})
      }
      return
    }
    const nextCosts: Record<string, Partial<Record<FuturePastWeekId, number>>> = {}
    const nextHours: Record<string, Partial<Record<FuturePastWeekId, WorkedHoursBreakdown>>> = {}
    for (const { id, costs, hours } of costsQuery.data) {
      for (const [officeId, costValue] of Object.entries(costs)) {
        const resolvedVenueId = rows.find((r) => r.venueId === officeId)?.venueId
        if (!resolvedVenueId) continue
        if (!nextCosts[resolvedVenueId]) nextCosts[resolvedVenueId] = {}
        nextCosts[resolvedVenueId][id] = costValue
      }
      for (const [officeId, bd] of Object.entries(hours)) {
        const resolvedVenueId = rows.find((r) => r.venueId === officeId)?.venueId
        if (!resolvedVenueId) continue
        if (!nextHours[resolvedVenueId]) nextHours[resolvedVenueId] = {}
        nextHours[resolvedVenueId][id] = {
          total: bd.total ?? 0,
          stagiaire: bd.stagiaire ?? 0,
          sick: bd.sick ?? 0,
          leave: bd.leave ?? 0,
          adjusted: bd.adjusted ?? 0,
        }
      }
    }
    setWeeklyActualPersonnelCostsByOffice(nextCosts)
    setWeeklyActualWorkedHoursByOffice(nextHours)
  }, [costsQuery.data, rows, pastWeeks.length, costsQuery.isLoading])

  const formatCurrency = (n: number) =>
    new Intl.NumberFormat('nl-NL', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(n)

  const isDaily = viewMode === 'daily'
  const cellClass = isDaily
    ? 'px-1 py-0.5 border border-border text-right text-[10px] font-medium whitespace-nowrap'
    : 'p-2 border border-border text-right text-xs font-medium'
  const fmtCompact = (n: number) => {
    if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(1)}k`
    return n.toFixed(0)
  }

  const metricKeys = timeGroups.flatMap((w) =>
    metricsForGroup(w.isPast).map((m) => `${w.id}-${m.id}`)
  )

  const sortedRows = useMemo(() => {
    if (viewMode === 'daily') {
      const daysAbovePrognosis = (venueId: string) => {
        let count = 0
        for (const g of timeGroups) {
          const actual = weeklyActualRevenueByOffice[venueId]?.[g.id]
          const prognosis = weeklyPrognosisRevenueByOffice[venueId]?.[g.id]
          if (typeof actual === 'number' && typeof prognosis === 'number' && actual > prognosis) {
            count++
          }
        }
        return count
      }
      return [...rows].sort((a, b) => {
        const regionCmp = a.region.localeCompare(b.region)
        if (regionCmp !== 0) return regionCmp
        return daysAbovePrognosis(b.venueId) - daysAbovePrognosis(a.venueId)
      })
    }
    const revenueForSort = (venueId: string) => {
      const rev = weeklyActualRevenueByOffice[venueId]?.prev1
      return typeof rev === 'number' ? rev : -1
    }
    return [...rows].sort((a, b) => {
      const regionCmp = a.region.localeCompare(b.region)
      if (regionCmp !== 0) return regionCmp
      return revenueForSort(b.venueId) - revenueForSort(a.venueId)
    })
  }, [rows, weeklyActualRevenueByOffice, weeklyPrognosisRevenueByOffice, viewMode, timeGroups])

  const rowsWithCells = sortedRows.map((r) => ({
    ...r,
    cells: metricKeys.map((k) => ({ key: k })),
  }))

  const loadingRows = Array.from({ length: 8 }).map((_, idx) => ({
    key: `loading-row-${idx}`,
    cells: metricKeys.map((k) => ({ key: `${idx}-${k}` })),
  }))

  const groupHeaderBaseClass =
    'p-2 text-center border border-border text-white font-semibold'
  const verledenHeaderClass = `${groupHeaderBaseClass} bg-zinc-600/95`
  const hedenHeaderClass = `${groupHeaderBaseClass} bg-primary/95 text-primary-foreground`
  const weekHeaderClass = 'p-2 text-center border border-border bg-primary/85 text-primary-foreground'
  const metricHeaderClass = 'p-2 text-center border border-border bg-primary/70 text-primary-foreground text-xs'

  const regionColorByName = useMemo(() => {
    const hashToHue = (input: string): number => {
      let hash = 0
      for (let i = 0; i < input.length; i += 1) {
        hash = ((hash << 5) - hash + input.charCodeAt(i)) | 0
      }
      return Math.abs(hash) % 360
    }

    const regions = Array.from(new Set(rows.map((r) => r.region)))
    return Object.fromEntries(
      regions.map((region) => {
        const hue = hashToHue(region || 'unknown-region')
        // Keep saturation/lightness stable so all region badges fit dark theme.
        return [region, `hsl(${hue} 58% 38%)`]
      })
    ) as Record<string, string>
  }, [rows])
  const regionCount = useMemo(() => new Set(rows.map((r) => r.region)).size, [rows])

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={onBack}
          className="shrink-0"
          aria-label={t('dashboard.analysis.back', 'Back')}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h2 className="text-xl font-semibold">
            {t('dashboard.analysis.futurePast.title', 'Labor Costs %')}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t('dashboard.analysis.futurePast.subtitle', 'Weekly historical and forecast comparison by venue')}
          </p>
        </div>
      </div>

      <div className="text-sm text-muted-foreground">
        {officesLoading
          ? t('dashboard.analysis.futurePast.loadingVenues', 'Loading venues...')
          : t('dashboard.analysis.futurePast.venuesSummary', '{{count}} venues across {{regions}} regions')
              .replace('{{count}}', String(rows.length))
              .replace('{{regions}}', String(regionCount))}
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="inline-flex items-center gap-2">
                {viewMode === 'weekly'
                  ? t('dashboard.analysis.futurePast.gridTitle', 'Weekly matrix')
                  : viewMode === 'daily'
                    ? t('dashboard.analysis.futurePast.gridTitleDaily', 'Daily matrix')
                    : t('dashboard.analysis.futurePast.gridTitleMonthly', 'Monthly matrix')}
                <span
                  className="inline-flex text-muted-foreground"
                  title={t('dashboard.analysis.futurePast.gridDesc', 'Past: revenue = actuals, personnel costs % = actual costs (hours × salary) / actual revenue × 100, hours vs budget = actual worked hours / budget. Present: revenue = prognosis, personnel costs % = planned costs (planned hours × salary) / prognosis revenue × 100, hours vs budget = planned hours / budget.')}
                >
                  <Info className="h-4 w-4" />
                </span>
              </CardTitle>
              <CardDescription>
                {t('dashboard.analysis.futurePast.gridDescShort', 'How revenue, personnel costs % and planned hours are calculated.')}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant={excludeStandby ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => setExcludeStandby((v) => !v)}
                aria-pressed={excludeStandby}
                title={excludeStandby
                  ? t('dashboard.analysis.futurePast.includeStandby', 'Include standby shifts in planned hours')
                  : t('dashboard.analysis.futurePast.excludeStandby', 'Exclude standby shifts from planned hours')}
              >
                {excludeStandby
                  ? t('dashboard.analysis.futurePast.standbyExcluded', 'Standby excluded')
                  : t('dashboard.analysis.futurePast.excludeStandbyBtn', 'Exclude standby')}
              </Button>
              <div className="flex items-center gap-1 rounded-lg border border-border bg-muted p-1">
                {(['daily', 'weekly', 'monthly'] as ViewMode[]).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => setViewMode(mode)}
                    className={cn(
                      'px-3 py-1.5 text-xs font-medium rounded-md transition-colors',
                      viewMode === mode
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {mode === 'daily'
                      ? t('dashboard.analysis.futurePast.viewDaily', 'Daily')
                      : mode === 'weekly'
                        ? t('dashboard.analysis.futurePast.viewWeekly', 'Weekly')
                        : t('dashboard.analysis.futurePast.viewMonthly', 'Monthly')}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className={cn('w-full text-sm border-collapse', viewMode === 'daily' ? 'min-w-[4800px]' : 'min-w-[1700px]')}>
              <thead>
                {(() => {
                  const headerRowSpan = viewMode === 'daily' ? 4 : 3
                  const dailyWeekSpans = viewMode === 'daily'
                    ? (() => {
                        const spans: Array<{ weekLabel: string; count: number; isPast: boolean }> = []
                        for (const g of timeGroups) {
                          const wl = g.weekLabel ?? ''
                          if (spans.length > 0 && spans[spans.length - 1].weekLabel === wl) {
                            spans[spans.length - 1].count++
                          } else {
                            spans.push({ weekLabel: wl, count: 1, isPast: g.isPast })
                          }
                        }
                        return spans
                      })()
                    : []

                  const regionVenueThClass = 'p-2 text-left border border-border bg-indigo-800 text-white'
                  return (
                    <>
                      <tr>
                        <th
                          rowSpan={headerRowSpan}
                          className={`${regionVenueThClass} w-[80px] min-w-[80px] max-w-[80px] sticky left-0 z-20`}
                          style={{ verticalAlign: 'top' }}
                        >
                          {t('dashboard.analysis.futurePast.region', 'Region')}
                        </th>
                        <th
                          rowSpan={headerRowSpan}
                          className={`${regionVenueThClass} sticky left-[80px] z-20`}
                          style={{ verticalAlign: 'top' }}
                        >
                          {t('dashboard.analysis.futurePast.venue', 'Venue')}
                        </th>
                        {verledenColSpan > 0 && (
                          <th colSpan={verledenColSpan} className={verledenHeaderClass}>
                            {t('dashboard.analysis.futurePast.groups.past', 'Past')}
                          </th>
                        )}
                        {hedenColSpan > 0 && (
                          <th colSpan={hedenColSpan} className={hedenHeaderClass}>
                            {t('dashboard.analysis.futurePast.groups.present', 'Present')}
                          </th>
                        )}
                      </tr>
                      {viewMode === 'daily' && (
                        <tr>
                          {dailyWeekSpans.map((ws, idx) => (
                            <th
                              key={`week-span-${idx}`}
                              colSpan={ws.count * metricsForGroup(ws.isPast).length}
                              className={ws.isPast ? verledenHeaderClass : hedenHeaderClass}
                              style={{ opacity: 0.85 }}
                            >
                              {ws.weekLabel}
                            </th>
                          ))}
                        </tr>
                      )}
                      <tr>
                        {timeGroups.map((group) => (
                          <th key={group.id} colSpan={metricsForGroup(group.isPast).length} className={cn(weekHeaderClass, viewMode === 'daily' && 'text-[10px] px-1')}>
                            {group.label}
                          </th>
                        ))}
                      </tr>
                      <tr>
                        {timeGroups.flatMap((group) =>
                          metricsForGroup(group.isPast).map((metric) => (
                            <th key={`${group.id}-${metric.id}`} className={cn(metricHeaderClass, viewMode === 'daily' && 'text-[9px] px-0.5')}>
                              <div className="inline-flex items-center gap-0.5">
                                <span>{viewMode === 'daily' ? metric.label.charAt(0) : metric.label}</span>
                                {metric.tooltip && viewMode !== 'daily' ? (
                                  <span className="inline-flex" title={metric.tooltip}>
                                    <Info className="h-3.5 w-3.5 text-primary-foreground/80" />
                                  </span>
                                ) : null}
                              </div>
                            </th>
                          ))
                        )}
                      </tr>
                    </>
                  )
                })()}
              </thead>
              <tbody>
                {officesLoading ? (
                  loadingRows.map((row) => (
                    <tr key={row.key}>
                      <td className="p-2 border border-border"><Skeleton className="h-4 w-20" /></td>
                      <td className="p-2 border border-border"><Skeleton className="h-4 w-40" /></td>
                      {row.cells.map((cell) => (
                        <td key={cell.key} className="p-2 border border-border">
                          <Skeleton className="h-4 w-full" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={2 + totalMetricColumns} className="p-4 border border-border text-center text-muted-foreground">
                      {officesError
                        ? t('dashboard.analysis.futurePast.loadError', 'Could not load venues')
                        : t('dashboard.analysis.futurePast.noVenues', 'No venues found')}
                    </td>
                  </tr>
                ) : (
                  rowsWithCells.map((r) => (
                    <tr key={r.venueId}>
                      <td
                        className="p-2 border border-border font-semibold text-white sticky left-0 z-10 w-[80px] min-w-[80px] max-w-[80px]"
                        style={{ backgroundColor: regionColorByName[r.region] ?? 'hsl(220 10% 35%)' }}
                      >
                        {r.region}
                      </td>
                      <td className="p-2 border border-border font-medium sticky left-[80px] z-10 bg-background">{r.venue}</td>
                      {                      timeGroups.flatMap((group) =>
                        metricsForGroup(group.isPast).map((metric) => {
                          const cellKey = `${group.id}-${metric.id}`
                          if (metric.id === 'turnoverVsBudget') {
                            const actual = weeklyActualRevenueByOffice[r.venueId]?.[group.id]
                            const prognosis = weeklyPrognosisRevenueByOffice[r.venueId]?.[group.id]
                            if (weeklyRevenueLoading) {
                              return (
                                <td key={`${r.venueId}-${cellKey}`} className={cellClass}>
                                  ...
                                </td>
                              )
                            }
                            if (typeof actual === 'number' && typeof prognosis === 'number' && prognosis > 0) {
                              const devPct = ((actual - prognosis) / prognosis) * 100
                              const devStr = `${devPct >= 0 ? '+' : ''}${devPct.toFixed(0)}%`
                              const label = isDaily ? `${fmtCompact(actual)}/${fmtCompact(prognosis)} (${devStr})` : `${formatCurrency(actual)} / ${formatCurrency(prognosis)} (${devStr})`
                              const isAbove = actual > prognosis
                              const isBelow = actual < prognosis
                              return (
                                <td key={`${r.venueId}-${cellKey}`} className={cellClass} title={`${formatCurrency(actual)} / ${formatCurrency(prognosis)} (${devStr})`}>
                                  {isBelow ? (
                                    <span className="inline-flex items-center rounded-full bg-red-600/20 text-red-400 px-2 py-0.5 text-xs font-semibold">{label}</span>
                                  ) : isAbove ? (
                                    <span className="inline-flex items-center rounded-full bg-emerald-600/20 text-emerald-400 px-2 py-0.5 text-xs font-semibold">{label}</span>
                                  ) : label}
                                </td>
                              )
                            }
                            if (typeof actual === 'number') {
                              return (
                                <td key={`${r.venueId}-${cellKey}`} className={cellClass}>
                                  {isDaily ? fmtCompact(actual) : formatCurrency(actual)} / —
                                </td>
                              )
                            }
                            if (typeof prognosis === 'number') {
                              return (
                                <td key={`${r.venueId}-${cellKey}`} className={cellClass}>
                                  — / {isDaily ? fmtCompact(prognosis) : formatCurrency(prognosis)}
                                </td>
                              )
                            }
                            return (
                              <td key={`${r.venueId}-${cellKey}`} className={cellClass}>
                                —
                              </td>
                            )
                          }
                          if (metric.id === 'personnelCostsPct') {
                            const isPast = pastGroupIds.has(group.id)
                            const revenue = isPast
                              ? (weeklyActualRevenueByOffice[r.venueId]?.[group.id] ?? null)
                              : (weeklyPrognosisRevenueByOffice[r.venueId]?.[group.id] ?? null)
                            const costsBd = weeklyPlannedPersonnelCostsByOffice[r.venueId]?.[group.id]
                            const rawPlannedCosts = costsBd ? costsBd.total : null
                            const standbyDeduction = (excludeStandby && costsBd) ? costsBd.standby : 0
                            const personnelCosts = isPast
                              ? (weeklyActualPersonnelCostsByOffice[r.venueId]?.[group.id] ?? null)
                              : (typeof rawPlannedCosts === 'number' ? rawPlannedCosts - standbyDeduction : null)
                            const pct =
                              typeof revenue === 'number' && revenue > 0 && typeof personnelCosts === 'number' && personnelCosts >= 0
                                ? (personnelCosts / revenue) * 100
                                : null
                            const isHigh = pct !== null && pct > 20
                            const buildCostTooltip = () => {
                              const lines: string[] = []
                              if (isPast) {
                                lines.push(t('dashboard.analysis.futurePast.costBreakdown.actualCosts', 'Actual personnel costs') + `: €${typeof personnelCosts === 'number' ? personnelCosts.toLocaleString('nl-NL', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) : '—'}`)
                                lines.push(t('dashboard.analysis.futurePast.costBreakdown.actualRevenue', 'Actual revenue') + `: €${typeof revenue === 'number' ? revenue.toLocaleString('nl-NL', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) : '—'}`)
                              } else {
                                lines.push(t('dashboard.analysis.futurePast.costBreakdown.plannedCosts', 'Planned personnel costs') + `: €${typeof personnelCosts === 'number' ? personnelCosts.toLocaleString('nl-NL', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) : '—'}`)
                                if (excludeStandby && standbyDeduction > 0) {
                                  lines.push(t('dashboard.analysis.futurePast.costBreakdown.standbyExcluded', 'Standby costs excluded') + `: −€${standbyDeduction.toLocaleString('nl-NL', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`)
                                }
                                lines.push(t('dashboard.analysis.futurePast.costBreakdown.prognosisRevenue', 'Prognosis revenue') + `: €${typeof revenue === 'number' ? revenue.toLocaleString('nl-NL', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) : '—'}`)
                              }
                              if (pct !== null) {
                                lines.push(`= ${pct.toFixed(1)}%`)
                              }
                              return lines.join('\n')
                            }
                            return (
                              <td key={`${r.venueId}-${cellKey}`} className={cn(cellClass, 'cursor-help')} title={buildCostTooltip()}>
                                {pct !== null ? (
                                  isHigh ? (
                                    <span className="inline-flex items-center rounded-full bg-red-600/20 text-red-400 px-2 py-0.5 text-xs font-semibold">
                                      {pct.toFixed(1)}%
                                    </span>
                                  ) : (
                                    `${pct.toFixed(1)}%`
                                  )
                                ) : '—'}
                              </td>
                            )
                          }
                          if (metric.id === 'plannedHoursVsBudget') {
                            const isPastWeek = pastGroupIds.has(group.id)
                            const budget = weeklyBudgetByOffice[r.venueId]?.[group.id]
                            const budgetHours = budget?.budgetHours ?? 0

                            if (isPastWeek) {
                              // Past: actual worked hours vs budget (with breakdown tooltip)
                              const workedBd = weeklyActualWorkedHoursByOffice[r.venueId]?.[group.id]
                              const actualHours = workedBd?.adjusted ?? null
                              const buildWorkedTooltip = () => {
                                if (!workedBd) return undefined
                                const parts: string[] = [
                                  `${t('dashboard.analysis.futurePast.workedBreakdown.total', 'Total worked')}: ${workedBd.total.toFixed(0)}h`,
                                ]
                                if (workedBd.stagiaire > 0) parts.push(`− ${t('dashboard.analysis.futurePast.plannedBreakdown.stagiaire', 'Stagiaire')}: ${workedBd.stagiaire.toFixed(0)}h`)
                                if (workedBd.sick > 0) parts.push(`− ${t('dashboard.analysis.futurePast.plannedBreakdown.sick', 'Sick')}: ${workedBd.sick.toFixed(0)}h`)
                                if (workedBd.leave > 0) parts.push(`− ${t('dashboard.analysis.futurePast.plannedBreakdown.leave', 'Leave')}: ${workedBd.leave.toFixed(0)}h`)
                                parts.push(`= ${t('dashboard.analysis.futurePast.workedBreakdown.adjusted', 'Adjusted worked')}: ${workedBd.adjusted.toFixed(0)}h`)
                                return parts.join('\n')
                              }
                              if (typeof actualHours === 'number' && budgetHours > 0) {
                                const devPct = ((actualHours - budgetHours) / budgetHours) * 100
                                const devStr = `${devPct >= 0 ? '+' : ''}${devPct.toFixed(0)}%`
                                const label = isDaily ? `${actualHours.toFixed(0)}/${budgetHours.toFixed(0)} (${devStr})` : `${actualHours.toFixed(0)} / ${budgetHours.toFixed(0)} h (${devStr})`
                                const isOver = actualHours > budgetHours
                                const isUnder = actualHours < budgetHours
                                return (
                                  <td key={`${r.venueId}-${cellKey}`} className={cn(cellClass, 'cursor-help')} title={buildWorkedTooltip()}>
                                    {isOver ? (
                                      <span className="inline-flex items-center rounded-full bg-red-600/20 text-red-400 px-2 py-0.5 text-xs font-semibold">{label}</span>
                                    ) : isUnder ? (
                                      <span className="inline-flex items-center rounded-full bg-emerald-600/20 text-emerald-400 px-2 py-0.5 text-xs font-semibold">{label}</span>
                                    ) : label}
                                  </td>
                                )
                              }
                              if (typeof actualHours === 'number') {
                                return (
                                  <td key={`${r.venueId}-${cellKey}`} className={cn(cellClass, 'cursor-help')} title={buildWorkedTooltip()}>
                                    {actualHours.toFixed(0)} / —{isDaily ? '' : ' h'}
                                  </td>
                                )
                              }
                              if (budgetHours > 0) {
                                return (
                                  <td key={`${r.venueId}-${cellKey}`} className={cellClass}>
                                    — / {budgetHours.toFixed(0)}{isDaily ? '' : ' h'}
                                  </td>
                                )
                              }
                            } else {
                              // Present/future: planned hours vs budget
                              const breakdown = weeklyPlannedHoursByOffice[r.venueId]?.[group.id]
                              const standbyDeduction = excludeStandby ? (breakdown?.standby ?? 0) : 0
                              const plannedHours = breakdown ? (breakdown.adjusted - standbyDeduction) : null
                              const buildTooltip = () => {
                                if (!breakdown) return undefined
                                const parts: string[] = [
                                  `${t('dashboard.analysis.futurePast.plannedBreakdown.total', 'Total planned')}: ${breakdown.total.toFixed(0)}h`,
                                ]
                                if (breakdown.stagiaire > 0) parts.push(`− ${t('dashboard.analysis.futurePast.plannedBreakdown.stagiaire', 'Stagiaire')}: ${breakdown.stagiaire.toFixed(0)}h`)
                                if (breakdown.sick > 0) parts.push(`− ${t('dashboard.analysis.futurePast.plannedBreakdown.sick', 'Sick')}: ${breakdown.sick.toFixed(0)}h`)
                                if (breakdown.leave > 0) parts.push(`− ${t('dashboard.analysis.futurePast.plannedBreakdown.leave', 'Leave')}: ${breakdown.leave.toFixed(0)}h`)
                                if (excludeStandby && breakdown.standby > 0) parts.push(`− ${t('dashboard.analysis.futurePast.plannedBreakdown.standby', 'Standby')}: ${breakdown.standby.toFixed(0)}h`)
                                const adjLabel = excludeStandby ? (breakdown.adjusted - standbyDeduction).toFixed(0) : breakdown.adjusted.toFixed(0)
                                parts.push(`= ${t('dashboard.analysis.futurePast.plannedBreakdown.adjusted', 'Adjusted planned')}: ${adjLabel}h`)
                                return parts.join('\n')
                              }

                              if (typeof plannedHours === 'number' && budgetHours > 0) {
                                const devPct = ((plannedHours - budgetHours) / budgetHours) * 100
                                const devStr = `${devPct >= 0 ? '+' : ''}${devPct.toFixed(0)}%`
                                const label = isDaily ? `${plannedHours.toFixed(0)}/${budgetHours.toFixed(0)} (${devStr})` : `${plannedHours.toFixed(0)} / ${budgetHours.toFixed(0)} h (${devStr})`
                                const isOver = plannedHours > budgetHours
                                const isUnder = plannedHours < budgetHours
                                return (
                                  <td key={`${r.venueId}-${cellKey}`} className={cn(cellClass, 'cursor-help')} title={buildTooltip()}>
                                    {isOver ? (
                                      <span className="inline-flex items-center rounded-full bg-red-600/20 text-red-400 px-2 py-0.5 text-xs font-semibold">{label}</span>
                                    ) : isUnder ? (
                                      <span className="inline-flex items-center rounded-full bg-emerald-600/20 text-emerald-400 px-2 py-0.5 text-xs font-semibold">{label}</span>
                                    ) : label}
                                  </td>
                                )
                              }
                              if (typeof plannedHours === 'number') {
                                return (
                                  <td key={`${r.venueId}-${cellKey}`} className={cn(cellClass, 'cursor-help')} title={buildTooltip()}>
                                    {plannedHours.toFixed(0)} / —{isDaily ? '' : ' h'}
                                  </td>
                                )
                              }
                              if (budgetHours > 0) {
                                return (
                                  <td key={`${r.venueId}-${cellKey}`} className={cellClass}>
                                    — / {budgetHours.toFixed(0)}{isDaily ? '' : ' h'}
                                  </td>
                                )
                              }
                            }
                            return (
                              <td key={`${r.venueId}-${cellKey}`} className={cellClass}>
                                —
                              </td>
                            )
                          }
                          if (metric.id === 'efficiencyGap') {
                            const actualRevenue = weeklyActualRevenueByOffice[r.venueId]?.[group.id] ?? null
                            const prognosisRevenue = weeklyPrognosisRevenueByOffice[r.venueId]?.[group.id] ?? null
                            const workedBd = weeklyActualWorkedHoursByOffice[r.venueId]?.[group.id]
                            const actualHours = workedBd?.adjusted ?? null
                            const budget = weeklyBudgetByOffice[r.venueId]?.[group.id]
                            const budgetHours = budget?.budgetHours ?? 0

                            if (
                              typeof actualRevenue === 'number' && typeof prognosisRevenue === 'number' && prognosisRevenue > 0 &&
                              typeof actualHours === 'number' && budgetHours > 0
                            ) {
                              const revDev = ((actualRevenue - prognosisRevenue) / prognosisRevenue) * 100
                              const hrsDev = ((actualHours - budgetHours) / budgetHours) * 100
                              const gap = revDev - hrsDev
                              const sign = gap >= 0 ? '+' : ''
                              const label = `${sign}${gap.toFixed(1)}pp`
                              const tooltipText = `${t('dashboard.analysis.futurePast.metrics.turnoverVsBudget', 'Revenue')}: ${revDev >= 0 ? '+' : ''}${revDev.toFixed(1)}% | ${t('dashboard.analysis.futurePast.metrics.hoursVsBudget', 'Hours vs budget')}: ${hrsDev >= 0 ? '+' : ''}${hrsDev.toFixed(1)}% | ${t('dashboard.analysis.futurePast.metrics.efficiencyGap', 'Eff. Gap')}: ${sign}${gap.toFixed(1)}pp`
                              return (
                                <td key={`${r.venueId}-${cellKey}`} className={cn(cellClass, 'cursor-help')} title={tooltipText}>
                                  {gap < 0 ? (
                                    <span className="inline-flex items-center rounded-full bg-red-600/20 text-red-400 px-2 py-0.5 text-xs font-semibold">{label}</span>
                                  ) : gap > 0 ? (
                                    <span className="inline-flex items-center rounded-full bg-emerald-600/20 text-emerald-400 px-2 py-0.5 text-xs font-semibold">{label}</span>
                                  ) : (
                                    <span className="text-xs">{label}</span>
                                  )}
                                </td>
                              )
                            }
                            return (
                              <td key={`${r.venueId}-${cellKey}`} className={cellClass}>
                                —
                              </td>
                            )
                          }
                          return (
                            <td key={`${r.venueId}-${cellKey}`} className="p-2 border border-border">
                              <div className="h-2 rounded bg-muted">
                                <div className="h-2 w-0 rounded bg-primary" />
                              </div>
                            </td>
                          )
                        })
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function getSegmentFromPathname(pathname: string | null): { activeTab: StaffInsightsTab; analysisSubView: AnalysisSubView } {
  if (!pathname || !pathname.startsWith(STAFF_INSIGHTS_BASE)) {
    return { activeTab: 'overview', analysisSubView: 'overview' }
  }
  const rest = pathname.slice(STAFF_INSIGHTS_BASE.length).replace(/^\/+/, '') || 'overview'
  const first = rest.split('/')[0]
  const second = rest.split('/')[1]
  const activeTab: StaffInsightsTab =
    first === '' || first === 'overview' ? 'overview'
    : first === 'labor-costs' || first === 'future-past' ? 'futurePast'
    : first === 'employees' ? 'employees'
    : first === 'departments' ? 'departments'
    : first === 'sickness-leave' ? 'sicknessLeave'
    : first === 'analysis' ? 'analysis'
    : 'overview'
  const analysisSubView: AnalysisSubView =
    activeTab !== 'analysis' ? 'overview'
    : !second ? 'overview'
    : (second === 'compliance' ? 'compliance'
      : second === 'planning' ? 'planning'
      : second === 'descriptives' ? 'descriptives'
      : second === 'productivity' ? 'productivity'
      : second === 'stability' ? 'stability'
      : second === 'administration' ? 'administration'
      : second === 'hr' ? 'hr'
      : second === 'staff-mix' ? 'staff-mix'
      : second === 'tvt' ? 'tvt'
      : 'overview') as AnalysisSubView
  return { activeTab, analysisSubView }
}

export function StaffInsightsView() {
  const { t } = useTranslation()
  const pathname = usePathname()
  const router = useRouter()
  const { startDate, endDate, handleDateChange } = useStaffInsightsDateRange()
  const { activeTab, analysisSubView } = useMemo(
    () => getSegmentFromPathname(pathname),
    [pathname]
  )

  // State for data
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [employees, setEmployees] = useState<Employee[]>([])
  const [departments, setDepartments] = useState<Department[]>([])
  const [offices, setOffices] = useState<WorkforceOfficeWithRegion[]>([])
  const [sickness, setSickness] = useState<Sickness[]>([])
  const [leave, setLeave] = useState<Leave[]>([])
  const [employeeLookup, setEmployeeLookup] = useState<Employee[]>([]) // for Sickness/Leave tab name resolution
  const [sicknessFilter, setSicknessFilter] = useState<'all' | 'currentlySick' | 'wasSick'>('all')
  const [employeesOfficeFilter, setEmployeesOfficeFilter] = useState<string>('')
  const [employeesDepartmentFilter, setEmployeesDepartmentFilter] = useState<string>('')
  const [employeesFunctionFilter, setEmployeesFunctionFilter] = useState<string>('')
  const [statsLoading, setStatsLoading] = useState(true)
  const [employeesLoading, setEmployeesLoading] = useState(true)
  const [departmentsLoading, setDepartmentsLoading] = useState(true)
  const [officesLoading, setOfficesLoading] = useState(false)
  const [sicknessLoading, setSicknessLoading] = useState(true)
  const [leaveLoading, setLeaveLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Analysis overview: pillar scores from real analytics (when on analysis overview tab)
  type OverviewPillarScores = {
    descriptives: number
    productivity: number
    planning: number
    administration: number
    stability: number
    compliance: number
  }
  const [overviewPillarScores, setOverviewPillarScores] = useState<OverviewPillarScores | null>(null)
  const [overviewPillarScoresLoading, setOverviewPillarScoresLoading] = useState(false)

  const getEmployeeName = (employeeId: string) => {
    const emp = employeeLookup.find((e) => e.id === employeeId) || employees.find((e) => e.id === employeeId)
    if (!emp) return employeeId
    return `${emp.first_name || ''} ${emp.insertion ? `${emp.insertion} ` : ''}${emp.last_name || ''}`.trim() || employeeId
  }

  // Overview: fetch stats, departments, recent employees, active sickness (only when Overview tab is active or on mount)
  // Use allSettled so one failing request (e.g. 503) doesn't prevent showing stats when dashboard stats succeed (async job + poll)
  useEffect(() => {
    if (activeTab !== 'overview') return
    setError(null)
    setStatsLoading(true)
    setEmployeesLoading(true)
    setDepartmentsLoading(true)
    setSicknessLoading(true)
    const fetchOverview = async () => {
      const results = await Promise.allSettled([
        apiClient.workforce.getDashboardStats(startDate, endDate),
        apiClient.workforce.getEmployees(startDate, endDate, 25, 0),
        apiClient.workforce.getDepartments(),
        apiClient.workforce.getOffices(),
        apiClient.workforce.getSickness(startDate, endDate, false), // all sickness in period so widget matches KPI
      ])
      const [statsResult, employeesResult, departmentsResult, officesResult, sicknessResult] = results

      if (statsResult.status === 'fulfilled') {
        const statsData = statsResult.value
        setStats({
          totalEmployees: statsData.total_employees,
          activeEmployees: statsData.active_employees,
          newHiresThisMonth: statsData.new_hires_this_month,
          sickLeaveCount: statsData.sick_leave_count,
          sickLeavePercentage: statsData.sick_leave_percentage,
          totalDepartments: statsData.total_departments,
          totalTeams: statsData.total_teams,
          pendingLeaveRequests: statsData.pending_leave_requests,
          averageContractHours: statsData.average_contract_hours,
        })
      } else {
        console.error('Failed to fetch dashboard stats:', statsResult.reason)
      }
      if (employeesResult.status === 'fulfilled') {
        setEmployees(employeesResult.value.employees)
      } else {
        console.error('Failed to fetch employees:', employeesResult.reason)
      }
      if (departmentsResult.status === 'fulfilled') {
        setDepartments(departmentsResult.value.departments)
      } else {
        console.error('Failed to fetch departments:', departmentsResult.reason)
      }
      if (officesResult.status === 'fulfilled') {
        setOffices(officesResult.value.offices)
      } else {
        console.error('Failed to fetch offices:', officesResult.reason)
      }
      if (sicknessResult.status === 'fulfilled') {
        setSickness(sicknessResult.value.sickness)
      } else {
        console.error('Failed to fetch sickness:', sicknessResult.reason)
      }

      const failed: string[] = []
      if (statsResult.status === 'rejected') failed.push('stats')
      if (employeesResult.status === 'rejected') failed.push('employees')
      if (departmentsResult.status === 'rejected') failed.push('departments')
      if (officesResult.status === 'rejected') failed.push('offices')
      if (sicknessResult.status === 'rejected') failed.push('sickness')
      if (failed.length > 0) {
        const firstReason = [statsResult, employeesResult, departmentsResult, officesResult, sicknessResult]
          .find((r): r is PromiseRejectedResult => r.status === 'rejected')
        setError(`Failed to load: ${failed.join(', ')}. ${firstReason?.reason != null ? String(firstReason.reason) : ''}`)
      }

      setStatsLoading(false)
      setEmployeesLoading(false)
      setDepartmentsLoading(false)
      setSicknessLoading(false)
    }
    fetchOverview()
  }, [activeTab, startDate, endDate])

  // Employees tab: fetch offices, departments, and employees active in service as of endDate (respects date filter)
  const EMPLOYEES_TAB_PAGE_SIZE = 100
  const EMPLOYEES_TAB_MAX_PAGES = 20 // cap at 2000 employees
  useEffect(() => {
    if (activeTab !== 'employees') return
    setError(null)
    setEmployeesLoading(true)
    setDepartmentsLoading(true)
    setOfficesLoading(true)
    const fetchEmployeesTab = async () => {
      try {
        const [officesRes, deptRes] = await Promise.all([
          apiClient.workforce.getOffices(),
          apiClient.workforce.getDepartments(),
        ])
        setOffices(officesRes.offices)
        setDepartments(deptRes.departments)
        // Fetch employees active in service as of endDate so the list respects the date filter
        const allEmployees: Employee[] = []
        for (let page = 0; page < EMPLOYEES_TAB_MAX_PAGES; page++) {
          const res = await apiClient.workforce.getEmployees(
            undefined,
            undefined,
            EMPLOYEES_TAB_PAGE_SIZE,
            page * EMPLOYEES_TAB_PAGE_SIZE,
            undefined,
            undefined,
            endDate // active_as_of_date: same definition as dashboard "active in service as of"
          )
          allEmployees.push(...res.employees)
          if (res.employees.length < EMPLOYEES_TAB_PAGE_SIZE) break
        }
        setEmployees(allEmployees)
      } catch (err) {
        console.error('Failed to fetch employees tab:', err)
        setError(err instanceof Error ? err.message : 'Failed to load employees')
      } finally {
        setEmployeesLoading(false)
        setDepartmentsLoading(false)
        setOfficesLoading(false)
      }
    }
    fetchEmployeesTab()
  }, [activeTab, startDate, endDate])

  // Departments tab: use data already loaded in overview; if not loaded yet, fetch departments + offices
  useEffect(() => {
    if (activeTab !== 'departments') return
    if (departments.length > 0 && offices.length > 0) return // already have from overview
    setError(null)
    setDepartmentsLoading(true)
    setOfficesLoading(true)
    const fetchDepartmentsAndOffices = async () => {
      try {
        const [deptRes, officesRes] = await Promise.all([
          apiClient.workforce.getDepartments(),
          apiClient.workforce.getOffices(),
        ])
        setDepartments(deptRes.departments)
        setOffices(officesRes.offices)
      } catch (err) {
        console.error('Failed to fetch departments/offices:', err)
        setError(err instanceof Error ? err.message : 'Failed to load departments')
      } finally {
        setDepartmentsLoading(false)
        setOfficesLoading(false)
      }
    }
    fetchDepartmentsAndOffices()
  }, [activeTab]) // eslint-disable-line react-hooks/exhaustive-deps -- only run when tab switches

  // Compliance sub-view: employees active in service as of endDate (same definition as "total employees active in service as of"). Paginate to load full set with Vog/Bhv/Soc.Hyg/Sleutelhouder.
  const COMPLIANCE_PAGE_SIZE = 100
  useEffect(() => {
    if (activeTab !== 'analysis' || analysisSubView !== 'compliance') return
    setError(null)
    const fetchForCompliance = async () => {
      try {
        const all: Employee[] = []
        let offset = 0
        let page: Awaited<ReturnType<typeof apiClient.workforce.getEmployees>>
        do {
          page = await apiClient.workforce.getEmployees(
            undefined,
            undefined,
            COMPLIANCE_PAGE_SIZE,
            offset,
            undefined,
            undefined,
            endDate
          )
          all.push(...page.employees)
          offset += COMPLIANCE_PAGE_SIZE
        } while (page.employees.length === COMPLIANCE_PAGE_SIZE)
        setEmployees(all)
      } catch (err) {
        console.error('Failed to fetch employees for compliance:', err)
        setError(err instanceof Error ? err.message : 'Failed to load compliance data')
      }
    }
    fetchForCompliance()
  }, [activeTab, analysisSubView, endDate]) // eslint-disable-line react-hooks/exhaustive-deps -- refetch when date filter (endDate) or compliance view changes

  // Sickness/Leave tab (combined): fetch leave + sickness + departments + offices, then employees in pages for name lookup
  const EMPLOYEE_PAGE_SIZE = 100
  const EMPLOYEE_MAX_PAGES = 10 // cap at 1000 employees for lookup

  useEffect(() => {
    if (activeTab !== 'sicknessLeave') return
    setError(null)
    setLeaveLoading(true)
    setSicknessLoading(true)
    setDepartmentsLoading(true)
    setOfficesLoading(true)
    const fetchSicknessLeave = async () => {
      try {
        const [leaveRes, sicknessRes, deptRes, officesRes] = await Promise.all([
          apiClient.workforce.getLeave(startDate, endDate),
          apiClient.workforce.getSickness(startDate, endDate, false),
          apiClient.workforce.getDepartments(),
          apiClient.workforce.getOffices(),
        ])
        setLeave(leaveRes.leave)
        setSickness(sicknessRes.sickness)
        setDepartments(deptRes.departments)
        setOffices(officesRes.offices)

        // Fetch employees in pages (API max 100 per request) for name resolution
        const allEmployees: Employee[] = []
        for (let page = 0; page < EMPLOYEE_MAX_PAGES; page++) {
          const offset = page * EMPLOYEE_PAGE_SIZE
          const res = await apiClient.workforce.getEmployees(startDate, endDate, EMPLOYEE_PAGE_SIZE, offset)
          allEmployees.push(...res.employees)
          if (res.employees.length < EMPLOYEE_PAGE_SIZE) break
        }
        setEmployeeLookup(allEmployees)
      } catch (err) {
        console.error('Failed to fetch sickness/leave:', err)
        setError(err instanceof Error ? err.message : 'Failed to load data')
      } finally {
        setLeaveLoading(false)
        setSicknessLoading(false)
        setDepartmentsLoading(false)
        setOfficesLoading(false)
      }
    }
    fetchSicknessLeave()
  }, [activeTab, startDate, endDate])

  // Analysis overview: fetch analytics to compute pillar scores (descriptives, productivity, planning, stability, administration)
  useEffect(() => {
    if (activeTab !== 'analysis' || analysisSubView !== 'overview') {
      setOverviewPillarScores(null)
      return
    }
    setOverviewPillarScoresLoading(true)
    setOverviewPillarScores(null)
    const fetchOverviewAnalytics = async () => {
      try {
        const [planningRes, officesRes, stabilityRes, hrRes, summariesRes, prognosisRes, complianceEmployeesRes] = await Promise.allSettled([
          apiClient.workforce.getPlanningDeployment(startDate, endDate),
          apiClient.workforce.getAnalyticsOffices(startDate, endDate),
          apiClient.workforce.getAnalyticsStability(startDate, endDate),
          apiClient.workforce.getAnalyticsHrControlSummary(endDate),
          apiClient.workforce.getAnalyticsSummaries(startDate, endDate),
          apiClient.workforce.getAnalyticsPrognosisSummaries(startDate, endDate),
          (async () => {
            const all: Employee[] = []
            const pageSize = 100
            const maxPages = 30
            for (let page = 0; page < maxPages; page++) {
              const res = await apiClient.workforce.getEmployees(
                undefined,
                undefined,
                pageSize,
                page * pageSize,
                undefined,
                undefined,
                endDate,
              )
              all.push(...(res.employees ?? []))
              if ((res.employees ?? []).length < pageSize) break
            }
            return all
          })(),
        ])
        const planning = planningRes.status === 'fulfilled' ? planningRes.value : []
        const offices = officesRes.status === 'fulfilled' ? officesRes.value.offices : []
        const stability = stabilityRes.status === 'fulfilled' ? stabilityRes.value : null
        const hrSummary = hrRes.status === 'fulfilled' ? hrRes.value : []
        const summaries = summariesRes.status === 'fulfilled' ? summariesRes.value.summaries : []
        const prognosisSummaries = prognosisRes.status === 'fulfilled' ? prognosisRes.value.summaries : []
        const complianceEmployees = complianceEmployeesRes.status === 'fulfilled' ? complianceEmployeesRes.value : []

        const planningOffices = planning as PlanningDeploymentOffice[]
        const effs = planningOffices
          .map((o) => o.planning_efficiency)
          .filter((e): e is number => e != null)
        const avgPlanningEfficiency = effs.length ? effs.reduce((a, b) => a + b, 0) / effs.length : 0

        const avgOutOfHours =
          offices.length > 0
            ? offices.reduce((s, o) => s + (o.out_of_hours_percentage ?? 0), 0) / offices.length
            : 0
        const descriptivesScore = Math.round(Math.max(0, 100 - avgOutOfHours))

        const planningWithinBandCount = planningOffices.filter((o) => {
          if (!o.total_planned_hours || o.total_planned_hours <= 0) return true
          const variancePct = ((o.total_worked_hours - o.total_planned_hours) / o.total_planned_hours) * 100
          return Math.abs(variancePct) <= 20
        }).length
        const planningScore =
          planningOffices.length > 0
            ? Math.round((planningWithinBandCount / planningOffices.length) * 100)
            : 75

        const totalTurnover = summaries.reduce((sum, row) => sum + (row.total_turnover ?? 0), 0)
        const totalPrognosisTurnover = prognosisSummaries.reduce((sum, row) => sum + (row.total_prognosis_turnover ?? 0), 0)
        const benchmarkScore =
          totalTurnover > 0 && totalPrognosisTurnover > 0
            ? (totalTurnover / totalPrognosisTurnover) * 100
            : null
        const productivityScore = Math.round(
          Math.max(0, Math.min(100, benchmarkScore ?? avgPlanningEfficiency))
        )

        const stabilityOffices = stability?.offices ?? []
        const stabilityScores = stabilityOffices.map((o) => o.stability_score).filter((n): n is number => typeof n === 'number')
        const stabilityScore =
          stabilityScores.length > 0
            ? Math.round(stabilityScores.reduce((a, b) => a + b, 0) / stabilityScores.length)
            : 82

        const hrScores = hrSummary.map((o) => o.completeness_score).filter((n): n is number => typeof n === 'number')
        const administrationScore =
          hrScores.length > 0 ? Math.round(hrScores.reduce((a, b) => a + b, 0) / hrScores.length) : 75

        const activeComplianceEmployees = complianceEmployees.filter((e) => e.status === 'active')
        const complianceTotal = activeComplianceEmployees.length
        const complianceScore =
          complianceTotal > 0
            ? Math.round((
                (activeComplianceEmployees.filter((e) => hasValidCertification(e.vog ?? e.vog_date)).length / complianceTotal) * 100 +
                (activeComplianceEmployees.filter((e) => hasValidCertification(e.bhv)).length / complianceTotal) * 100 +
                (activeComplianceEmployees.filter((e) => hasValidCertification(e.sociale_hygiene)).length / complianceTotal) * 100
              ) / 3)
            : 100

        setOverviewPillarScores({
          descriptives: descriptivesScore,
          productivity: productivityScore,
          planning: planningScore,
          administration: administrationScore,
          stability: stabilityScore,
          compliance: complianceScore,
        })
      } catch (err) {
        console.error('Failed to fetch analysis overview analytics:', err)
      } finally {
        setOverviewPillarScoresLoading(false)
      }
    }
    fetchOverviewAnalytics()
  }, [activeTab, analysisSubView, startDate, endDate])

  // Employees tab: filter by office -> department -> function; derive count per job function
  const normalizeText = (v?: string | null) => (v ?? '').trim().toLowerCase()
  const selectedOfficeMeta = useMemo(() => {
    if (!employeesOfficeFilter) return null
    const byId = offices.find((o) => String(o.office_id) === employeesOfficeFilter)
    if (byId) {
      return { officeId: String(byId.office_id), officeName: normalizeText(byId.name) }
    }
    if (employeesOfficeFilter.startsWith('name:')) {
      return { officeId: '', officeName: employeesOfficeFilter.slice(5) }
    }
    return { officeId: employeesOfficeFilter, officeName: '' }
  }, [employeesOfficeFilter, offices])

  const employeesBaseFiltered = useMemo(() => {
    if (activeTab !== 'employees') return []
    return employees.filter((emp) => {
      if (selectedOfficeMeta) {
        const officeId = String(emp.office_id ?? '')
        const officeName = normalizeText(emp.office_name)
        const officeMatchesById = selectedOfficeMeta.officeId !== '' && officeId === selectedOfficeMeta.officeId
        const officeMatchesByName = selectedOfficeMeta.officeName !== '' && officeName === selectedOfficeMeta.officeName
        if (!officeMatchesById && !officeMatchesByName) return false
      }
      if (employeesDepartmentFilter && emp.department_id !== employeesDepartmentFilter) return false
      return true
    })
  }, [activeTab, employees, selectedOfficeMeta, employeesDepartmentFilter])

  const employeesCountByFunction = useMemo(() => {
    const map = new Map<string, number>()
    employeesBaseFiltered.forEach((emp) => {
      const fn = emp.function?.trim() || 'Unknown'
      map.set(fn, (map.get(fn) ?? 0) + 1)
    })
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1])
  }, [employeesBaseFiltered])

  const employeesFiltered = useMemo(() => {
    if (!employeesFunctionFilter) return employeesBaseFiltered
    return employeesBaseFiltered.filter((emp) => (emp.function?.trim() || 'Unknown') === employeesFunctionFilter)
  }, [employeesBaseFiltered, employeesFunctionFilter])

  const employeesOfficeOptions = useMemo(() => {
    const byKey = new Map<string, string>()
    for (const emp of employees) {
      const id = String(emp.office_id ?? '')
      const name = (emp.office_name ?? '').trim()
      if (id) {
        const officeName = offices.find((o) => String(o.office_id) === id)?.name ?? name ?? id
        byKey.set(id, officeName || id)
      } else if (name) {
        byKey.set(`name:${name.toLowerCase()}`, name)
      }
    }
    return Array.from(byKey.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label))
  }, [employees, offices])

  const departmentsForOffice = useMemo(() => {
    if (!employeesOfficeFilter) return departments
    return departments.filter((d) => {
      const dOfficeId = String(d.office_id ?? '')
      const dOfficeName = normalizeText((d as any).office_name)
      if (selectedOfficeMeta?.officeId && dOfficeId === selectedOfficeMeta.officeId) return true
      if (selectedOfficeMeta?.officeName && dOfficeName === selectedOfficeMeta.officeName) return true
      return false
    })
  }, [departments, employeesOfficeFilter, selectedOfficeMeta])

  const goToAnalysis = (sub?: string) => {
    router.push(sub ? `${STAFF_INSIGHTS_BASE}/analysis/${sub}` : `${STAFF_INSIGHTS_BASE}/analysis`)
  }
  const goBackToAnalysis = () => router.push(`${STAFF_INSIGHTS_BASE}/analysis`)
  const goToOverview = () => router.push(`${STAFF_INSIGHTS_BASE}/overview`)

  return (
    <div className="space-y-6">
      {/* Error message */}
      {error && (
        <div className="rounded-md bg-red-50 dark:bg-red-900/20 p-4 text-red-800 dark:text-red-200">
          <p className="text-sm font-medium">{error}</p>
        </div>
      )}

      {/* Overview tab */}
      {activeTab === 'overview' && (
        <>
      {/* KPI Cards */}
      <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-4">
        <KPICard
          title={t('dashboard.kpis.totalEmployees')}
          value={stats?.totalEmployees ?? 0}
          subtitle={endDate ? t('dashboard.kpis.activeInServiceAsOf', 'active in service as of {{date}}', { date: endDate }) : t('dashboard.kpis.activeInService')}
          icon={Users}
          isLoading={statsLoading}
        />
        <KPICard
          title={t('dashboard.kpis.newHires')}
          value={stats?.newHiresThisMonth ?? 0}
          subtitle={startDate && endDate ? `${startDate} – ${endDate}` : t('dashboard.kpis.inPeriod')}
          icon={UserPlus}
          isLoading={statsLoading}
        />
        <KPICard
          title={t('dashboard.kpis.sicknessRate')}
          value={`${stats?.sickLeavePercentage?.toFixed(1) ?? 0}%`}
          subtitle={`${stats?.sickLeaveCount ?? 0} ${t('dashboard.kpis.sickInPeriod')}`}
          icon={CalendarX}
          isLoading={statsLoading}
        />
        <KPICard
          title={t('dashboard.kpis.leaveRequests')}
          value={stats?.pendingLeaveRequests ?? 0}
          subtitle={t('dashboard.kpis.pendingApproval')}
          icon={FileCheck}
          isLoading={statsLoading}
        />
      </div>

      {/* Main content grid */}
      <div className="grid gap-6 grid-cols-1 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-lg font-medium">{t('dashboard.sections.departmentDistribution')}</CardTitle>
            <Building2 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <DepartmentDistribution departments={departments} isLoading={departmentsLoading} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-lg font-medium">{t('dashboard.sections.recentEmployees')}</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <RecentEmployeesList employees={employees} isLoading={employeesLoading} />
          </CardContent>
        </Card>
      </div>

      {/* Bottom grid */}
      <div className="grid gap-6 grid-cols-1 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-lg font-medium">{t('dashboard.sections.activeSickness')}</CardTitle>
            <CalendarX className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <SicknessOverview
              sickness={sickness.filter(isCurrentlySick)}
              isLoading={sicknessLoading}
              getDepartmentName={(did) => departments.find((d) => d.id === did)?.name ?? did ?? '—'}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-lg font-medium">{t('dashboard.sections.quickStats')}</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-md bg-muted/50 p-4">
                <p className="text-2xl font-semibold">{stats?.totalDepartments ?? 0}</p>
                <p className="text-xs text-muted-foreground">{t('dashboard.sections.departments')}</p>
              </div>
              <div className="rounded-md bg-muted/50 p-4">
                <p className="text-2xl font-semibold">{stats?.totalTeams ?? 0}</p>
                <p className="text-xs text-muted-foreground">{t('dashboard.sections.teams')}</p>
              </div>
              <div className="rounded-md bg-muted/50 p-4">
                <p className="text-2xl font-semibold">
                  {stats?.averageContractHours?.toFixed(0) ?? 0}
                </p>
                <p className="text-xs text-muted-foreground">{t('dashboard.kpis.avgContractHours')}</p>
              </div>
              <div className="rounded-md bg-muted/50 p-4">
                <p className="text-2xl font-semibold">{stats?.activeEmployees ?? 0}</p>
                <p className="text-xs text-muted-foreground">{t('dashboard.sections.activeContracts')}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
        </>
      )}

      {activeTab === 'futurePast' && (
        <FuturePastAnalysisView
          onBack={goToOverview}
          t={(key, fallback) => t(key, fallback ?? '')}
        />
      )}

      {/* Employees tab: filters (office, department), count per job function, full list */}
      {activeTab === 'employees' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">{t('dashboard.tabs.employees', 'Employees')}</CardTitle>
            <p className="text-sm text-muted-foreground mt-1">
              {t('dashboard.employees.activePersonnelSubtitle', 'Current active personnel — filter by office and department, view count by job function.')}
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Filters: Office then Department */}
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex flex-col gap-1.5 min-w-[180px]">
                <label className="text-xs font-medium text-muted-foreground">
                  {t('dashboard.filters.office', 'Office')}
                </label>
                <Select
                  value={employeesOfficeFilter || 'all'}
                  onValueChange={(v) => {
                    setEmployeesOfficeFilter(v === 'all' ? '' : v)
                    setEmployeesDepartmentFilter('')
                    setEmployeesFunctionFilter('')
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t('dashboard.filters.allOffices', 'All offices')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t('dashboard.filters.allOffices', 'All offices')}</SelectItem>
                    {employeesOfficeOptions.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5 min-w-[180px]">
                <label className="text-xs font-medium text-muted-foreground">
                  {t('dashboard.filters.department', 'Department')}
                </label>
                <Select
                  value={employeesDepartmentFilter || 'all'}
                  onValueChange={(v) => {
                    setEmployeesDepartmentFilter(v === 'all' ? '' : v)
                    setEmployeesFunctionFilter('')
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t('dashboard.filters.allDepartments', 'All departments')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t('dashboard.filters.allDepartments', 'All departments')}</SelectItem>
                    {departmentsForOffice.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Count per job function */}
            {!employeesLoading && employeesCountByFunction.length > 0 && (
              <div className="rounded-md border bg-muted/30 p-3">
                <p className="text-xs font-medium text-muted-foreground mb-2">
                  {t('dashboard.employees.countByFunction', 'Count by job function')}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setEmployeesFunctionFilter('')}
                    className={cn(
                      'inline-flex items-center rounded-md border px-2 py-0.5 text-xs transition-colors',
                      employeesFunctionFilter === ''
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-secondary text-secondary-foreground border-border hover:bg-secondary/80'
                    )}
                  >
                    {t('dashboard.filters.all', 'All')}: {employeesBaseFiltered.length}
                  </button>
                  {employeesCountByFunction.map(([fn, count]) => (
                    <button
                      key={fn}
                      type="button"
                      onClick={() => setEmployeesFunctionFilter((prev) => (prev === fn ? '' : fn))}
                      className={cn(
                        'inline-flex items-center rounded-md border px-2 py-0.5 text-xs transition-colors',
                        employeesFunctionFilter === fn
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-secondary text-secondary-foreground border-border hover:bg-secondary/80'
                      )}
                    >
                      {fn}: {count}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Employee list */}
            {employeesLoading || departmentsLoading || officesLoading ? (
              <div className="space-y-3">
                {[1, 2, 3, 4, 5, 6, 7].map((i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : employeesFiltered.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">
                {employees.length === 0
                  ? t('dashboard.messages.noRecentEmployees')
                  : t('dashboard.messages.noEmployeesMatchFilter', 'No employees match the selected filters')}
              </p>
            ) : (
              <div className="max-h-[60vh] overflow-y-auto scrollbar-dark">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-muted/80 backdrop-blur z-10">
                    <tr className="border-b">
                      <th className="text-left py-2 px-2 font-medium">{t('dashboard.table.nameOrVenue', 'Name / Venue')}</th>
                      <th className="text-left py-2 px-2 font-medium">{t('dashboard.table.department', 'Department')}</th>
                      <th className="text-left py-2 px-2 font-medium">{t('dashboard.table.function', 'Function')}</th>
                      <th className="text-left py-2 px-2 font-medium">{t('dashboard.table.startDate', 'Start date')}</th>
                      <th className="text-left py-2 px-2 font-medium">{t('dashboard.table.personnelNo', 'Personnel no.')}</th>
                      <th className="text-left py-2 px-2 font-medium">{t('dashboard.table.status', 'Status')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employeesFiltered.map((emp) => (
                      <tr key={emp.id} className="border-b border-border/50 hover:bg-muted/30">
                        <td className="py-2 px-2">
                          {emp.office_name ?? (offices.find((o) => o.office_id === emp.office_id)?.name) ?? '—'}
                        </td>
                        <td className="py-2 px-2 text-muted-foreground">{emp.department_name || '—'}</td>
                        <td className="py-2 px-2 text-muted-foreground">{emp.function || '—'}</td>
                        <td className="py-2 px-2 text-muted-foreground">{emp.start_date || '—'}</td>
                        <td className="py-2 px-2 text-muted-foreground">{emp.personnel_number || '—'}</td>
                        <td className="py-2 px-2">
                          <span className={emp.status === 'active' ? 'text-green-600 dark:text-green-400' : 'text-muted-foreground'}>
                            {emp.status === 'active' ? t('dashboard.messages.active') : t('dashboard.messages.inactive')}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Departments tab: grouped by region, then offices with name (not id) and coloured icons */}
      {activeTab === 'departments' && (
        <div className="space-y-6">
          {(departmentsLoading || officesLoading) ? (
            <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <Card key={i}>
                  <CardHeader>
                    <Skeleton className="h-5 w-32" />
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-3/4" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (() => {
            const officeLookup = new Map(offices.map((o) => [o.office_id, o]))
            const byOffice = departments.reduce<Record<string, Department[]>>((acc, d) => {
              const oid = d.office_id || 'unknown'
              if (!acc[oid]) acc[oid] = []
              acc[oid].push(d)
              return acc
            }, {})
            // Group office IDs by region (region from offices; use "Other" when missing)
            const otherLabel = t('dashboard.region.other', 'Other')
            const byRegion: Record<string, string[]> = {}
            Object.keys(byOffice).forEach((oid) => {
              const office = officeLookup.get(oid)
              const region = (office?.region && office.region.trim()) ? office.region.trim() : otherLabel
              if (!byRegion[region]) byRegion[region] = []
              byRegion[region].push(oid)
            })
            const sortedRegions = Object.keys(byRegion).sort((a, b) => {
              if (a === otherLabel) return 1
              if (b === otherLabel) return -1
              return a.localeCompare(b)
            })
            const officeColors = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3', 'bg-chart-4', 'bg-chart-5']
            let colorIndex = 0
            if (sortedRegions.length === 0) {
              return (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <Building2 className="h-10 w-10 text-muted-foreground/50 mb-2" />
                  <p className="text-sm text-muted-foreground">{t('dashboard.messages.noDepartments')}</p>
                </div>
              )
            }
            return (
              <div className="space-y-8">
                {sortedRegions.map((region) => (
                  <div key={region}>
                    <h3 className="text-sm font-semibold text-muted-foreground mb-3">{region}</h3>
                    <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
                      {byRegion[region].map((officeId) => {
                        const depts = byOffice[officeId] ?? []
                        // Use de-hashed office name only; never show internal UUID to user
                        const resolvedName = depts[0]?.office_name ?? officeLookup.get(officeId)?.name
                        const officeName = resolvedName?.trim() ? resolvedName : t('dashboard.messages.unknownOffice', 'Office')
                        const colorClass = officeColors[colorIndex % officeColors.length]
                        colorIndex += 1
                        return (
                          <Card key={officeId}>
                            <CardHeader className="pb-2">
                              <CardTitle className="text-base flex items-center gap-3">
                                <div
                                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-white ${colorClass}`}
                                >
                                  <Building2 className="h-5 w-5" />
                                </div>
                                {officeName}
                              </CardTitle>
                            </CardHeader>
                            <CardContent>
                              <ul className="space-y-2">
                                {depts.map((dept) => (
                                  <li
                                    key={dept.id}
                                    className="flex items-center justify-between text-sm py-1 border-b border-border/50 last:border-0"
                                  >
                                    <span className="font-medium truncate">{dept.name}</span>
                                    <span className="text-muted-foreground shrink-0 ml-2">{dept.employee_count ?? 0}</span>
                                  </li>
                                ))}
                              </ul>
                            </CardContent>
                          </Card>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )
          })()}
        </div>
      )}

      {/* Sickness/Leave tab (combined, mockup leave.tsx): summary cards + inner Verlof | Ziekte tabs */}
      {activeTab === 'sicknessLeave' && (
        <div className="space-y-6">
          {/* Summary cards */}
          {(leaveLoading || sicknessLoading) ? (
            <div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <Card key={i}>
                  <CardContent className="p-4">
                    <Skeleton className="h-10 w-10 rounded-md mb-2" />
                    <Skeleton className="h-8 w-12" />
                    <Skeleton className="h-4 w-32" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (() => {
            // Reference date = filter end date for "on leave" and "out of office" cards
            const refDate = endDate
            const onLeaveAsOfEndDate = leave.filter((l) => isOnLeaveOnDate(l, refDate))
            const sickAsOfEndDate = sickness.filter((s) => isSickOnDate(s, refDate))
            const onLeaveIds = new Set(onLeaveAsOfEndDate.map((l) => l.employee_id))
            const sickIds = new Set(sickAsOfEndDate.map((s) => s.employee_id))
            const outOfOfficeIds = new Set([...sickIds, ...onLeaveIds])

            // All three cards use filter end date: sick/on leave where period includes ref date (end in future or ongoing)
            const currentlySickCount = sickIds.size
            const currentlyOnLeaveCount = onLeaveIds.size
            const outOfOfficeCount = outOfOfficeIds.size

            return (
            <div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
              <Card>
                <CardContent className="p-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-md bg-red-100 dark:bg-red-900/30">
                      <CalendarX className="h-5 w-5 text-red-600 dark:text-red-400" />
                    </div>
                    <div>
                      <p className="text-2xl font-semibold">{currentlySickCount}</p>
                      <p className="text-xs text-muted-foreground">{t('dashboard.leaveSummary.currentlySick', 'Currently sick')}</p>
                      <p className="text-[10px] text-muted-foreground/80">{t('dashboard.leaveSummary.asOfEndDate', 'As of filter end date')}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-md bg-green-100 dark:bg-green-900/30">
                      <CalendarDays className="h-5 w-5 text-green-600 dark:text-green-400" />
                    </div>
                    <div>
                      <p className="text-2xl font-semibold">{currentlyOnLeaveCount}</p>
                      <p className="text-xs text-muted-foreground">{t('dashboard.leaveSummary.currentlyOnLeave', 'Currently on leave')}</p>
                      <p className="text-[10px] text-muted-foreground/80">{t('dashboard.leaveSummary.asOfEndDate', 'As of filter end date')}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-md bg-amber-100 dark:bg-amber-900/30">
                      <UserCheck className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                    </div>
                    <div>
                      <p className="text-2xl font-semibold">{outOfOfficeCount}</p>
                      <p className="text-xs text-muted-foreground">{t('dashboard.leaveSummary.outOfOffice', 'Out of office')}</p>
                      <p className="text-[10px] text-muted-foreground/80">{t('dashboard.leaveSummary.asOfEndDate', 'As of filter end date')}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
            )
          })()}

          <Tabs defaultValue="leave" className="w-full">
            <TabsList>
              <TabsTrigger value="leave">
                <CalendarDays className="h-4 w-4 mr-2" />
                {t('dashboard.tabs.leave', 'Leave')}
              </TabsTrigger>
              <TabsTrigger value="sickness">
                <CalendarX className="h-4 w-4 mr-2" />
                {t('dashboard.tabs.sickness', 'Sickness')}
              </TabsTrigger>
            </TabsList>
            <TabsContent value="leave" className="mt-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">{t('dashboard.tabs.leave', 'Leave')}</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="min-w-[150px]">{t('dashboard.table.employee', 'Employee')}</TableHead>
                          <TableHead>{t('dashboard.table.venue', 'Venue')}</TableHead>
                          <TableHead>{t('dashboard.table.department', 'Department')}</TableHead>
                          <TableHead>{t('dashboard.table.startDate', 'Start date')}</TableHead>
                          <TableHead>{t('dashboard.table.endDate', 'End date')}</TableHead>
                          <TableHead>{t('dashboard.table.days', 'Days')}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {leaveLoading ? (
                          [1, 2, 3, 4, 5].map((i) => (
                            <TableRow key={i}>
                              <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                              <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                              <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                              <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                              <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                              <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                            </TableRow>
                          ))
                        ) : leave.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                              {t('dashboard.messages.noLeaveRecords', 'No employees currently on leave')}
                            </TableCell>
                          </TableRow>
                        ) : (() => {
                          const officeNameFallback = (oid: string | undefined) => offices.find((o) => o.office_id === oid)?.name ?? (oid ?? '—')
                          const deptName = (did: string | undefined) => departments.find((d) => d.id === did)?.name ?? (did ?? '—')
                          return leave.map((l) => (
                            <TableRow key={l.id}>
                              <TableCell className="font-medium">{l.employee_display_name ?? getEmployeeName(l.employee_id)}</TableCell>
                              <TableCell className="text-muted-foreground">{l.office_name ?? officeNameFallback(l.office_id)}</TableCell>
                              <TableCell className="text-muted-foreground">{deptName(l.department_id)}</TableCell>
                              <TableCell className="text-muted-foreground">{l.start_date}</TableCell>
                              <TableCell className="text-muted-foreground">{l.end_date}</TableCell>
                              <TableCell>{formatLeaveDaysHours(l)}</TableCell>
                            </TableRow>
                          ))
                        })()}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
            <TabsContent value="sickness" className="mt-4">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2">
                  <CardTitle className="text-lg">{t('dashboard.tabs.sickness', 'Sickness')}</CardTitle>
                  <select
                    value={sicknessFilter}
                    onChange={(e) => setSicknessFilter(e.target.value as 'all' | 'currentlySick' | 'wasSick')}
                    className="rounded-md border border-input bg-background px-3 py-1.5 text-sm"
                  >
                    <option value="all">{t('dashboard.sicknessFilter.all', 'All')}</option>
                    <option value="currentlySick">{t('dashboard.sicknessFilter.currentlySick', 'Currently sick')}</option>
                    <option value="wasSick">{t('dashboard.sicknessFilter.wasSick', 'Was sick')}</option>
                  </select>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="min-w-[150px]">{t('dashboard.table.employee', 'Employee')}</TableHead>
                          <TableHead>{t('dashboard.table.venue', 'Venue')}</TableHead>
                          <TableHead>{t('dashboard.table.department', 'Department')}</TableHead>
                          <TableHead>{t('dashboard.table.type', 'Type')}</TableHead>
                          <TableHead>{t('dashboard.table.startDate', 'Start date')}</TableHead>
                          <TableHead>{t('dashboard.table.endDate', 'End date')}</TableHead>
                          <TableHead>{t('dashboard.table.days', 'Days')}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {sicknessLoading ? (
                          [1, 2, 3, 4, 5].map((i) => (
                            <TableRow key={i}>
                              <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                              <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                              <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                              <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                              <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                              <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                              <TableCell><Skeleton className="h-4 w-12" /></TableCell>
                            </TableRow>
                          ))
                        ) : (() => {
                          const filtered = sicknessFilter === 'all'
                            ? sickness
                            : sicknessFilter === 'currentlySick'
                            ? sickness.filter(isCurrentlySick)
                            : sickness.filter((s) => !isCurrentlySick(s))
                          const officeNameFallback = (oid: string | undefined) => offices.find((o) => o.office_id === oid)?.name ?? (oid ?? '—')
                          const deptName = (did: string | undefined) => departments.find((d) => d.id === did)?.name ?? (did ?? '—')
                          if (filtered.length === 0) {
                            return (
                              <TableRow>
                                <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                                  {t('dashboard.messages.noSicknessRecords', 'No sickness records in period')}
                                </TableCell>
                              </TableRow>
                            )
                          }
                          return filtered.map((s) => (
                            <TableRow key={s.id}>
                              <TableCell className="font-medium">{s.employee_display_name ?? getEmployeeName(s.employee_id)}</TableCell>
                              <TableCell className="text-muted-foreground">{s.office_name ?? officeNameFallback(s.office_id)}</TableCell>
                              <TableCell className="text-muted-foreground">{deptName(s.department_id)}</TableCell>
                              <TableCell>
                                <Badge variant="outline">{s.type_name || t('dashboard.messages.sickness')}</Badge>
                              </TableCell>
                              <TableCell className="text-muted-foreground">{s.start_date}</TableCell>
                              <TableCell className="text-muted-foreground">
                                {s.end_date ?? (
                                  <span className="text-red-600 dark:text-red-400">{t('dashboard.statusBadge.ongoing', 'Ongoing')}</span>
                                )}
                              </TableCell>
                              <TableCell>{s.days != null ? `${s.days}d` : '—'}</TableCell>
                            </TableRow>
                          ))
                        })()}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      )}

      {/* Analysis tab: pillar grid, Compliance dashboard, or placeholder pillar views */}
      {activeTab === 'analysis' && (
        <div className="space-y-6">
          {analysisSubView === 'compliance' ? (
            <ComplianceDashboard
              employees={employees}
              departments={departments}
              startDate={startDate}
              endDate={endDate}
              onBack={goBackToAnalysis}
              onDateChange={handleDateChange}
              t={(key, fallbackOrOptions) =>
                typeof fallbackOrOptions === 'object' && fallbackOrOptions !== null
                  ? t(key, fallbackOrOptions)
                  : t(key, fallbackOrOptions as string)}
            />
          ) : analysisSubView === 'planning' ? (
            <PlanningDeploymentView
              onBack={goBackToAnalysis}
              startDate={startDate}
              endDate={endDate}
              onDateChange={handleDateChange}
              t={(key, fallback) => t(key, fallback ?? '')}
            />
          ) : analysisSubView === 'productivity' ? (
            <ProductivityView
              onBack={goBackToAnalysis}
              startDate={startDate}
              endDate={endDate}
              onDateChange={handleDateChange}
              t={(key, fallback) => t(key, fallback ?? '')}
            />
          ) : analysisSubView === 'descriptives' ? (
            <DescriptivesView
              onBack={goBackToAnalysis}
              startDate={startDate}
              endDate={endDate}
              onDateChange={handleDateChange}
              t={(key, fallback) => t(key, fallback ?? '')}
            />
          ) : analysisSubView === 'stability' ? (
            <StabilityView
              onBack={goBackToAnalysis}
              startDate={startDate}
              endDate={endDate}
              onDateChange={handleDateChange}
              t={(key, fallback) => t(key, fallback ?? '')}
            />
          ) : analysisSubView === 'administration' ? (
            <AdministrationView
              onBack={goBackToAnalysis}
              startDate={startDate}
              endDate={endDate}
              onDateChange={handleDateChange}
              t={(key, fallback) => t(key, fallback ?? '')}
            />
          ) : analysisSubView === 'staff-mix' ? (
            <StaffMixPage
              onBack={goBackToAnalysis}
              startDate={startDate}
              endDate={endDate}
              onDateChange={handleDateChange}
            />
          ) : analysisSubView === 'tvt' ? (
            <TvTPage
              onBack={goBackToAnalysis}
            />
          ) : PILLAR_PLACEHOLDER_VIEWS.includes(analysisSubView) ? (
            <AnalysisPillarPlaceholder
              pillarId={analysisSubView as PillarViewId}
              onBack={goBackToAnalysis}
              startDate={startDate}
              endDate={endDate}
              onDateChange={handleDateChange}
              t={(key, fallback) => t(key, fallback ?? '')}
              activeEmployeesCount={employees.filter((e) => e.status === 'active').length}
            />
          ) : (
            <>
              <div>
                <h2 className="text-lg font-semibold">{t('dashboard.analysis.title', 'Analysis overview')}</h2>
                <p className="text-sm text-muted-foreground">{t('dashboard.analysis.subtitle', 'Scores per pillar and risk locations')}</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {(
                  [
                    { key: 'descriptives', route: 'descriptives', icon: AlertTriangle, descriptionKey: 'dashboard.analysis.descriptives', fallbackScore: 72 },
                    { key: 'productivity', route: 'productivity', icon: TrendingUp, descriptionKey: 'dashboard.analysis.productivity', fallbackScore: 68 },
                    { key: 'planning', route: 'planning', icon: Calendar, descriptionKey: 'dashboard.analysis.planning', fallbackScore: 75 },
                    { key: 'administration', route: 'administration', icon: UserCheck, descriptionKey: 'dashboard.analysis.administration', fallbackScore: 75 },
                    { key: 'stability', route: 'stability', icon: Users, descriptionKey: 'dashboard.analysis.stability', fallbackScore: 82 },
                    { key: 'compliance', route: 'compliance', icon: Shield, descriptionKey: 'dashboard.analysis.compliance', fallbackScore: 88 },
                    { key: 'staff-mix', route: 'staff-mix', icon: Sliders, descriptionKey: 'dashboard.analysis.staffMix', fallbackScore: 70 },
                    { key: 'tvt', route: 'tvt', icon: Clock, descriptionKey: 'dashboard.analysis.tvt', fallbackScore: 75, label: 'TvT', description: 'Over & under hours analysis' },
                  ] as const
                ).map(({ key, route, icon: Icon, descriptionKey, fallbackScore, ...rest }) => {
                  const score = (overviewPillarScores as Record<string, number> | null)?.[key] ?? fallbackScore
                  const status = getPillarScoreStatus(score)
                  const displayLabel = 'label' in rest ? (rest as { label: string }).label : undefined
                  const displayDescription = 'description' in rest ? (rest as { description: string }).description : undefined
                  return (
                    <Card
                      key={key}
                      className="hover:bg-muted/50 transition-colors cursor-pointer"
                      onClick={() => goToAnalysis(route)}
                    >
                      <CardContent className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <Icon className="h-4 w-4 text-muted-foreground" />
                              <span className="font-medium">{displayLabel ?? t(`dashboard.analysis.pillars.${key}`, key)}</span>
                            </div>
                            <p className="text-sm text-muted-foreground mb-3">
                              {displayDescription ?? t(descriptionKey, '')}
                            </p>
                            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                              <span>{t('dashboard.analysis.viewDetails', 'View details')}</span>
                              <ArrowRight className="h-3 w-3" />
                            </div>
                          </div>
                          {overviewPillarScoresLoading ? (
                            <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
                          ) : (
                            <PillarScoreIndicator status={status} />
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** Root route /staff-insights: redirect to /overview so sub-routes are used */
export default function StaffInsightsRootPage() {
  const router = useRouter()
  useEffect(() => {
    router.replace(`${STAFF_INSIGHTS_BASE}/overview`)
  }, [router])
  return null
}