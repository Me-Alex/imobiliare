'use client'

import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Link2, ShieldOff } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/contexts/auth-context'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import type { ViewingDayPlan } from '@/lib/viewing-day-planner'
import {
  extractItinerarySnapshot,
  generateItineraryToken,
  hashItineraryToken,
  isItineraryShareMissingError,
  itineraryExpiryIso,
  itinerarySharePath,
  itineraryShareState,
  parseItineraryShareRow,
  ITINERARY_EXPIRY_DAYS,
  ITINERARY_HONESTY,
  type ItineraryExpiryDays,
  type ItineraryShareRow,
} from '@/lib/viewing-itinerary-share'

/**
 * Tenant itinerary sharing (Phase 114): create a read-only bearer
 * link from the day planner snapshot, with expiry; list + revoke own
 * links. The raw token is shown once — only its hash is stored, so a
 * lost link means revoke + create a new one.
 */

type LoadState =
  | { state: 'ok'; shares: ItineraryShareRow[] }
  | { state: 'migration-pending' }
  | { state: 'error' }

async function loadShares(ownerId: string): Promise<LoadState> {
  const { data, error } = await supabase
    .from('viewing_itinerary_shares')
    .select('id,snapshot,expires_at,revoked_at,created_at')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false })
    .limit(20)
  if (error) return { state: isItineraryShareMissingError(error) ? 'migration-pending' : 'error' }
  return {
    state: 'ok',
    shares: (data ?? []).map(parseItineraryShareRow).filter((s): s is ItineraryShareRow => s !== null),
  }
}

export function ViewingItineraryShare({ plan }: { plan: ViewingDayPlan }) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [expiryDays, setExpiryDays] = useState<ItineraryExpiryDays>(7)
  const [includePending, setIncludePending] = useState(false)
  const [createdLink, setCreatedLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const snapshot = useMemo(
    () => extractItinerarySnapshot(plan, { includePending }),
    [plan, includePending],
  )

  const query = useQuery({
    queryKey: ['viewing-itinerary-shares', user?.id],
    queryFn: () => loadShares(user!.id),
    enabled: Boolean(user?.id) && isSupabaseConfigured,
    staleTime: 60 * 1000,
    retry: false,
  })

  if (!user) return null
  if (query.data?.state === 'migration-pending') {
    return (
      <p className="mt-4 border-t pt-4 text-sm text-muted-foreground">
        Partajarea itinerarului nu este încă activată în baza de date; nimic nu se salvează până atunci.
      </p>
    )
  }

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['viewing-itinerary-shares', user.id] })

  const create = async () => {
    if (!snapshot.stops.length || busy) return
    setBusy(true)
    setError('')
    try {
      const token = generateItineraryToken()
      const tokenHash = await hashItineraryToken(token)
      const { error: insertError } = await supabase.from('viewing_itinerary_shares').insert({
        owner_id: user.id,
        token_hash: tokenHash,
        snapshot,
        expires_at: itineraryExpiryIso(expiryDays),
      })
      if (insertError) throw insertError
      setCreatedLink(`${window.location.origin}${itinerarySharePath(token)}`)
      toast.success('Linkul de itinerar a fost creat. Copiază-l acum — nu mai poate fi afișat.')
      await refresh()
    } catch (cause) {
      setError(
        isItineraryShareMissingError(cause)
          ? 'Partajarea itinerarului nu este încă activată în baza de date.'
          : 'Linkul nu a putut fi creat. Încearcă din nou.',
      )
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (id: string) => {
    setBusy(true)
    setError('')
    try {
      const { error: updateError } = await supabase
        .from('viewing_itinerary_shares')
        .update({ revoked_at: new Date().toISOString() })
        .eq('id', id)
        .eq('owner_id', user.id)
      if (updateError) throw updateError
      toast.success('Link revocat. Nu mai poate fi deschis.')
      await refresh()
    } catch {
      setError('Revocarea nu a reușit. Încearcă din nou.')
    } finally {
      setBusy(false)
    }
  }

  const shares = query.data?.state === 'ok' ? query.data.shares : []

  return (
    <div className="mt-5 border-t pt-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Link2 className="size-4" aria-hidden="true" /> Partajează itinerarul (doar citire)
      </h3>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">
        {ITINERARY_HONESTY} Oricine are linkul vede opririle ({snapshot.stops.length} acum),
        adresa înregistrată și numele agentului — fără telefon/email, fără notele tale.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="itinerary-expiry">Expiră după</Label>
          <select
            id="itinerary-expiry"
            className="h-11 rounded-md border bg-background px-3 text-base"
            value={expiryDays}
            onChange={(event) => setExpiryDays(Number(event.target.value) as ItineraryExpiryDays)}
          >
            {ITINERARY_EXPIRY_DAYS.map((days) => (
              <option key={days} value={days}>{days === 1 ? '1 zi' : `${days} zile`}</option>
            ))}
          </select>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4"
            checked={includePending}
            onChange={(event) => setIncludePending(event.target.checked)}
          />
          Include și solicitările în așteptare (marcate neconfirmate)
        </label>
        <Button type="button" variant="outline" className="min-h-11" disabled={busy || !snapshot.stops.length} onClick={() => void create()}>
          Creează link de partajare
        </Button>
      </div>
      {!snapshot.stops.length && (
        <p className="mt-2 text-xs text-muted-foreground">
          Nu există vizionări confirmate viitoare de partajat{includePending ? '' : ' (bifează includerea celor în așteptare dacă vrei să le partajezi marcate)'}.
        </p>
      )}
      {createdLink && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <code className="min-w-0 break-all rounded bg-muted px-2 py-1 text-xs">{createdLink}</code>
          <Button
            type="button" variant="outline" className="min-h-11 gap-2"
            onClick={() => void navigator.clipboard.writeText(createdLink).then(
              () => toast.success('Link copiat.'),
              () => toast.error('Copierea nu a reușit; copiază linkul manual.'),
            )}
          >
            <Copy className="size-4" aria-hidden="true" />Copiază linkul
          </Button>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      {shares.length > 0 && (
        <ul className="mt-4 divide-y border-y">
          {shares.map((share) => {
            const state = itineraryShareState(share)
            return (
              <li key={share.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span>
                  {share.stopCount} opriri · creat {share.createdAt ? new Date(share.createdAt).toLocaleString('ro-RO') : '—'}
                  {' · '}{state === 'active'
                    ? `activ până la ${new Date(share.expiresAt).toLocaleString('ro-RO')}`
                    : state === 'expired' ? 'expirat' : 'revocat'}
                </span>
                {state === 'active' && (
                  <Button type="button" variant="outline" className="min-h-11 gap-2" disabled={busy} onClick={() => void revoke(share.id)}>
                    <ShieldOff className="size-4" aria-hidden="true" />Revocă
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        Linkul este afișat o singură dată la creare (stocăm doar amprenta lui). Dacă îl pierzi, revocă-l și creează altul.
      </p>
    </div>
  )
}
