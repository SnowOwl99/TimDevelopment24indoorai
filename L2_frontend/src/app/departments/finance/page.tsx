'use client'

/**
 * Finance Department Page
 * Department-specific tools, dashboards, and resources
 */

import { DashboardTile } from '@/components/dashboard/DashboardTile'
import { DollarSign, FileText, KanbanSquare, Mail } from 'lucide-react'
import { useTranslation } from 'react-i18next'

interface Resource {
  id: string
  title: string
  description: string
  icon: React.ReactNode
  href: string
  type: 'tool' | 'extension' | 'integration' | 'link'
}

const financeResources: Resource[] = [
  {
    id: 'kanban-board',
    title: 'Kanban Board',
    description: 'Visual workflow management for finance tasks and projects',
    icon: <KanbanSquare className="h-8 w-8" />,
    href: '/departments/finance/kanban',
    type: 'tool',
  },
  {
    id: 'contract-register',
    title: 'Contract Register',
    description: 'Upload, manage, and track contracts with automated AI extraction',
    icon: <FileText className="h-8 w-8" />,
    href: '/departments/finance/contracts',
    type: 'tool',
  },
  {
    id: 'invoice-router',
    title: 'Invoice Router',
    description: 'Automated invoice classification, routing, and manual review queue',
    icon: <Mail className="h-8 w-8" />,
    href: '/departments/finance/invoice-router',
    type: 'tool',
  },
]

export default function FinancePage() {
  const { t } = useTranslation()

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <DollarSign className="h-6 w-6 text-primary" />
          <h1 className="text-3xl font-bold text-foreground">
            {t('pages.finance.title', { defaultValue: 'Finance Department' })}
          </h1>
        </div>
        <p className="text-muted-foreground">
          {t('pages.finance.subtitle', { defaultValue: 'Financial data, reports, and tools for the Finance department' })}
        </p>
      </div>

      {/* Resources */}
      <div>
        <h2 className="text-xl font-semibold mb-4">
          {t('pages.finance.toolsTitle', { defaultValue: 'Finance Tools & Integrations' })}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {financeResources.map((resource) => (
            <DashboardTile key={resource.id} {...resource} />
          ))}
        </div>
      </div>
    </div>
  )
}

