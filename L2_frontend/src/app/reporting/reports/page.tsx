'use client'

import { UnderConstruction } from '@/components/UnderConstruction'
import { useTranslation } from 'react-i18next'

export default function ReportsPage() {
  const { t } = useTranslation()
  return (
    <UnderConstruction
      title={t('pages.reports.underConstructionTitle', { defaultValue: 'Reports Is Under Construction' })}
      message={t('pages.reports.underConstructionMessage', {
        defaultValue: 'Report authoring and library workflows are still in implementation.',
      })}
    />
  )
}
