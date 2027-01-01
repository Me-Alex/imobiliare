import type { Property } from './types'

/**
 * Derived catalog filters (Phase 111): price per room, price per m² and
 * total monthly cost, computed only from declared listing fields.
 *
 * Honesty rules:
 * - Price/room needs price > 0 and rooms > 0; price/m² needs area > 0.
 *   Otherwise the value is unknown (null) — never 0, never estimated.
 * - Total monthly cost is defined for rentals only: rent + declared
 *   monthly costs (întreținere + utilități), and only when both share a
 *   currency (no conversion). Undeclared costs or a currency mismatch
 *   make it unknown; sale listings have no monthly total here (a
 *   mortgage depends on the buyer, not the listing).
 * - When a derived filter is active, listings with an unknown value are
 *   excluded AND counted, so the UI can label how many were hidden for
 *   missing data rather than silently dropping them.
 */

export interface DerivedFilterState {
  maxPricePerRoom: number | null
  maxPricePerSqm: number | null
  maxTotalMonthlyCost: number | null
}

export const NO_DERIVED_FILTERS: DerivedFilterState = {
  maxPricePerRoom: null, maxPricePerSqm: null, maxTotalMonthlyCost: null,
}

export function derivedFiltersActive(filters: DerivedFilterState): boolean {
  return filters.maxPricePerRoom !== null
    || filters.maxPricePerSqm !== null
    || filters.maxTotalMonthlyCost !== null
}

export function pricePerRoom(property: Pick<Property, 'price' | 'rooms'>): number | null {
  if (!Number.isFinite(property.price) || property.price <= 0) return null
  if (!Number.isFinite(property.rooms) || property.rooms <= 0) return null
  return property.price / property.rooms
}

export function pricePerSqmComputed(
  property: Pick<Property, 'price' | 'areaSqm'>,
): number | null {
  if (!Number.isFinite(property.price) || property.price <= 0) return null
  if (!Number.isFinite(property.areaSqm) || property.areaSqm <= 0) return null
  return property.price / property.areaSqm
}

function isRentTransaction(transaction: string): boolean {
  const value = transaction.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase()
  return value === 'RENT' || value === 'INCHIRIERE'
}

export function totalMonthlyCost(
  property: Pick<Property, 'price' | 'currency' | 'transaction' | 'monthlyCosts' | 'monthlyCostsCurrency'>,
): number | null {
  if (!isRentTransaction(property.transaction)) return null
  if (!Number.isFinite(property.price) || property.price <= 0) return null
  if (property.monthlyCosts === null || property.monthlyCosts === undefined) return null
  if (!Number.isFinite(property.monthlyCosts) || property.monthlyCosts < 0) return null
  const costsCurrency = (property.monthlyCostsCurrency ?? '').trim().toUpperCase()
  if (!costsCurrency || costsCurrency !== property.currency.trim().toUpperCase()) return null
  return property.price + property.monthlyCosts
}

export interface DerivedFilterResult<T> {
  properties: T[]
  /** Excluded because a needed value is unknown (labelled in UI). */
  excludedUnknown: number
  /** Excluded because a known value exceeds the cap. */
  excludedOverCap: number
}

export function applyDerivedFilters<T extends Property>(
  properties: readonly T[],
  filters: DerivedFilterState,
): DerivedFilterResult<T> {
  if (!derivedFiltersActive(filters)) {
    return { properties: [...properties], excludedUnknown: 0, excludedOverCap: 0 }
  }
  const kept: T[] = []
  let excludedUnknown = 0
  let excludedOverCap = 0
  for (const property of properties) {
    const checks: { value: number | null; cap: number | null }[] = [
      { value: pricePerRoom(property), cap: filters.maxPricePerRoom },
      { value: pricePerSqmComputed(property), cap: filters.maxPricePerSqm },
      { value: totalMonthlyCost(property), cap: filters.maxTotalMonthlyCost },
    ]
    let unknown = false
    let over = false
    for (const { value, cap } of checks) {
      if (cap === null) continue
      if (value === null) unknown = true
      else if (value > cap) over = true
    }
    if (unknown) excludedUnknown += 1
    else if (over) excludedOverCap += 1
    else kept.push(property)
  }
  return { properties: kept, excludedUnknown, excludedOverCap }
}

export function derivedFilterLabels(filters: DerivedFilterState): string[] {
  const labels: string[] = []
  const eur = (value: number) => `${value.toLocaleString('ro-RO')} €`
  if (filters.maxPricePerRoom !== null) labels.push(`Preț/cameră ≤ ${eur(filters.maxPricePerRoom)}`)
  if (filters.maxPricePerSqm !== null) labels.push(`Preț/m² ≤ ${eur(filters.maxPricePerSqm)}`)
  if (filters.maxTotalMonthlyCost !== null) {
    labels.push(`Cost lunar total (chirie + costuri declarate) ≤ ${eur(filters.maxTotalMonthlyCost)}`)
  }
  return labels
}
