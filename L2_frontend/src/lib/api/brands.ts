/**
 * Brands API client
 * Brand packs, assets, and saved sections
 */

import { fetchFromGateway, postToGateway, putToGateway, deleteFromGateway, postFormToGateway } from '../fetch-client'
import type {
  Brand,
  BrandListResponse,
  BrandCreateRequest,
  BrandPack,
  BrandPackListResponse,
  BrandPackCreateRequest,
  BrandPackUpdateRequest,
  BrandAsset,
  BrandAssetListResponse,
  SavedSection,
  SavedSectionListResponse,
} from './types'

export const brandsApi = {
  async list(includeInactive = false): Promise<BrandListResponse> {
    const params = includeInactive ? '?include_inactive=true' : ''
    return fetchFromGateway(`/api/admin/brands${params}`)
  },

  /** Portal: brands scoped by user's venue(s). No marketing permission required. */
  async listForPortal(): Promise<BrandListResponse> {
    return fetchFromGateway('/api/brand-portal/brands')
  },

  /** Portal: assets for one brand (only allowed if brand is in user's scope). */
  async listAssetsForPortal(brandId: string, params?: { asset_type?: string; category?: string }): Promise<BrandAssetListResponse> {
    const qs = new URLSearchParams()
    if (params?.asset_type) qs.set('asset_type', params.asset_type)
    if (params?.category) qs.set('category', params.category)
    const qsStr = qs.toString()
    return fetchFromGateway(`/api/brand-portal/brands/${encodeURIComponent(brandId)}/assets${qsStr ? `?${qsStr}` : ''}`)
  },

  async getActivePackForPortal(brandId: string): Promise<BrandPack> {
    return fetchFromGateway(`/api/brand-portal/brands/${encodeURIComponent(brandId)}/packs/active`)
  },

  /** Marketing: venue addresses resolved via entity_routing_config mappings. */
  async getVenueAddresses(): Promise<{ venues: Array<{ venue_id: string; venue_name: string; country_code: string | null; address: string | null; brand_id: string | null; brand_name: string | null }> }> {
    return fetchFromGateway('/api/admin/brands/venue-addresses')
  },

  async get(brandId: string): Promise<Brand> {
    return fetchFromGateway(`/api/admin/brands/${encodeURIComponent(brandId)}`)
  },

  async create(data: BrandCreateRequest): Promise<Brand> {
    return postToGateway('/api/admin/brands', data)
  },

  async update(brandId: string, data: { name?: string; is_active?: boolean }): Promise<Brand> {
    return putToGateway(`/api/admin/brands/${encodeURIComponent(brandId)}`, data)
  },

  async deleteBrand(brandId: string): Promise<void> {
    return deleteFromGateway(`/api/admin/brands/${encodeURIComponent(brandId)}`)
  },

  // Brand Packs
  async listPacks(brandId: string): Promise<BrandPackListResponse> {
    return fetchFromGateway(`/api/admin/brands/${encodeURIComponent(brandId)}/packs`)
  },

  async getActivePack(brandId: string): Promise<BrandPack> {
    return fetchFromGateway(`/api/admin/brands/${encodeURIComponent(brandId)}/packs/active`)
  },

  async createPack(brandId: string, data: BrandPackCreateRequest): Promise<BrandPack> {
    return postToGateway(`/api/admin/brands/${encodeURIComponent(brandId)}/packs`, data)
  },

  async updatePack(packId: string, data: BrandPackUpdateRequest): Promise<BrandPack> {
    return putToGateway(`/api/admin/brands/packs/${encodeURIComponent(packId)}`, data)
  },

  async publishPack(packId: string): Promise<BrandPack> {
    return postToGateway(`/api/admin/brands/packs/${encodeURIComponent(packId)}/publish`, {})
  },

  // Assets
  async listAssets(brandId: string, params?: { asset_type?: string; category?: string }): Promise<BrandAssetListResponse> {
    const qs = new URLSearchParams()
    if (params?.asset_type) qs.set('asset_type', params.asset_type)
    if (params?.category) qs.set('category', params.category)
    const qsStr = qs.toString()
    return fetchFromGateway(`/api/admin/brands/${encodeURIComponent(brandId)}/assets${qsStr ? `?${qsStr}` : ''}`)
  },

  async uploadAsset(brandId: string, file: File, metadata: {
    asset_type: string
    name: string
    category?: string
    description?: string
    alt_text?: string
    variant?: string
    locale?: string
  }): Promise<BrandAsset> {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('asset_type', metadata.asset_type)
    formData.append('name', metadata.name)
    if (metadata.category) formData.append('category', metadata.category)
    if (metadata.description) formData.append('description', metadata.description)
    if (metadata.alt_text) formData.append('alt_text', metadata.alt_text)
    if (metadata.variant) formData.append('variant', metadata.variant)
    if (metadata.locale) formData.append('locale', metadata.locale)
    return postFormToGateway(`/api/admin/brands/${encodeURIComponent(brandId)}/assets`, formData)
  },

  async deleteAsset(assetId: string): Promise<void> {
    return deleteFromGateway(`/api/admin/brands/assets/${encodeURIComponent(assetId)}`)
  },

  // Saved Sections (email builder)
  async listSavedSections(params?: { category?: string; brand_id?: string; limit?: number; offset?: number }): Promise<SavedSectionListResponse> {
    const qs = new URLSearchParams()
    if (params?.category) qs.set('category', params.category)
    if (params?.brand_id) qs.set('brand_id', params.brand_id)
    if (params?.limit != null) qs.set('limit', String(params.limit))
    if (params?.offset != null) qs.set('offset', String(params.offset))
    const qsStr = qs.toString()
    return fetchFromGateway(`/api/admin/email-builder/saved-sections${qsStr ? `?${qsStr}` : ''}`)
  },

  async createSavedSection(data: { name: string; body_json: string; description?: string; category?: string; brand_id?: string }): Promise<SavedSection> {
    return postToGateway('/api/admin/email-builder/saved-sections', data)
  },

  async deleteSavedSection(sectionId: string): Promise<void> {
    return deleteFromGateway(`/api/admin/email-builder/saved-sections/${encodeURIComponent(sectionId)}`)
  },

  async uploadImage(file: File): Promise<{ blob_path: string; sas_url: string }> {
    const formData = new FormData()
    formData.append('file', file)
    return postFormToGateway('/api/admin/email-templates/upload-image', formData)
  },
}
