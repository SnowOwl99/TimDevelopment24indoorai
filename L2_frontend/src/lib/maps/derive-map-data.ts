/**
 * Pure derivation functions for map data.
 *
 * These transform raw Venue[] + Brand[] into the shapes AG Charts needs,
 * keeping chart configuration free of business logic.
 *
 * IMPORTANT: All functions normalize venue.country_code through
 * toCanonicalCode() before using it as a join key. This ensures venue
 * codes like "UK" are mapped to the canonical "GB" that matches the
 * normalized topology (where feature.id = "GB").
 */

import type { Brand, Venue } from '@/lib/api/types'
import type { CountryAggregate, VenueMarker, BrandFootprint } from './types'
import { toCanonicalCode, toDisplayName } from './country-matcher'

/**
 * Normalize a venue's country_code to canonical ISO alpha-2.
 * Handles non-standard codes like "UK"→"GB", "EL"→"GR".
 * Falls back to the raw code if not recognized (still usable for display).
 */
function normalizeVenueCountry(venue: Venue): string | null {
  const raw = venue.country_code
  if (!raw) return null
  const normalizedRaw = raw.trim().toUpperCase()
  return toCanonicalCode(normalizedRaw) ?? normalizedRaw
}

// ── Country aggregates ───────────────────────────────────────────────

/**
 * Group venues by country and compute per-country aggregates.
 * Each item is bound to a `map-shape` series via `idKey: 'countryCode'`.
 */
export function buildCountryAggregates(
  venues: Venue[],
): CountryAggregate[] {
  const byCountry = new Map<string, { venues: Venue[]; brands: Set<string> }>()

  for (const v of venues) {
    const cc = normalizeVenueCountry(v)
    if (!cc) continue
    let entry = byCountry.get(cc)
    if (!entry) {
      entry = { venues: [], brands: new Set() }
      byCountry.set(cc, entry)
    }
    entry.venues.push(v)
    if (v.brand_id) entry.brands.add(v.brand_id)
  }

  return Array.from(byCountry.entries()).map(([code, { venues: vList, brands }]) => ({
    countryCode: code,
    countryName: toDisplayName(code),
    venueCount: vList.length,
    brandCount: brands.size,
    brands: Array.from(brands),
  }))
}

// ── Venue markers ────────────────────────────────────────────────────

export interface VenueMarkerResult {
  markers: VenueMarker[]
  missingCoordinatesCount: number
}

/**
 * Build marker data for venues that have geocoded coordinates.
 * Venues without lat/lon are excluded from the map but counted
 * so the UI can inform the user how many are missing.
 */
export function buildVenueMarkers(
  venues: Venue[],
  brands: Brand[],
): VenueMarkerResult {
  const brandMap = new Map(brands.map((b) => [b.brand_id, b]))
  const markers: VenueMarker[] = []
  let missingCoordinatesCount = 0

  for (const v of venues) {
    const cc = normalizeVenueCountry(v) ?? 'NL'

    const hasRealCoords =
      v.latitude != null &&
      v.longitude != null &&
      Number.isFinite(v.latitude) &&
      Number.isFinite(v.longitude)

    if (!hasRealCoords) {
      missingCoordinatesCount++
      continue
    }

    markers.push({
      venueId: v.venue_id,
      venueName: v.name,
      brandId: v.brand_id ?? null,
      brandName: v.brand_name ?? (v.brand_id ? brandMap.get(v.brand_id)?.name : null) ?? null,
      lat: v.latitude!,
      lon: v.longitude!,
      tooltipCountry: toDisplayName(cc),
    })
  }

  return { markers, missingCoordinatesCount }
}

// ── Brand footprint ──────────────────────────────────────────────────

/**
 * For a given brand, return the set of countries where it has at least
 * one venue. Each item is bound to a `map-shape` series colored by brand.
 */
export function buildBrandFootprint(
  venues: Venue[],
  selectedBrandId: string,
  brandColor: string,
): BrandFootprint[] {
  const countries = new Set<string>()

  for (const v of venues) {
    if (v.brand_id === selectedBrandId) {
      const cc = normalizeVenueCountry(v)
      if (cc) countries.add(cc)
    }
  }

  return Array.from(countries).map((code) => ({
    countryCode: code,
    countryName: toDisplayName(code),
    brandColor,
  }))
}
