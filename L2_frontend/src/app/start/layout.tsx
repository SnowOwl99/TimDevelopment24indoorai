'use client'

/**
 * Start Layout - Same as dashboard layout
 * Provides sidebar and header for start pages
 */

import { Header } from '@/components/layout/Header'
import { Sidebar } from '@/components/layout/Sidebar'
import { RequireAuth } from '@/components/auth/RequireAuth'
import { SidebarProvider, useSidebar } from '@/contexts/SidebarContext'

function StartContent({ children }: { children: React.ReactNode }) {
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

export default function StartLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <RequireAuth>
      <SidebarProvider>
        <StartContent>{children}</StartContent>
      </SidebarProvider>
    </RequireAuth>
  )
}

