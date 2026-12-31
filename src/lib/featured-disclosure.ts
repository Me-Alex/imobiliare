/**
 * Disclosed-featured labelling (Phase 90) — model-agnostic honesty
 * foundation. The revenue model is undecided (docs/revenue-decision.md)
 * and this is explicitly NOT a payment system: no prices, no checkout.
 *
 * Rules pinned here and guard-tested:
 * - One label everywhere: „Evidențiat”. Never „Recomandată” (implies
 *   platform endorsement), never „popular” (no popularity is measured),
 *   never a claim about who set it that the data does not carry.
 * - Featured never changes catalog order (Phase 51 sort has no
 *   featured input) and never breaks similar-listing ties. Its only
 *   ordering effect is the homepage selection strip, which discloses
 *   it in its description.
 * - If featured ever becomes paid (revenue option B), the label must
 *   become „Evidențiat (plătit)” in this one place and the disclosure
 *   must say so — a hidden paid boost must fail the guard tests, not
 *   ship quietly.
 */

export const FEATURED_LABEL = 'Evidențiat'

export const FEATURED_DISCLOSURE =
  '„Evidențiat” este o marcare declarată de proprietar sau agent, fără plată ' +
  'și fără măsurarea popularității. Nu schimbă ordinea din catalog și nu ' +
  'înseamnă o recomandare a platformei.'

export const FEATURED_HOME_DISCLOSURE =
  'Mai întâi anunțurile marcate ca evidențiate de proprietari sau agenți ' +
  '(fără plată și fără măsurarea popularității), apoi cele mai noi ' +
  'proprietăți publicate în București. În catalog, ordinea e cea aleasă ' +
  'de tine — evidențierea nu o schimbă.'
