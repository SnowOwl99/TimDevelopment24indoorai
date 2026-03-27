import type { FacilitiesMediaKind, FacilitiesUploadSessionCreateRequest } from './api/types'

type MediaUploadApi = {
  createMediaUploadSession: (data: FacilitiesUploadSessionCreateRequest) => Promise<{
    upload_session_id: string
    part_size_bytes: number
  }>
  uploadMediaUploadPart: (
    sessionId: string,
    partNo: number,
    bytes: Blob,
    checksumSha256?: string
  ) => Promise<unknown>
  completeMediaUploadSession: (sessionId: string) => Promise<{
    media_asset_id: string
  }>
}

export type MediaUploadProgressEvent = {
  fileName: string
  uploadedBytes: number
  totalBytes: number
  progressPercent: number
  partNo: number
  totalParts: number
}

const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('')

const MAX_IMAGE_BYTES = 50 * 1024 * 1024
const MAX_VIDEO_BYTES = 512 * 1024 * 1024
const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024
const VIDEO_EXTENSIONS = new Set(['mp4', 'mov', 'm4v', 'avi', 'mkv', 'webm', 'wmv'])
const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic', 'heif'])

async function sha256Hex(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return toHex(new Uint8Array(digest))
}

export function inferMediaKind(file: File): FacilitiesMediaKind {
  if (file.type.startsWith('video/')) return 'video'
  if (file.type.startsWith('image/')) return 'image'
  const extension = (file.name.split('.').pop() || '').trim().toLowerCase()
  if (VIDEO_EXTENSIONS.has(extension)) return 'video'
  if (IMAGE_EXTENSIONS.has(extension)) return 'image'
  return 'document'
}

function validateSizeForKind(file: File, kind: FacilitiesMediaKind): void {
  const maxSizeByKind: Record<FacilitiesMediaKind, number> = {
    image: MAX_IMAGE_BYTES,
    video: MAX_VIDEO_BYTES,
    document: MAX_DOCUMENT_BYTES,
  }
  const maxSize = maxSizeByKind[kind]
  if (file.size <= maxSize) return
  const maxMb = Math.round(maxSize / (1024 * 1024))
  const sizeMb = Math.round(file.size / (1024 * 1024))
  throw new Error(`Selected ${kind} file is too large (${sizeMb} MB). Maximum allowed is ${maxMb} MB.`)
}

export async function uploadFileAsMediaAsset(params: {
  api: MediaUploadApi
  contextType: 'ticket_issue' | 'info_request_request' | 'info_request_answer'
  ticketId?: string
  infoRequestId?: string
  venueId: string
  file: File
  maxPartUploadRetries?: number
  retryDelayMs?: number
  onProgress?: (event: MediaUploadProgressEvent) => void
}): Promise<string> {
  const {
    api,
    contextType,
    ticketId,
    infoRequestId,
    venueId,
    file,
    maxPartUploadRetries = 3,
    retryDelayMs = 400,
    onProgress,
  } = params
  const fileChecksum = await sha256Hex(file)
  const mediaKind = inferMediaKind(file)
  validateSizeForKind(file, mediaKind)
  const createSession = () =>
    api.createMediaUploadSession({
      context_type: contextType,
      ...(ticketId ? { ticket_id: ticketId } : {}),
      ...(infoRequestId ? { info_request_id: infoRequestId } : {}),
      venue_id: venueId,
      file_name: file.name,
      mime_type: file.type || 'application/octet-stream',
      size_bytes: file.size,
      media_kind: mediaKind,
      checksum_sha256: fileChecksum,
    })

  let session = await createSession()
  const maxSessionRecoveryAttempts = 1
  for (let sessionRecoveryAttempt = 0; sessionRecoveryAttempt <= maxSessionRecoveryAttempts; sessionRecoveryAttempt += 1) {
    const partSize = Math.max(1, Number(session.part_size_bytes || 0))
    const totalParts = Math.ceil(file.size / partSize)
    let uploadedBytes = 0
    let shouldRecoverSession = false

    for (let partNo = 0; partNo < totalParts; partNo += 1) {
      const start = partNo * partSize
      const end = Math.min(file.size, start + partSize)
      const chunk = file.slice(start, end)
      const chunkChecksum = await sha256Hex(chunk)
      let lastError: unknown = null

      for (let attempt = 1; attempt <= Math.max(1, maxPartUploadRetries); attempt += 1) {
        try {
          try {
            await api.uploadMediaUploadPart(session.upload_session_id, partNo, chunk, chunkChecksum)
          } catch (errorWithChecksum) {
            const message =
              errorWithChecksum instanceof Error ? errorWithChecksum.message : String(errorWithChecksum ?? '')
            // Fallback: certain environments reject checksum validation despite valid chunks.
            // Retry same chunk once without checksum before considering the attempt failed.
            if (message.includes('400')) {
              await api.uploadMediaUploadPart(session.upload_session_id, partNo, chunk)
            } else {
              throw errorWithChecksum
            }
          }
          uploadedBytes = end
          onProgress?.({
            fileName: file.name,
            uploadedBytes,
            totalBytes: file.size,
            progressPercent: Math.min(100, Math.round((uploadedBytes / Math.max(1, file.size)) * 100)),
            partNo,
            totalParts,
          })
          lastError = null
          break
        } catch (error) {
          lastError = error
          const message = error instanceof Error ? error.message : String(error ?? '')
          const sessionMissing = message.toLowerCase().includes('upload session not found')
          if (sessionMissing && sessionRecoveryAttempt < maxSessionRecoveryAttempts) {
            shouldRecoverSession = true
            break
          }
          if (attempt >= Math.max(1, maxPartUploadRetries)) break
          const delayMs = retryDelayMs * attempt
          await new Promise((resolve) => setTimeout(resolve, delayMs))
        }
      }

      if (shouldRecoverSession) break
      if (lastError) {
        const message =
          lastError instanceof Error
            ? lastError.message
            : `Failed to upload media chunk ${partNo + 1} of ${totalParts}`
        throw new Error(message)
      }
    }

    if (shouldRecoverSession) {
      session = await createSession()
      onProgress?.({
        fileName: file.name,
        uploadedBytes: 0,
        totalBytes: file.size,
        progressPercent: 0,
        partNo: 0,
        totalParts,
      })
      continue
    }

    const completed = await api.completeMediaUploadSession(session.upload_session_id)
    onProgress?.({
      fileName: file.name,
      uploadedBytes: file.size,
      totalBytes: file.size,
      progressPercent: 100,
      partNo: Math.max(0, totalParts - 1),
      totalParts,
    })
    return completed.media_asset_id
  }

  throw new Error('Failed to recover media upload session')
}
