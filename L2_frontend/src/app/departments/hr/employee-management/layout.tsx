'use client'

import { EmployeeManagementLayout } from './employee-management-layout'

export default function EmployeeManagementRouteLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <EmployeeManagementLayout>{children}</EmployeeManagementLayout>
}
