import type { Metadata } from 'next'
import Link from 'next/link'
import { PublicFooter, PublicHeader } from '@/components/public-chrome'
import { DOC_TYPE_LABELS } from '@/lib/constants'
import { documentExpiry } from '@/lib/document-vault'
import {
  getSharedDocumentServer,
  isDocumentShareDownloadConfigured,
} from '@/lib/document-vault-server'
import type { ViewingDocumentType } from '@/lib/types'

export const dynamic = 'force-dynamic'

/**
 * Shared document (Phase 55). Bearer-link page: noindex, no canonical,
 * no OpenGraph data — the token is the only credential and the page
 * shows exactly the one document version the owner shared, with the
 * link expiry labelled. Inactive/expired/revoked/unknown links all
 * render the same neutral state (no probing oracle).
 */
export const metadata: Metadata = {
  title: 'Document partajat | HQS Imobiliare',
  description: 'Document partajat prin link cu expirare, de către proprietarul documentului.',
  robots: { index: false, follow: false },
}

interface DocumentShareRouteProps {
  params: Promise<{ token: string }>
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('ro-RO', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bucharest',
  })
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default async function SharedDocumentPage({ params }: DocumentShareRouteProps) {
  const { token } = await params
  const shared = await getSharedDocumentServer(token)
  const downloadConfigured = isDocumentShareDownloadConfigured()

  return (
    <>
      <PublicHeader />
      <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-semibold">Document partajat</h1>
        {shared ? (
          <>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Proprietarul documentului ți-a partajat exact această versiune
              prin link. Linkul expiră la {formatDateTime(shared.shareExpiresAt)} și
              poate fi revocat oricând de proprietar. Nu îl transmite mai departe.
            </p>
            <dl className="mt-8 divide-y border-y">
              <div className="grid gap-1 py-4 sm:grid-cols-[220px_1fr] sm:gap-4">
                <dt className="text-sm font-medium text-muted-foreground">Document</dt>
                <dd className="min-w-0 break-words text-sm">{shared.title}</dd>
              </div>
              <div className="grid gap-1 py-4 sm:grid-cols-[220px_1fr] sm:gap-4">
                <dt className="text-sm font-medium text-muted-foreground">Tip</dt>
                <dd className="text-sm">
                  {DOC_TYPE_LABELS[shared.docType as ViewingDocumentType] ?? shared.docType}
                </dd>
              </div>
              <div className="grid gap-1 py-4 sm:grid-cols-[220px_1fr] sm:gap-4">
                <dt className="text-sm font-medium text-muted-foreground">Versiune</dt>
                <dd className="text-sm">Versiunea {shared.version} (fixată la partajare)</dd>
              </div>
              <div className="grid gap-1 py-4 sm:grid-cols-[220px_1fr] sm:gap-4">
                <dt className="text-sm font-medium text-muted-foreground">Fișier</dt>
                <dd className="min-w-0 break-words text-sm">
                  {shared.fileName} · {formatFileSize(shared.byteSize)}
                </dd>
              </div>
              <div className="grid gap-1 py-4 sm:grid-cols-[220px_1fr] sm:gap-4">
                <dt className="text-sm font-medium text-muted-foreground">Valabilitate act</dt>
                <dd className="text-sm">{documentExpiry(shared.documentExpiresAt).label}</dd>
              </div>
              <div className="grid gap-1 py-4 sm:grid-cols-[220px_1fr] sm:gap-4">
                <dt className="text-sm font-medium text-muted-foreground">Link activ până la</dt>
                <dd className="text-sm">{formatDateTime(shared.shareExpiresAt)}</dd>
              </div>
            </dl>
            {downloadConfigured ? (
              <a
                href={`/api/document-share/${token}`}
                rel="nofollow noopener"
                className="mt-6 inline-block rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
              >
                Descarcă documentul
              </a>
            ) : (
              <p className="mt-6 text-sm leading-relaxed text-muted-foreground">
                Descărcarea prin link partajat nu este încă activată pe server.
                Cere-i proprietarului documentului să ți-l trimită direct sau
                să revină după activare.
              </p>
            )}
            <p className="mt-4 text-sm text-muted-foreground">
              Vezi doar acest document. Restul dosarului rămâne privat.
            </p>
          </>
        ) : (
          <div className="mt-8 border-y py-8">
            <p className="font-medium">Acest link nu este activ.</p>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Linkul poate fi expirat, revocat sau înlocuit de proprietarul
              documentului. Cere-i un link nou dacă mai ai nevoie de document.
            </p>
            <Link href="/" className="mt-4 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">
              Înapoi la pagina principală
            </Link>
          </div>
        )}
      </main>
      <PublicFooter />
    </>
  )
}
