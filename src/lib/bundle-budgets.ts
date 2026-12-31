import budgetsJson from './bundle-budgets.json'

/**
 * Route bundle budgets (Phase 68). The numbers live in
 * bundle-budgets.json so scripts/check-bundle-budgets.mjs can enforce
 * them against a real .next build without importing TypeScript.
 * Measured basis and headroom rationale are recorded in that file.
 */

export interface BundleBudgets {
  measuredOn: string
  basis: string
  headroomRationale: string
  /** Referenced JS bytes per route (includes lazy chunks; upper bound). */
  routes: Record<string, number>
  totalJsBytes: number
  largestChunkBytes: number
}

export interface BundleMeasurements {
  routes: Record<string, number>
  totalJsBytes: number
  largestChunkBytes: number
}

export interface BundleBudgetViolation {
  scope: string
  measuredBytes: number
  budgetBytes: number
  overByBytes: number
}

export const BUNDLE_BUDGETS: BundleBudgets = budgetsJson

export function evaluateBundleBudgets(
  measurements: BundleMeasurements,
  budgets: BundleBudgets = BUNDLE_BUDGETS,
): BundleBudgetViolation[] {
  const violations: BundleBudgetViolation[] = []
  for (const [route, budgetBytes] of Object.entries(budgets.routes)) {
    const measuredBytes = measurements.routes[route]
    if (measuredBytes === undefined) {
      violations.push({ scope: route, measuredBytes: -1, budgetBytes, overByBytes: 0 })
    } else if (measuredBytes > budgetBytes) {
      violations.push({ scope: route, measuredBytes, budgetBytes, overByBytes: measuredBytes - budgetBytes })
    }
  }
  if (measurements.totalJsBytes > budgets.totalJsBytes) {
    violations.push({
      scope: 'total-js',
      measuredBytes: measurements.totalJsBytes,
      budgetBytes: budgets.totalJsBytes,
      overByBytes: measurements.totalJsBytes - budgets.totalJsBytes,
    })
  }
  if (measurements.largestChunkBytes > budgets.largestChunkBytes) {
    violations.push({
      scope: 'largest-chunk',
      measuredBytes: measurements.largestChunkBytes,
      budgetBytes: budgets.largestChunkBytes,
      overByBytes: measurements.largestChunkBytes - budgets.largestChunkBytes,
    })
  }
  return violations
}
