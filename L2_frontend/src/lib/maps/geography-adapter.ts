/**
 * Geography adapter layer.
 *
 * Normalizes topology from different providers (GISCO, Natural Earth) into
 * a stable schema so chart code is provider-agnostic. The adapter:
 *  1. Converts provider fields into countryCode + countryName
 *  2. Stamps each feature with a top-level `id` (required by AG Charts)
 *  3. Preserves original source fields for debugging
 *  4. Strips geometry with extreme latitudes that break Mercator projection
 *
 * AG Charts matches topology features by the top-level `id` property on
 * each GeoJSON Feature object. GISCO omits this — features only have
 * `properties.CNTR_ID`. Natural Earth uses `properties.ISO_A2`.
 */

import type { GeoFeature, GeoFeatureCollection, NormalizedFeatureProperties } from './types'
import { giscoToCanonical, toDisplayName } from './country-matcher'

// ── Mercator-safe geometry sanitizer ─────────────────────────────────

/**
 * Web Mercator projection produces Y = ln(tan(π/4 + lat/2)).
 * At ±90° this diverges to ±Infinity → AG Charts computes the auto-fit
 * bounding box with Infinity, corrupting the Y scale for ALL features
 * (path d="M 571 NaN …").  85° is the standard safe cutoff (same as
 * OpenStreetMap / Leaflet / Mapbox).
 */
const MAX_MERCATOR_LATITUDE = 85

function ringHasExtremeLatitude(ring: number[][]): boolean {
  return ring.some(([, lat]) => Math.abs(lat) > MAX_MERCATOR_LATITUDE)
}

/**
 * Strip polygons / rings that contain coordinates beyond ±85° latitude.
 * For MultiPolygon this preserves mainland polygons while discarding
 * extreme-latitude overseas territories (e.g. French Southern Territories).
 * Returns null if the entire geometry is extreme → caller drops the feature.
 */
function sanitizeGeometry(geom: unknown): unknown | null {
  if (!geom || typeof geom !== 'object') return null
  const g = geom as { type: string; coordinates: unknown }

  if (g.type === 'Polygon') {
    const coords = g.coordinates as number[][][]
    if (coords.some(ringHasExtremeLatitude)) return null
    return g
  }

  if (g.type === 'MultiPolygon') {
    const polygons = g.coordinates as number[][][][]
    const safe = polygons.filter(
      (polygon) => !polygon.some(ringHasExtremeLatitude),
    )
    if (safe.length === 0) return null
    if (safe.length === 1) return { type: 'Polygon', coordinates: safe[0] }
    return { type: 'MultiPolygon', coordinates: safe }
  }

  return g
}

// ── Adapter interface ────────────────────────────────────────────────

export interface GeographyAdapter {
  /** Normalize a raw GeoJSON FeatureCollection into the app schema. */
  normalize(raw: GeoFeatureCollection): GeoFeatureCollection

  /** Extract the canonical country code from a raw feature. */
  getFeatureCode(feature: GeoFeature): string

  /** Extract the display name from a raw feature. */
  getFeatureName(feature: GeoFeature): string
}

// ── GISCO adapter ────────────────────────────────────────────────────

/**
 * Adapter for Eurostat GISCO countries GeoJSON.
 * Source: https://ec.europa.eu/eurostat/web/gisco/geodata/administrative-units/countries
 *
 * GISCO features have:
 *   properties.CNTR_ID   — country code (mostly ISO but UK/EL quirks)
 *   properties.NAME_ENGL — English display name
 *   properties.CNTR_NAME — Local-language name
 */
export const giscoAdapter: GeographyAdapter = {
  normalize(raw: GeoFeatureCollection): GeoFeatureCollection {
    const features: GeoFeature[] = []
    for (const f of raw.features) {
      const geometry = sanitizeGeometry(f.geometry)
      if (!geometry) continue

      const cntrId = String(f.properties?.CNTR_ID ?? '').trim().toUpperCase()
      const countryCode = giscoToCanonical(cntrId)
      const sourceName = String(f.properties?.NAME_ENGL ?? f.properties?.CNTR_NAME ?? cntrId)
      const countryName = toDisplayName(countryCode) || sourceName

      const normalizedProps: NormalizedFeatureProperties = {
        ...f.properties,
        countryCode,
        countryName,
        sourceName,
        source: 'gisco',
      }

      features.push({
        type: 'Feature' as const,
        id: countryCode,
        properties: normalizedProps,
        geometry,
      })
    }
    return { type: 'FeatureCollection', features }
  },

  getFeatureCode(feature: GeoFeature): string {
    return giscoToCanonical(String(feature.properties?.CNTR_ID ?? ''))
  },

  getFeatureName(feature: GeoFeature): string {
    return String(feature.properties?.NAME_ENGL ?? feature.properties?.CNTR_NAME ?? '')
  },
}

// ── Natural Earth adapter (stub) ─────────────────────────────────────

/**
 * Adapter for Natural Earth Admin 0 – Countries GeoJSON.
 * Source: https://www.naturalearthdata.com/downloads/
 *
 * Natural Earth features have:
 *   properties.ISO_A2     — ISO 3166-1 alpha-2 code (may be -99 for some territories)
 *   properties.ISO_A3     — ISO 3166-1 alpha-3 code
 *   properties.NAME       — English display name
 *   properties.NAME_LONG  — Long-form name
 */
export const naturalEarthAdapter: GeographyAdapter = {
  normalize(raw: GeoFeatureCollection): GeoFeatureCollection {
    const features: GeoFeature[] = []
    for (const f of raw.features) {
      const geometry = sanitizeGeometry(f.geometry)
      if (!geometry) continue

      const isoA2 = String(f.properties?.ISO_A2 ?? '').trim().toUpperCase()
      const countryCode = isoA2 === '-99' ? String(f.properties?.ISO_A3 ?? isoA2) : isoA2
      const sourceName = String(f.properties?.NAME ?? f.properties?.NAME_LONG ?? countryCode)
      const countryName = toDisplayName(countryCode) || sourceName

      const normalizedProps: NormalizedFeatureProperties = {
        ...f.properties,
        countryCode,
        countryName,
        sourceName,
        source: 'natural-earth',
      }

      features.push({
        type: 'Feature' as const,
        id: countryCode,
        properties: normalizedProps,
        geometry,
      })
    }
    return { type: 'FeatureCollection', features }
  },

  getFeatureCode(feature: GeoFeature): string {
    const isoA2 = String(feature.properties?.ISO_A2 ?? '').trim().toUpperCase()
    return isoA2 === '-99' ? String(feature.properties?.ISO_A3 ?? isoA2).trim().toUpperCase() : isoA2
  },

  getFeatureName(feature: GeoFeature): string {
    return String(feature.properties?.NAME ?? feature.properties?.NAME_LONG ?? '')
  },
}

/** Select adapter by source type. */
export function getAdapter(source: 'gisco' | 'natural-earth'): GeographyAdapter {
  return source === 'gisco' ? giscoAdapter : naturalEarthAdapter
}
