'use client'

import { UnderConstruction } from '@/components/UnderConstruction'
import { useTranslation } from 'react-i18next'

export default function BrandStorePage() {
  const { t } = useTranslation()
  return (
    <UnderConstruction
      title={t('pages.brandStore.underConstructionTitle', { defaultValue: 'Brand Store Is Under Construction' })}
      message={t('pages.brandStore.underConstructionMessage', {
        defaultValue: 'The Brand Store experience is being prepared and will be available soon.',
      })}
    />
  )
}
