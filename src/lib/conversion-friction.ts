/**
 * Conversion friction states (Phase 88) — pure logic.
 *
 * Inventory found two silent dead-ends on the listing page:
 * 1. Demo listings offered "Programează vizionare" + "Contactează
 *    agentul" exactly like real ones — a stranger could invest effort
 *    contacting nobody about a demonstrative listing (the aside even
 *    said "fără agent responsabil" while offering the buttons).
 * 2. Signed-in AGENT/ADMIN accounts saw the viewing button vanish
 *    with no explanation (canRequestViewing false → render nothing).
 *
 * Both now resolve to an explicit state with honest copy. This module
 * decides the state; the page renders it. No conversion claim is made
 * here — measuring the live funnel is Phase 87 + the stranger test in
 * docs/conversion-audit.md, neither of which has run on the live site.
 */

export type ListingCtaState =
  | { kind: 'schedule'; requiresAuth: boolean }
  | { kind: 'demo'; explanation: string }
  | { kind: 'staff'; explanation: string }

export interface ListingCtaInput {
  isDemo: boolean
  /** Null when signed out. */
  role: string | null
}

export function listingCtaState(input: ListingCtaInput): ListingCtaState {
  if (input.isDemo) {
    return {
      kind: 'demo',
      explanation:
        'Anunț demonstrativ: nu se pot programa vizionări și nu există un agent de contactat pentru el. Alege un anunț real din catalog pentru programare.',
    }
  }
  if (input.role === 'AGENT' || input.role === 'ADMIN') {
    return {
      kind: 'staff',
      explanation:
        'Conturile de agent/admin nu programează vizionări ca client. Cererile clienților apar în Agenda vizionărilor.',
    }
  }
  return { kind: 'schedule', requiresAuth: input.role === null }
}

/** Contact follows the same honesty rule: never for demo listings. */
export function contactCtaAvailable(input: ListingCtaInput): boolean {
  return !input.isDemo
}

/**
 * Measurable stranger-test criteria (docs/conversion-audit.md). Each
 * is a pass/fail observation a tester records; none is a target
 * conversion rate and none has been measured on the live site yet.
 */
export const CONVERSION_AUDIT_CRITERIA = [
  { id: 'find-listing', criterion: 'Stranger reaches a real (non-demo) listing detail from the homepage without help', measure: 'success yes/no + seconds + clicks' },
  { id: 'price-and-costs', criterion: 'Stranger can state price, transaction type and whether commission is declared/unknown', measure: 'correct/incorrect per item' },
  { id: 'contact-path', criterion: 'Stranger finds how to contact the responsible person and what happens after sending', measure: 'success yes/no + seconds; fields asked counted' },
  { id: 'viewing-path', criterion: 'Stranger finds viewing scheduling and understands auth is required before choosing a slot', measure: 'success yes/no + where they stopped' },
  { id: 'auth-return', criterion: 'After sign-in, stranger lands back on the viewing flow for the same listing', measure: 'returned to same listing yes/no' },
  { id: 'demo-honesty', criterion: 'Stranger can tell demo listings apart and is not offered contact/viewing for them', measure: 'identified demo yes/no' },
  { id: 'featured-honesty', criterion: 'Stranger can explain what "Evidențiat" means and that catalog order is their chosen sort', measure: 'explanation matches disclosure yes/no' },
  { id: 'zero-results', criterion: 'Impossible filter combination explains itself and offers a one-tap relaxation', measure: 'recovered to results yes/no + taps' },
] as const
