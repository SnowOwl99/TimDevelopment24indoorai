'use client'

import { UnderConstruction } from '@/components/UnderConstruction'
import { useTranslation } from 'react-i18next'

export default function FAQPage() {
  const { t } = useTranslation()
  return (
    <UnderConstruction
      title={t('pages.faq.underConstructionTitle', { defaultValue: 'FAQ Is Under Construction' })}
      message={t('pages.faq.underConstructionMessage', {
        defaultValue: 'The FAQ experience is being finalized for go-live.',
      })}
    />
  )
}

