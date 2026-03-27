'use client'

/**
 * Start > Brand portal
 * View-only: show, copy, download brand assets. Scoped by venue → brand.
 * No management; no marketing.brands.read required.
 */

import { useState, useEffect, useCallback, useMemo } from 'react'
import { Sparkles } from 'lucide-react'
import { brandsApi } from '@/lib/api/brands'
import type { Brand, BrandAsset, BrandPack, DesignTokens } from '@/lib/api/types'

const ASSET_TYPE_LABELS: Record<string, string> = {
  logo: 'Logos',
  icon: 'Icons',
  banner: 'Banners',
  image: 'Images',
  image_bank: 'Image bank',
  font: 'Fonts',
  poster: 'Posters',
  video: 'Videos',
  graphic_element: 'Graphical elements',
  colour_palette: 'Colour palette',
  social_media: 'Social media',
  event: 'Events',
}

const CATEGORY_ORDER = [
  'logo', 'icon', 'banner', 'image', 'image_bank',
  'graphic_element', 'colour_palette', 'font',
  'video', 'social_media', 'event', 'poster',
]

function parseTokens(json: string): DesignTokens | null {
  try { return JSON.parse(json) as DesignTokens } catch { return null }
}

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function getAssetIcon(type: string): string {
  const map: Record<string, string> = {
    logo: '🏷️', icon: '✦', banner: '🖼️', image: '📷', image_bank: '📸',
    font: '🔤', poster: '📰', video: '🎬', graphic_element: '🎨',
    colour_palette: '🎨', social_media: '📱', event: '🎉',
  }
  return map[type] ?? '📄'
}

/* ── Colour swatch (read-only, click to copy) ──────────────────── */

function ColourSwatch({ name, hex }: { name: string; hex: string }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    navigator.clipboard.writeText(hex)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  const isLight = /^#([f-fF-F]{2}|[e-fE-F]{2}|[d-fD-F]{2})/.test(hex) ||
    hex.toLowerCase() === '#ffffff' || hex.toLowerCase() === '#fff'

  return (
    <button type="button" onClick={copy} className="group flex flex-col items-center gap-2">
      <div
        className="h-20 w-20 sm:h-24 sm:w-24 rounded-2xl border border-border/50 shadow-sm transition-all duration-300 group-hover:scale-110 group-hover:shadow-md group-hover:border-primary/20 relative overflow-hidden"
        style={{ backgroundColor: hex }}
      >
        <div className={`absolute inset-0 flex items-center justify-center transition-opacity duration-200 ${copied ? 'opacity-100' : 'opacity-0'}`}>
          <span className={`flex h-full w-full items-center justify-center text-xs font-bold backdrop-blur-sm ${isLight ? 'bg-black/5 text-black' : 'bg-white/10 text-white'}`}>
            COPIED
          </span>
        </div>
      </div>
      <div className="flex flex-col items-center">
        <span className="text-xs font-semibold text-foreground">{name}</span>
        <span className="font-mono text-[10px] text-muted-foreground tracking-wider uppercase">{hex}</span>
      </div>
    </button>
  )
}

/* ── Typography preview (read-only) ────────────────────────────── */

function TypographyPreview({ tokens }: { tokens: DesignTokens }) {
  const entries = Object.entries(tokens.typography ?? {})
  if (entries.length === 0) return null

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {entries.map(([name, val]) => (
        <div key={name} className="rounded-2xl border border-border/60 bg-card p-6 shadow-sm transition-all duration-300 hover:shadow-md hover:border-primary/20 relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-4 opacity-10 transition-opacity duration-500 group-hover:opacity-20 pointer-events-none">
            <span className="text-8xl font-serif leading-none" style={{ fontFamily: val.fontFamily, fontWeight: val.fontWeight }}>Ag</span>
          </div>
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground/70 mb-3">{name}</p>
          <p className="text-4xl md:text-5xl truncate tracking-tight text-foreground relative z-10" style={{ fontFamily: val.fontFamily, fontWeight: val.fontWeight }}>
            Aa
          </p>
          <div className="mt-4 pt-4 border-t border-border/50 relative z-10 flex flex-wrap gap-2">
            <span className="inline-flex items-center rounded-md bg-muted px-2 py-1 text-xs font-medium text-muted-foreground truncate max-w-full">
              {val.fontFamily}
            </span>
            <span className="inline-flex items-center rounded-md bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
              {val.fontWeight}
            </span>
          </div>
        </div>
      ))}
    </div>
  )
}

/* ── Asset detail slide-over ───────────────────────────────────── */

function AssetDetail({ asset, onClose }: { asset: BrandAsset; onClose: () => void }) {
  const isImage = asset.content_type?.startsWith('image/')
  const isVideo = asset.content_type?.startsWith('video/')

  return (
    <div className="fixed inset-0 z-50 flex justify-end" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40" />
      <div
        className="relative w-full max-w-md bg-card shadow-xl overflow-y-auto animate-in slide-in-from-right"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Preview */}
        <div className="aspect-square bg-muted flex items-center justify-center p-6">
          {isImage && asset.sas_url ? (
            <img src={asset.sas_url} alt={asset.alt_text || asset.name} className="max-h-full max-w-full object-contain" />
          ) : isVideo && asset.sas_url ? (
            <video src={asset.sas_url} controls className="max-h-full max-w-full" />
          ) : (
            <div className="flex flex-col items-center gap-2 text-muted-foreground">
              <span className="text-4xl">{getAssetIcon(asset.asset_type)}</span>
              <span className="text-sm">{asset.name}</span>
            </div>
          )}
        </div>

        {/* Info */}
        <div className="p-5 space-y-4">
          <div>
            <h3 className="text-lg font-semibold text-foreground">{asset.name}</h3>
            {asset.description && <p className="mt-1 text-sm text-muted-foreground">{asset.description}</p>}
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-muted-foreground text-xs">Type</p>
              <p className="font-medium text-foreground">{ASSET_TYPE_LABELS[asset.asset_type] ?? asset.asset_type}</p>
            </div>
            {asset.category && (
              <div>
                <p className="text-muted-foreground text-xs">Category</p>
                <p className="font-medium text-foreground">{asset.category}</p>
              </div>
            )}
            {asset.size_bytes && (
              <div>
                <p className="text-muted-foreground text-xs">Size</p>
                <p className="font-medium text-foreground">{formatBytes(asset.size_bytes)}</p>
              </div>
            )}
            {(asset.width && asset.height) && (
              <div>
                <p className="text-muted-foreground text-xs">Dimensions</p>
                <p className="font-medium text-foreground">{asset.width} × {asset.height}</p>
              </div>
            )}
          </div>

          <div className="flex gap-2 pt-2">
            {asset.sas_url && (
              <>
                <button
                  type="button"
                  onClick={() => window.open(asset.sas_url!, '_blank')}
                  className="flex-1 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                >
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => navigator.clipboard.writeText(asset.sas_url!)}
                  className="rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted"
                >
                  Copy link
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ── Brand card (multi-brand selector) ─────────────────────────── */

function BrandCard({ brand, tokens, logoAsset, isSelected, onClick }: {
  brand: Brand
  tokens: DesignTokens | null
  logoAsset: BrandAsset | null
  isSelected: boolean
  onClick: () => void
}) {
  const primaryColor = tokens?.colors ? Object.values(tokens.colors)[0] : null

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative flex flex-col items-center gap-4 rounded-3xl border-2 p-6 transition-all duration-500 hover:-translate-y-2 ${
        isSelected
          ? 'border-indigo-500 bg-indigo-500/5 shadow-xl shadow-indigo-500/10'
          : 'border-border bg-card shadow-md hover:border-indigo-500/40 hover:shadow-xl'
      }`}
    >
      {/* Logo or colour circle */}
      <div className={`flex h-24 w-24 items-center justify-center rounded-2xl border bg-card overflow-hidden shadow-sm transition-transform duration-500 group-hover:scale-110 group-hover:rotate-1 ${isSelected ? 'border-indigo-500/30' : 'border-border'}`}>
        {logoAsset?.sas_url ? (
          <img src={logoAsset.sas_url} alt={brand.name} className="h-full w-full object-contain p-3" />
        ) : primaryColor ? (
          <div className="h-full w-full" style={{ backgroundColor: primaryColor }} />
        ) : (
          <span className="text-3xl font-black text-muted-foreground/30">
            {brand.name.charAt(0).toUpperCase()}
          </span>
        )}
      </div>

      <div className="text-center space-y-1">
        <p className="font-bold text-foreground text-base tracking-tight">{brand.name}</p>
        {brand.asset_count != null && (
          <p className="text-xs font-medium text-muted-foreground/80">{brand.asset_count} asset{brand.asset_count !== 1 ? 's' : ''}</p>
        )}
      </div>

      {/* Colour dots preview */}
      {tokens?.colors && Object.keys(tokens.colors).length > 0 && (
        <div className="flex -space-x-1.5 pt-1">
          {Object.values(tokens.colors).slice(0, 5).map((hex, i) => (
            <div key={i} className="h-4 w-4 rounded-full border border-card shadow-sm z-10" style={{ backgroundColor: hex }} />
          ))}
        </div>
      )}

      {isSelected && (
        <div className="absolute top-3 right-3 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-white shadow-sm animate-in zoom-in duration-200">
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
        </div>
      )}
    </button>
  )
}

/* ── Asset grid card ───────────────────────────────────────────── */

function AssetCard({ asset, onClick }: { asset: BrandAsset; onClick: () => void }) {
  const isImage = asset.content_type?.startsWith('image/')
  const isVideo = asset.content_type?.startsWith('video/')

  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex flex-col overflow-hidden rounded-xl border border-border/60 bg-card shadow-sm transition-all duration-300 hover:shadow-lg hover:-translate-y-1 hover:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30"
    >
      <div className="aspect-[4/3] bg-muted/30 flex items-center justify-center overflow-hidden relative">
        {isImage && asset.sas_url ? (
          <img src={asset.sas_url} alt={asset.alt_text || asset.name} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110" />
        ) : isVideo && asset.sas_url ? (
          <video src={asset.sas_url} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" muted playsInline />
        ) : (
          <div className="flex flex-col items-center gap-2 text-muted-foreground transition-transform duration-300 group-hover:scale-110">
            <span className="text-3xl drop-shadow-sm">{getAssetIcon(asset.asset_type)}</span>
            <span className="text-[10px] font-medium tracking-wide uppercase opacity-70">{ASSET_TYPE_LABELS[asset.asset_type] ?? asset.asset_type}</span>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
      </div>
      <div className="flex items-center gap-2 p-3 bg-card relative z-10 border-t border-border/50">
        <span className="flex-1 truncate text-left text-xs font-semibold text-foreground">{asset.name}</span>
        {asset.sas_url && (
          <span
            className="flex shrink-0 h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-primary opacity-0 group-hover:opacity-100 transition-all duration-300 hover:bg-primary hover:text-white"
            onClick={(e) => {
              e.stopPropagation()
              window.open(asset.sas_url!, '_blank')
            }}
          >
            <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
          </span>
        )}
      </div>
    </button>
  )
}

/* ── Brand pack JSON download button ───────────────────────────── */

function DownloadPackButton({ pack, brandSlug }: { pack: BrandPack; brandSlug: string }) {
  const download = () => {
    const blob = new Blob([pack.tokens_json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${brandSlug}-brand-pack-v${pack.version}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <button
      type="button"
      onClick={download}
      className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-card/80 backdrop-blur-sm px-5 py-3 text-sm font-semibold text-foreground shadow-sm hover:bg-muted hover:shadow-md transition-all hover:-translate-y-0.5"
    >
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
      Brand pack
    </button>
  )
}

/* ════════════════════════════════════════════════════════════════ */
/* ═══ Main page ═════════════════════════════════════════════════ */
/* ════════════════════════════════════════════════════════════════ */

export default function BrandPortalPage() {
  const [brands, setBrands] = useState<Brand[]>([])
  const [selectedBrandId, setSelectedBrandId] = useState<string | null>(null)
  const [pack, setPack] = useState<BrandPack | null>(null)
  const [assets, setAssets] = useState<BrandAsset[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [detailAsset, setDetailAsset] = useState<BrandAsset | null>(null)
  const [search, setSearch] = useState('')
  const [activeCategory, setActiveCategory] = useState<string>('all')

  // Per-brand tokens (for brand cards)
  const [brandTokens, setBrandTokens] = useState<Record<string, DesignTokens | null>>({})
  const [brandLogos, setBrandLogos] = useState<Record<string, BrandAsset | null>>({})

  const selectedBrand = selectedBrandId
    ? (brands.find((b) => b.brand_id === selectedBrandId) ?? null)
    : null

  const tokens = pack ? parseTokens(pack.tokens_json) : null

  /* ── Load brands ─────────────────────────────────────────────── */
  const loadBrands = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const res = await brandsApi.listForPortal()
      const active = res.brands.filter((b) => b.is_active)
      setBrands(active)
      if (active.length > 0) setSelectedBrandId((prev) => prev || active[0].brand_id)

      // Preload tokens and logos for brand cards
      const tokensMap: Record<string, DesignTokens | null> = {}
      const logosMap: Record<string, BrandAsset | null> = {}
      await Promise.allSettled(
        active.map(async (b) => {
          const [packRes, assetsRes] = await Promise.all([
            brandsApi.getActivePackForPortal(b.brand_id).catch(() => null),
            brandsApi.listAssetsForPortal(b.brand_id, { asset_type: 'logo' }).catch(() => ({ assets: [] })),
          ])
          tokensMap[b.brand_id] = packRes ? parseTokens(packRes.tokens_json) : null
          logosMap[b.brand_id] = assetsRes.assets[0] ?? null
        })
      )
      setBrandTokens(tokensMap)
      setBrandLogos(logosMap)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load brands')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadBrands() }, [loadBrands])

  /* ── Load selected brand's data ──────────────────────────────── */
  useEffect(() => {
    if (!selectedBrandId) return
    let cancelled = false

    async function fetchBrandData() {
      const [packRes, assetsRes] = await Promise.all([
        brandsApi.getActivePackForPortal(selectedBrandId!).catch(() => null),
        brandsApi.listAssetsForPortal(selectedBrandId!),
      ])
      if (cancelled) return
      setPack(packRes ?? null)
      setAssets(assetsRes.assets)
    }

    fetchBrandData().catch(() => {
      if (!cancelled) { setPack(null); setAssets([]) }
    })
    return () => { cancelled = true }
  }, [selectedBrandId])

  /* ── Derived data ────────────────────────────────────────────── */
  const assetsByType = useMemo(() => {
    const map: Record<string, BrandAsset[]> = {}
    for (const a of assets) {
      if (!map[a.asset_type]) map[a.asset_type] = []
      map[a.asset_type].push(a)
    }
    return map
  }, [assets])

  const availableTypes = useMemo(() => {
    return CATEGORY_ORDER.filter((t) => (assetsByType[t]?.length ?? 0) > 0)
  }, [assetsByType])

  const colorEntries = useMemo(() => Object.entries(tokens?.colors ?? {}), [tokens])
  const typographyEntries = useMemo(() => Object.entries(tokens?.typography ?? {}), [tokens])

  const filteredAssets = useMemo(() => {
    let list = activeCategory === 'all' ? assets : (assetsByType[activeCategory] ?? [])
    if (search.trim()) {
      const q = search.toLowerCase()
      list = list.filter((a) =>
        a.name.toLowerCase().includes(q) ||
        (a.description ?? '').toLowerCase().includes(q) ||
        (a.category ?? '').toLowerCase().includes(q)
      )
    }
    return list
  }, [assets, assetsByType, activeCategory, search])

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: assets.length }
    for (const a of assets) {
      counts[a.asset_type] = (counts[a.asset_type] ?? 0) + 1
    }
    return counts
  }, [assets])

  /* ── Loading state ───────────────────────────────────────────── */
  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-48 animate-pulse rounded bg-muted" />
        <div className="h-4 w-72 animate-pulse rounded bg-muted" />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-48 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex min-h-[400px] items-center justify-center p-8">
        <div className="rounded-xl border border-border bg-card p-8 shadow-sm text-center max-w-md">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive text-xl">!</div>
          <h1 className="text-xl font-semibold text-foreground">Brand portal</h1>
          <p className="mt-2 text-muted-foreground">{error}</p>
          <button type="button" onClick={loadBrands} className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
            Try again
          </button>
        </div>
      </div>
    )
  }

  if (brands.length === 0) {
    return (
      <div className="flex min-h-[400px] items-center justify-center p-8">
        <div className="rounded-xl border border-border bg-card p-8 shadow-sm text-center max-w-md">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted text-xl">🏷️</div>
          <h1 className="text-xl font-semibold text-foreground">Brand portal</h1>
          <p className="mt-2 text-muted-foreground">
            No brands are assigned to your venue(s). Ask your manager to link your venue to a brand.
          </p>
        </div>
      </div>
    )
  }

  /* ── Render ──────────────────────────────────────────────────── */
  return (
    <div className="space-y-8">
      {/* ── Page header ────────────────────────────────────────── */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary/10 via-card to-background p-8 md:p-12 border border-primary/20 mb-10 shadow-xl">
        <div className="absolute top-0 right-0 w-full h-full bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-[0.03] pointer-events-none mix-blend-overlay" />
        <div className="absolute -top-32 -right-32 h-72 w-72 rounded-full bg-primary/20 blur-[80px] pointer-events-none animate-pulse" style={{ animationDuration: '5s' }} />
        <div className="absolute -bottom-32 -left-32 h-72 w-72 rounded-full bg-primary/20 blur-[80px] pointer-events-none animate-pulse" style={{ animationDuration: '7s' }} />
        
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 text-primary text-xs font-bold tracking-widest uppercase mb-4 border border-primary/20 shadow-sm">
              <Sparkles className="h-3.5 w-3.5" /> Brand Hub
            </div>
            <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight text-foreground drop-shadow-sm">
              Brand <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary to-primary/50">Portal</span>
            </h1>
            <p className="mt-4 text-muted-foreground text-lg max-w-2xl leading-relaxed">
              Your central hub for all brand materials, logos, fonts, and guidelines.
            </p>
            {selectedBrand && brands.length === 1 && (
              <div className="mt-5 inline-flex items-center rounded-full bg-card border border-border/60 px-4 py-1.5 text-sm font-semibold text-foreground shadow-sm">
                <span className="h-2 w-2 rounded-full bg-primary mr-2 animate-pulse" />
                {selectedBrand.name}
              </div>
            )}
          </div>
          <div className="flex flex-col sm:flex-row items-center gap-4 w-full lg:w-auto">
            <div className="relative w-full sm:w-80 group">
              <svg className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="search"
                placeholder="Search assets..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-full border border-border/60 bg-card/80 pl-11 pr-4 py-3.5 text-base text-foreground placeholder:text-muted-foreground backdrop-blur-md focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary shadow-sm transition-all hover:bg-card"
              />
            </div>
            {pack && selectedBrand && (
              <DownloadPackButton pack={pack} brandSlug={selectedBrand.slug} />
            )}
          </div>
        </div>
      </div>

      <div>
        {/* ── Brand picker (multi-brand) ───────────────────────── */}
        {brands.length > 1 && (
          <section className="mb-10">
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Your brands</h2>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {brands.map((b) => (
                <BrandCard
                  key={b.brand_id}
                  brand={b}
                  tokens={brandTokens[b.brand_id] ?? null}
                  logoAsset={brandLogos[b.brand_id] ?? null}
                  isSelected={b.brand_id === selectedBrandId}
                  onClick={() => { setSelectedBrandId(b.brand_id); setActiveCategory('all'); setSearch('') }}
                />
              ))}
            </div>
          </section>
        )}

        {/* ── Selected brand content ───────────────────────────── */}
        {selectedBrand && (
          <>
            {/* Brand header with logo + quick info */}
            <section className="mb-10 relative">
              <div className="absolute inset-0 bg-gradient-to-r from-primary/5 to-transparent rounded-3xl -z-10 -m-4 blur-xl" />
              <div className="flex items-center gap-5 bg-card/50 backdrop-blur-sm p-4 rounded-3xl border border-border/40 shadow-sm">
                {brandLogos[selectedBrand.brand_id]?.sas_url ? (
                  <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-border bg-card p-3 shadow-md bg-white">
                    <img
                      src={brandLogos[selectedBrand.brand_id]!.sas_url!}
                      alt={selectedBrand.name}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-border bg-muted shadow-md">
                    <span className="text-3xl font-black text-muted-foreground/50">{selectedBrand.name.charAt(0)}</span>
                  </div>
                )}
                <div>
                  <h2 className="text-3xl font-black text-foreground tracking-tight">{selectedBrand.name}</h2>
                  <div className="flex items-center gap-3 mt-1.5">
                    <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold text-primary">
                      {assets.length} asset{assets.length !== 1 ? 's' : ''}
                    </span>
                    {pack && (
                      <span className="inline-flex items-center rounded-md bg-muted px-2 py-1 text-xs font-semibold text-muted-foreground">
                        Brand pack v{pack.version}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* ── Category tabs ──────────────────────────────────── */}
            <div className="mb-8 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setActiveCategory('all')}
                className={`rounded-full px-5 py-2 text-sm font-semibold transition-all hover:-translate-y-0.5 shadow-sm ${
                  activeCategory === 'all'
                    ? 'bg-gradient-to-r from-indigo-500 to-purple-500 text-white shadow-md'
                    : 'bg-card border border-border/50 text-muted-foreground hover:text-foreground hover:border-indigo-500/30 hover:shadow-md'
                }`}
              >
                All ({categoryCounts.all ?? 0})
              </button>
              {colorEntries.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveCategory('colours')}
                  className={`rounded-full px-5 py-2 text-sm font-semibold transition-all hover:-translate-y-0.5 shadow-sm ${
                    activeCategory === 'colours'
                      ? 'bg-gradient-to-r from-indigo-500 to-purple-500 text-white shadow-md'
                      : 'bg-card border border-border/50 text-muted-foreground hover:text-foreground hover:border-indigo-500/30 hover:shadow-md'
                  }`}
                >
                  Colours ({colorEntries.length})
                </button>
              )}
              {typographyEntries.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveCategory('typography')}
                  className={`rounded-full px-5 py-2 text-sm font-semibold transition-all hover:-translate-y-0.5 shadow-sm ${
                    activeCategory === 'typography'
                      ? 'bg-gradient-to-r from-indigo-500 to-purple-500 text-white shadow-md'
                      : 'bg-card border border-border/50 text-muted-foreground hover:text-foreground hover:border-indigo-500/30 hover:shadow-md'
                  }`}
                >
                  Typography ({typographyEntries.length})
                </button>
              )}
              {availableTypes.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setActiveCategory(type)}
                  className={`rounded-full px-5 py-2 text-sm font-semibold transition-all hover:-translate-y-0.5 shadow-sm ${
                    activeCategory === type
                      ? 'bg-gradient-to-r from-indigo-500 to-purple-500 text-white shadow-md'
                      : 'bg-card border border-border/50 text-muted-foreground hover:text-foreground hover:border-indigo-500/30 hover:shadow-md'
                  }`}
                >
                  {ASSET_TYPE_LABELS[type] ?? type} ({categoryCounts[type] ?? 0})
                </button>
              ))}
            </div>

            {/* ── Colours section ────────────────────────────────── */}
            {colorEntries.length > 0 && (activeCategory === 'all' || activeCategory === 'colours') && !search.trim() && (
              <section className="mb-10">
                <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Colour palette</h3>
                <p className="mb-4 text-xs text-muted-foreground">Click a swatch to copy the hex code.</p>
                <div className="flex flex-wrap gap-4">
                  {colorEntries.map(([name, hex]) => (
                    <ColourSwatch key={name} name={name} hex={hex} />
                  ))}
                </div>
              </section>
            )}

            {/* ── Typography section ─────────────────────────────── */}
            {tokens && typographyEntries.length > 0 && (activeCategory === 'all' || activeCategory === 'typography') && !search.trim() && (
              <section className="mb-10">
                <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Typography</h3>
                <TypographyPreview tokens={tokens} />
              </section>
            )}

            {/* ── Asset grid ────────────────────────────────────── */}
            {(activeCategory === 'all' || activeCategory === 'colours' || activeCategory === 'typography'
              ? filteredAssets.length > 0
              : true) && (
              <section className="mb-10">
                {(activeCategory !== 'colours' && activeCategory !== 'typography') && (
                  <>
                    <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                      {activeCategory === 'all' ? 'All assets' : (ASSET_TYPE_LABELS[activeCategory] ?? activeCategory)}
                    </h3>
                    {filteredAssets.length > 0 ? (
                      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                        {filteredAssets.map((a) => (
                          <AssetCard key={a.asset_id} asset={a} onClick={() => setDetailAsset(a)} />
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {search.trim() ? 'No assets match your search.' : 'No assets in this category yet.'}
                      </p>
                    )}
                  </>
                )}
              </section>
            )}
          </>
        )}
      </div>

      {/* ── Asset detail slide-over ─────────────────────────────── */}
      {detailAsset && <AssetDetail asset={detailAsset} onClose={() => setDetailAsset(null)} />}
    </div>
  )
}
