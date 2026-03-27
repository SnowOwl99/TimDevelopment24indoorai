'use client'

import { useState, useRef, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { Upload, X, FileText, AlertCircle } from 'lucide-react'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { apiClient } from '@/lib/api/client'

const MAX_FILE_SIZE = 20 * 1024 * 1024

interface UploadDialogProps {
  open: boolean
  onClose: () => void
  onUploaded: () => void
}

export default function UploadDialog({ open, onClose, onUploaded }: UploadDialogProps) {
  const { t } = useTranslation()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const reset = useCallback(() => {
    setSelectedFile(null)
    setTitle('')
    setDescription('')
    setError(null)
    setSubmitting(false)
  }, [])

  const handleClose = useCallback(() => {
    reset()
    onClose()
  }, [reset, onClose])

  const validateFile = useCallback((file: File): boolean => {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError(t('contracts.upload.pdfOnly', { defaultValue: 'Only PDF files are accepted.' }))
      return false
    }
    if (file.size > MAX_FILE_SIZE) {
      setError(t('contracts.upload.maxSize', { defaultValue: 'File size must be under 20 MB.' }))
      return false
    }
    setError(null)
    return true
  }, [t])

  const handleFileSelect = useCallback((file: File) => {
    if (validateFile(file)) {
      setSelectedFile(file)
      if (!title) setTitle(file.name.replace(/\.pdf$/i, ''))
    }
  }, [validateFile, title])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer.files[0]
    if (file) handleFileSelect(file)
  }, [handleFileSelect])

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(true)
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
  }, [])

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) handleFileSelect(file)
  }, [handleFileSelect])

  const handleSubmit = useCallback(async () => {
    if (!selectedFile || !title.trim()) return
    setSubmitting(true)
    setError(null)
    try {
      const formData = new FormData()
      formData.append('file', selectedFile)
      formData.append('title', title.trim())
      if (description.trim()) formData.append('description', description.trim())
      await apiClient.contracts.create(formData)
      onUploaded()
      handleClose()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('contracts.upload.failed', { defaultValue: 'Upload failed. Please try again.' })
      )
    } finally {
      setSubmitting(false)
    }
  }, [selectedFile, title, description, onUploaded, handleClose, t])

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) handleClose() }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {t('contracts.upload.title', { defaultValue: 'Upload Contract' })}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onClick={() => fileInputRef.current?.click()}
            className={cn(
              'relative flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-8 cursor-pointer transition-colors',
              dragOver
                ? 'border-primary bg-primary/5'
                : 'border-muted-foreground/25 hover:border-muted-foreground/50',
              selectedFile && 'border-primary/50 bg-primary/5'
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              onChange={handleInputChange}
              className="hidden"
            />
            {selectedFile ? (
              <>
                <FileText className="h-8 w-8 text-primary" />
                <div className="text-sm font-medium text-foreground">{selectedFile.name}</div>
                <div className="text-xs text-muted-foreground">
                  {(selectedFile.size / (1024 * 1024)).toFixed(1)} MB
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setSelectedFile(null)
                    setError(null)
                    if (fileInputRef.current) fileInputRef.current.value = ''
                  }}
                  className="absolute top-2 right-2 rounded-full p-1 hover:bg-muted transition-colors"
                >
                  <X className="h-4 w-4 text-muted-foreground" />
                </button>
              </>
            ) : (
              <>
                <Upload className="h-8 w-8 text-muted-foreground" />
                <div className="text-sm font-medium text-foreground">
                  {t('contracts.upload.dropzone', { defaultValue: 'Drop PDF here or click to browse' })}
                </div>
                <div className="text-xs text-muted-foreground">
                  {t('contracts.upload.hint', { defaultValue: 'PDF only, max 20 MB' })}
                </div>
              </>
            )}
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="contract-title">
              {t('contracts.upload.titleLabel', { defaultValue: 'Title' })} *
            </Label>
            <Input
              id="contract-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('contracts.upload.titlePlaceholder', { defaultValue: 'Contract title' })}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="contract-description">
              {t('contracts.upload.descriptionLabel', { defaultValue: 'Description' })}
            </Label>
            <Textarea
              id="contract-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('contracts.upload.descriptionPlaceholder', { defaultValue: 'Optional description…' })}
              rows={3}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose} disabled={submitting}>
            {t('common.cancel', { defaultValue: 'Cancel' })}
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!selectedFile || !title.trim() || submitting}
          >
            {submitting
              ? t('contracts.upload.uploading', { defaultValue: 'Uploading…' })
              : t('contracts.upload.submit', { defaultValue: 'Upload' })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
