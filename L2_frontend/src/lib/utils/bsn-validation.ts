/**
 * BSN (Burgerservicenummer) validation - Dutch 11-proef
 * Validates 9-digit BSN using the official algorithm.
 */

export function validateBSN(bsn: string): boolean {
  if (!/^\d{9}$/.test(bsn)) return false
  // 11-proef: multiply digits by 9,8,7,6,5,4,3,2,-1 and sum must be divisible by 11
  const digits = bsn.split('').map(Number)
  const multipliers = [9, 8, 7, 6, 5, 4, 3, 2, -1]
  const sum = digits.reduce((acc, d, i) => acc + d * multipliers[i], 0)
  return sum > 0 && sum % 11 === 0
}
