'use client'

/**
 * Analytics Layout
 * Provides sidebar and header for analytics pages
 */

import { Header } from '@/components/layout/Header'
import { Sidebar } from '@/components/layout/Sidebar'
import { RequireAuth } from '@/components/auth/RequireAuth'
import { SidebarProvider, useSidebar } from '@/contexts/SidebarContext'

function AnalyticsContent({ children }: { children: React.ReactNode }) {
  const { isOpen } = useSidebar()

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="flex">
        <Sidebar />
        <main className={isOpen ? 'flex-1 ml-64 transition-all duration-300' : 'flex-1 transition-all duration-300'}>
          <div className="container mx-auto px-4 py-6">
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}

export default function AnalyticsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <RequireAuth>
      <SidebarProvider>
        <AnalyticsContent>{children}</AnalyticsContent>
      </SidebarProvider>
    </RequireAuth>
  )
}

