'use client'

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { Eye, Link2, Scale, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { PropertyCard } from '@/components/property/property-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PageState } from '@/components/ui/page-state'
import { Textarea } from '@/components/ui/textarea'
import { getPropertiesByIds } from '@/lib/api'
import { buildCompareUrl } from '@/lib/shortlist'
import {
  addShortlistComment,
  createShortlistComment,
  parseSharedShortlist,
  readShortlistComments,
  removeShortlistComment,
  SHORTLIST_COMMENT_AUTHOR_MAX,
  SHORTLIST_COMMENT_MAX_LENGTH,
  SHORTLIST_COMMENTS_HONESTY,
  type SharedShortlist,
  type ShortlistComment,
} from '@/lib/shortlist-share'
import type { Property } from '@/lib/types'
import { formatDateRO } from '@/lib/utils'

/**
 * Shared shortlist (Phase 34): read-only view of `/lista-partajata?ids=…`.
 * The URL carries ids (+ optional public title) only — the owner's notes,
 * statuses and saved prices are never in it and never shown here.
 * Comments are browser-local (see shortlist-share.ts) and labelled so.
 */
export function SharedShortlistPage() {
  // URL is the state; read it as an external store (null on the server).
  const search = useSyncExternalStore(
    () => () => {},
    () => window.location.search,
    () => null,
  )
  const shared: SharedShortlist | null = useMemo(
    () => (search === null ? null : parseSharedShortlist(search)),
    [search],
  )
  const [properties, setProperties] = useState<Property[] | null>(null)
  const [error, setError] = useState(false)
  const [commentOverride, setCommentOverride] = useState<ShortlistComment[] | null>(null)
  const comments = commentOverride ?? (shared ? readShortlistComments(shared.ids) : [])

  useEffect(() => {
    if (!shared || shared.ids.length === 0) return
    let cancelled = false
    getPropertiesByIds(shared.ids)
      .then((data) => {
        if (cancelled) return
        setProperties(
          shared.ids
            .map((id) => data.find((p) => p.id === id))
            .filter((p): p is Property => Boolean(p)),
        )
      })
      .catch(() => {
        if (!cancelled) setError(true)
      })
    return () => {
      cancelled = true
    }
  }, [shared])

  const missingCount = shared && properties ? shared.ids.length - properties.length : 0
  const demoCount = useMemo(
    () => (properties ?? []).filter((p) => p.isDemo).length,
    [properties],
  )

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast.success('Linkul listei a fost copiat.')
    } catch {
      toast.error('Linkul nu a putut fi copiat. Copiază adresa din bara browserului.')
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <p className="eyebrow">Listă scurtă partajată</p>
      <h1 className="mt-2 font-display text-3xl font-medium tracking-tight sm:text-4xl">
        {shared?.title ?? 'Proprietăți selectate'}
      </h1>
      <p className="mt-3 flex max-w-3xl items-start gap-2 text-sm leading-relaxed text-muted-foreground">
        <Eye className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          Vedere doar pentru citire: cineva ți-a trimis această selecție de anunțuri publice.
          Linkul conține doar identificatorii anunțurilor
          {shared?.title ? ' și titlul de mai sus' : ''} — notițele, stările și prețurile salvate
          ale proprietarului listei nu sunt în link și nu sunt afișate. Oricine are linkul poate
          vedea selecția.
        </span>
      </p>

      <div className="mt-8">
        {shared === null || (shared.ids.length > 0 && properties === null && !error) ? (
          <PageState compact tone="loading" title="Se încarcă lista" description="Pregătim proprietățile din link." />
        ) : error ? (
          <PageState
            title="Lista nu a putut fi încărcată"
            description="Verifică conexiunea și încearcă din nou."
            action={<Button onClick={() => window.location.reload()}>Încearcă din nou</Button>}
          />
        ) : shared.ids.length === 0 ? (
          <PageState
            title="Linkul nu conține nicio proprietate"
            description="Verifică dacă ai copiat linkul complet, sau vezi proprietățile din catalog."
            action={
              <Button asChild>
                <Link href="/proprietati">Vezi proprietățile</Link>
              </Button>
            }
          />
        ) : !properties || properties.length === 0 ? (
          <PageState
            title="Niciun anunț din link nu mai este disponibil"
            description="Anunțurile pot fi fost retrase sau linkul poate fi greșit. Nu afișăm înlocuitori."
            action={
              <Button asChild>
                <Link href="/proprietati">Vezi proprietățile</Link>
              </Button>
            }
          />
        ) : (
          <>
            {demoCount > 0 && (
              <p role="note" className="mb-4 rounded-lg border border-amber-700/40 bg-amber-700/10 p-3 text-sm">
                {demoCount === 1
                  ? 'Un anunț din listă este demonstrativ (marcat „Demo” pe card) — nu este o ofertă reală.'
                  : `${demoCount} anunțuri din listă sunt demonstrative (marcate „Demo” pe carduri) — nu sunt oferte reale.`}
              </p>
            )}
            {missingCount > 0 && (
              <p role="note" className="mb-4 rounded-lg border bg-card p-3 text-sm text-muted-foreground">
                {missingCount === 1
                  ? 'Un anunț din link nu mai este disponibil și nu este afișat.'
                  : `${missingCount} anunțuri din link nu mai sunt disponibile și nu sunt afișate.`}
              </p>
            )}
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {properties.map((property) => (
                <PropertyCard key={property.id} property={property} viewMode="grid" />
              ))}
            </div>
            <div className="mt-6 flex flex-wrap gap-3 border-t pt-4">
              <Button variant="outline" onClick={copyLink} className="gap-1.5">
                <Link2 className="h-4 w-4" aria-hidden="true" />
                Copiază linkul listei
              </Button>
              {properties.length >= 2 && (
                <Button asChild variant="outline" className="gap-1.5">
                  <Link href={buildCompareUrl(properties.map((p) => p.id))}>
                    <Scale className="h-4 w-4" aria-hidden="true" />
                    Compară primele {Math.min(3, properties.length)}
                  </Link>
                </Button>
              )}
            </div>
            <LocalComments
              ids={shared.ids}
              properties={properties}
              comments={comments}
              onChange={setCommentOverride}
            />
          </>
        )}
      </div>
    </main>
  )
}

function LocalComments({
  ids,
  properties,
  comments,
  onChange,
}: {
  ids: string[]
  properties: Property[]
  comments: ShortlistComment[]
  onChange: (comments: ShortlistComment[]) => void
}) {
  const [author, setAuthor] = useState('')
  const [propertyId, setPropertyId] = useState('')
  const [body, setBody] = useState('')

  const submit = () => {
    const comment = createShortlistComment({
      propertyId: propertyId || null,
      authorLabel: author,
      body,
    })
    if (!comment) {
      toast.error('Scrie un comentariu înainte de salvare.')
      return
    }
    const next = addShortlistComment(ids, comment)
    if (!next) {
      toast.error('Comentariul nu a putut fi salvat în acest browser.')
      return
    }
    onChange(next)
    setBody('')
    toast.success('Comentariu salvat în acest browser.')
  }

  const remove = (commentId: string) => {
    const next = removeShortlistComment(ids, commentId)
    if (next) onChange(next)
    else toast.error('Comentariul nu a putut fi șters din acest browser.')
  }

  const titleFor = (id: string | null) =>
    id ? properties.find((p) => p.id === id)?.title ?? null : null

  return (
    <section aria-labelledby="comentarii-locale" className="mt-10 border-t pt-6">
      <h2 id="comentarii-locale" className="text-lg font-semibold">
        Comentariile tale despre listă
      </h2>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{SHORTLIST_COMMENTS_HONESTY}</p>

      {comments.length > 0 ? (
        <ul className="mt-4 space-y-3">
          {comments.map((comment) => (
            <li key={comment.id} className="rounded-lg border bg-card p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-medium">
                  {comment.authorLabel || 'Fără nume (acest browser)'}
                  <span className="ml-2 font-normal text-muted-foreground">
                    {formatDateRO(comment.createdAt.slice(0, 10))}
                    {titleFor(comment.propertyId) ? ` · despre „${titleFor(comment.propertyId)}”` : ' · despre toată lista'}
                  </span>
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => remove(comment.id)}
                  aria-label="Șterge comentariul din acest browser"
                  className="gap-1.5"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Șterge
                </Button>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{comment.body}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">
          Niciun comentariu salvat în acest browser pentru această listă.
        </p>
      )}

      <div className="mt-6 grid max-w-3xl gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            <span className="eyebrow mb-2 block">Nume afișat (opțional, doar local)</span>
            <Input
              value={author}
              onChange={(event) => setAuthor(event.target.value)}
              maxLength={SHORTLIST_COMMENT_AUTHOR_MAX}
              placeholder="Ex.: Ana"
            />
          </label>
          <label className="text-sm">
            <span className="eyebrow mb-2 block">Despre</span>
            <select
              value={propertyId}
              onChange={(event) => setPropertyId(event.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">Toată lista</option>
              {properties.map((property) => (
                <option key={property.id} value={property.id}>
                  {property.title}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="text-sm">
          <span className="eyebrow mb-2 block">Comentariu</span>
          <Textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={3}
            maxLength={SHORTLIST_COMMENT_MAX_LENGTH}
            placeholder="Ex.: acesta pare cel mai luminos, de vizitat primul"
          />
        </label>
        <div>
          <Button onClick={submit} disabled={!body.trim()}>
            Salvează în acest browser
          </Button>
        </div>
      </div>
    </section>
  )
}
