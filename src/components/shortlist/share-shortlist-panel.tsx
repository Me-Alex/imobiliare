'use client'

import { useState } from 'react'
import { Link2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { FavoriteMeta } from '@/lib/shortlist'
import {
  buildSharedShortlistUrl,
  extractShareableShortlist,
  SHARED_SHORTLIST_MAX_IDS,
  SHARED_SHORTLIST_TITLE_MAX,
} from '@/lib/shortlist-share'

/**
 * Owner-side share action (Phase 34). Copies a read-only link carrying
 * ids (+ optional public title) only — private notes/status/saved prices
 * are dropped by extractShareableShortlist and never enter the URL.
 */
export function ShareShortlistPanel({
  favoriteIds,
  metaMap,
}: {
  favoriteIds: string[]
  metaMap: Record<string, FavoriteMeta>
}) {
  const [title, setTitle] = useState('')
  const shared = extractShareableShortlist(favoriteIds, metaMap, title)
  const truncated = favoriteIds.length > shared.ids.length

  const copyLink = async () => {
    if (shared.ids.length === 0) return
    const url = `${window.location.origin}${buildSharedShortlistUrl(shared)}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success(
        'Link copiat. Conține doar anunțurile selectate — fără notițele, stările sau prețurile tale salvate.',
      )
    } catch {
      toast.error('Linkul nu a putut fi copiat automat.')
    }
  }

  return (
    <section
      aria-labelledby="partajeaza-lista"
      className="mb-6 rounded-lg border bg-card p-4"
    >
      <h2 id="partajeaza-lista" className="text-sm font-semibold">
        Partajează lista (doar citire)
      </h2>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
        Linkul arată anunțurile de mai jos oricui îl are. Notițele tale private, stările și
        prețurile de la salvare nu intră în link. Comentariile destinatarului rămân în browserul
        lui — nu îți sunt trimise.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="min-w-56 flex-1 text-sm sm:max-w-sm">
          <span className="eyebrow mb-2 block">Titlu public (opțional)</span>
          <Input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={SHARED_SHORTLIST_TITLE_MAX}
            placeholder="Ex.: Apartamente de vizitat sâmbătă"
          />
        </label>
        <Button onClick={copyLink} disabled={shared.ids.length === 0} className="gap-1.5">
          <Link2 className="h-4 w-4" aria-hidden="true" />
          Copiază linkul listei
        </Button>
      </div>
      {truncated && (
        <p className="mt-2 text-sm text-muted-foreground" role="note">
          Linkul include primele {SHARED_SHORTLIST_MAX_IDS} proprietăți din lista scurtă (
          {shared.ids.length} din {favoriteIds.length}).
        </p>
      )}
    </section>
  )
}
