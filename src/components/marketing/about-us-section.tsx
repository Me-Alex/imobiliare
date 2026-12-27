const topics = [
  { term: 'Vizionări', description: 'Programări și feedback' },
  { term: 'Proprietăți', description: 'Anunțuri cu detalii de verificat' },
  { term: 'Zone', description: 'București, pe cartiere' },
  { term: 'Documente', description: 'Dosar urmărit pas cu pas' },
]

export function AboutUsSection() {
  return (
    <section id="despre-noi" className="scroll-mt-20 border-y border-border bg-card py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr] lg:gap-16">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
              Despre noi
            </p>
            <h2 className="mt-3 font-display text-3xl font-medium tracking-tight text-foreground sm:text-4xl">
              Despre HQS Imobiliare
            </h2>
          </div>

          <div className="space-y-4 leading-relaxed text-muted-foreground">
            <p>
              HQS Imobiliare a pornit de la o problemă simplă: anunțurile imobiliare spun adesea
              prea puțin despre costuri, documente și pașii următori. Construim o platformă în
              care aceste informații sunt mai ușor de găsit și de verificat, înainte de vizionare.
            </p>
            <p>
              De aceea marcăm datele demonstrative, arătăm limitele estimărilor și păstrăm
              vizionările, documentele și ofertele într-un dosar ușor de urmărit. Când o
              informație lipsește dintr-un anunț, preferăm să spunem asta clar decât să o
              completăm cu presupuneri.
            </p>
          </div>
        </div>

        <dl className="mt-12 grid grid-cols-2 gap-x-8 lg:grid-cols-4">
          {topics.map((topic) => (
            <div key={topic.term} className="border-t border-border py-5">
              <dt className="font-display text-xl font-medium tracking-tight text-foreground">
                {topic.term}
              </dt>
              <dd className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {topic.description}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}
