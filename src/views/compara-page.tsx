'use client'

import { useEffect, useState } from 'react'
import { Scale } from 'lucide-react'
import { toast } from 'sonner'
import { PageContainer, PageHero } from '@/components/layout'
import { CompareTable } from '@/components/property/compare-table'
import { Button } from '@/components/ui/button'
import { PageState } from '@/components/ui/page-state'
import { getAllProperties, getPropertiesByIds } from '@/lib/api'
import {
  buildCompareContexts,
  buildCompareUrl,
  parseCompareIds,
  type CompareContext,
} from '@/lib/shortlist'
import type { Property } from '@/lib/types'
import { useAppStore } from '@/store/use-app-store'

/**
 * Shareable compare page: /compara?ids=a,b,c. The URL is the state —
 * removing a listing rewrites it, so the link always shows this set.
 * Falls back to the current compare selection when no ids are present.
 */
export function ComparaPage() {
  const navigateTo = useAppStore((state) => state.navigateTo)
  const compareList = useAppStore((state) => state.compareList)
  const toggleCompare = useAppStore((state) => state.toggleCompare)
  const [ids, setIds] = useState<string[] | null>(null)
  const [properties, setProperties] = useState<Property[] | null>(null)
  const [contexts, setContexts] = useState<Record<string, CompareContext> | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    const fromUrl = parseCompareIds(window.location.search)
    setIds(fromUrl.length > 0 ? fromUrl : compareList)
    // Read once on mount: the URL at arrival defines the comparison.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (ids === null || ids.length === 0) return
    let cancelled = false
    setProperties(null)
    setContexts(null)
    setError(false)
    getPropertiesByIds(ids)
      .then(async (data) => {
        if (cancelled) return
        const ordered = ids
          .map((id) => data.find((p) => p.id === id))
          .filter((p): p is Property => Boolean(p))
        setProperties(ordered)
        try {
          const catalogue = await getAllProperties()
          if (!cancelled) setContexts(buildCompareContexts(ordered, catalogue))
        } catch {
          if (!cancelled) setContexts({})
        }
      })
      .catch(() => {
        if (!cancelled) setError(true)
      })
    return () => {
      cancelled = true
    }
  }, [ids])

  const remove = (id: string) => {
    const next = (ids ?? []).filter((item) => item !== id)
    setIds(next)
    if (compareList.includes(id)) toggleCompare(id)
    window.history.replaceState(null, '', buildCompareUrl(next))
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast.success('Linkul comparației a fost copiat.')
    } catch {
      toast.error('Linkul nu a putut fi copiat. Copiază adresa din bara browserului.')
    }
  }

  return (
    <>
      <PageHero
        icon={Scale}
        title="Comparare proprietăți"
        description="Compromisurile dintre proprietățile alese, din datele anunțurilor și mediana zonei (fără demo). Linkul acestei pagini păstrează selecția."
        breadcrumb={[{ label: 'Proprietăți', page: 'proprietati' }, { label: 'Comparare' }]}
      />
      <PageContainer as="section" className="py-6 sm:py-8">
        {ids === null || (ids.length > 0 && properties === null && !error) ? (
          <PageState compact tone="loading" title="Se încarcă comparația" description="Pregătim proprietățile alese." />
        ) : error ? (
          <PageState
            title="Comparația nu a putut fi încărcată"
            description="Verifică conexiunea și încearcă din nou."
            action={<Button onClick={() => window.location.reload()}>Încearcă din nou</Button>}
          />
        ) : !ids || ids.length === 0 || !properties || properties.length === 0 ? (
          <PageState
            title="Nicio proprietate în comparație"
            description="Alege proprietăți din catalog cu butonul de comparare, apoi revino aici."
            action={<Button onClick={() => navigateTo('proprietati')}>Vezi proprietățile</Button>}
          />
        ) : properties.length === 1 ? (
          <>
            <PageState
              title="Mai adaugă o proprietate"
              description={`„${properties[0]?.title ?? ''}” e singură în comparație. Compromisurile apar de la două proprietăți în sus.`}
              action={<Button onClick={() => navigateTo('proprietati')}>Vezi proprietățile</Button>}
            />
            <div className="mt-6 flex justify-center">
              <Button variant="outline" onClick={() => { const only = properties[0]; if (only) remove(only.id) }}>
                Scoate din comparație
              </Button>
            </div>
          </>
        ) : (
          <>
            <CompareTable properties={properties} contexts={contexts} onRemove={remove} />
            <div className="mt-6 flex flex-wrap gap-3 border-t pt-4">
              <Button variant="outline" onClick={copyLink}>Copiază linkul comparației</Button>
              <Button variant="ghost" onClick={() => navigateTo('proprietati')}>
                Adaugă din catalog
              </Button>
            </div>
          </>
        )}
      </PageContainer>
    </>
  )
}
