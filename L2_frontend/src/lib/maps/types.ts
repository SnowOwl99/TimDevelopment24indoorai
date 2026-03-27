/**
 * Map data types for the venue & brand map.
 *
 * These types form the contract between the geography layer (topology),
 * the business layer (venues/brands), and the AG Charts rendering layer.
 */

import type { Brand, Venue } from '@/lib/api/types'

// ── Geography types ──────────────────────────────────────────────────

export interface GeoFeature {
  type: 'Feature'
  id?: string
  properties: Record<string, unknown>
  geometry: unknown
}

export interface GeoFeatureCollection {
  type: 'FeatureCollection'
  features: GeoFeature[]
}

export interface NormalizedFeatureProperties {
  countryCode: string
  countryName: string
  sourceName: string
  source: 'gisco' | 'natural-earth'
  [k: string]: unknown
}

/** Canonical country reference for alias resolution and display. */
export interface CountryRef {
  countryCode: string
  countryName: string
  aliases: string[]
}

// ── Derived map data ─────────────────────────────────────────────────

export interface CountryAggregate {
  countryCode: string
  countryName: string
  venueCount: number
  brandCount: number
  brands: string[]
}

export interface VenueMarker {
  venueId: string
  venueName: string
  brandId: string | null
  brandName: string | null
  lat: number
  lon: number
  tooltipCountry: string
  tooltipCity?: string
}

export interface BrandFootprint {
  countryCode: string
  countryName: string
  brandColor: string
}

// ── Map component types ──────────────────────────────────────────────

export type MapMode = 'brand-footprint' | 'venue-density' | 'country-aggregate'

export type AggregateMetric = 'venueCount' | 'brandCount'

export interface VenueBrandMapProps {
  topology: GeoFeatureCollection | null
  venues: Venue[]
  brands: Brand[]
  mode: MapMode
  selectedBrandId?: string | null
  metric?: AggregateMetric
  isDark: boolean
  brandColorMap: Record<string, string>
}
