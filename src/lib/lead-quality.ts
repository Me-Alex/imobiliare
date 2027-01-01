/**
 * Lead dedupe + honest spam scoring (Phase 105), pure logic.
 *
 * Inventory: Supabase `leads` had routing/SLA but no duplicate
 * detection and no spam signal at all — the same person enquiring
 * twice about one listing became two queue entries with two SLA
 * clocks, and a bot submission looked exactly like a client. The
 * stored `score` is a quality/routing score, not a spam verdict.
 *
 * Honesty rules:
 * - Read-time only, over the leads the staff member already loaded
 *   under RLS. Nothing is deleted, hidden, merged or auto-closed:
 *   a "probable duplicate" / "probable spam" label is a prompt to
 *   verify manually, with every signal listed in Romanian.
 * - Duplicate = same normalized email OR phone, same property
 *   (both without a property counts as the same general enquiry),
 *   chained within 72h. Same contact about a different property
 *   is "related", never a duplicate — people legitimately ask
 *   about several listings.
 * - The spam score is a transparent sum of named signals, capped
 *   at 100. It is not a probability and not identity verification.
 */

export interface LeadQualityInput {
  id: string
  name?: string | null
  email?: string | null
  phone?: string | null
  property_id?: string | null
  created_at: string
  budget_min?: number | string | null
  budget_max?: number | string | null
  /** Optional free text when the caller has it; CRM rows do not. */
  message?: string | null
}

export const LEAD_DUPLICATE_WINDOW_MS = 72 * 60 * 60 * 1000
export const LEAD_VELOCITY_WINDOW_MS = 24 * 60 * 60 * 1000

export const LEAD_QUALITY_HONESTY =
  'Etichetele de duplicat/spam sunt calculate din solicitările încărcate în CRM, '
  + 'cu semnalele afișate. Nimic nu este șters, ascuns sau închis automat: '
  + 'verifică manual înainte de a ignora o solicitare.'

/** Lowercase + trim only. Dots/plus-tags are NOT folded: folding
 *  would merge different people on some providers. */
export function normalizeLeadEmail(email: string | null | undefined): string | null {
  const value = (email ?? '').trim().toLowerCase()
  return value.includes('@') ? value : null
}

/** Romanian numbers to national form: +40 7xx… / 0040… / 40… → 07xx… */
export function normalizeLeadPhone(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '')
  if (!digits) return null
  if (digits.startsWith('0040')) return `0${digits.slice(4)}`
  if (digits.startsWith('40') && digits.length === 11) return `0${digits.slice(2)}`
  return digits
}

/** Plausible RO shape: mobile 07 + 8 digits, landline 02/03 + 8. */
export function isPlausibleRoPhone(normalized: string | null): boolean {
  return normalized !== null && /^0[237]\d{8}$/.test(normalized)
}

/** Small, named set of throwaway domains. A signal, never a block:
 *  a real client can use one, which is why it only adds points. */
export const DISPOSABLE_EMAIL_DOMAINS = [
  'mailinator.com', 'guerrillamail.com', '10minutemail.com',
  'tempmail.com', 'throwawaymail.com', 'yopmail.com', 'sharklasers.com',
] as const

export interface LeadSpamSignal {
  key: string
  points: number
  label: string
}

export type LeadSpamBand = 'low' | 'medium' | 'high'

export const LEAD_SPAM_BAND_LABELS: Record<LeadSpamBand, string> = {
  low: 'Fără semnale de spam',
  medium: 'De verificat (semnale de spam)',
  high: 'Probabil spam — verifică manual',
}

export interface LeadQuality {
  leadId: string
  /** Earliest lead in the duplicate cluster, when this is a later copy. */
  duplicateOfId: string | null
  duplicateCount: number
  /** Same contact, different property — context, not a duplicate. */
  relatedCount: number
  spamScore: number
  spamBand: LeadSpamBand
  signals: LeadSpamSignal[]
  /** One-line Romanian summary for the CRM row; null when clean. */
  summary: string | null
}

interface PreparedLead {
  input: LeadQualityInput
  email: string | null
  phone: string | null
  createdMs: number
}

function sameContact(a: PreparedLead, b: PreparedLead): boolean {
  return (a.email !== null && a.email === b.email)
    || (a.phone !== null && a.phone === b.phone)
}

function spamSignals(
  lead: PreparedLead,
  velocity24h: number,
): LeadSpamSignal[] {
  const signals: LeadSpamSignal[] = []
  const { input, email, phone } = lead
  const name = (input.name ?? '').trim()

  if (!email && !phone) {
    signals.push({ key: 'no_contact', points: 25, label: 'Fără email și fără telefon utilizabil' })
  }
  if (email) {
    const domain = email.slice(email.indexOf('@') + 1)
    if ((DISPOSABLE_EMAIL_DOMAINS as readonly string[]).includes(domain)) {
      signals.push({ key: 'disposable_email', points: 35, label: `Email de unică folosință (${domain})` })
    }
  }
  if (phone && !isPlausibleRoPhone(phone)) {
    signals.push({ key: 'phone_shape', points: 20, label: 'Telefonul nu are formă de număr românesc (07/02/03 + 8 cifre)' })
  }
  if (/https?:\/\/|www\.|\S+@\S+\.\S+/.test(name)) {
    signals.push({ key: 'name_is_link', points: 25, label: 'Numele conține un link sau o adresă de email' })
  } else if (/(.)\1{4,}/.test(name)) {
    signals.push({ key: 'name_repeated', points: 15, label: 'Numele conține caractere repetate de multe ori' })
  }
  const message = (input.message ?? '').trim()
  if (message) {
    const links = message.match(/https?:\/\/|www\./gi)?.length ?? 0
    if (links >= 2) {
      signals.push({ key: 'message_links', points: 30, label: `Mesajul conține ${links} linkuri` })
    } else if (links === 1) {
      signals.push({ key: 'message_link', points: 15, label: 'Mesajul conține un link' })
    }
  }
  if (velocity24h >= 5) {
    signals.push({ key: 'velocity', points: 40, label: `${velocity24h} solicitări de la același contact în 24 de ore` })
  } else if (velocity24h >= 3) {
    signals.push({ key: 'velocity', points: 25, label: `${velocity24h} solicitări de la același contact în 24 de ore` })
  }
  const budgetMin = Number(input.budget_min)
  const budgetMax = Number(input.budget_max)
  if (Number.isFinite(budgetMin) && Number.isFinite(budgetMax)
    && budgetMin > 0 && budgetMax > 0 && budgetMin > budgetMax) {
    signals.push({ key: 'budget_inverted', points: 10, label: 'Bugetul minim este mai mare decât cel maxim' })
  }
  return signals
}

/**
 * Assess every lead against the loaded set. Deterministic, O(n²)
 * over the CRM page's loaded rows (bounded by RLS + the page load).
 */
export function assessLeadQuality(
  leads: readonly LeadQualityInput[],
): Map<string, LeadQuality> {
  const prepared: PreparedLead[] = leads.map((input) => ({
    input,
    email: normalizeLeadEmail(input.email),
    phone: normalizeLeadPhone(input.phone),
    createdMs: Date.parse(input.created_at),
  })).filter((lead) => Number.isFinite(lead.createdMs))
  const byTime = [...prepared].sort((a, b) => a.createdMs - b.createdMs)

  // Duplicate clusters: union-find over same-contact + same-property
  // pairs chained within the window (each hop ≤72h, so a steady
  // drip stays one cluster while a return months later is fresh).
  const parent = new Map<string, string>(byTime.map((lead) => [lead.input.id, lead.input.id]))
  const find = (id: string): string => {
    let root = id
    while (parent.get(root) !== root) root = parent.get(root) ?? root
    return root
  }
  const union = (a: string, b: string) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent.set(rb, ra)
  }
  for (let i = 0; i < byTime.length; i += 1) {
    for (let j = i + 1; j < byTime.length; j += 1) {
      const a = byTime[i]
      const b = byTime[j]
      if (!a || !b) continue
      if (b.createdMs - a.createdMs > LEAD_DUPLICATE_WINDOW_MS) break
      if (!sameContact(a, b)) continue
      const sameProperty = (a.input.property_id ?? null) === (b.input.property_id ?? null)
      if (sameProperty) union(a.input.id, b.input.id)
    }
  }
  const clusters = new Map<string, PreparedLead[]>()
  for (const lead of byTime) {
    const root = find(lead.input.id)
    clusters.set(root, [...(clusters.get(root) ?? []), lead])
  }

  const result = new Map<string, LeadQuality>()
  for (const lead of prepared) {
    const cluster = clusters.get(find(lead.input.id)) ?? [lead]
    const original = cluster[0]
    const duplicateOfId = cluster.length > 1 && original && original.input.id !== lead.input.id
      ? original.input.id
      : null
    const relatedCount = prepared.filter((other) =>
      other.input.id !== lead.input.id
      && sameContact(lead, other)
      && (other.input.property_id ?? null) !== (lead.input.property_id ?? null)).length
    const velocity24h = prepared.filter((other) =>
      sameContact(lead, other)
      && Math.abs(other.createdMs - lead.createdMs) <= LEAD_VELOCITY_WINDOW_MS).length
    const signals = spamSignals(lead, velocity24h)
    const spamScore = Math.min(100, signals.reduce((sum, signal) => sum + signal.points, 0))
    const spamBand: LeadSpamBand = spamScore >= 50 ? 'high' : spamScore >= 25 ? 'medium' : 'low'
    const parts: string[] = []
    if (duplicateOfId) parts.push(`Probabil duplicat al solicitării din ${new Date(original?.createdMs ?? lead.createdMs).toLocaleDateString('ro-RO')}`)
    else if (cluster.length > 1) parts.push(`Are ${cluster.length - 1} ${cluster.length === 2 ? 'duplicat probabil' : 'duplicate probabile'} în 72 de ore`)
    if (spamBand !== 'low') parts.push(`${LEAD_SPAM_BAND_LABELS[spamBand]} (scor ${spamScore}/100)`)
    result.set(lead.input.id, {
      leadId: lead.input.id,
      duplicateOfId,
      duplicateCount: cluster.length - 1,
      relatedCount,
      spamScore,
      spamBand,
      signals,
      summary: parts.length ? parts.join(' · ') : null,
    })
  }
  return result
}
