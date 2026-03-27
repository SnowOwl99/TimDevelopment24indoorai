'use client'

import { UnderConstruction } from '@/components/UnderConstruction'
import { useTranslation } from 'react-i18next'

export default function ManualsPage() {
  const { t } = useTranslation()
  return (
    <UnderConstruction
      title={t('pages.manuals.underConstructionTitle', {
        defaultValue: 'Manuals And Guidelines Are Under Construction',
      })}
      message={t('pages.manuals.underConstructionMessage', {
        defaultValue: 'Documentation pages are being refined and will be published soon.',
      })}
    />
  )
}

