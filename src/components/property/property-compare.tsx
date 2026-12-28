'use client'

import { useState, useMemo, useEffect, useSyncExternalStore } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Scale, Trash2 } from 'lucide-react'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { CompareTable } from '@/components/property/compare-table'
import { useAppStore } from '@/store/use-app-store'
import { cn } from '@/lib/utils'
import { getAllProperties, getPropertiesByIds } from '@/lib/api'
import { buildCompareContexts, buildCompareUrl, type CompareContext } from '@/lib/shortlist'
import type { Property } from '@/lib/types'

function PropertyCompare() {
  const { compareList, toggleCompare, currentPage } = useAppStore()
  const [sheetOpen, setSheetOpen] = useState(false)
  const [properties, setProperties] = useState<Property[] | null>(null)
  const [fetchedVersion, setFetchedVersion] = useState('')
  const [contexts, setContexts] = useState<Record<string, CompareContext> | null>(null)
  const [error, setError] = useState(false)

  const currentVersion = compareList.join(',')
  const needsFetch = compareList.length >= 2
  const isLoading = needsFetch && fetchedVersion !== currentVersion

  useEffect(() => {
    if (!needsFetch) return
    const version = currentVersion
    let cancelled = false
    getPropertiesByIds(compareList)
      .then(async (data) => {
        if (cancelled) return
        const ordered = compareList
          .map((id) => data.find((p) => p.id === id))
          .filter((p): p is Property => Boolean(p))
        setProperties(ordered)
        setFetchedVersion(version)
        setError(false)
        try {
          const catalogue = await getAllProperties()
          if (!cancelled) setContexts(buildCompareContexts(ordered, catalogue))
        } catch {
          if (!cancelled) setContexts({})
        }
      })
      .catch(() => {
        if (cancelled) return
        setProperties([])
        setFetchedVersion(version)
        setError(true)
      })
    return () => {
      cancelled = true
    }
  }, [needsFetch, compareList, currentVersion])

  const displayProperties = useMemo(
    () => (needsFetch ? properties : null),
    [needsFetch, properties],
  )

  const compareVisible = currentPage !== 'adauga-proprietate' && currentPage !== 'compara'
  const effectiveSheetOpen = sheetOpen && compareList.length >= 2 && compareVisible

  const handleClear = () => {
    compareList.forEach((id) => toggleCompare(id))
    setSheetOpen(false)
  }

  const mobileMq = typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)') : null
  const isMobile = useSyncExternalStore(
    (cb) => { mobileMq?.addEventListener('change', cb); return () => mobileMq?.removeEventListener('change', cb) },
    () => mobileMq?.matches ?? true,
    () => true,
  )

  return (
    <>
      <AnimatePresence>
        {compareVisible && compareList.length >= 1 && (
          <motion.div
            initial={{ y: 100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 100, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            className="fixed bottom-0 left-0 right-0 z-40 p-4"
          >
            <div className="mx-auto flex max-w-2xl items-center justify-between gap-4 rounded-lg border bg-background px-6 py-4 shadow-md">
              <div className="flex min-w-0 items-center gap-3">
                <Scale className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold">
                    {compareList.length === 1
                      ? 'O proprietate în comparație'
                      : `Compară ${compareList.length} proprietăți`}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {compareList.length === 1
                      ? 'Mai adaugă una ca să vezi compromisurile.'
                      : `${compareList.length}/3 selectate`}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleClear}
                  className="gap-1.5 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Golește</span>
                </Button>
                <Button onClick={() => setSheetOpen(true)} disabled={compareList.length < 2} className="gap-2">
                  <Scale className="h-4 w-4" aria-hidden="true" />
                  Vezi comparația
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <Sheet open={effectiveSheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side={isMobile ? 'bottom' : 'right'}
          className={cn(isMobile ? 'max-h-[85vh]' : 'w-full sm:max-w-4xl')}
        >
          <SheetHeader className="pr-8">
            <SheetTitle className="flex items-center gap-2">
              <Scale className="h-5 w-5 text-primary" aria-hidden="true" />
              Comparare proprietăți
            </SheetTitle>
            <SheetDescription>
              Compromisurile dintre proprietățile selectate, din datele anunțurilor și mediana
              zonei (fără demo).
            </SheetDescription>
          </SheetHeader>

          {isLoading ? (
            <div className="flex-1 space-y-4 overflow-auto p-4" aria-label="Se încarcă comparația">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="space-y-3">
                    <Skeleton className="h-32 w-full rounded-lg" />
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                ))}
              </div>
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : error ? (
            <div className="flex flex-1 items-center justify-center p-8 text-center">
              <div>
                <p className="font-medium">Comparația nu a putut fi încărcată.</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Verifică conexiunea și încearcă din nou.
                </p>
              </div>
            </div>
          ) : displayProperties && displayProperties.length >= 2 ? (
            <div className="-mx-4 flex-1 overflow-auto p-4">
              <CompareTable
                properties={displayProperties}
                contexts={contexts}
                onRemove={(id) => toggleCompare(id)}
              />
              <div className="mt-6 flex flex-wrap justify-center gap-3 border-t pt-4">
                <Button asChild variant="outline">
                  <a href={buildCompareUrl(compareList)}>Deschide pagina de comparație (link de distribuit)</a>
                </Button>
                <Button
                  variant="outline"
                  onClick={handleClear}
                  className="gap-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Golește selecția
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center p-8 text-center">
              <div className="text-muted-foreground">
                <Scale className="mx-auto mb-4 h-12 w-12 opacity-30" aria-hidden="true" />
                <p className="font-medium">Nu sunt suficiente proprietăți pentru comparație.</p>
                <p className="mt-1 text-sm">Selectează cel puțin 2 proprietăți din catalog.</p>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  )
}

export { PropertyCompare }
