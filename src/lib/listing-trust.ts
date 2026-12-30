import type { Property } from './types'
import {
  CADASTRE_STATUS_LABELS,
  COMMISSION_PAYER_LABELS,
  DOCUMENTS_STATUS_LABELS,
  RENTAL_FURNISHED_LABELS,
  RENTAL_UTILITIES_LABELS,
  RESPONSIBLE_ROLE_LABELS,
  type CadastreStatus,
  type CommissionPayer,
  type DocumentsStatus,
  type RentalFurnishedStatus,
  type RentalUtilitiesStatus,
  type ResponsibleRole,
} from './trust-fields'
import { transactionKind } from './zone-evidence'

/**
 * Listing trust + affordability logic.
 *
 * Phase 5 slice 1 gave the Property model real trust fields (see
 * trust-fields.ts), but they are optional and absent pre-migration or
 * when the publisher declared nothing. This module therefore derives an
 * honest structured status per item — "necompletat" until data exists —
 * so declared/verified states appear only with real data (+date).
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
  rejectedAt: string | null = null,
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
  const rejectedDate = rejectedAt ? formatDateRo(rejectedAt) : null
  return {
    key: base.key,
    label: base.label,
    status: 'declarat',
    detail: rejectedDate
      ? `${value} · verificare administrativă respinsă la ${rejectedDate} — cere documentele justificative`
      : value,
    nextStep: base.nextStep,
  }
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
    const items = [
      demo('identitate', 'Proprietar / agent responsabil'),
      demo('comision', 'Comision de intermediere'),
      demo('costuri', 'Costuri lunare'),
      demo('energie', 'Certificat energetic'),
      demo('cadastru', 'Cadastru / intabulare'),
      demo('documente', 'Documente de proprietate'),
      demo('proiect', 'Proiect / ansamblu și dezvoltator'),
    ]
    if (transactionKind(property.transaction) === 'rent') {
      items.push(
        demo('garantie', 'Garanție și avans'),
        demo('contract-inchiriere', 'Durată contract și disponibilitate'),
        demo('utilitati', 'Utilități'),
        demo('mobilare', 'Mobilare'),
      )
    }
    return items
  }

  const e = ext(property)
  // "Verificat" needs the admin status AND the date; a bare legacy date
  // (no status field at all) still counts, a REJECTED review never does.
  const verificationStatus = strField(e, 'trustVerificationStatus')
  const verifiedAt = verificationStatus === 'REJECTED' || verificationStatus === 'UNVERIFIED'
    ? null
    : strField(e, 'verifiedAt', 'verificationDate')
  const rejectedAt = verificationStatus === 'REJECTED'
    ? strField(e, 'trustReviewedAt')
    : null
  const responsibleName = strField(e, 'responsibleName', 'agentName', 'ownerName', 'responsibleAgent')
  const responsibleRole = strField(e, 'responsibleRole') as ResponsibleRole | null
  const agentName = responsibleName
    ? responsibleRole && RESPONSIBLE_ROLE_LABELS[responsibleRole]
      ? `${responsibleName} (${RESPONSIBLE_ROLE_LABELS[responsibleRole]})`
      : responsibleName
    : null
  const commissionType = strField(e, 'commissionType')
  const commissionPct = numField(e, 'commissionPercent', 'commissionPct')
  const commissionAmount = numField(e, 'commissionAmount')
  const commissionCurrency = strField(e, 'commissionCurrency') ?? property.currency
  const commissionPayer = strField(e, 'commissionPayer') as CommissionPayer | null
  const payerText = commissionPayer && COMMISSION_PAYER_LABELS[commissionPayer]
    ? `, plătește ${COMMISSION_PAYER_LABELS[commissionPayer]}`
    : ''
  const commissionNote = strField(e, 'commissionNote')
  const commissionText =
    commissionType === 'NONE'
      ? 'Fără comision, declarat de publicator'
      : commissionType === 'PERCENT' && commissionPct !== null
        ? `Comision declarat: ${commissionPct}%${payerText}${commissionNote ? ` · ${commissionNote}` : ''}`
        : commissionType === 'FIXED' && commissionAmount !== null
          ? `Comision declarat: ${commissionAmount} ${commissionCurrency}${payerText}${commissionNote ? ` · ${commissionNote}` : ''}`
          : strField(e, 'commission') ??
            (commissionPct !== null ? `Comision declarat: ${commissionPct}%` : null)
  const monthlyCosts = numField(e, 'monthlyCosts', 'maintenanceCosts', 'monthlyCost')
  const monthlyCostsCurrency = strField(e, 'monthlyCostsCurrency') ?? property.currency
  const energyClass = strField(e, 'energyClass', 'energyCertificateClass')
  const energyCertificateNumber = strField(e, 'energyCertificateNumber')
  const energyExpires = strField(e, 'energyCertificateExpiresAt')
  const energyExpired = energyExpires ? new Date(energyExpires).getTime() < Date.now() : false
  const energyText = energyClass
    ? `Clasă energetică declarată: ${energyClass}`
      + (energyCertificateNumber ? ` · certificat ${energyCertificateNumber}` : '')
      + (energyExpires
        ? ` · ${energyExpired ? 'certificat expirat la' : 'certificat valabil până la'} ${formatDateRo(energyExpires) ?? energyExpires}`
        : '')
    : null
  const cadastreStatus = strField(e, 'cadastreStatus') as CadastreStatus | null
  const cadastralNumber = strField(e, 'cadastralNumber')
  const cadastre = cadastreStatus && CADASTRE_STATUS_LABELS[cadastreStatus]
    ? `${CADASTRE_STATUS_LABELS[cadastreStatus]}${cadastralNumber ? ` · nr. cadastral ${cadastralNumber}` : ''}`
    : cadastralNumber
      ? `Număr cadastral declarat: ${cadastralNumber}`
      : strField(e, 'landRegistryStatus')
  const documentsStatus = strField(e, 'documentsStatus') as DocumentsStatus | null
  const documents = documentsStatus && DOCUMENTS_STATUS_LABELS[documentsStatus]
    ? DOCUMENTS_STATUS_LABELS[documentsStatus]
    : strField(e, 'ownershipDocuments')
  // Rental terms (Phase 21): declared only, never inferred from text.
  const isRent = transactionKind(property.transaction) === 'rent'
  const depositAmount = numField(e, 'rentalDepositAmount')
  const depositCurrency = strField(e, 'rentalDepositCurrency') ?? property.currency
  const advanceMonths = numField(e, 'rentalAdvanceMonths')
  const depositText = depositAmount === null
    ? null
    : (depositAmount === 0
        ? 'Fără garanție, declarat de publicator'
        : `Garanție declarată: ${depositAmount} ${depositCurrency}`)
      + (advanceMonths !== null
        ? ` · chirie în avans: ${advanceMonths} ${advanceMonths === 1 ? 'lună' : 'luni'}`
        : '')
  const leaseTermMonths = numField(e, 'rentalLeaseTermMonths')
  const availableFrom = strField(e, 'rentalAvailableFrom')
  const petsAllowed = typeof e.rentalPetsAllowed === 'boolean' ? e.rentalPetsAllowed : null
  const contractParts = [
    leaseTermMonths !== null ? `Durată minimă declarată: ${leaseTermMonths} luni` : null,
    availableFrom ? `disponibil de la ${formatDateRo(availableFrom) ?? availableFrom}` : null,
    petsAllowed !== null ? (petsAllowed ? 'animale de companie acceptate' : 'animale de companie neacceptate') : null,
    strField(e, 'rentalTermsNote'),
  ].filter(Boolean)
  const utilitiesStatus = strField(e, 'rentalUtilitiesStatus') as RentalUtilitiesStatus | null
  const utilitiesText = utilitiesStatus && RENTAL_UTILITIES_LABELS[utilitiesStatus]
    ? `${RENTAL_UTILITIES_LABELS[utilitiesStatus]}${strField(e, 'rentalUtilitiesNote') ? ` · ${strField(e, 'rentalUtilitiesNote')}` : ''}`
    : null
  const furnishedStatus = strField(e, 'rentalFurnishedStatus') as RentalFurnishedStatus | null
  const furnishedText = furnishedStatus && RENTAL_FURNISHED_LABELS[furnishedStatus]
    ? `Mobilare declarată: ${RENTAL_FURNISHED_LABELS[furnishedStatus].toLocaleLowerCase('ro-RO')}`
    : null
  // Project/building/developer (Phase 31): declared names only. Absence
  // is a legitimate state (most homes are not in a named project), so
  // the missing text says so instead of implying a defect.
  const projectName = strField(e, 'projectName')
  const buildingName = strField(e, 'buildingName')
  const developerName = strField(e, 'developerName')
  const projectParts = [
    projectName ? `Proiect declarat: ${projectName}${buildingName ? ` · clădirea ${buildingName}` : ''}` : null,
    developerName ? `dezvoltator declarat: ${developerName}` : null,
  ].filter(Boolean)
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
      rejectedAt,
    ),
    fieldItem(
      {
        key: 'comision',
        label: 'Comision de intermediere',
        missingDetail: 'Comisionul nu este publicat în anunț.',
        nextStep: 'Cere procentul exact și cine îl plătește, în scris, înainte de ofertă.',
      },
      commissionText,
      verifiedAt,
      rejectedAt,
    ),
    fieldItem(
      {
        key: 'costuri',
        label: 'Costuri lunare',
        missingDetail: 'Întreținerea și utilitățile nu sunt publicate în anunț.',
        nextStep: 'Cere ultima listă de întreținere și costurile medii de utilități.',
      },
      monthlyCosts !== null ? `Costuri lunare declarate: ${monthlyCosts} ${monthlyCostsCurrency}` : null,
      verifiedAt,
      rejectedAt,
    ),
    ...(isRent
      ? [
          fieldItem(
            {
              key: 'garantie',
              label: 'Garanție și avans',
              missingDetail: 'Garanția și chiria în avans nu sunt publicate în anunț.',
              nextStep: 'Cere suma garanției, câte luni de chirie se plătesc în avans și termenul de restituire, în scris.',
            },
            depositText,
            verifiedAt,
            rejectedAt,
          ),
          fieldItem(
            {
              key: 'contract-inchiriere',
              label: 'Durată contract și disponibilitate',
              missingDetail: 'Durata minimă a contractului și data de disponibilitate nu sunt publicate în anunț.',
              nextStep: 'Confirmă durata minimă, data de mutare și condițiile de reziliere înainte de vizionare.',
            },
            contractParts.length > 0 ? contractParts.join(' · ') : null,
            verifiedAt,
            rejectedAt,
          ),
          fieldItem(
            {
              key: 'utilitati',
              label: 'Utilități',
              missingDetail: 'Nu este publicat dacă utilitățile sunt incluse în chirie sau se plătesc separat.',
              nextStep: 'Cere lista exactă: ce include chiria și ce se plătește separat, după consum.',
            },
            utilitiesText,
            verifiedAt,
            rejectedAt,
          ),
          fieldItem(
            {
              key: 'mobilare',
              label: 'Mobilare',
              missingDetail: 'Nivelul de mobilare nu este publicat structurat în anunț.',
              nextStep: 'Confirmă inventarul de mobilier și electrocasnice la vizionare, în procesul-verbal de predare.',
            },
            furnishedText,
            verifiedAt,
            rejectedAt,
          ),
        ]
      : []),
    fieldItem(
      {
        key: 'proiect',
        label: 'Proiect / ansamblu și dezvoltator',
        missingDetail: 'Anunțul nu declară un proiect sau un dezvoltator. Multe locuințe nu fac parte dintr-un ansamblu cu nume — absența nu este un defect, dar nici nu o completăm din descriere.',
        nextStep: 'Dacă locuința este într-un ansamblu nou, cere numele proiectului, clădirea/faza și dezvoltatorul, plus procesul-verbal de recepție.',
      },
      projectParts.length > 0 ? projectParts.join(' · ') : null,
      verifiedAt,
      rejectedAt,
    ),
    fieldItem(
      {
        key: 'energie',
        label: 'Certificat energetic',
        missingDetail: 'Clasa energetică nu este publicată în anunț.',
        nextStep: 'Solicită certificatul de performanță energetică înainte de semnare.',
      },
      energyText,
      verifiedAt,
      rejectedAt,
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
      rejectedAt,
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
      rejectedAt,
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
 * Annuity monthly payment for a loan amount — the shared math behind
 * mortgageEstimate and the prequalification planner. Null for unusable
 * input; a zero loan pays 0. The rate is whatever the user enters.
 */
export function monthlyPaymentForLoan(
  loanAmount: number,
  years: number,
  annualRatePercent: number,
): number | null {
  if (!Number.isFinite(loanAmount) || loanAmount < 0) return null
  if (!Number.isFinite(years) || !Number.isFinite(annualRatePercent)) return null
  const termYears = Math.min(35, Math.max(1, Math.round(years)))
  const rate = Math.min(30, Math.max(0, annualRatePercent))
  if (loanAmount === 0) return 0
  const payments = termYears * 12
  const monthlyRate = rate / 100 / 12
  return monthlyRate > 0
    ? (loanAmount * monthlyRate * Math.pow(1 + monthlyRate, payments)) /
        (Math.pow(1 + monthlyRate, payments) - 1)
    : loanAmount / payments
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
  const monthlyPayment = monthlyPaymentForLoan(loanAmount, years, rate) ?? 0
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
 * energy_certificate). Availability per listing is unknown unless a
 * declared trust field speaks about that document — otherwise the
 * status stays "necompletat", never assumed.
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
  if (property.isDemo) {
    return docs.map(([key, label]) => ({
      key,
      label,
      status: 'demo' as TrustStatus,
      detail: 'Anunț demonstrativ — documentele nu există.',
    }))
  }
  // Only the documents a declared field actually speaks about light up:
  // energy class -> energy certificate, cadastre status -> land registry,
  // documents availability -> ownership title. The rest stay unconfirmed.
  const e = ext(property)
  const verificationStatus = strField(e, 'trustVerificationStatus')
  const verified = verificationStatus !== 'REJECTED' && verificationStatus !== 'UNVERIFIED'
    && Boolean(strField(e, 'verifiedAt', 'verificationDate'))
  const declaredStatus: TrustStatus = verified ? 'verificat' : 'declarat'
  const energyClass = strField(e, 'energyClass', 'energyCertificateClass')
  const cadastreStatus = strField(e, 'cadastreStatus')
  const documentsStatus = strField(e, 'documentsStatus')
  return docs.map(([key, label]) => {
    if (key === 'energy_certificate' && energyClass) {
      return { key, label, status: declaredStatus, detail: `Clasă energetică declarată: ${energyClass}. Cere certificatul în original.` }
    }
    if (key === 'land_registry_excerpt' && cadastreStatus === 'REGISTERED') {
      return { key, label, status: declaredStatus, detail: 'Intabulare declarată în anunț. Cere extrasul actualizat de carte funciară.' }
    }
    if (key === 'land_registry_excerpt' && cadastreStatus) {
      return { key, label, status: 'declarat' as TrustStatus, detail: 'Situația cadastrală declarată nu confirmă intabularea. Cere extrasul de carte funciară.' }
    }
    if (key === 'ownership_title' && (documentsStatus === 'AVAILABLE' || documentsStatus === 'PARTIAL')) {
      return {
        key,
        label,
        status: declaredStatus,
        detail: documentsStatus === 'AVAILABLE'
          ? 'Documentele sunt declarate disponibile. Cere lista exactă și verifică titlul.'
          : 'Documentele sunt declarate parțial disponibile. Cere lista exactă a actelor existente.',
      }
    }
    return { key, label, status: 'necompletat' as TrustStatus, detail: 'Disponibilitatea nu este confirmată în anunț.' }
  })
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

/**
 * Unknown-cost lists shrink when the publisher declared the value: a known
 * commission / monthly cost moves to the "declared" side of the
 * affordability block instead of staying listed as unknown.
 */
export function unknownPurchaseCosts(property: Property): string[] {
  if (property.isDemo) return [...UNKNOWN_PURCHASE_COSTS]
  return UNKNOWN_PURCHASE_COSTS.filter((item) => {
    if (item.startsWith('Comision')) return !property.commissionType
    if (item.startsWith('Costuri lunare')) return property.monthlyCosts === null || property.monthlyCosts === undefined
    return true
  })
}

export function unknownRentCosts(property: Property): string[] {
  if (property.isDemo) return [...UNKNOWN_RENT_COSTS]
  const costsKnown = property.monthlyCosts !== null && property.monthlyCosts !== undefined
  const utilitiesIncluded = property.rentalUtilitiesStatus === 'INCLUDED'
  const depositKnown = property.rentalDepositAmount !== null
    && property.rentalDepositAmount !== undefined
  return UNKNOWN_RENT_COSTS.filter((item) => {
    if (item.startsWith('Întreținere')) return !costsKnown
    if (item.startsWith('Utilități')) return !costsKnown && !utilitiesIncluded
    if (item.startsWith('Garanție')) return !depositKnown
    if (item.startsWith('Comision')) return !property.commissionType
    return true
  })
}

export interface RentalUpfrontCash {
  /** Sum of the declared lines only, in the listing currency. */
  knownTotal: number | null
  isPartial: boolean
  lines: Array<{ label: string; amount: number | null }>
  unknownLabels: string[]
}

/**
 * Cash needed at signing for a rental, from declared data only:
 * deposit + rent paid in advance + tenant commission when declared.
 * Amounts in another currency stay unknown (no invented FX rate);
 * demo listings declare nothing.
 */
export function rentalUpfrontCash(property: Property): RentalUpfrontCash {
  const deposit = !property.isDemo
    && property.rentalDepositAmount != null
    && (property.rentalDepositCurrency ?? property.currency) === property.currency
    ? property.rentalDepositAmount
    : null
  const advance = !property.isDemo && property.rentalAdvanceMonths != null && property.price > 0
    ? property.rentalAdvanceMonths * property.price
    : null
  const commission = declaredCommissionAmount(property)
  const tenantCommission = commission !== null
    && property.commissionPayer !== 'LANDLORD'
    && property.commissionPayer !== 'SHARED'
    && commission.currency === property.currency
    ? commission.amount
    : null
  const lines = [
    { label: 'Garanție (depozit)', amount: deposit },
    {
      label: property.rentalAdvanceMonths != null && !property.isDemo
        ? `Chirie în avans (${property.rentalAdvanceMonths} ${property.rentalAdvanceMonths === 1 ? 'lună' : 'luni'})`
        : 'Chirie în avans',
      amount: advance,
    },
    { label: 'Comision de intermediere (partea chiriașului)', amount: tenantCommission },
  ]
  const known = lines.filter((line) => line.amount !== null)
  return {
    knownTotal: known.length > 0 ? known.reduce((sum, line) => sum + (line.amount ?? 0), 0) : null,
    isPartial: known.length < lines.length,
    lines,
    unknownLabels: lines.filter((line) => line.amount === null).map((line) => line.label),
  }
}

/**
 * Commission in money terms from declared data only: percent of the
 * listing price, the fixed amount, or 0 for declared "fără comision".
 * Null when undeclared — never estimated.
 */
export function declaredCommissionAmount(
  property: Property,
): { amount: number; currency: string } | null {
  if (property.isDemo || !property.commissionType) return null
  if (property.commissionType === 'NONE') return { amount: 0, currency: property.currency }
  if (property.commissionType === 'PERCENT' && property.commissionPercent != null) {
    return { amount: (property.price * property.commissionPercent) / 100, currency: property.currency }
  }
  if (property.commissionType === 'FIXED' && property.commissionAmount != null) {
    return { amount: property.commissionAmount, currency: property.commissionCurrency ?? property.currency }
  }
  return null
}
