import type { Metadata } from 'next'
import Link from 'next/link'
import { AlertTriangle, ArrowLeft, Building2 } from 'lucide-react'

export const metadata: Metadata = {
  title: 'Termeni și condiții — DEMO | HQS Imobiliare',
  description: 'Termeni demonstrativi folosiți exclusiv pentru testarea platformei HQS Imobiliare.',
  robots: { index: false, follow: false },
}

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="border-b bg-muted/30">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
            <ArrowLeft className="h-4 w-4" />
            Înapoi la platformă
          </Link>
          <div className="flex items-center gap-2 font-semibold">
            <Building2 className="h-5 w-5 text-primary" />
            HQS Imobiliare
          </div>
        </div>
      </div>
      <article className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="mb-8 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 text-amber-950 dark:text-amber-100">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-bold uppercase tracking-wide">DEMO — NU PENTRU PRODUCȚIE</p>
              <p className="mt-1 text-sm leading-6">
                Termenii finali trebuie redactați și validați juridic înainte de lansarea
                platformei pentru clienți reali. Această pagină există ca linkurile din fluxurile
                de documente să nu ducă la o pagină lipsă în timpul testării.
              </p>
            </div>
          </div>
        </div>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Termeni și condiții</h1>
        <div className="mt-8 space-y-6 leading-7 text-muted-foreground">
          <p>
            Platforma HQS Imobiliare prezintă proprietăți, instrumente de căutare și estimare,
            programări de vizionări și gestionarea documentelor aferente tranzacțiilor imobiliare.
            Prețurile și estimările afișate sunt orientative și nu constituie o ofertă fermă.
          </p>
          <p>
            Conturile de utilizator trebuie folosite cu date corecte. Documentele generate în
            platformă trebuie verificate înainte de semnare, iar tranzacțiile se încheie conform
            contractelor semnate între părți și legislației aplicabile.
          </p>
          <p>
            Pentru protecția datelor personale, consultă{' '}
            <Link href="/confidentialitate" className="font-medium text-primary hover:underline">
              informarea privind protecția datelor
            </Link>
            . Pentru întrebări, scrie la{' '}
            <a href="mailto:contact@hqsimobiliare.ro" className="font-medium text-primary hover:underline">
              contact@hqsimobiliare.ro
            </a>
            .
          </p>
        </div>
      </article>
    </main>
  )
}
