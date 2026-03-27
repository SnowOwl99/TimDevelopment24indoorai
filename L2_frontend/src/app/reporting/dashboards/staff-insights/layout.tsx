'use client'

import { StaffInsightsLayout } from './staff-insights-layout'

export default function StaffInsightsRouteLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <StaffInsightsLayout>{children}</StaffInsightsLayout>
}
