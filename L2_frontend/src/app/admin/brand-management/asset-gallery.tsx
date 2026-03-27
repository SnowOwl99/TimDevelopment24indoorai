'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { brandsApi } from '@/lib/api/brands'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Upload, Trash2, Image, FileType, Video, Star, Loader2 } from 'lucide-react'
import type { BrandAsset } from '@/lib/api/types'

const ASSET_TYPES = ['logo', 'icon', 'banner', 'image', 'font', 'poster', 'video', 'graphic_element'] as const

interface Props {
  brandId: string
  brandSlug: string
  canWrite: boolean
}

export function AssetGallery({ brandId, brandSlug, canWrite }: Props) {
  const [assets, setAssets] = useState<BrandAsset[]>([])
  const [loading, setLoading] = useState(true)
  const [filterType, setFilterType] = useState<string>('all')
  const [showUpload, setShowUpload] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadForm, setUploadForm] = useState({ name: '', asset_type: 'image', category: '', description: '', alt_text: '' })
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const loadAssets = useCallback(async () => {
    try {
      setLoading(true)
      const params = filterType !== 'all' ? { asset_type: filterType } : undefined
      const res = await brandsApi.listAssets(brandId, params)
      setAssets(res.assets)
    } catch (err) {
      console.error('Failed to load assets:', err)
    } finally {
      setLoading(false)
    }
  }, [brandId, filterType])

  useEffect(() => { loadAssets() }, [loadAssets])

  const handleUpload = async () => {
    if (!selectedFile || !uploadForm.name || !uploadForm.asset_type) return
    setUploading(true)
    try {
      await brandsApi.uploadAsset(brandId, selectedFile, {
        asset_type: uploadForm.asset_type,
        name: uploadForm.name,
        category: uploadForm.category || undefined,
        description: uploadForm.description || undefined,
        alt_text: uploadForm.alt_text || undefined,
      })
      setShowUpload(false)
      setSelectedFile(null)
      setUploadForm({ name: '', asset_type: 'image', category: '', description: '', alt_text: '' })
      await loadAssets()
    } catch (err) {
      console.error('Upload failed:', err)
    } finally {
      setUploading(false)
    }
  }

  const handleDelete = async (assetId: string) => {
    if (!confirm('Delete this asset?')) return
    try {
      await brandsApi.deleteAsset(assetId)
      await loadAssets()
    } catch (err) {
      console.error('Delete failed:', err)
    }
  }

  const getAssetIcon = (type: string) => {
    switch (type) {
      case 'video': return <Video className="h-4 w-4" />
      case 'font': return <FileType className="h-4 w-4" />
      default: return <Image className="h-4 w-4" />
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {ASSET_TYPES.map((t) => <SelectItem key={t} value={t}>{t.replace('_', ' ')}</SelectItem>)}
            </SelectContent>
          </Select>
          <span className="text-sm text-muted-foreground">{assets.length} assets</span>
        </div>
        {canWrite && (
          <Button size="sm" onClick={() => setShowUpload(true)}>
            <Upload className="h-4 w-4 mr-1" /> Upload
          </Button>
        )}
      </div>
      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {Array.from({ length: 12 }).map((_, i) => <Skeleton key={i} className="aspect-square rounded-lg" />)}
        </div>
      ) : assets.length === 0 ? (
        <Card><CardContent className="py-12 text-center text-muted-foreground">No assets found. Upload your first brand asset.</CardContent></Card>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {assets.map((asset) => (
            <div key={asset.asset_id} className="group relative border rounded-lg overflow-hidden bg-muted/30">
              {asset.content_type?.startsWith('image/') && asset.sas_url ? (
                <img src={asset.sas_url} alt={asset.alt_text || asset.name} className="aspect-square object-cover w-full" />
              ) : (
                <div className="aspect-square flex items-center justify-center">
                  {getAssetIcon(asset.asset_type)}
                </div>
              )}
              <div className="p-2 space-y-1">
                <p className="text-xs font-medium truncate">{asset.name}</p>
                <div className="flex items-center gap-1">
                  <Badge variant="outline" className="text-[10px] px-1 py-0">{asset.asset_type}</Badge>
                  {asset.size_bytes ? <span className="text-[10px] text-muted-foreground">{(asset.size_bytes / 1024).toFixed(0)}KB</span> : null}
                </div>
              </div>
              {canWrite && (
                <Button variant="destructive" size="icon" className="absolute top-1 right-1 h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity" onClick={(e) => { e.stopPropagation(); handleDelete(asset.asset_id) }}>
                  <Trash2 className="h-3 w-3" />
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
      <Dialog open={showUpload} onOpenChange={setShowUpload}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Upload Asset</DialogTitle>
            <DialogDescription>Upload an image, logo, font, or video to this brand</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>File</Label>
              <input ref={fileInputRef} type="file" onChange={(e) => {
                const file = e.target.files?.[0] || null
                setSelectedFile(file)
                if (file && !uploadForm.name) setUploadForm((p) => ({ ...p, name: file.name.replace(/\.[^.]+$/, '') }))
              }} className="block w-full text-sm file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-primary/10 file:text-primary hover:file:bg-primary/20" />
            </div>
            <div>
              <Label>Name</Label>
              <Input value={uploadForm.name} onChange={(e) => setUploadForm((p) => ({ ...p, name: e.target.value }))} />
            </div>
            <div>
              <Label>Type</Label>
              <Select value={uploadForm.asset_type} onValueChange={(v) => setUploadForm((p) => ({ ...p, asset_type: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ASSET_TYPES.map((t) => <SelectItem key={t} value={t}>{t.replace('_', ' ')}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Category</Label>
                <Input value={uploadForm.category} onChange={(e) => setUploadForm((p) => ({ ...p, category: e.target.value }))} placeholder="marketing" />
              </div>
              <div>
                <Label>Alt Text</Label>
                <Input value={uploadForm.alt_text} onChange={(e) => setUploadForm((p) => ({ ...p, alt_text: e.target.value }))} placeholder="Description for accessibility" />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowUpload(false)}>Cancel</Button>
            <Button onClick={handleUpload} disabled={uploading || !selectedFile || !uploadForm.name}>
              {uploading ? <><Loader2 className="h-4 w-4 animate-spin mr-1" /> Uploading…</> : 'Upload'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
