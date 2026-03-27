'use client'

/**
 * HR Dashboard
 * Headcount, contract expiry, onboarding pipeline, salary overview.
 * Permission: hr-overview.read
 */

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Users, Calendar, ClipboardList, DollarSign, Loader2 } from 'lucide-react'

export default function HRDashboardPage() {
  const { hasPermission } = usePermissions()
  const canRead = hasPermission('hr-overview.read')
  const ALL_VENUES_VALUE = 'all'
  const [venueFilter, setVenueFilter] = useState<string>(ALL_VENUES_VALUE)
  const [daysAhead, setDaysAhead] = useState(90)

  const venuesQuery = useQuery({
    queryKey: ['venues', 'all'],
    queryFn: () => apiClient.venue.venues.getAll(),
    enabled: canRead,
  })
  const venues = venuesQuery.data?.venues ?? []

  const headcountQuery = useQuery({
    queryKey: ['hr', 'dashboard', 'headcount', venueFilter],
    queryFn: () =>
      apiClient.hr.getDashboardHeadcount({
        venue_id: venueFilter === ALL_VENUES_VALUE ? undefined : venueFilter,
      }),
    enabled: canRead,
  })
  const headcount = headcountQuery.data ?? []

  const contractExpiryQuery = useQuery({
    queryKey: ['hr', 'dashboard', 'contract-expiry', daysAhead],
    queryFn: () =>
      apiClient.hr.getDashboardContractExpiry({
        days_ahead: daysAhead,
      }),
    enabled: canRead,
  })
  const contractExpiry = contractExpiryQuery.data ?? []

  const onboardingQuery = useQuery({
    queryKey: ['hr', 'dashboard', 'onboarding-pipeline'],
    queryFn: () => apiClient.hr.getDashboardOnboardingPipeline(),
    enabled: canRead,
  })
  const onboarding = onboardingQuery.data ?? []

  const salaryQuery = useQuery({
    queryKey: ['hr', 'dashboard', 'salary-overview', venueFilter],
    queryFn: () =>
      apiClient.hr.getDashboardSalaryOverview({
        venue_id: venueFilter === ALL_VENUES_VALUE ? undefined : venueFilter,
      }),
    enabled: canRead,
  })
  const salaryOverview = salaryQuery.data ?? []

  const isLoading =
    headcountQuery.isLoading ||
    contractExpiryQuery.isLoading ||
    onboardingQuery.isLoading ||
    salaryQuery.isLoading

  if (!canRead) {
    return (
      <div className="p-6">
        <p className="text-muted-foreground">You do not have permission to view the HR dashboard.</p>
      </div>
    )
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold">HR Dashboard</h1>
        <Select value={venueFilter} onValueChange={setVenueFilter}>
          <SelectTrigger className="w-[200px]">
            <SelectValue placeholder="All venues" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_VENUES_VALUE}>All venues</SelectItem>
            {venues.map((v) => (
              <SelectItem key={v.venue_id} value={v.venue_id}>
                {v.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isLoading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      )}

      {!isLoading && (
        <div className="grid gap-6 md:grid-cols-2">
          {/* Headcount by venue */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5" />
                Headcount by venue
              </CardTitle>
              <CardDescription>Active employees grouped by venue, contract type, employment type</CardDescription>
            </CardHeader>
            <CardContent>
              {headcount.length === 0 ? (
                <p className="text-sm text-muted-foreground">No data</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Venue</TableHead>
                      <TableHead>Contract</TableHead>
                      <TableHead>Employment</TableHead>
                      <TableHead className="text-right">Count</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {headcount.map((row, i) => (
                      <TableRow key={i}>
                        <TableCell>{row.venue_name ?? '-'}</TableCell>
                        <TableCell>{row.contract_type ?? '-'}</TableCell>
                        <TableCell>{row.employment_type ?? '-'}</TableCell>
                        <TableCell className="text-right">{row.headcount}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          {/* Contract expiry calendar */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Calendar className="h-5 w-5" />
                    Contract expiry calendar
                  </CardTitle>
                  <CardDescription>Upcoming expirations</CardDescription>
                </div>
                <Select value={daysAhead.toString()} onValueChange={(v) => setDaysAhead(Number(v))}>
                  <SelectTrigger className="w-[120px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="30">30 days</SelectItem>
                    <SelectItem value="60">60 days</SelectItem>
                    <SelectItem value="90">90 days</SelectItem>
                    <SelectItem value="180">180 days</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent>
              {contractExpiry.length === 0 ? (
                <p className="text-sm text-muted-foreground">No upcoming expirations</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Venue</TableHead>
                      <TableHead>End date</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {contractExpiry.slice(0, 15).map((row) => (
                      <TableRow key={row.loket_employee_id}>
                        <TableCell>
                          {row.last_name}, {row.first_name}
                        </TableCell>
                        <TableCell>{row.venue_name ?? '-'}</TableCell>
                        <TableCell>{row.end_date ?? '-'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              {contractExpiry.length > 15 && (
                <p className="mt-2 text-sm text-muted-foreground">
                  Showing 15 of {contractExpiry.length} expirations
                </p>
              )}
            </CardContent>
          </Card>

          {/* Onboarding pipeline */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ClipboardList className="h-5 w-5" />
                Onboarding pipeline
              </CardTitle>
              <CardDescription>Active onboarding requests by Loket status</CardDescription>
            </CardHeader>
            <CardContent>
              {onboarding.length === 0 ? (
                <p className="text-sm text-muted-foreground">No active onboarding requests</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Count</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {onboarding.map((row) => (
                      <TableRow key={row.loket_status}>
                        <TableCell>{row.loket_status}</TableCell>
                        <TableCell className="text-right">{row.count}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          {/* Salary overview */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <DollarSign className="h-5 w-5" />
                Salary overview
              </CardTitle>
              <CardDescription>Employee count by venue, employment type, function</CardDescription>
            </CardHeader>
            <CardContent>
              {salaryOverview.length === 0 ? (
                <p className="text-sm text-muted-foreground">No data</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Venue</TableHead>
                      <TableHead>Employment</TableHead>
                      <TableHead>Function</TableHead>
                      <TableHead className="text-right">Count</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {salaryOverview.map((row, i) => (
                      <TableRow key={i}>
                        <TableCell>{row.venue_name ?? '-'}</TableCell>
                        <TableCell>{row.employment_type ?? '-'}</TableCell>
                        <TableCell>{row.function_name ?? '-'}</TableCell>
                        <TableCell className="text-right">{row.employee_count}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
