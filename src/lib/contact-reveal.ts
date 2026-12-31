/**
 * Contact reveal protection (Phase 83).
 *
 * Inventory: agent phone/email live only in `profiles` (server-side).
 * Public surfaces never carried them: the public-agent RPC/module
 * drops email/phone, property payloads carry only `agentId`, and the
 * contact entry points open a form — no contact in page source to
 * scrape. What was missing was any way for an agent who *wants* to be
 * reachable directly to offer that, safely.
 *
 * Model: opt-in only (`profiles.contact_reveal_opt_in`, default false,
 * migration 20261231050000 queued). Reveal requires a signed-in
 * account, is rate-limited per account + IP, and every successful
 * reveal is logged in `contact_reveal_log` by the SECURITY DEFINER
 * RPC that returns the contact — the log insert and the disclosure
 * are one database operation, so a reveal cannot happen unlogged.
 * Non-opted-in, inactive, non-agent or contact-less profiles answer
 * an honest "indisponibil" with the reason class, never a placeholder
 * number. Failed attempts are rate-limited but not logged (stated
 * limit); the log records disclosures, which is what privacy needs.
 */

export type RevealUnavailableReason =
  | 'not_opted_in'
  | 'no_contact'
  | 'agent_unavailable'
  | 'migration_pending'

export const REVEAL_UNAVAILABLE_LABELS: Record<RevealUnavailableReason, string> = {
  not_opted_in:
    'Agentul nu a activat afișarea directă a datelor de contact. Folosește formularul de contact.',
  no_contact:
    'Agentul nu are date de contact înregistrate pentru afișare directă. Folosește formularul de contact.',
  agent_unavailable:
    'Datele de contact nu sunt disponibile pentru acest agent. Folosește formularul de contact.',
  migration_pending:
    'Afișarea directă a contactului nu este încă activă (migrare în așteptare). Folosește formularul de contact.',
}

export interface RevealedContact {
  phone: string | null
  email: string | null
}

/** Normalize an RPC row; empty strings are not contact data. */
export function normalizeRevealedContact(row: unknown): RevealedContact | null {
  if (!row || typeof row !== 'object') return null
  const record = row as Record<string, unknown>
  const phone = typeof record.phone === 'string' && record.phone.trim() ? record.phone.trim() : null
  const email = typeof record.email === 'string' && record.email.trim() ? record.email.trim() : null
  if (!phone && !email) return null
  return { phone, email }
}

/** Map RPC exception messages to honest unavailable reasons. */
export function revealUnavailableReason(message: string): RevealUnavailableReason | null {
  if (/contact_not_opted_in/.test(message)) return 'not_opted_in'
  if (/contact_not_recorded/.test(message)) return 'no_contact'
  if (/agent_not_available/.test(message)) return 'agent_unavailable'
  return null
}

export function isContactRevealSchemaMissingError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false
  if (['42P01', '42703', 'PGRST204', 'PGRST205', '42883'].includes(error.code ?? '')) return true
  return /contact_reveal|reveal_agent_contact/i.test(error.message ?? '')
    && /does not exist|schema cache|could not find/i.test(error.message ?? '')
}
