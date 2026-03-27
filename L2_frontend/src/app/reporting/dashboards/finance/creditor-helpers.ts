/**
 * Shared helpers for creditor enrichment: intercompany detection and category classification.
 *
 * IC detection: a creditor is intercompany when its AccountName matches any known
 * Exact Online division name (substring match, min 5 chars, case-insensitive, trimmed).
 * This catches entities like "24 Indoor Support" that are divisions themselves.
 *
 * Category classification: deterministic keyword rules on AccountName / Description.
 * Intended as a first pass; can be replaced with a DB mapping later.
 */

// ---------------------------------------------------------------------------
// Intercompany Detection
// ---------------------------------------------------------------------------

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim()
}

/** Normalize DivisionCode for Map lookups (JSON may deserialize as number or string). */
export function normalizeDivisionCode(code: unknown): number | null {
  if (code == null) return null
  const n = typeof code === 'number' ? code : Number(code)
  return Number.isFinite(n) ? n : null
}

/**
 * Prefer DivisionName from the API (DB join); else client division list; else code as string.
 * Ensures AG Grid filters match visible division labels.
 */
export function resolveDivisionDisplayName(
  divisionCode: unknown,
  apiDivisionName: string | null | undefined,
  lookup: Map<number, string>,
): string {
  const trimmed = (apiDivisionName ?? '').trim()
  if (trimmed) return trimmed
  const n = normalizeDivisionCode(divisionCode)
  if (n != null && lookup.has(n)) return lookup.get(n)!
  return String(divisionCode ?? '')
}

/** Minimal shape for building stable division names from payables/receivables rows. */
export type DivisionRowLike = { DivisionCode?: unknown; DivisionName?: string | null }

export type DivisionListEntry = { DivisionCode: number; DivisionName: string }

/**
 * One display name per DivisionCode for the current dataset: prefer venue/division list,
 * then any non-empty API DivisionName seen for that code, else the code string.
 * Prevents mixed labels for the same code (which breaks AG Grid filters vs By Entity totals).
 */
export function buildCanonicalDivisionNameMap(
  rows: DivisionRowLike[],
  divisionList: DivisionListEntry[],
): Map<number, string> {
  const map = new Map<number, string>()
  for (const d of divisionList) {
    const n = normalizeDivisionCode(d.DivisionCode)
    if (n != null) map.set(n, d.DivisionName)
  }
  for (const r of rows) {
    const code = normalizeDivisionCode(r.DivisionCode)
    if (code == null || map.has(code)) continue
    const api = (r.DivisionName ?? '').trim()
    if (api) map.set(code, api)
  }
  for (const r of rows) {
    const code = normalizeDivisionCode(r.DivisionCode)
    if (code == null || map.has(code)) continue
    map.set(code, String(code))
  }
  return map
}

/** Stable grid label: same string for every row sharing a DivisionCode. */
export function buildCanonicalDivisionLabel(
  divisionCode: unknown,
  canonicalNames: Map<number, string>,
): string {
  const code = normalizeDivisionCode(divisionCode)
  if (code == null) return ''
  const name = canonicalNames.get(code) ?? String(code)
  return `${name} (${code})`
}

/**
 * Build an IC checker from a list of division names.
 * Returns a function that checks whether a given account name is intercompany.
 */
export function buildICChecker(divisionNames: string[]): (accountName: string) => boolean {
  const normalizedDivNames = divisionNames
    .map(normalize)
    .filter(dn => dn.length >= 5)

  return (accountName: string): boolean => {
    const normalizedAccount = normalize(accountName)
    if (!normalizedAccount) return false
    return normalizedDivNames.some(
      dn => normalizedAccount.includes(dn) || dn.includes(normalizedAccount),
    )
  }
}

// ---------------------------------------------------------------------------
// Country Detection (heuristic from division name)
// ---------------------------------------------------------------------------

export function detectCountry(divisionName: string): string {
  if (divisionName.includes('GmbH')) return 'DE'
  if (divisionName.includes('Ltd') || divisionName.includes('UK')) return 'GB'
  return 'NL'
}

// ---------------------------------------------------------------------------
// Creditor Category Classification
// ---------------------------------------------------------------------------

export type CreditorCategory = 'Rent' | 'Critical' | 'Operations' | 'CAPEX Other'

const RENT_KEYWORDS = [
  'rent', 'huur', 'lease', 'leasing', 'landlord', 'property', 'vastgoed',
  'immobilien', 'pacht', 'miete', 'miet',
]

const CRITICAL_KEYWORDS = [
  'energy', 'energie', 'strom', 'gas', 'water', 'wasser', 'electricity',
  'insurance', 'verzekering', 'versicherung', 'tax', 'belasting', 'steuer',
  'utilities', 'nutsvoorziening',
]

const OPERATIONS_KEYWORDS = [
  'food', 'voeding', 'lebensmittel', 'catering',
  'cleaning', 'schoonmaak', 'reinigung',
  'logistics', 'logistiek', 'transport',
  'maintenance', 'onderhoud', 'wartung', 'instandhaltung',
  'consumables', 'verbruiks', 'supplies',
  'services', 'dienst',
]

export function classifyCreditor(
  accountName: string,
  description?: string | null,
): CreditorCategory {
  const haystack = normalize(`${accountName} ${description ?? ''}`)

  if (RENT_KEYWORDS.some(kw => haystack.includes(kw))) return 'Rent'
  if (CRITICAL_KEYWORDS.some(kw => haystack.includes(kw))) return 'Critical'
  if (OPERATIONS_KEYWORDS.some(kw => haystack.includes(kw))) return 'Operations'
  return 'CAPEX Other'
}

export const CATEGORY_ORDER: CreditorCategory[] = ['Rent', 'Critical', 'Operations', 'CAPEX Other']
