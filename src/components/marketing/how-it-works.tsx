const steps = [
  {
    number: 1,
    title: 'Caută proprietatea',
    description:
      'Folosește filtrele după zonă, preț, suprafață și facilități pentru a restrânge lista de anunțuri.',
  },
  {
    number: 2,
    title: 'Analizează datele',
    description:
      'Vezi prețuri, tendințe de piață și comparații între zone, calculate din anunțurile platformei.',
  },
  {
    number: 3,
    title: 'Compară ofertele',
    description:
      'Pune proprietățile una lângă alta și compară detaliile importante pentru o decizie informată.',
  },
  {
    number: 4,
    title: 'Contactează-ne',
    description:
      'Echipa noastră te ajută cu detaliile tranzacției, de la negociere până la semnare.',
  },
]

export function HowItWorks() {
  return (
    <section id="cum-functioneaza" className="scroll-mt-20 py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
              Parcursul
            </p>
            <h2 className="mt-3 font-display text-3xl font-medium tracking-tight text-foreground sm:text-4xl">
              Cum funcționează
            </h2>
          </div>
          <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
            Patru pași, de la căutare la contact.
          </p>
        </div>

        <ol className="mt-10">
          {steps.map((step) => (
            <li
              key={step.number}
              className="grid gap-2 border-t border-border py-6 last:border-b sm:grid-cols-[4rem_16rem_1fr] sm:items-baseline sm:gap-6"
            >
              <span className="font-display text-2xl font-medium tabular-nums text-primary">
                {String(step.number).padStart(2, '0')}
              </span>
              <h3 className="text-lg font-semibold tracking-tight text-foreground">
                {step.title}
              </h3>
              <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
                {step.description}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
