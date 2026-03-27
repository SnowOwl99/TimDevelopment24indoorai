'use client'

import { UnderConstruction } from '@/components/UnderConstruction'
import { useTranslation } from 'react-i18next'

export default function AIAnalyticsPage() {
  const { t } = useTranslation()
  return (
    <UnderConstruction
      title={t('pages.aiAnalytics.underConstructionTitle', { defaultValue: 'AI Analytics Is Under Construction' })}
      message={t('pages.aiAnalytics.underConstructionMessage', {
        defaultValue: 'AI analytics workflows are still in active implementation.',
      })}
    />
  )
}

