/**
 * Country code normalization and display-name resolution.
 *
 * Canonical codes follow ISO-3166-1 alpha-2. GISCO and other sources
 * may use non-standard codes (UK for GB, EL for GR). This module
 * normalizes in both directions so topology features and business data
 * always share the same join key.
 */

import type { CountryRef } from './types'

// ── GISCO ↔ ISO mapping ─────────────────────────────────────────────

/** GISCO CNTR_ID → ISO alpha-2 (for normalizing topology features). */
const GISCO_TO_ISO: Record<string, string> = {
  UK: 'GB',
  EL: 'GR',
}

/** ISO alpha-2 → GISCO CNTR_ID (reverse, rarely needed). */
const ISO_TO_GISCO: Record<string, string> = {
  GB: 'UK',
  GR: 'EL',
}

// ── Country reference data ───────────────────────────────────────────

const COUNTRIES: CountryRef[] = [
  { countryCode: 'NL', countryName: 'Netherlands', aliases: ['Nederland', 'The Netherlands'] },
  { countryCode: 'DE', countryName: 'Germany', aliases: ['Deutschland'] },
  { countryCode: 'GB', countryName: 'United Kingdom', aliases: ['UK', 'Great Britain', 'England'] },
  { countryCode: 'BE', countryName: 'Belgium', aliases: ['België', 'Belgique'] },
  { countryCode: 'FR', countryName: 'France', aliases: [] },
  { countryCode: 'AT', countryName: 'Austria', aliases: ['Österreich'] },
  { countryCode: 'CH', countryName: 'Switzerland', aliases: ['Schweiz', 'Suisse', 'Svizzera'] },
  { countryCode: 'LU', countryName: 'Luxembourg', aliases: ['Luxemburg'] },
  { countryCode: 'DK', countryName: 'Denmark', aliases: ['Danmark'] },
  { countryCode: 'SE', countryName: 'Sweden', aliases: ['Sverige'] },
  { countryCode: 'NO', countryName: 'Norway', aliases: ['Norge'] },
  { countryCode: 'PL', countryName: 'Poland', aliases: ['Polska'] },
  { countryCode: 'CZ', countryName: 'Czech Republic', aliases: ['Czechia', 'Česko'] },
  { countryCode: 'IE', countryName: 'Ireland', aliases: ['Éire'] },
  { countryCode: 'ES', countryName: 'Spain', aliases: ['España'] },
  { countryCode: 'PT', countryName: 'Portugal', aliases: [] },
  { countryCode: 'IT', countryName: 'Italy', aliases: ['Italia'] },
  { countryCode: 'GR', countryName: 'Greece', aliases: ['Hellas', 'Ελλάδα'] },
  { countryCode: 'FI', countryName: 'Finland', aliases: ['Suomi'] },
  { countryCode: 'HU', countryName: 'Hungary', aliases: ['Magyarország'] },
]

const BY_CODE = new Map(COUNTRIES.map((c) => [c.countryCode, c]))

const ALIAS_MAP = new Map<string, string>()
for (const c of COUNTRIES) {
  ALIAS_MAP.set(c.countryCode.toUpperCase(), c.countryCode)
  ALIAS_MAP.set(c.countryName.toUpperCase(), c.countryCode)
  for (const a of c.aliases) {
    ALIAS_MAP.set(a.toUpperCase(), c.countryCode)
  }
}
for (const [gisco, iso] of Object.entries(GISCO_TO_ISO)) {
  ALIAS_MAP.set(gisco.toUpperCase(), iso)
}

// ── Approximate country centroids (fallback when no geocoded lat/lon) ─

export const COUNTRY_CENTROIDS: Record<string, { lat: number; lon: number }> = {
  NL: { lat: 52.13, lon: 5.29 },
  DE: { lat: 51.16, lon: 10.45 },
  GB: { lat: 55.38, lon: -3.44 },
  BE: { lat: 50.50, lon: 4.47 },
  FR: { lat: 46.23, lon: 2.21 },
  AT: { lat: 47.52, lon: 14.55 },
  CH: { lat: 46.82, lon: 8.23 },
  LU: { lat: 49.82, lon: 6.13 },
  DK: { lat: 56.26, lon: 9.50 },
  SE: { lat: 60.13, lon: 18.64 },
  NO: { lat: 60.47, lon: 8.47 },
  PL: { lat: 51.92, lon: 19.15 },
  CZ: { lat: 49.82, lon: 15.47 },
  IE: { lat: 53.14, lon: -8.24 },
  ES: { lat: 40.46, lon: -3.75 },
  PT: { lat: 39.40, lon: -8.22 },
  IT: { lat: 41.87, lon: 12.57 },
  GR: { lat: 39.07, lon: 21.82 },
  FI: { lat: 61.92, lon: 25.75 },
  HU: { lat: 47.16, lon: 19.50 },
}

// ── Public API ───────────────────────────────────────────────────────

/**
 * Convert a GISCO CNTR_ID to canonical ISO alpha-2.
 * Most codes are already ISO; only UK→GB, EL→GR need translation.
 */
export function giscoToCanonical(cntrId: string): string {
  const normalized = cntrId.trim().toUpperCase()
  return GISCO_TO_ISO[normalized] ?? normalized
}

/** Convert canonical ISO alpha-2 to GISCO CNTR_ID. */
export function canonicalToGisco(isoCode: string): string {
  const normalized = isoCode.trim().toUpperCase()
  return ISO_TO_GISCO[normalized] ?? normalized
}

/**
 * Resolve any reasonable country input (code, name, alias) to a
 * canonical ISO alpha-2 code. Returns null if unrecognizable.
 */
export function toCanonicalCode(input: string): string | null {
  const normalized = input.trim().toUpperCase()
  return ALIAS_MAP.get(normalized) ?? null
}

/** Get the display name for a canonical country code. */
export function toDisplayName(code: string): string {
  return BY_CODE.get(code)?.countryName ?? code
}

/** Get the centroid for a canonical country code (fallback positioning). */
export function getCentroid(code: string): { lat: number; lon: number } | null {
  return COUNTRY_CENTROIDS[code] ?? null
}

/** All known country references. */
export function getAllCountries(): readonly CountryRef[] {
  return COUNTRIES
}
