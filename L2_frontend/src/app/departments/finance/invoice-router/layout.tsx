'use client'

import { InvoiceRouterLayout } from './invoice-router-layout'

export default function InvoiceRouterRouteLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <InvoiceRouterLayout>{children}</InvoiceRouterLayout>
}
