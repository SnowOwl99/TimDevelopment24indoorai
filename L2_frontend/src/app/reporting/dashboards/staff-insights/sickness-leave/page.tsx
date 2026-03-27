'use client'

import { useTranslation } from 'react-i18next'
import { StaffInsightsView } from '../page'

export default function StaffInsightsSicknessLeavePage() {
  const { t } = useTranslation()
  t('dashboard.title')
  return <StaffInsightsView />
}
