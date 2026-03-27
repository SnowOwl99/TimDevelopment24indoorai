'use client'

import { UnderConstruction } from '@/components/UnderConstruction'
import { useTranslation } from 'react-i18next'

export default function ActionableInsightsPage() {
  const { t } = useTranslation()
  return (
    <UnderConstruction
      title={t('pages.actionableInsights.underConstructionTitle', {
        defaultValue: 'Actionable Insights Is Under Construction',
      })}
      message={t('pages.actionableInsights.underConstructionMessage', {
        defaultValue: 'Insights and recommendation features are being completed for go-live.',
      })}
    />
  )
}

