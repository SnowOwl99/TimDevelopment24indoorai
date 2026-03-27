'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, Upload, CheckCircle, AlertTriangle, FileSpreadsheet } from 'lucide-react'
import { usePermissions } from '@/hooks/usePermissions'
import { apiClient } from '@/lib/api/client'
import type { BudgetPrognosisStatus, BudgetPrognosisUploadResult } from '@/lib/api/client'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'

export default function BudgetPrognosisPage() {
  const { t } = useTranslation()
  const router = useRouter()
  const { hasPermission } = usePermissions()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const canManage = hasPermission('data-pull.manage')

  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [uploadResult, setUploadResult] = useState<BudgetPrognosisUploadResult | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)

  const [status, setStatus] = useState<BudgetPrognosisStatus | null>(null)
  const [statusLoading, setStatusLoading] = useState(true)

  const loadStatus = useCallback(async () => {
    try {
      setStatusLoading(true)
      const data = await apiClient.dataPull.getBudgetPrognosisStatus()
      setStatus(data)
    } catch {
      // Status may not exist yet
    } finally {
      setStatusLoading(false)
    }
  }, [])

  useEffect(() => {
    loadStatus()
  }, [loadStatus])

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null
    setSelectedFile(file)
    setUploadResult(null)
    setUploadError(null)
  }

  const handleUpload = async () => {
    if (!selectedFile) return
    setUploading(true)
    setUploadProgress(0)
    setUploadResult(null)
    setUploadError(null)
    try {
      const result = await apiClient.dataPull.uploadBudgetPrognosis(selectedFile, (percent) => {
        setUploadProgress(percent)
      })
      setUploadProgress(100)
      setUploadResult(result)
      setSelectedFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      loadStatus()
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploading(false)
      setUploadProgress(null)
    }
  }

  const bp = 'pages.dataPull.budgetPrognosis'

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={() => router.push('/reporting/data-pull')}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-3xl font-bold text-foreground">
            {t(`${bp}.uploadTitle`, { defaultValue: 'Upload Budget Prognosis' })}
          </h1>
          <p className="text-muted-foreground mt-1">
            {t(`${bp}.uploadSubtitle`, {
              defaultValue:
                'Upload an Excel file (.xlsx) containing budgeted hours and personnel costs per venue per day.',
            })}
          </p>
        </div>
      </div>

      {/* Upload – compact row */}
      {canManage && (
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="flex items-center gap-2 min-w-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={handleFileChange}
                  className="sr-only"
                  id="budget-prognosis-file"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <FileSpreadsheet className="mr-2 h-4 w-4" />
                  {selectedFile
                    ? selectedFile.name
                    : t(`${bp}.selectFile`, { defaultValue: 'Choose file' })}
                </Button>
                {selectedFile && (
                  <span className="text-sm text-muted-foreground truncate">
                    ({Math.round(selectedFile.size / 1024)} KB)
                  </span>
                )}
              </div>
              <Button
                onClick={handleUpload}
                disabled={!selectedFile || uploading}
                size="sm"
                className="shrink-0"
              >
                <Upload className="mr-2 h-4 w-4" />
                {uploading
                  ? t(`${bp}.uploading`, { defaultValue: 'Uploading...' })
                  : t(`${bp}.upload`, { defaultValue: 'Upload' })}
              </Button>
            </div>

            {/* Upload progress bar */}
            {uploading && uploadProgress !== null && (
              <div className="mt-4 space-y-1">
                <div className="h-1.5 w-full rounded bg-muted">
                  <div
                    className="h-1.5 rounded bg-primary transition-all duration-200"
                    style={{ width: `${Math.max(2, uploadProgress)}%` }}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {uploadProgress < 100
                    ? t(`${bp}.uploadingProgress`, { defaultValue: 'Uploading... {{percent}}%', percent: uploadProgress })
                    : t(`${bp}.processing`, { defaultValue: 'Processing...' })}
                </p>
              </div>
            )}

            {/* Upload Error */}
            {uploadError && (
              <div className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 flex items-center gap-2 text-destructive text-sm">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Upload result: summary + table */}
      {canManage && uploadResult && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CheckCircle className="h-5 w-5 text-green-600" />
              {t(`${bp}.uploadSuccess`, { defaultValue: 'Upload completed successfully' })}
            </CardTitle>
            <CardDescription>
              {uploadResult.rows_upserted.toLocaleString()}{' '}
              {t(`${bp}.rowsUpserted`, { defaultValue: 'Rows processed' }).toLowerCase()}
              {uploadResult.matched_venues.length > 0 &&
                ` · ${uploadResult.matched_venues.length} ${t(`${bp}.matchedVenues`, { defaultValue: 'Matched venues' }).toLowerCase()}`}
              {uploadResult.unmatched_venues.length > 0 &&
                ` · ${uploadResult.unmatched_venues.length} ${t(`${bp}.unmatchedVenues`, { defaultValue: 'Unmatched venues' }).toLowerCase()}`}
              {uploadResult.skipped_venues.length > 0 &&
                ` · ${uploadResult.skipped_venues.length} ${t(`${bp}.skippedVenues`, { defaultValue: 'Skipped venues (out of scope)' }).toLowerCase()}`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>
                      {t(`${bp}.venueName`, { defaultValue: 'Venue' })}
                    </TableHead>
                    <TableHead className="w-[140px]">
                      {t('common.status', { defaultValue: 'Status' })}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {uploadResult.matched_venues.map((venue) => (
                    <TableRow key={venue}>
                      <TableCell className="font-medium">{venue}</TableCell>
                      <TableCell>
                        <Badge variant="default" className="bg-green-600/90 hover:bg-green-600/90">
                          {t(`${bp}.statusMatched`, { defaultValue: 'Matched' })}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                  {uploadResult.unmatched_venues.map((venue) => (
                    <TableRow key={venue}>
                      <TableCell className="font-medium">{venue}</TableCell>
                      <TableCell>
                        <Badge variant="destructive">
                          {t(`${bp}.statusUnmatched`, { defaultValue: 'Unmatched' })}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                  {uploadResult.skipped_venues.map((venue) => (
                    <TableRow key={venue}>
                      <TableCell className="font-medium">{venue}</TableCell>
                      <TableCell>
                        <Badge variant="secondary">
                          {t(`${bp}.statusSkipped`, { defaultValue: 'Skipped' })}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Status Card */}
      <Card>
        <CardHeader>
          <CardTitle>{t(`${bp}.statusTitle`, { defaultValue: 'Upload Status' })}</CardTitle>
        </CardHeader>
        <CardContent>
          {statusLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-4 w-64" />
              <Skeleton className="h-32 w-full" />
            </div>
          ) : !status || !status.last_upload.batch_id ? (
            <p className="text-muted-foreground">
              {t(`${bp}.noData`, { defaultValue: 'No budget prognosis data uploaded yet.' })}
            </p>
          ) : (
            <div className="space-y-4">
              {/* Last upload info */}
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
                <div>
                  <span className="text-muted-foreground">
                    {t(`${bp}.fileName`, { defaultValue: 'File name' })}
                  </span>
                  <p className="font-medium">{status.last_upload.source_file_name || '—'}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">
                    {t(`${bp}.uploadedAt`, { defaultValue: 'Uploaded at' })}
                  </span>
                  <p className="font-medium">
                    {status.last_upload.last_updated
                      ? new Date(status.last_upload.last_updated).toLocaleString()
                      : '—'}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">
                    {t(`${bp}.totalRows`, { defaultValue: 'Total rows' })}
                  </span>
                  <p className="font-semibold text-lg">{status.total_rows}</p>
                </div>
              </div>

              {/* Venue coverage table */}
              {status.venue_coverage.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold mb-2">
                    {t(`${bp}.venueCoverage`, { defaultValue: 'Venue Coverage' })}
                  </h3>
                  <div className="rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>
                            {t(`${bp}.venueName`, { defaultValue: 'Venue' })}
                          </TableHead>
                          <TableHead className="text-right">
                            {t(`${bp}.rowCount`, { defaultValue: 'Rows' })}
                          </TableHead>
                          <TableHead>
                            {t(`${bp}.dateRange`, { defaultValue: 'Date range' })}
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {status.venue_coverage.map((vc) => (
                          <TableRow key={vc.venue_name}>
                            <TableCell className="font-medium">{vc.venue_name}</TableCell>
                            <TableCell className="text-right">{vc.row_count}</TableCell>
                            <TableCell>
                              {vc.min_date && vc.max_date
                                ? `${vc.min_date} — ${vc.max_date}`
                                : '—'}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
