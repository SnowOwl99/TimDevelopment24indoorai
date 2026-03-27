'use client'

import { useTranslation } from 'react-i18next'
import { StaffInsightsView } from '../../page'

export default function StaffInsightsAnalysisAdministrationPage() {
  const { t } = useTranslation()
  t('dashboard.title')
  return <StaffInsightsView />
}
