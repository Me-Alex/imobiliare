import type { Metadata } from 'next'
import Link from 'next/link'
import { AlertTriangle, ArrowLeft, Building2 } from 'lucide-react'

// Launch state (Phase 6): structure only. Every [DE COMPLETAT] marker is
// a fact the operator/lawyer must supply — nothing here is invented, and
// the page stays noindex until the real text replaces this draft and
// the DEMO banner is removed. Checklist: docs/legal-launch.md.
export const metadata: Metadata = {
  title: 'Termeni și condiții — DEMO | HQS Imobiliare',
  description: 'Termeni demonstrativi folosiți exclusiv pentru testarea platformei HQS Imobiliare.',
  robots: { index: false, follow: false },
}

const sections: { title: string; body: string }[] = [
  {
    title: '1. Operatorul platformei',
    body: 'Platforma este operată de [DE COMPLETAT: denumire juridică], CUI [DE COMPLETAT], nr. Registrul Comerțului [DE COMPLETAT], sediu [DE COMPLETAT]. Contact: [DE COMPLETAT: e-mail oficial], [DE COMPLETAT: telefon].',
  },
  {
    title: '2. Serviciile oferite',
    body: 'Platforma prezintă proprietăți, instrumente de căutare și estimare, programări de vizionări și gestionarea documentelor aferente tranzacțiilor imobiliare. [DE COMPLETAT: descrierea exactă a serviciilor, inclusiv ce NU oferă platforma.]',
  },
  {
    title: '3. Conturi de utilizator',
    body: 'Conturile trebuie folosite cu date corecte. [DE COMPLETAT: condiții de înregistrare, responsabilitatea pentru credențiale, suspendarea/ștergerea contului.]',
  },
  {
    title: '4. Anunțuri și informații despre proprietăți',
    body: 'Prețurile și estimările afișate sunt orientative și nu constituie o ofertă fermă. [DE COMPLETAT: cine răspunde pentru exactitatea anunțurilor, comisionul și modul lui de afișare, procedura de raportare a anunțurilor incorecte.]',
  },
  {
    title: '5. Vizionări, oferte și documente',
    body: 'Documentele generate în platformă trebuie verificate înainte de semnare. [DE COMPLETAT: statutul juridic al semnării în platformă — în prezent semnare prin click, fără furnizor eIDAS — și relația cu contractele semnate între părți.]',
  },
  {
    title: '6. Tarife și plăți',
    body: '[DE COMPLETAT: dacă există servicii plătite, prețuri, modalități de plată, dreptul de retragere pentru consumatori.]',
  },
  {
    title: '7. Răspundere',
    body: '[DE COMPLETAT: limitările de răspundere, disponibilitatea platformei, forța majoră — în limitele permise de legislația privind consumatorii.]',
  },
  {
    title: '8. Proprietate intelectuală',
    body: '[DE COMPLETAT: drepturile asupra conținutului platformei și ale fotografiilor din anunțuri.]',
  },
  {
    title: '9. Modificarea termenilor',
    body: '[DE COMPLETAT: cum și cu cât timp înainte sunt anunțate modificările, versiunea aplicabilă.] Versiune: [DE COMPLETAT]. Data intrării în vigoare: [DE COMPLETAT].',
  },
  {
    title: '10. Legea aplicabilă și litigii',
    body: '[DE COMPLETAT: legea aplicabilă, soluționarea amiabilă, instanța competentă, platforma europeană de soluționare online a litigiilor (SOL) dacă este aplicabilă.]',
  },
]

export default function TermsPage() {
  return (
    <main id="main-content" tabIndex={-1} className="min-h-screen bg-background text-foreground">
      <a href="#main-content" className="skip-link">Treci la conținutul principal</a>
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
                Structură de lucru: secțiunile marcate [DE COMPLETAT] trebuie completate cu
                datele reale și validate juridic înainte de lansarea pentru clienți reali.
              </p>
            </div>
          </div>
        </div>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Termeni și condiții</h1>
        <div className="mt-8 space-y-8">
          {sections.map((section) => (
            <section key={section.title}>
              <h2 className="text-xl font-semibold">{section.title}</h2>
              <p className="mt-3 leading-7 text-muted-foreground">{section.body}</p>
            </section>
          ))}
        </div>
        <p className="mt-10 leading-7 text-muted-foreground">
          Pentru protecția datelor personale, consultă{' '}
          <Link href="/confidentialitate" className="font-medium text-primary hover:underline">
            informarea privind protecția datelor
          </Link>
          .
        </p>
      </article>
    </main>
  )
}
