'use client'

import { Badge } from '@/components/ui/badge'
import { formatTransactionMoney } from '@/lib/presentation'
import {
  OFFER_ACCEPTANCE_NOTE, OFFER_EFFECTIVE_STATE_LABELS, OFFER_FINANCING_LABELS,
  buildOfferChain,
} from '@/lib/offer-workflow'
import type { DealOffer } from '@/lib/transaction-workspace'
import { formatTransactionDate } from './transaction-list'

/**
 * Counter-offer chain (Phase 25): every recorded offer in chronological
 * order with its parent linkage, movement vs the previous offer and vs
 * the list price, structured terms and expiry. Only recorded values
 * are shown — unspecified terms are absent, not defaulted, and a
 * past-expiry offer is labelled expired-pending until a participant
 * records the expiry (no scheduler rewrites it).
 */
export function OfferChain({ offers }: { offers: readonly DealOffer[] }) {
  const chain = buildOfferChain(offers)
  if (!chain.length) return null
  const accepted = chain.some(entry => entry.effectiveState === 'ACCEPTED')
  return (
    <div>
      <h3 className="text-sm font-semibold">Lanțul negocierii</h3>
      <ol className="mt-2 divide-y border-y" aria-label="Ofertele și contraofertele din dosar, în ordine cronologică">
        {chain.map(entry => {
          const { offer, terms } = entry
          const delta = entry.deltaFromParent
          return (
            <li key={offer.id} className="py-3" style={{ paddingLeft: `${Math.min(entry.depth, 4) * 16}px` }}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-xs text-muted-foreground tabular-nums">{entry.position}.</span>
                <span className="font-medium tabular-nums">{formatTransactionMoney(offer.offer_price, offer.currency)}</span>
                <span className="text-xs text-muted-foreground">
                  {offer.offer_kind === 'COUNTER_OFFER' ? 'Contraofertă' : 'Ofertă'} · {entry.sideLabel}
                </span>
                <Badge variant="outline" className="max-w-full whitespace-normal text-xs">
                  {OFFER_EFFECTIVE_STATE_LABELS[entry.effectiveState]}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {formatTransactionDate(offer.submitted_at || offer.created_at)}
                {delta !== null && delta !== 0 && (
                  <> · {delta > 0 ? '+' : '−'}{formatTransactionMoney(Math.abs(delta), offer.currency)} față de oferta anterioară</>
                )}
                {entry.deltaFromListPercent !== null && (
                  <> · {entry.deltaFromListPercent > 0 ? '+' : ''}{entry.deltaFromListPercent.toFixed(1).replace('.', ',')}% față de prețul de listă</>
                )}
                {entry.parentMissing && <> · oferta anterioară nu mai este în dosar</>}
              </p>
              {offer.expires_at && (
                <p className={`mt-1 text-xs ${entry.effectiveState === 'EXPIRED_PENDING' || entry.expiringSoon ? 'font-medium text-amber-700 dark:text-amber-400' : 'text-muted-foreground'}`}>
                  {entry.effectiveState === 'EXPIRED_PENDING'
                    ? `A expirat la ${formatTransactionDate(offer.expires_at)} și nu mai poate fi acceptată.`
                    : `Valabilă până la ${formatTransactionDate(offer.expires_at)}${entry.expiringSoon ? ' — expiră în mai puțin de 24 de ore' : ''}.`}
                </p>
              )}
              {(terms.depositAmount !== null || terms.financingType || terms.closingTargetDate || terms.conditions) && (
                <dl className="mt-2 space-y-1 text-sm">
                  {terms.depositAmount !== null && (
                    <div className="flex flex-wrap gap-x-2">
                      <dt className="text-muted-foreground">Avans propus:</dt>
                      <dd className="tabular-nums">{formatTransactionMoney(terms.depositAmount, offer.currency)}</dd>
                    </div>
                  )}
                  {terms.financingType && (
                    <div className="flex flex-wrap gap-x-2">
                      <dt className="text-muted-foreground">Finanțare:</dt>
                      <dd>{OFFER_FINANCING_LABELS[terms.financingType]}</dd>
                    </div>
                  )}
                  {terms.closingTargetDate && (
                    <div className="flex flex-wrap gap-x-2">
                      <dt className="text-muted-foreground">Finalizare propusă:</dt>
                      <dd className="tabular-nums">{formatTransactionDate(terms.closingTargetDate)}</dd>
                    </div>
                  )}
                  {terms.conditions && (
                    <div>
                      <dt className="text-muted-foreground">Condiții:</dt>
                      <dd className="whitespace-pre-wrap">{terms.conditions}</dd>
                    </div>
                  )}
                </dl>
              )}
              {offer.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{offer.notes}</p>}
            </li>
          )
        })}
      </ol>
      {accepted && <p className="mt-3 text-sm text-muted-foreground">{OFFER_ACCEPTANCE_NOTE}</p>}
    </div>
  )
}
