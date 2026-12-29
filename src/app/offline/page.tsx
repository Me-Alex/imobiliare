import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Offline | HQS Imobiliare',
  robots: { index: false, follow: false },
}

/**
 * Offline fallback served by the service worker when a navigation
 * fails. Deliberately static and data-free: it must never present
 * stale listings as current.
 */
export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-2xl flex-col justify-center px-6 py-16">
      <p className="eyebrow">HQS Imobiliare</p>
      <h1 className="mt-3 font-display text-3xl font-medium tracking-tight sm:text-4xl">
        Ești offline
      </h1>
      <p className="mt-4 text-base leading-7 text-muted-foreground">
        Nu am putut încărca pagina pentru că nu există conexiune. Nu afișăm
        anunțuri salvate local, ca să nu vezi prețuri sau disponibilități
        învechite. Reconectează-te și încearcă din nou.
      </p>
      <p className="mt-6">
        <a href="/" className="font-medium text-primary underline underline-offset-4">
          Reîncarcă pagina principală
        </a>
      </p>
    </main>
  )
}
