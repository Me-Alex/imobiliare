'use client'

import { useState, type KeyboardEvent } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, ArrowUpRight, Building2, Loader2, MapPin, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PageContainer } from '@/components/layout/page-shell'
import { useAppStore } from '@/store/use-app-store'
import { useSearchSuggestions, useZones } from '@/hooks/use-properties'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import type { SearchSuggestion } from '@/lib/types'
import { buildCatalogUrl } from '@/lib/catalog-url'

const propertyTypes = [
  { value: 'APARTMENT', label: 'Apartament' },
  { value: 'HOUSE', label: 'Casă' },
  { value: 'VILLA', label: 'Vilă' },
  { value: 'LAND', label: 'Teren' },
  { value: 'COMMERCIAL', label: 'Spațiu comercial' },
]

export function HeroSection() {
  const router = useRouter()
  const { searchQuery, selectedZone, selectedType, transaction, setSearchQuery,
    setSelectedZone, setSelectedType, setTransaction } = useAppStore()
  const [query, setQuery] = useState(searchQuery)
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const debouncedQuery = useDebouncedValue(query.trim())
  const { data: zones } = useZones()
  const { data: suggestions = [], isFetching } = useSearchSuggestions(debouncedQuery)
  const items = query.trim() === debouncedQuery ? suggestions : []
  const showSuggestions = suggestionsOpen && query.trim().length >= 2
    && (items.length > 0 || isFetching)

  function search() {
    setSearchQuery(query.trim())
    setSuggestionsOpen(false)
    router.push(buildCatalogUrl({
      searchQuery: query.trim(),
      selectedZone,
      selectedType,
      transaction,
    }))
  }

  function selectSuggestion(suggestion: SearchSuggestion) {
    setSuggestionsOpen(false)
    if (suggestion.type === 'property') {
      router.push(`/proprietati/${encodeURIComponent(suggestion.slug)}`)
      return
    }
    setSelectedZone(suggestion.name)
    setSearchQuery('')
    router.push(buildCatalogUrl({ selectedZone: suggestion.name, selectedType, transaction }))
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setSuggestionsOpen(false)
      setActiveIndex(-1)
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && items.length) {
      event.preventDefault()
      setSuggestionsOpen(true)
      const direction = event.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((previous) => (previous + direction + items.length) % items.length)
    } else if (event.key === 'Enter' && showSuggestions && items[activeIndex]) {
      event.preventDefault()
      selectSuggestion(items[activeIndex])
    }
  }

  return (
    <section className="border-b bg-background">
      <PageContainer className="py-6 sm:py-10 lg:py-12">
        <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
          <div className="relative z-10 min-w-0">
            <p className="eyebrow mb-4 flex items-center gap-2">
              <MapPin className="h-4 w-4" aria-hidden="true" /> București și împrejurimi
            </p>
            <h1 className="max-w-xl text-4xl leading-[1.08] sm:text-6xl">
              Următorul tău loc.<br />Mai aproape de <em className="text-primary">acasă</em>.
            </h1>
            <p className="mt-4 max-w-lg text-base leading-7 text-muted-foreground">
              Caută proprietăți, compară ofertele și programează o vizionare în ritmul tău.
            </p>
            <form className="mt-6 rounded-lg border bg-card p-4 sm:p-5"
              onSubmit={(event) => { event.preventDefault(); search() }} role="search" aria-label="Caută o proprietate">
              <div className="mb-4 flex flex-wrap gap-1 rounded-md bg-muted p-1" role="group" aria-label="Tipul tranzacției">
                {[{ value: '', label: 'Toate' }, { value: 'SALE', label: 'Cumpăr' }, { value: 'RENT', label: 'Închiriez' }].map((item) => (
                  <Button key={item.value} type="button" variant="ghost" aria-pressed={transaction === item.value}
                    className="h-10 flex-1 px-3 aria-pressed:bg-card aria-pressed:text-primary"
                    onClick={() => setTransaction(item.value)}>{item.label}</Button>
                ))}
              </div>
              <div className="relative" onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setSuggestionsOpen(false)
              }}>
                <Label htmlFor="home-search" className="mb-2 block">Ce proprietate cauți?</Label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input id="home-search" data-shortcut-search="true" value={query} placeholder="Zonă, adresă sau cuvânt cheie"
                    className="h-12 pl-10 pr-10" autoComplete="off" role="combobox"
                    aria-expanded={showSuggestions} aria-controls={showSuggestions ? 'home-suggestions' : undefined}
                    aria-autocomplete="list" aria-activedescendant={showSuggestions && items[activeIndex] ? `home-suggestion-${activeIndex}` : undefined}
                    onChange={(event) => { setQuery(event.target.value); setActiveIndex(-1); setSuggestionsOpen(true) }}
                    onFocus={() => setSuggestionsOpen(true)} onKeyDown={handleKeyDown} />
                  {isFetching && <Loader2 aria-label="Se caută sugestii" className="absolute right-3 top-4 h-4 w-4 animate-spin text-muted-foreground" />}
                </div>
                {showSuggestions && (
                  <ul id="home-suggestions" role="listbox" aria-label="Sugestii de proprietăți și zone"
                    className="absolute inset-x-0 top-full z-50 mt-2 max-h-72 overflow-y-auto rounded-lg border bg-popover p-1 shadow-md">
                    {items.map((item, index) => (
                      <li key={item.type === 'zone' ? item.name : item.slug} id={`home-suggestion-${index}`}
                        role="option" aria-selected={activeIndex === index}>
                        <button type="button" tabIndex={-1}
                          className={`flex w-full items-center gap-3 rounded-md p-3 text-left text-sm ${activeIndex === index ? 'bg-accent' : 'hover:bg-accent'}`}
                          onMouseEnter={() => setActiveIndex(index)} onMouseDown={(event) => event.preventDefault()}
                          onClick={() => selectSuggestion(item)}>
                          {item.type === 'zone' ? <MapPin className="h-4 w-4 shrink-0 text-primary" /> : <Building2 className="h-4 w-4 shrink-0 text-primary" />}
                          <span className="min-w-0"><span className="block truncate font-medium">{item.name}</span>
                            <span className="text-xs text-muted-foreground">{item.type === 'zone' ? 'Vezi ofertele din această zonă' : item.zone}{item.isDemo ? ' · Demo' : ''}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                    {isFetching && items.length === 0 && <li role="presentation" className="p-3 text-sm text-muted-foreground">Se caută sugestii…</li>}
                  </ul>
                )}
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <Label htmlFor="home-zone" className="mb-2 block">Zonă</Label>
                  <Select value={selectedZone || 'all'} onValueChange={(value) => setSelectedZone(value === 'all' ? '' : value)}>
                    <SelectTrigger id="home-zone" className="h-11 w-full"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="all">Toate zonele</SelectItem>
                      {zones?.map((zone) => <SelectItem key={zone.id} value={zone.name}>{zone.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="min-w-0">
                  <Label htmlFor="home-type" className="mb-2 block">Tip proprietate</Label>
                  <Select value={selectedType || 'all'} onValueChange={(value) => setSelectedType(value === 'all' ? '' : value)}>
                    <SelectTrigger id="home-type" className="h-11 w-full"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="all">Toate tipurile</SelectItem>
                      {propertyTypes.map((type) => <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <Button type="submit" className="mt-4 h-12 w-full text-base">Caută proprietăți <ArrowRight className="h-4 w-4" aria-hidden="true" /></Button>
            </form>
          </div>
          <aside aria-label="Index de zone" className="hidden lg:block">
            <div className="border-y-2 border-foreground py-4">
              <div className="flex items-baseline justify-between gap-4">
                <h2 className="text-xl">Index de zone</h2>
                <a href="/zone" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                  Toate zonele <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">Preț mediu orientativ, €/m², din anunțurile platformei.</p>
            </div>
            <ul className="divide-y divide-border">
              {(zones ?? []).slice(0, 6).map((zone) => (
                <li key={zone.id}>
                  <a href={`/zone/${encodeURIComponent(zone.slug)}`}
                    className="group flex items-baseline justify-between gap-4 py-3">
                    <span className="min-w-0">
                      <span className="font-display text-lg leading-snug group-hover:text-primary group-hover:underline">
                        {zone.name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {zone.sector ? `Sector ${zone.sector}` : 'București'}
                        {zone._count ? ` · ${zone._count.properties} anunțuri` : ''}
                        {zone.isDemo ? ' · Demo' : ''}
                      </span>
                    </span>
                    <span className="shrink-0 text-base font-medium tabular-nums">
                      {zone.avgPriceSqm ? `${zone.avgPriceSqm.toLocaleString('ro-RO')} €` : '—'}
                    </span>
                  </a>
                </li>
              ))}
              {(!zones || zones.length === 0) && ['Floreasca', 'Dorobanți', 'Militari', 'Drumul Taberei', 'Pipera', 'Unirii'].map((name) => (
                <li key={name}>
                  <a href={buildCatalogUrl({ selectedZone: name })}
                    className="group flex items-baseline justify-between gap-4 py-3">
                    <span className="font-display text-lg leading-snug group-hover:text-primary group-hover:underline">{name}</span>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
            <p className="border-t border-border pt-3 text-xs leading-5 text-muted-foreground">
              Valorile sunt orientative și se calculează din anunțurile afișate; nu sunt o evaluare ANEVAR.
            </p>
          </aside>
        </div>
      </PageContainer>
    </section>
  )
}
