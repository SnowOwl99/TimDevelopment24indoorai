'use client'

import { FinanceLayout } from './finance-layout'

export default function FinanceRouteLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <FinanceLayout>{children}</FinanceLayout>
}
