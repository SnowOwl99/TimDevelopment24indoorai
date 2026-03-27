'use client'

/**
 * Job Control Layout
 * Provides tab navigation for Jobs, Schedules, Runs, Capacity
 */

import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { cn } from '@/lib/utils'
import { ClipboardList, Calendar, History, Gauge } from 'lucide-react'

const tabs = [
  {
    name: 'Jobs',
    href: '/admin/job-control/jobs',
    icon: ClipboardList,
  },
  {
    name: 'Schedules',
    href: '/admin/job-control/schedules',
    icon: Calendar,
  },
  {
    name: 'Runs',
    href: '/admin/job-control/runs',
    icon: History,
  },
  {
    name: 'Capacity',
    href: '/admin/job-control/capacity',
    icon: Gauge,
  },
]

export default function JobControlLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const pathname = usePathname()

  return (
    <div className="space-y-6">
      {/* Tab Navigation */}
      <div className="border-b border-border">
        <nav className="-mb-px flex space-x-8" aria-label="Job Control Tabs">
          {tabs.map((tab) => {
            const Icon = tab.icon
            const isActive = pathname === tab.href || pathname?.startsWith(tab.href + '/')
            return (
              <Link
                key={tab.name}
                href={tab.href}
                className={cn(
                  'flex items-center gap-2 border-b-2 px-1 py-4 text-sm font-medium transition-colors',
                  isActive
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:border-muted-foreground hover:text-foreground'
                )}
              >
                <Icon className="h-4 w-4" />
                {tab.name}
              </Link>
            )
          })}
        </nav>
      </div>

      {/* Page Content */}
      {children}
    </div>
  )
}

