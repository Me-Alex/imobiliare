'use client'

import { useMemo, useRef, useState } from 'react'
import { Download, FileUp, Loader2, TriangleAlert, Upload } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { PageSurface } from '@/components/layout/page-shell'
import type { AccountRole } from '@/lib/account-roles'
import {
  buildListingCsv,
  listingImportTemplateCsv,
  previewListingImport,
  runListingImport,
  LISTING_IMPORT_HONESTY,
  type ListingCsvExportInput,
  type ListingImportPreview,
  type ListingImportRowResult,
} from '@/lib/listing-import-export'
import { createImportedListing } from '@/lib/managed-properties'
import { assessImportPreview } from '@/lib/listing-readiness'
import { suspectedDemoReasons } from '@/lib/demo-detection'
import type { UserProperty } from '@/lib/types'

function downloadCsv(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function toExportInput(property: UserProperty): ListingCsvExportInput {
  return {
    id: property.id,
    slug: typeof property.slug === 'string' ? property.slug : null,
    title: property.title,
    description: property.description ?? null,
    type: property.type ?? null,
    transaction: property.transaction ?? null,
    price: property.price ?? null,
    currency: property.currency ?? null,
    areaSqm: property.areaSqm ?? (property.area_sqm as number | undefined) ?? null,
    rooms: property.rooms ?? null,
    bathrooms: property.bathrooms ?? null,
    floor: property.floor ?? null,
    totalFloors: (property.total_floors as number | null | undefined) ?? null,
    yearBuilt: property.yearBuilt ?? null,
    address: property.address ?? null,
    zone: property.zone ?? null,
    sector: property.sector ?? null,
    city: typeof property.city === 'string' ? property.city : null,
    lat: property.lat ?? null,
    lng: property.lng ?? null,
    status: typeof property.status === 'string' ? property.status : null,
    featured: Boolean(property.featured),
    coverUrl: property.cover_url || property.coverUrl || null,
    galleryUrls: property.galleryUrls ?? [],
    createdAt: typeof property.created_at === 'string' ? property.created_at : null,
    updatedAt: typeof property.updated_at === 'string' ? property.updated_at : null,
  }
}

export function ListingImportExportPanel({
  properties,
  userId,
  email,
  role,
  onImported,
}: {
  properties: UserProperty[]
  userId: string
  email: string | null
  role: Extract<AccountRole, 'OWNER' | 'AGENT' | 'ADMIN'>
  onImported: () => void
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState('')
  const [preview, setPreview] = useState<ListingImportPreview | null>(null)
  const [importing, setImporting] = useState(false)
  const [results, setResults] = useState<ListingImportRowResult[]>([])

  const demoSuspects = useMemo(
    () =>
      properties.filter(
        (property) =>
          suspectedDemoReasons({
            slug: typeof property.slug === 'string' ? property.slug : null,
            title: property.title,
            description: property.description,
            cover_image_url: property.cover_url || property.coverUrl,
            gallery_urls: property.galleryUrls ?? [],
            created_at: typeof property.created_at === 'string' ? property.created_at : null,
          }).length > 0,
      ).length,
    [properties],
  )

  // Phase 79 dry-run quality gate: warnings only, never blocks a
  // valid row and never invents data (trust/photos/price sanity).
  const readiness = useMemo(
    () => (preview ? assessImportPreview(preview) : null),
    [preview],
  )

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    setResults([])
    setFileName(file.name)
    const text = await file.text()
    setPreview(
      previewListingImport(
        text,
        properties.map((property) => ({
          id: property.id,
          slug: typeof property.slug === 'string' ? property.slug : null,
          title: property.title,
          address: property.address ?? null,
        })),
      ),
    )
  }

  const confirmImport = async () => {
    if (!preview || preview.summary.valid === 0 || importing) return
    setImporting(true)
    try {
      const outcome = await runListingImport(preview, (draft) =>
        createImportedListing({ userId, email, role, draft }),
      )
      setResults(outcome)
      const created = outcome.filter((result) => result.outcome === 'created').length
      const failed = outcome.length - created
      if (created > 0) {
        toast.success(`${created} ${created === 1 ? 'anunț publicat' : 'anunțuri publicate'} prin import`, {
          description: failed > 0 ? `${failed} au eșuat; detaliile sunt mai jos.` : undefined,
        })
        onImported()
      } else {
        toast.error('Niciun anunț nu a fost creat', {
          description: 'Fiecare rând a eșuat; detaliile sunt mai jos.',
        })
      }
      // A second confirm would re-create the same rows; force a fresh
      // dry-run (duplicate detection now sees the created listings).
      setPreview(null)
      setFileName('')
      if (fileInput.current) fileInput.current.value = ''
    } finally {
      setImporting(false)
    }
  }

  return (
    <PageSurface className="p-5 sm:p-6">
      <h2 className="text-base font-semibold">Import / export CSV</h2>
      <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
        Exportul conține doar anunțurile tale de mai jos ({properties.length}), cu câmpurile reale
        înregistrate.
        {demoSuspects > 0 && (
          <>
            {' '}
            {demoSuspects} {demoSuspects === 1 ? 'pare' : 'par'} date demo/seed și sunt marcate{' '}
            <code>demo_suspect=da</code> cu motivul, nu ascunse.
          </>
        )}
      </p>
      <p className="mt-2 flex max-w-3xl items-start gap-2 text-xs leading-5 text-muted-foreground">
        <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        {LISTING_IMPORT_HONESTY}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="gap-2"
          disabled={properties.length === 0}
          onClick={() => downloadCsv('hqs-proprietatile-mele.csv', buildListingCsv(properties.map(toExportInput)))}
        >
          <Download className="h-4 w-4" /> Exportă anunțurile mele (CSV)
        </Button>
        <Button
          type="button"
          variant="outline"
          className="gap-2"
          onClick={() => downloadCsv('hqs-model-import.csv', listingImportTemplateCsv())}
        >
          <Download className="h-4 w-4" /> Model de import (doar antetul)
        </Button>
        <Button type="button" variant="outline" className="gap-2" onClick={() => fileInput.current?.click()}>
          <FileUp className="h-4 w-4" /> Alege fișier CSV pentru verificare
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          aria-label="Fișier CSV pentru import"
          onChange={(event) => void handleFile(event.target.files?.[0])}
        />
      </div>

      {preview && (
        <div className="mt-5 border-t pt-4">
          <h3 className="text-sm font-semibold">
            Verificare (dry-run){fileName ? `: ${fileName}` : ''} — nimic nu a fost creat încă
          </h3>
          {preview.fileErrors.map((error) => (
            <p key={error} role="alert" className="mt-2 text-sm text-destructive">{error}</p>
          ))}
          {preview.ignoredColumns.length > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              Coloane nerecunoscute, ignorate: {preview.ignoredColumns.join(', ')}.
            </p>
          )}
          {preview.fileErrors.length === 0 && (
            <>
              <p className="mt-2 text-sm text-muted-foreground">
                {preview.summary.total} rânduri: {preview.summary.valid} valide,{' '}
                {preview.summary.invalid} invalide, {preview.summary.duplicate} duplicate (sărite).
              </p>
              {readiness && readiness.assessed > 0 && (
                <p className="mt-1 text-sm text-muted-foreground">
                  Poarta de calitate (doar avertismente, nu blochează):{' '}
                  {readiness.ready} gata, {readiness.review} de verificat
                  {readiness.warningCounts.length > 0
                    ? ` — ${readiness.warningCounts.map((entry) => `${entry.id} ×${entry.count}`).join(', ')}`
                    : ''}
                  . Detaliile sunt pe fiecare rând; nimic nu e completat automat.
                </p>
              )}
              <ul className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-1">
                {preview.rows.map((row) => (
                  <li key={row.rowNumber} className="rounded-lg border p-3 text-sm">
                    <p className="font-medium">
                      Rândul {row.rowNumber}: {row.label}{' '}
                      <span className="text-xs font-normal text-muted-foreground">
                        {row.status === 'valid' ? '· valid, va fi publicat' : row.status === 'duplicate' ? '· duplicat, sărit' : '· invalid, sărit'}
                      </span>
                    </p>
                    {row.draft && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {row.draft.type} · {row.draft.transaction === 'INCHIRIERE' ? 'Închiriere' : 'Vânzare'} ·{' '}
                        {row.draft.price.toLocaleString('ro-RO')} {row.draft.currency} · {row.draft.areaSqm} m² ·{' '}
                        {row.draft.zone}, {row.draft.sector}
                      </p>
                    )}
                    {row.errors.map((error) => (
                      <p key={`${error.field}-${error.message}`} className="mt-1 text-xs text-destructive">
                        {error.message}
                      </p>
                    ))}
                    {row.warnings.map((warning) => (
                      <p key={warning} className="mt-1 text-xs text-muted-foreground">{warning}</p>
                    ))}
                    {(readiness?.byRow.get(row.rowNumber)?.warnings ?? []).map((warning) => (
                      <p key={warning.id} className="mt-1 text-xs text-muted-foreground">
                        Pregătire: {warning.message}
                      </p>
                    ))}
                  </li>
                ))}
              </ul>
              <Button
                type="button"
                className="mt-4 gap-2"
                disabled={preview.summary.valid === 0 || importing}
                onClick={() => void confirmImport()}
              >
                {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                Publică cele {preview.summary.valid} anunțuri valide
              </Button>
            </>
          )}
        </div>
      )}

      {results.length > 0 && (
        <div className="mt-5 border-t pt-4" aria-live="polite">
          <h3 className="text-sm font-semibold">Rezultatul importului, rând cu rând</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {results.map((result) => (
              <li key={result.rowNumber}>
                Rândul {result.rowNumber} ({result.label}):{' '}
                {result.outcome === 'created'
                  ? 'publicat.'
                  : `eșuat — ${result.message ?? 'eroare necunoscută'}`}
              </li>
            ))}
          </ul>
        </div>
      )}
    </PageSurface>
  )
}
