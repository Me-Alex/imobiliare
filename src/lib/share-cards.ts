import type { Metadata } from 'next'
import type { Property, Zone } from './types'
import type { ZoneEvidence } from './zone-evidence'
import { siteUrl } from './seo'
import { formatPrice } from './utils'
import { PROPERTY_TYPE_LABELS, TRANSACTION_LABELS } from './property-details'
import { languageAlternates } from './i18n'

/**
 * Share-card content + metadata builders (Phase 8 slice 1).
 *
 * Honesty rules, same as seo.ts: a card only states figures present on
 * the source record or computed from real listings with the sample size
 * shown. Demo listings/zones are labelled DEMO on the card itself (the
 * image travels without the page) and keep their noindex metadata.
 * The orientative zone avgPriceSqm is never used here — only the
 * computed median from zone-evidence, hidden below its sample floor.
 */

export interface ShareCardContent {
  eyebrow: string
  title: string
  /** Large figure line (price / median), null when there is no real figure. */
  figure: string | null
  /** Supporting facts, each traceable to the record/sample. */
  facts: string[]
  badge: string | null
  footer: string
}

export const OG_IMAGE_SIZE = { width: 1200, height: 630 } as const

function eurPerSqm(value: number): string {
  return `${Math.round(value).toLocaleString('ro-RO')} €/m²`
}

export function homeShareCard(): ShareCardContent {
  return {
    eyebrow: 'HQS Imobiliare · București',
    title: 'Proprietăți în București, cu dovezile la vedere',
    figure: null,
    facts: ['Anunțuri cu preț, zonă și verificări declarate', 'Zone cu mediane calculate din anunțuri reale'],
    badge: null,
    footer: 'hqs-imobiliare',
  }
}

export function propertyShareCard(property: Property): ShareCardContent {
  const type = PROPERTY_TYPE_LABELS[property.type] || property.type
  const transaction = TRANSACTION_LABELS[property.transaction] || property.transaction
  const facts: string[] = []
  if (property.rooms) facts.push(`${property.rooms} camere`)
  if (property.areaSqm > 0) facts.push(`${property.areaSqm} m²`)
  if (property.price > 0 && property.areaSqm > 0 && property.currency === 'EUR') {
    facts.push(eurPerSqm(property.price / property.areaSqm))
  }
  if (property.floor != null) facts.push(`Etaj ${property.floor}`)
  return {
    eyebrow: `${type} · ${transaction} · ${property.zone}, București`,
    title: property.title,
    figure: property.price > 0 ? formatPrice(property.price, property.currency || 'EUR') : null,
    facts,
    badge: property.isDemo ? 'DEMO — anunț demonstrativ' : null,
    footer: 'HQS Imobiliare',
  }
}

export function zoneShareCard(
  zone: Zone,
  evidence: ZoneEvidence | null,
  isDemo: boolean,
): ShareCardContent {
  const facts: string[] = []
  let figure: string | null = null
  if (evidence && evidence.medianPricePerSqm != null) {
    figure = eurPerSqm(evidence.medianPricePerSqm)
    facts.push(`Mediană vânzări, calculată din n=${evidence.saleSample} anunțuri reale`)
  } else if (evidence && evidence.realListings > 0) {
    facts.push(
      `Prea puține anunțuri reale pentru o mediană credibilă (n=${evidence.saleSample} vânzări)`,
    )
  } else {
    facts.push('Fără anunțuri reale în zonă momentan')
  }
  if (evidence && evidence.realListings > 0) {
    facts.push(`${evidence.realListings} anunțuri reale în zonă`)
  }
  if (zone.sector) facts.push(zone.sector)
  return {
    eyebrow: 'Zonă · București',
    title: zone.name,
    figure,
    facts,
    badge: isDemo || zone.isDemo ? 'DEMO — date demonstrative' : null,
    footer: 'HQS Imobiliare',
  }
}

export function unavailableShareCard(kind: 'property' | 'zone'): ShareCardContent {
  return {
    eyebrow: 'HQS Imobiliare · București',
    title: kind === 'property' ? 'Proprietate indisponibilă' : 'Zonă indisponibilă',
    figure: null,
    facts: ['Anunțul sau zona nu mai este publicată'],
    badge: null,
    footer: 'HQS Imobiliare',
  }
}

/** Canonical share URLs — always the configured site origin, never the
 *  origin the visitor happened to land on (preview/dev hosts). */
export function canonicalUrl(path: string, base = siteUrl()): string {
  return `${base}${path.startsWith('/') ? path : `/${path}`}`
}

export interface ShareLinks {
  url: string
  whatsapp: string
  email: string
}

export function buildShareLinks(title: string, text: string, path: string, base = siteUrl()): ShareLinks {
  const url = canonicalUrl(path, base)
  const fullText = `${text}\n${url}`
  return {
    url,
    whatsapp: `https://wa.me/?text=${encodeURIComponent(fullText)}`,
    email: `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(fullText)}`,
  }
}

function cardImages(path: string, alt: string) {
  return [{ url: `${path}/opengraph-image`, width: OG_IMAGE_SIZE.width, height: OG_IMAGE_SIZE.height, alt }]
}

/**
 * Metadata for a listing. The generated typographic card is the share
 * image (it carries price/zone/demo state even when the photo would not);
 * demo listings stay noindex.
 */
export function propertyShareMetadata(property: Property): Metadata {
  const type = PROPERTY_TYPE_LABELS[property.type] || property.type
  const transaction = TRANSACTION_LABELS[property.transaction] || property.transaction
  const title = `${property.title} | ${formatPrice(property.price, property.currency)}`
  const description = `${type} pentru ${transaction.toLocaleLowerCase('ro-RO')} în ${property.zone}, București. ${property.rooms ? `${property.rooms} camere, ` : ''}${property.areaSqm} m².`
  const canonical = `/proprietati/${property.slug}`
  const alt = property.isDemo ? `${property.title} (anunț demonstrativ)` : property.title
  return {
    title,
    description,
    alternates: { canonical },
    ...(property.isDemo ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      title,
      description,
      type: 'website',
      url: canonical,
      siteName: 'HQS Imobiliare',
      locale: 'ro_RO',
      images: cardImages(canonical, alt),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [`${canonical}/twitter-image`],
    },
  }
}

export function zoneShareMetadata(zone: Zone, isDemo: boolean): Metadata {
  const title = `${zone.name} — proprietăți și prețuri | HQS Imobiliare`
  const description =
    zone.description ||
    `Proprietăți de vânzare și închiriere în ${zone.name}, București${zone.sector ? ` (${zone.sector})` : ''}.`
  const canonical = `/zone/${zone.slug}`
  return {
    title,
    description,
    alternates: { canonical, ...languageAlternates(canonical, `/en/zones/${zone.slug}`) },
    ...(isDemo || zone.isDemo ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      title,
      description,
      url: canonical,
      type: 'website',
      siteName: 'HQS Imobiliare',
      locale: 'ro_RO',
      images: cardImages(canonical, `${zone.name}, București`),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [`${canonical}/twitter-image`],
    },
  }
}

export function homeShareMetadata(): Metadata {
  const title = 'HQS Imobiliare | Proprietăți în București'
  const description =
    'Proprietăți de vânzare și închiriere în București, cu zone, prețuri orientative și instrumente pentru cumpărare, vânzare și închiriere.'
  return {
    alternates: { canonical: '/' },
    openGraph: {
      title,
      description,
      url: '/',
      type: 'website',
      siteName: 'HQS Imobiliare',
      locale: 'ro_RO',
      images: cardImages('', 'HQS Imobiliare — proprietăți în București'),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: ['/twitter-image'],
    },
  }
}
