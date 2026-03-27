'use client'

import { ContractsLayout } from './contracts-layout'

export default function ContractsRouteLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <ContractsLayout>{children}</ContractsLayout>
}
