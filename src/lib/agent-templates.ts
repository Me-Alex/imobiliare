/**
 * Agent response templates (Phase 112).
 *
 * Inventory: CRM leads had tel:/mailto: links but no reusable reply
 * text; agents retyped the same first response. Templates are owned
 * by the agent (RLS: owner-only, agent/admin role to create — see
 * migration 20270101060000), contain placeholders filled ONLY from
 * real lead/listing fields, and are always previewed before use.
 * Nothing is auto-sent: the agent copies the preview or opens their
 * own mail client with it prefilled and presses send themselves.
 *
 * Honesty: a placeholder with no real value renders as a visible
 * [lipsă: …] marker and is reported in `missing`, never silently
 * blanked or invented. Unknown placeholders are reported too.
 */

export interface AgentTemplate {
  id: string
  ownerId: string
  title: string
  body: string
  createdAt: string
  updatedAt: string
}

export const AGENT_TEMPLATE_TITLE_MAX = 80
export const AGENT_TEMPLATE_BODY_MAX = 2000
export const AGENT_TEMPLATES_MAX = 50

/** Placeholders an agent may use, with what fills them. */
export const TEMPLATE_PLACEHOLDERS = [
  { key: 'nume_client', label: 'Numele clientului (din solicitare)' },
  { key: 'titlu_proprietate', label: 'Titlul proprietății (din solicitare)' },
  { key: 'zona', label: 'Zona proprietății sau zona de interes a clientului' },
  { key: 'pret', label: 'Prețul proprietății, cu moneda anunțului' },
  { key: 'buget', label: 'Bugetul declarat de client' },
  { key: 'agent', label: 'Numele agentului (din cont)' },
] as const

export type TemplatePlaceholderKey = (typeof TEMPLATE_PLACEHOLDERS)[number]['key']

export interface TemplateContext {
  leadName?: string | null
  propertyTitle?: string | null
  zone?: string | null
  price?: number | string | null
  currency?: string | null
  budgetMin?: number | string | null
  budgetMax?: number | string | null
  agentName?: string | null
}

function money(value: number | string | null | undefined, currency: string): string | null {
  if (value === null || value === undefined || value === '') return null
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount <= 0) return null
  return `${amount.toLocaleString('ro-RO')} ${currency}`
}

function placeholderValues(context: TemplateContext): Record<TemplatePlaceholderKey, string | null> {
  const currency = (context.currency ?? 'EUR').trim().toUpperCase() || 'EUR'
  const budgetMin = money(context.budgetMin, currency)
  const budgetMax = money(context.budgetMax, currency)
  return {
    nume_client: context.leadName?.trim() || null,
    titlu_proprietate: context.propertyTitle?.trim() || null,
    zona: context.zone?.trim() || null,
    pret: money(context.price, currency),
    buget: budgetMin && budgetMax
      ? `${budgetMin} – ${budgetMax}`
      : budgetMax ? `până la ${budgetMax}` : budgetMin ? `de la ${budgetMin}` : null,
    agent: context.agentName?.trim() || null,
  }
}

export interface RenderedTemplate {
  text: string
  /** Known placeholders with no real value (rendered as [lipsă: …]). */
  missing: TemplatePlaceholderKey[]
  /** Placeholders in the body that are not supported at all. */
  unknown: string[]
  /** True when the preview is safe to copy/send as-is. */
  ready: boolean
}

export function renderAgentTemplate(body: string, context: TemplateContext): RenderedTemplate {
  const values = placeholderValues(context)
  const known = new Set<string>(TEMPLATE_PLACEHOLDERS.map((p) => p.key))
  const missing = new Set<TemplatePlaceholderKey>()
  const unknown = new Set<string>()
  const text = body.replace(/\{([a-z_]+)\}/g, (match, key: string) => {
    if (!known.has(key)) {
      unknown.add(key)
      return match
    }
    const value = values[key as TemplatePlaceholderKey]
    if (value === null) {
      missing.add(key as TemplatePlaceholderKey)
      return `[lipsă: ${key}]`
    }
    return value
  })
  return {
    text,
    missing: [...missing],
    unknown: [...unknown],
    ready: missing.size === 0 && unknown.size === 0,
  }
}

export function agentTemplateError(title: string, body: string): string | null {
  if (!title.trim()) return 'Scrie un titlu pentru șablon.'
  if (title.trim().length > AGENT_TEMPLATE_TITLE_MAX) {
    return `Titlul poate avea maximum ${AGENT_TEMPLATE_TITLE_MAX} de caractere.`
  }
  if (!body.trim()) return 'Scrie textul șablonului.'
  if (body.length > AGENT_TEMPLATE_BODY_MAX) {
    return `Textul poate avea maximum ${AGENT_TEMPLATE_BODY_MAX} de caractere.`
  }
  const rendered = renderAgentTemplate(body, {})
  if (rendered.unknown.length > 0) {
    return `Placeholder necunoscut: ${rendered.unknown.map((key) => `{${key}}`).join(', ')}. Folosește doar lista afișată.`
  }
  return null
}

/** Pre-migration grace: table absent → feature not yet activated. */
export function isAgentTemplatesMissingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; message?: unknown }
  if (['42P01', 'PGRST205', 'PGRST204'].includes(String(record.code ?? ''))) return true
  return typeof record.message === 'string'
    && /agent_response_templates/.test(record.message)
    && /(does not exist|not find|schema cache)/i.test(record.message)
}

export function parseAgentTemplateRow(row: unknown): AgentTemplate | null {
  if (!row || typeof row !== 'object') return null
  const r = row as Record<string, unknown>
  if (typeof r.id !== 'string' || typeof r.owner_id !== 'string') return null
  if (typeof r.title !== 'string' || typeof r.body !== 'string') return null
  return {
    id: r.id, ownerId: r.owner_id, title: r.title, body: r.body,
    createdAt: typeof r.created_at === 'string' ? r.created_at : '',
    updatedAt: typeof r.updated_at === 'string' ? r.updated_at : '',
  }
}
