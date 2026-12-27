import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'

const faqItems = [
  {
    question: 'Care sunt documentele necesare pentru cumpărarea unei proprietăți?',
    answer:
      'Pentru a cumpăra o proprietate în România, veți avea nevoie de actul de identitate, certificatul fiscal eliberat de ANAF și extrasul de carte funciară. În cazul creditului ipotecar, banca va solicita și adeverința de venit, fluturașul de salariu și o cerere tip. Este recomandat să solicitați și extrasul de carte funciară pentru informare, pentru a verifica istoricul juridic al imobilului.',
  },
  {
    question: 'Cum se calculează taxa de notar?',
    answer:
      'Taxa de notar se calculează în funcție de valoarea tranzacției și variază între 0,5% și 1% din prețul de cumpărare, conform tarifelor notariale aprobate de Uniunea Națională a Notarilor Publici. La aceasta se adaugă onorariul pentru întocmirea actelor și taxele extrajudiciare de timbru. Notarul va emite o notă de taxă înainte de semnarea finală a contractului.',
  },
  {
    question: 'Ce înseamnă prețul pe metru pătrat și de ce este important?',
    answer:
      'Prețul pe metru pătrat este indicatorul principal pentru evaluarea proprietăților imobiliare, obținut prin împărțirea prețului total la suprafața utilă. Acesta permite compararea obiectivă a proprietăților cu dimensiuni diferite și urmărirea evoluției prețurilor pe o anumită zonă. Pe HQS Imobiliare, afișăm prețul/mp pentru fiecare proprietate și zonă.',
  },
  {
    question: 'Care sunt cele mai căutate zone din București în 2024?',
    answer:
      'În 2024, zonele nordice ale Bucureștiului rămâneau cele mai căutate, cu Aviației, Pipera și Băneasa în topul preferințelor, urmate de zonele centrale precum Dorobanți și Victoriei. Sectorul 6 înregistra o creștere a cererii datorită prețurilor mai accesibile și a noilor proiecte rezidențiale. Zonele cu acces la metrou, precum Militari sau Drumul Taberei, continuau să fie foarte apreciate de familii.',
  },
  {
    question: 'Cât durează în medie o tranzacție imobiliară?',
    answer:
      'O tranzacție imobiliară standard durează în medie 4–6 săptămâni de la semnarea precontractului până la predarea cheilor. Dacă este implicat un credit ipotecar, procesul se poate prelungi la 8–12 săptămâni din cauza aprobării bancare și a evaluării proprietății. Factori precum obținerea extraselor de carte funciară sau verificările juridice pot adăuga încă 1–2 săptămâni.',
  },
  {
    question: 'Ce avantaje oferă creditele ipotecare în prezent?',
    answer:
      'Condițiile creditelor ipotecare variază în funcție de bancă și de profilul solicitantului; unele bănci oferă perioade de grație sau avansuri reduse pentru prima locuință. Prin programul Noua Casă, cumpărătorii pot accesa finanțare garantată de stat, cu dobândă subvenționată parțial. Verificați condițiile actuale direct la bancă înainte de a lua o decizie.',
  },
  {
    question: 'Cum pot verifica istoricul unui imobil?',
    answer:
      'Istoricul unui imobil poate fi verificat prin intermediul extrasului de carte funciară, care poate fi obținut online de pe site-ul Agenției Naționale de Cadastru și Publicitate Imobiliară. Acest document arată deținătorii anteriori, sarcinile și eventualele litigii. Recomandăm și o vizită la primăria de sector pentru a verifica autorizațiile de construcție și eventualele retrocedări.',
  },
  {
    question: 'Care sunt costurile suplimentare la cumpărarea unui apartament?',
    answer:
      'Pe lângă prețul de cumpărare, trebuie să aveți în vedere taxa de notar (0,5–1%), comisionul agenției imobiliare (1–3%), taxele de intabulare și cadastru (aprox. 100–300 RON). Dacă achiziționați printr-un credit, adăugați costul evaluării proprietății (300–600 RON), comisionul de analiză dosar și asigurarea obligatorie a imobilului. În total, bugetați încă 3–5% din prețul proprietății pentru cheltuieli auxiliare.',
  },
]

export function FaqSection() {
  return (
    <section id="intrebari" className="scroll-mt-20 py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.8fr] lg:gap-16">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
              Suport și informații
            </p>
            <h2 className="mt-3 font-display text-3xl font-medium tracking-tight text-foreground sm:text-4xl">
              Întrebări frecvente
            </h2>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground">
              Răspunsuri la cele mai comune întrebări despre piața imobiliară din București.
            </p>
          </div>

          <Accordion type="single" collapsible className="w-full border-t border-border">
            {faqItems.map((item, index) => (
              <AccordionItem key={item.question} value={`item-${index}`} className="border-border">
                <AccordionTrigger className="py-5 text-base font-medium leading-relaxed hover:text-primary hover:no-underline">
                  <span className="flex items-baseline gap-4 pr-2">
                    <span className="text-sm font-semibold tabular-nums text-primary">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span>{item.question}</span>
                  </span>
                </AccordionTrigger>
                <AccordionContent className="pb-6 pl-10 pr-8 text-[15px] leading-relaxed text-muted-foreground">
                  {item.answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </div>
    </section>
  )
}
