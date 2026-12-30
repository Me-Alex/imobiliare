import Link from 'next/link'

/** Minimal Romanian chrome for standalone SSR pages (/agenti). */
export function PublicHeader() {
  return (
    <header className="border-b border-border bg-background">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2" aria-label="HQS Imobiliare — Acasă">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-foreground font-display text-[13px] font-semibold tracking-wide text-background" aria-hidden="true">
            HQS
          </span>
          <span className="leading-none">
            <span className="block font-display text-lg font-semibold tracking-tight sm:text-xl">Imobiliare</span>
            <span className="mt-0.5 hidden text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground sm:block">
              București
            </span>
          </span>
        </Link>
        <nav aria-label="Navigare principală" className="flex items-center gap-1">
          {[
            { href: '/proprietati', label: 'Proprietăți' },
            { href: '/zone', label: 'Zone' },
            { href: '/ghiduri', label: 'Ghiduri' },
            { href: '/proiecte', label: 'Proiecte' },
            { href: '/agenti', label: 'Agenți' },
            { href: '/contact', label: 'Contact' },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-md px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  )
}

export function PublicFooter() {
  return (
    <footer className="border-t border-border bg-background">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <p className="text-sm leading-relaxed text-muted-foreground">
          Profilele publice apar doar pentru agenții care au ales să le publice.
          Datele de contact personale nu sunt afișate.
        </p>
        <p className="mt-2 text-xs text-muted-foreground">HQS Imobiliare — București</p>
      </div>
    </footer>
  )
}
