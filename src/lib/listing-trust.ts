import type { Property } from './types'
import { transactionKind } from './zone-evidence'

/**
 * Listing trust + affordability logic.
 *
 * Data reality (inventoried 2026-12-28): the Property model has NO fields
 * for commission, monthly costs, energy class, cadastre, verification,
 * agent/owner identity, or price history. This module therefore derives
 * an honest structured status per item — "necompletat" until the data
 * exists — and reads optional extended fields if a future API provides
 * them, so declared/verified states appear only with real data (+date).
 * Nothing here invents values, dates, or names.
 */

export type TrustStatus = 'verificat' | 'declarat' | 'necompletat' | 'demo'

export interface TrustItem {
  key: string
  label: string
  status: TrustStatus
  /** What is known, in plain Romanian. */
  detail: string
  /** What the buyer/tenant should ask or do next. */
  nextStep: string
}

export const TRUST_STATUS_LABELS: Record<TrustStatus, string> = {
  verificat: 'Verificat',
  declarat: 'Declarat în anunț',
  necompletat: 'Necompletat',
  demo: 'Demo',
}

type Extended = Record<string, unknown>

function ext(property: Property): Extended {
  return property as unknown as Extended
}

function strField(e: Extended, ...keys: string[]): string | null {
  for (const k of keys) {
    const v = e[k]
    if (typeof v === 'string' && v.trim()) return v.trim()
  }
  return null
}

function numField(e: Extended, ...keys: string[]): number | null {
  for (const k of keys) {
    const v = e[k]
    if (typeof v === 'number' && Number.isFinite(v)) return v
    if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) return Number(v)
  }
  return null
}

function formatDateRo(iso: string): string | null {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return new Intl.DateTimeFormat('ro-RO', { day: '2-digit', month: 'long', year: 'numeric' }).format(d)
}

/**
 * Status for an item backed by an optional field. "Verificat" requires
 * both a value and a verification date in the data; a bare value is
 * only "declarat". No value → "necompletat".
 */
function fieldItem(
  base: { key: string; label: string; missingDetail: string; nextStep: string },
  value: string | null,
  verifiedAt: string | null,
): TrustItem {
  if (!value) {
    return { key: base.key, label: base.label, status: 'necompletat', detail: base.missingDetail, nextStep: base.nextStep }
  }
  const verifiedDate = verifiedAt ? formatDateRo(verifiedAt) : null
  if (verifiedDate) {
    return {
      key: base.key,
      label: base.label,
      status: 'verificat',
      detail: `${value} · verificat la ${verifiedDate}`,
      nextStep: base.nextStep,
    }
  }
  return { key: base.key, label: base.label, status: 'declarat', detail: value, nextStep: base.nextStep }
}

export function deriveTrustChecklist(property: Property): TrustItem[] {
  if (property.isDemo) {
    const demo = (key: string, label: string): TrustItem => ({
      key,
      label,
      status: 'demo',
      detail: 'Anunț demonstrativ — nu reprezintă o proprietate reală și nimic din el nu este verificat.',
      nextStep: 'Folosește-l doar ca exemplu de prezentare.',
    })
    return [
      demo('identitate', 'Proprietar / agent responsabil'),
      demo('comision', 'Comision de intermediere'),
      demo('costuri', 'Costuri lunare'),
      demo('energie', 'Certificat energetic'),
      demo('cadastru', 'Cadastru / intabulare'),
      demo('documente', 'Documente de proprietate'),
    ]
  }

  const e = ext(property)
  const verifiedAt = strField(e, 'verifiedAt', 'verificationDate')
  const agentName = strField(e, 'agentName', 'ownerName', 'responsibleAgent')
  const commissionPct = numField(e, 'commissionPercent', 'commissionPct')
  const commissionText =
    strField(e, 'commission', 'commissionNote') ??
    (commissionPct !== null ? `Comision declarat: ${commissionPct}%` : null)
  const monthlyCosts = numField(e, 'monthlyCosts', 'maintenanceCosts', 'monthlyCost')
  const energyClass = strField(e, 'energyClass', 'energyCertificateClass')
  const cadastre = strField(e, 'cadastralNumber', 'cadastreStatus', 'landRegistryStatus')
  const documents = strField(e, 'documentsStatus', 'ownershipDocuments')
  const updated = formatDateRo(property.updatedAt)

  const items: TrustItem[] = [
    fieldItem(
      {
        key: 'identitate',
        label: 'Proprietar / agent responsabil',
        missingDetail: 'Anunțul nu publică numele proprietarului sau al agentului responsabil.',
        nextStep: 'Cere numele și calitatea persoanei (proprietar sau intermediar) înainte de vizionare.',
      },
      agentName,
      verifiedAt,
    ),
    fieldItem(
      {
        key: 'comision',
        label: 'Comision de intermediere',
        missingDetail: 'Comisionul nu este publicat în anunț.',
        nextStep: 'Cere procentul exact și cine îl plătește, în scris, înainte de ofertă.',
      },
      commissionText,
      null,
    ),
    fieldItem(
      {
        key: 'costuri',
        label: 'Costuri lunare',
        missingDetail: 'Întreținerea și utilitățile nu sunt publicate în anunț.',
        nextStep: 'Cere ultima listă de întreținere și costurile medii de utilități.',
      },
      monthlyCosts !== null ? `Costuri lunare declarate: ${monthlyCosts} ${property.currency}` : null,
      null,
    ),
    fieldItem(
      {
        key: 'energie',
        label: 'Certificat energetic',
        missingDetail: 'Clasa energetică nu este publicată în anunț.',
        nextStep: 'Solicită certificatul de performanță energetică înainte de semnare.',
      },
      energyClass ? `Clasă energetică declarată: ${energyClass}` : null,
      verifiedAt,
    ),
    fieldItem(
      {
        key: 'cadastru',
        label: 'Cadastru / intabulare',
        missingDetail: 'Situația cadastrală nu este publicată în anunț.',
        nextStep: 'Cere extrasul de carte funciară și verifică intabularea și sarcinile.',
      },
      cadastre,
      verifiedAt,
    ),
    fieldItem(
      {
        key: 'documente',
        label: 'Documente de proprietate',
        missingDetail: 'Disponibilitatea actelor nu este confirmată în anunț.',
        nextStep: 'Solicită lista documentelor disponibile prin butonul de mai jos.',
      },
      documents,
      verifiedAt,
    ),
    {
      key: 'date-anunt',
      label: 'Datele anunțului',
      status: 'declarat',
      detail: updated
        ? `Preț, suprafață și caracteristici declarate de publicator · actualizat la ${updated}.`
        : 'Preț, suprafață și caracteristici declarate de publicator.',
      nextStep: 'Reconfirmă suprafața utilă și dotările la vizionare.',
    },
    property.lat !== null && property.lng !== null
      ? {
          key: 'pozitie',
          label: 'Poziție pe hartă',
          status: 'declarat',
          detail: 'Coordonatele sunt publicate în anunț; precizia exactă nu este verificată.',
          nextStep: 'Confirmă adresa exactă înainte de vizionare.',
        }
      : {
          key: 'pozitie',
          label: 'Poziție pe hartă',
          status: 'necompletat',
          detail: 'Coordonatele nu sunt publicate în anunț.',
          nextStep: 'Cere adresa exactă înainte de vizionare.',
        },
  ]
  return items
}

/** Whole days since publication; null for invalid dates, 0 for future. */
export function daysOnMarket(createdAt: string, now: Date = new Date()): number | null {
  const t = new Date(createdAt).getTime()
  if (!Number.isFinite(t)) return null
  const diff = now.getTime() - t
  if (diff <= 0) return 0
  return Math.floor(diff / (24 * 60 * 60 * 1000))
}

export interface PriceContext {
  ownPricePerSqm: number
  zoneMedianPricePerSqm: number
  /** Positive = above zone median. */
  deltaPercent: number
  sample: number
}

/**
 * This listing's €/m² vs the computed zone median (slice 2 evidence,
 * demo excluded). Null when either side lacks credible data — including
 * demo listings, rentals, and zones below the median sample threshold.
 */
export function priceContext(
  property: Property,
  zoneMedianPricePerSqm: number | null,
  sample: number,
): PriceContext | null {
  if (property.isDemo) return null
  if (transactionKind(property.transaction) !== 'sale') return null
  if (property.currency !== 'EUR' || property.price <= 0 || property.areaSqm <= 0) return null
  if (zoneMedianPricePerSqm === null || zoneMedianPricePerSqm <= 0 || sample <= 0) return null
  const own = property.price / property.areaSqm
  return {
    ownPricePerSqm: own,
    zoneMedianPricePerSqm,
    deltaPercent: ((own - zoneMedianPricePerSqm) / zoneMedianPricePerSqm) * 100,
    sample,
  }
}

export interface MortgageEstimate {
  downPayment: number
  loanAmount: number
  monthlyPayment: number
  totalInterest: number
  totalPaid: number
}

/**
 * Standard annuity estimate — same math as the full calculator.
 * Inputs are clamped to sane ranges; returns null for unusable input.
 * The rate is whatever the user enters ("din oferta băncii"), never a
 * claim about current bank pricing.
 */
export function mortgageEstimate(input: {
  price: number
  downPaymentPercent: number
  years: number
  annualRatePercent: number
}): MortgageEstimate | null {
  const { price } = input
  if (!Number.isFinite(price) || price <= 0) return null
  const downPct = Math.min(90, Math.max(0, input.downPaymentPercent))
  const years = Math.min(35, Math.max(1, Math.round(input.years)))
  const rate = Math.min(30, Math.max(0, input.annualRatePercent))
  const downPayment = price * (downPct / 100)
  const loanAmount = price - downPayment
  const payments = years * 12
  const monthlyRate = rate / 100 / 12
  const monthlyPayment =
    monthlyRate > 0
      ? (loanAmount * monthlyRate * Math.pow(1 + monthlyRate, payments)) /
        (Math.pow(1 + monthlyRate, payments) - 1)
      : loanAmount / payments
  const totalPaid = monthlyPayment * payments
  return {
    downPayment,
    loanAmount,
    monthlyPayment,
    totalInterest: totalPaid - loanAmount,
    totalPaid,
  }
}

export interface DocumentReadinessItem {
  key: string
  label: string
  status: TrustStatus
  detail: string
}

/**
 * Documents a transaction normally needs, from the repo's document
 * types (ownership_title, land_registry_excerpt, fiscal_certificate,
 * energy_certificate). Availability per listing is unknown unless the
 * data says otherwise — status stays "necompletat", never assumed.
 */
export function documentsReadiness(property: Property): DocumentReadinessItem[] {
  const kind = transactionKind(property.transaction)
  const saleDocs: Array<[string, string]> = [
    ['ownership_title', 'Titlu de proprietate'],
    ['land_registry_excerpt', 'Extras de carte funciară'],
    ['fiscal_certificate', 'Certificat fiscal'],
    ['energy_certificate', 'Certificat energetic'],
    ['cadastral_plan', 'Plan cadastral / releveu'],
  ]
  const rentDocs: Array<[string, string]> = [
    ['ownership_title', 'Titlul locatorului'],
    ['energy_certificate', 'Certificat energetic'],
    ['rental_contract', 'Contract de închiriere (model)'],
    ['handover_protocol', 'Proces-verbal de predare-primire'],
  ]
  const docs = kind === 'rent' ? rentDocs : saleDocs
  return docs.map(([key, label]) => ({
    key,
    label,
    status: property.isDemo ? 'demo' : 'necompletat',
    detail: property.isDemo
      ? 'Anunț demonstrativ — documentele nu există.'
      : 'Disponibilitatea nu este confirmată în anunț.',
  }))
}

/** Costs that exist in a purchase but are NOT in the data — listed, never estimated. */
export const UNKNOWN_PURCHASE_COSTS = [
  'Comision de intermediere (nepublicat în anunț)',
  'Taxe notariale și de intabulare',
  'Evaluare imobiliară pentru bancă',
  'Asigurări obligatorii (PAD și facultativă)',
  'Costuri lunare de întreținere și utilități (nepublicate)',
] as const

export const UNKNOWN_RENT_COSTS = [
  'Întreținere lunară (nepublicată în anunț)',
  'Utilități (nepublicate în anunț)',
  'Garanție / depozit (neprecizat în anunț)',
  'Comision de intermediere (nepublicat în anunț)',
] as const
