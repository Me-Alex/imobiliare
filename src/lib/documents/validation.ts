export interface InlineFieldSpec {
  key: string
  label: string
  placeholder: string
  type: 'text' | 'cnp' | 'email' | 'phone' | 'date' | 'number' | 'textarea'
  required: boolean
  widthClass?: string
  defaultValue?: string
}

const CNP_WEIGHTS = [2, 7, 9, 1, 4, 6, 3, 5, 8, 2, 7, 9]
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_RE = /^(?:\+?40|0)[237]\d{8}$/
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Validates a 13-digit Romanian CNP including sex/century, date, county code, and official control digit. */
export function validateRomanianCnp(raw: string): { valid: boolean; error?: string } {
  const cnp = raw.replace(/\s+/g, '')
  if (!/^\d{13}$/.test(cnp)) {
    return { valid: false, error: 'CNP-ul trebuie să conțină exact 13 cifre.' }
  }
  const s = Number(cnp[0])
  if (s < 1 || s > 8) {
    return { valid: false, error: 'Prima cifră a CNP-ului nu este validă.' }
  }
  const yy = Number(cnp.slice(1, 3))
  const mm = Number(cnp.slice(3, 5))
  const dd = Number(cnp.slice(5, 7))
  const jj = Number(cnp.slice(7, 9))

  const century = s === 1 || s === 2 ? 1900 : s === 3 || s === 4 ? 1800 : 2000
  const year = century + yy
  if (mm < 1 || mm > 12) {
    return { valid: false, error: 'Luna din CNP nu este validă.' }
  }
  const maxDay = new Date(year, mm, 0).getDate()
  if (dd < 1 || dd > maxDay) {
    return { valid: false, error: 'Ziua din CNP nu este validă.' }
  }
  if (!((jj >= 1 && jj <= 46) || jj === 51 || jj === 52)) {
    return { valid: false, error: 'Codul de județ din CNP nu este valid.' }
  }

  let sum = 0
  for (let i = 0; i < 12; i++) {
    sum += Number(cnp[i]) * CNP_WEIGHTS[i]
  }
  const remainder = sum % 11
  const expectedControl = remainder === 10 ? 1 : remainder
  if (Number(cnp[12]) !== expectedControl) {
    return { valid: false, error: 'Cifra de control a CNP-ului nu este validă.' }
  }
  return { valid: true }
}

export function validateDocumentField(field: InlineFieldSpec, rawValue: string | undefined): string | null {
  const value = (rawValue ?? '').trim()
  if (!value) {
    return field.required ? `Câmpul „${field.label}” este obligatoriu.` : null
  }
  switch (field.type) {
    case 'cnp': {
      const res = validateRomanianCnp(value)
      return res.valid ? null : (res.error || 'CNP invalid.')
    }
    case 'email':
      return EMAIL_RE.test(value) ? null : 'Introdu o adresă de e-mail validă.'
    case 'phone': {
      const digits = value.replace(/[\s().-]/g, '')
      return PHONE_RE.test(digits) ? null : 'Introdu un număr de telefon românesc valid (ex. 07xx xxx xxx).'
    }
    case 'date': {
      if (!ISO_DATE_RE.test(value)) return 'Formatul datei trebuie să fie AAAA-LL-ZZ.'
      const [y, m, d] = value.split('-').map(Number)
      const dt = new Date(y, m - 1, d)
      if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
        return 'Data introdusă nu este validă.'
      }
      return null
    }
    case 'number': {
      const num = Number(value.replace(/,/g, '.').replace(/\s+/g, ''))
      return Number.isFinite(num) && num >= 0 ? null : 'Introdu o valoare numerică validă.'
    }
    default:
      return null
  }
}

export interface DocumentProgressSummary {
  completedRequired: number
  totalRequired: number
  completedAll: number
  totalAll: number
  percent: number
  nextMissingKey: string | null
  errors: Record<string, string>
  isValid: boolean
}

export function computeDocumentProgress(
  fields: InlineFieldSpec[],
  values: Record<string, string>,
): DocumentProgressSummary {
  const errors: Record<string, string> = {}
  let completedRequired = 0
  let totalRequired = 0
  let completedAll = 0
  let nextMissingKey: string | null = null

  for (const field of fields) {
    const val = (values[field.key] ?? '').trim()
    const err = validateDocumentField(field, val)
    if (err) errors[field.key] = err

    if (val && !err) completedAll += 1
    if (field.required) {
      totalRequired += 1
      if (val && !err) {
        completedRequired += 1
      } else if (!nextMissingKey) {
        nextMissingKey = field.key
      }
    }
  }

  const percent = totalRequired === 0 ? 100 : Math.round((completedRequired / totalRequired) * 100)
  return {
    completedRequired,
    totalRequired,
    completedAll,
    totalAll: fields.length,
    percent,
    nextMissingKey,
    errors,
    isValid: Object.keys(errors).length === 0 && completedRequired === totalRequired,
  }
}

/** Deterministic SHA-256 hex digest of the canonical document content (Works in Cloudflare Workers & Browser). */
export async function computeCanonicalDocumentHash(params: {
  documentNumber: string
  kind: string
  title: string
  renderedText: string
  fieldValues: Record<string, string>
}): Promise<string> {
  const sortedEntries = Object.keys(params.fieldValues)
    .sort()
    .map((k) => [k, (params.fieldValues[k] ?? '').trim()])
  const payload = JSON.stringify({
    v: 1,
    documentNumber: params.documentNumber,
    kind: params.kind,
    title: params.title,
    renderedText: params.renderedText.replace(/\r\n?/g, '\n').trim(),
    fieldValues: sortedEntries,
  })
  const bytes = new TextEncoder().encode(payload)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}
