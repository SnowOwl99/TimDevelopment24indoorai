'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

export default function StaffInsightsAnalysisFuturePastPage() {
  const router = useRouter()
  useEffect(() => {
    router.replace('/reporting/dashboards/staff-insights/labor-costs')
  }, [router])
  return null
}
