'use client'

/**
 * Departments Layout
 * Provides sidebar and header for departments pages.
 * DepartmentGuard restricts access: users see only their department; IT & Development see all.
 */

import { Header } from '@/components/layout/Header'
import { Sidebar } from '@/components/layout/Sidebar'
import { RequireAuth } from '@/components/auth/RequireAuth'
import { DepartmentGuard } from '@/components/auth/DepartmentGuard'
import { SidebarProvider, useSidebar } from '@/contexts/SidebarContext'

function DepartmentsContent({ children }: { children: React.ReactNode }) {
  const { isOpen } = useSidebar()

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="flex">
        <Sidebar />
        <main className={isOpen ? 'flex-1 ml-64 transition-all duration-300 min-w-0' : 'flex-1 transition-all duration-300 min-w-0'}>
          <div className="w-full max-w-full px-4 py-6">
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}

export default function DepartmentsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <RequireAuth>
      <SidebarProvider>
        <DepartmentGuard>
          <DepartmentsContent>{children}</DepartmentsContent>
        </DepartmentGuard>
      </SidebarProvider>
    </RequireAuth>
  )
}

