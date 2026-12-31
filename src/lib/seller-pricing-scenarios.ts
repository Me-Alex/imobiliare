import {
  priceChangePercent,
  type PriceHistoryEntry,
} from './price-history'
import {
  FEEDBACK_AGGREGATE_FLOOR,
  type ListingFeedbackAggregate,
} from './viewing-feedback'

/**
 * Seller pricing scenarios (Phase 93).
 *
 * Scenarios are arithmetic at percents THE USER chooses, applied to the
 * current asking price. They are labelled scenarios, never predictions:
 * nothing here estimates views, inquiries, offers, time-to-sell or a
 * sale price, and no "recommended price" is produced.
 *
 * Context comes only from recorded data:
 * - recorded price drops from `property_price_history` (Phase 5 slice 2;
 *   initial baseline rows and currency switches are never drops, and a
 *   null history means recording is unavailable, not "no drops");
 * - structured viewing feedback aggregates (Phase 53), shown only at or
 *   above FEEDBACK_AGGREGATE_FLOOR responses, with n= always stated.
 * Below the floors the state is explicit insufficient data.
 */

export const SELLER_SCENARIO_DISCLAIMER =
  'Scenarii aritmetice la procentele alese de tine, nu predicții: nu estimăm vizualizări, cereri, oferte, timp de vânzare sau preț de tranzacție și nu recomandăm un preț. Contextul vine doar din reducerile înregistrate și din feedbackul de vizionare înregistrat, cu numărul de răspunsuri (n=) afișat.'

/** User-chosen percents must stay inside this band; others are rejected. */
export const SELLER_SCENARIO_PERCENT_MIN = -50
export const SELLER_SCENARIO_PERCENT_MAX = 50
export const SELLER_SCENARIO_MAX_PERCENTS = 6
/** Starting points the user can edit — arithmetic steps, not advice. */
export const SELLER_SCENARIO_DEFAULT_PERCENTS = [-10, -5, 0] as const

export interface RecordedDrop {
  oldPrice: number
  newPrice: number
  currency: string
  percent: number
  changedAt: string
}

export interface SellerPricingContext {
  /** Null history = recording unavailable (pre-migration), not zero drops. */
  historyAvailable: boolean
  recordedChanges: number
  drops: RecordedDrop[]
  /** Currency-switch changes excluded from drop math, counted. */
  currencySwitchesExcluded: number
  /** First recorded (baseline) price in the current currency, if any. */
  firstRecordedPrice: number | null
  firstRecordedAt: string | null
  /** Current vs first recorded, same currency only; null otherwise. */
  changeFromFirstRecordedPercent: number | null
  feedback: {
    responses: number
    sufficient: boolean
    floor: number
    /** Price-value dimension average; null below its own n= floor. */
    priceValueAverage: number | null
    priceValueN: number
    priceTooHighTags: number | null
    priceFairTags: number | null
    wouldProceed: number
    wouldNotProceed: number
  }
}

export interface SellerPricingScenario {
  percent: number
  label: string
  price: number
  deltaAmount: number
  pricePerSqm: number | null
  /** Scenario price vs first recorded price; null without a baseline. */
  vsFirstRecordedPercent: number | null
}

export interface SellerPricingScenarios {
  currentPrice: number | null
  currency: string
  scenarios: SellerPricingScenario[]
  /** Percents dropped as invalid/out-of-band/duplicate-overflow. */
  rejectedPercents: number[]
  context: SellerPricingContext
}

function sanePositive(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : null
}

export function sellerPricingContext(input: {
  currentPrice: number | null
  currency: string
  priceHistory: readonly PriceHistoryEntry[] | null
  feedback: ListingFeedbackAggregate | null
}): SellerPricingContext {
  const history = input.priceHistory
  const drops: RecordedDrop[] = []
  let currencySwitchesExcluded = 0
  let recordedChanges = 0
  if (history) {
    for (const entry of history) {
      if (entry.source === 'initial') continue
      recordedChanges += 1
      if (entry.oldCurrency && entry.oldCurrency !== entry.currency) {
        currencySwitchesExcluded += 1
        continue
      }
      const percent = priceChangePercent(
        entry.oldPrice,
        entry.newPrice,
        entry.oldCurrency,
        entry.currency,
      )
      if (percent !== null && percent < 0 && entry.oldPrice !== null) {
        drops.push({
          oldPrice: entry.oldPrice,
          newPrice: entry.newPrice,
          currency: entry.currency,
          percent,
          changedAt: entry.changedAt,
        })
      }
    }
    drops.sort((a, b) => Date.parse(b.changedAt) - Date.parse(a.changedAt))
  }

  const baseline = history
    ? [...history]
        .filter((entry) => entry.currency === input.currency && entry.newPrice > 0)
        .sort((a, b) => Date.parse(a.changedAt) - Date.parse(b.changedAt))[0]
    : undefined
  const firstRecordedPrice = baseline ? baseline.newPrice : null

  const feedback = input.feedback
  const priceDimension = feedback?.dimensions.find((d) => d.key === 'priceValue')
  const tagCount = (key: string): number | null =>
    feedback && feedback.sufficient
      ? (feedback.tags.find((tag) => tag.key === key)?.count ?? 0)
      : null

  return {
    historyAvailable: history !== null,
    recordedChanges,
    drops,
    currencySwitchesExcluded,
    firstRecordedPrice,
    firstRecordedAt: baseline ? baseline.changedAt : null,
    changeFromFirstRecordedPercent:
      firstRecordedPrice !== null && input.currentPrice !== null
        ? priceChangePercent(firstRecordedPrice, input.currentPrice)
        : null,
    feedback: {
      responses: feedback?.responses ?? 0,
      sufficient: feedback?.sufficient ?? false,
      floor: FEEDBACK_AGGREGATE_FLOOR,
      priceValueAverage: priceDimension?.average ?? null,
      priceValueN: priceDimension?.n ?? 0,
      priceTooHighTags: tagCount('pret-mare'),
      priceFairTags: tagCount('pret-corect'),
      wouldProceed: feedback?.wouldProceed ?? 0,
      wouldNotProceed: feedback?.wouldNotProceed ?? 0,
    },
  }
}

export function computeSellerPricingScenarios(input: {
  currentPrice: number | null
  currency: string
  areaSqm: number | null
  /** Percents chosen by the user, e.g. [-10, -5, 0]. */
  percents: readonly number[]
  priceHistory: readonly PriceHistoryEntry[] | null
  feedback: ListingFeedbackAggregate | null
}): SellerPricingScenarios {
  const currentPrice = sanePositive(input.currentPrice)
  const area = sanePositive(input.areaSqm)
  const context = sellerPricingContext({
    currentPrice,
    currency: input.currency,
    priceHistory: input.priceHistory,
    feedback: input.feedback,
  })

  const accepted: number[] = []
  const rejectedPercents: number[] = []
  for (const raw of input.percents) {
    const percent =
      typeof raw === 'number' && Number.isFinite(raw)
        ? Math.round(raw * 10) / 10
        : null
    if (
      percent === null ||
      percent < SELLER_SCENARIO_PERCENT_MIN ||
      percent > SELLER_SCENARIO_PERCENT_MAX ||
      accepted.includes(percent) ||
      accepted.length >= SELLER_SCENARIO_MAX_PERCENTS
    ) {
      if (typeof raw === 'number' && Number.isFinite(raw)) rejectedPercents.push(raw)
      continue
    }
    accepted.push(percent)
  }
  accepted.sort((a, b) => a - b)

  const scenarios: SellerPricingScenario[] =
    currentPrice === null
      ? []
      : accepted.map((percent) => {
          const price = currentPrice * (1 + percent / 100)
          return {
            percent,
            label:
              percent === 0
                ? 'Scenariu: prețul actual (0%)'
                : `Scenariu ${percent > 0 ? '+' : ''}${percent}% față de prețul actual`,
            price,
            deltaAmount: price - currentPrice,
            pricePerSqm: area !== null ? price / area : null,
            vsFirstRecordedPercent:
              context.firstRecordedPrice !== null
                ? priceChangePercent(context.firstRecordedPrice, price)
                : null,
          }
        })

  return {
    currentPrice,
    currency: input.currency,
    scenarios,
    rejectedPercents,
    context,
  }
}
