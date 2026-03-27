'use client'

import Link from 'next/link'
import { Wrench, ArrowLeft, Home } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslation } from 'react-i18next'

interface UnderConstructionProps {
  title?: string
  message?: string
  showBackButton?: boolean
}

export function UnderConstruction({
  title = 'Page Under Construction',
  message = 'This page is being finalized. It is part of the go-live scope and will be available soon.',
  showBackButton = true,
}: UnderConstructionProps) {
  const { t } = useTranslation()
  const resolvedTitle = title || t('underConstruction.defaultTitle', { defaultValue: 'Page Under Construction' })
  const resolvedMessage =
    message ||
    t('underConstruction.defaultMessage', {
      defaultValue: 'This page is being finalized. It is part of the go-live scope and will be available soon.',
    })

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="w-full max-w-2xl text-center space-y-6">
        <div className="mx-auto h-14 w-14 rounded-full bg-primary/15 flex items-center justify-center">
          <Wrench className="h-7 w-7 text-primary" />
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">{resolvedTitle}</h1>
          <p className="text-muted-foreground">{resolvedMessage}</p>
        </div>

        <div className="flex items-center justify-center gap-3">
          {showBackButton && (
            <Button variant="outline" asChild>
              <Link href="/" className="inline-flex items-center gap-2">
                <ArrowLeft className="h-4 w-4" />
                {t('underConstruction.backToDashboard', { defaultValue: 'Back to Dashboard' })}
              </Link>
            </Button>
          )}
          <Button asChild>
            <Link href="/start" className="inline-flex items-center gap-2">
              <Home className="h-4 w-4" />
              {t('underConstruction.goToStart', { defaultValue: 'Go to Start' })}
            </Link>
          </Button>
        </div>
      </div>
    </div>
  )
}
