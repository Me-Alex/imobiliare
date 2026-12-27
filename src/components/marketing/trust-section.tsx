const features = [
  {
    title: 'Detalii de verificat',
    description:
      'Arătăm ce informații sunt completate în anunț și ce trebuie confirmat cu proprietarul sau agentul înainte de o decizie.',
  },
  {
    title: 'Analiză cu limite clare',
    description:
      'Indicatorii de piață sunt calculați din anunțurile platformei și sunt orientativi; sursa și perioada contează.',
  },
  {
    title: 'Pași următori clari',
    description:
      'Vizionarea, feedbackul, oferta și documentele au un parcurs urmărit, ca să știi ce urmează și cine trebuie să acționeze.',
  },
  {
    title: 'Compară ușor',
    description:
      'Instrumentul de comparare pune proprietățile selectate una lângă alta, cu preț, suprafață și dotări.',
  },
  {
    title: 'Alerte de preț',
    description:
      'Poți urmări proprietăți și căutări salvate, ca să observi mai ușor schimbările de preț sau anunțurile noi.',
  },
  {
    title: 'Documente urmărite',
    description:
      'Documentele, versiunile și semnăturile sunt păstrate în dosarul tranzacției, cu istoric vizibil pentru participanți.',
  },
]

export function TrustSection() {
  return (
    <section id="de-ce-noi" className="scroll-mt-20 py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
              Principii de lucru
            </p>
            <h2 className="mt-3 font-display text-3xl font-medium tracking-tight text-foreground sm:text-4xl">
              De ce HQS Imobiliare?
            </h2>
          </div>
          <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
            Ce încercăm să facem mai clar decât un anunț obișnuit.
          </p>
        </div>

        <ol className="mt-10 grid gap-x-12 sm:grid-cols-2">
          {features.map((feature, index) => (
            <li
              key={feature.title}
              className="grid grid-cols-[2.5rem_1fr] gap-4 border-t border-border py-6 last:border-b sm:[&:nth-last-child(2)]:border-b"
            >
              <span className="pt-0.5 text-sm font-semibold tabular-nums text-primary">
                {String(index + 1).padStart(2, '0')}
              </span>
              <div>
                <h3 className="text-base font-semibold tracking-tight text-foreground">
                  {feature.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {feature.description}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
