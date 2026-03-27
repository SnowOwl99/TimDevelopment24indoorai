/**
 * Shared formatting utilities for dates, numbers, and currency.
 *
 * Prefer these over inline formatters to keep formatting consistent across
 * all dashboard pages, grids, and export outputs.
 */

const euroFormatter = new Intl.NumberFormat('nl-NL', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const gbpFormatter = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'GBP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const CURRENCY_FORMATTERS: Record<string, Intl.NumberFormat> = {
  EUR: euroFormatter,
  GBP: gbpFormatter,
}

export function formatCurrency(
  amount: number | string | null | undefined,
  currency: string = 'EUR',
): string {
  if (amount === null || amount === undefined || amount === '') return '-'
  const n = typeof amount === 'string' ? parseFloat(amount) : amount
  if (Number.isNaN(n)) return '-'
  const fmt = CURRENCY_FORMATTERS[currency] ?? euroFormatter
  return fmt.format(n)
}

export function formatNumber(
  value: number | string | null | undefined,
  decimals: number = 0,
): string {
  if (value === null || value === undefined || value === '') return '-'
  const n = typeof value === 'string' ? parseFloat(value) : value
  if (Number.isNaN(n)) return '-'
  return new Intl.NumberFormat('nl-NL', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(n)
}

export function formatDate(
  value: string | Date | null | undefined,
  style: 'short' | 'long' = 'short',
): string {
  if (!value) return '-'
  const d = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(d.getTime())) return '-'
  if (style === 'long') {
    return d.toLocaleDateString('nl-NL', { year: 'numeric', month: 'long', day: 'numeric' })
  }
  return d.toLocaleDateString('nl-NL', { year: 'numeric', month: '2-digit', day: '2-digit' })
}

export function formatPercentage(
  value: number | string | null | undefined,
  decimals: number = 1,
): string {
  if (value === null || value === undefined || value === '') return '-'
  const n = typeof value === 'string' ? parseFloat(value) : value
  if (Number.isNaN(n)) return '-'
  return `${n.toFixed(decimals)}%`
}
