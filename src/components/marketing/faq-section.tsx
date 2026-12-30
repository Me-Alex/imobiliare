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
      'Onorariul notarial se calculează după o grilă reglementată, în funcție de valoarea tranzacției, la care se adaugă taxele de intabulare și de timbru. Nu publicăm procente orientative: cere notarului o estimare scrisă pentru tranzacția ta înainte de semnare, pentru că suma exactă depinde de valoare și de actele necesare.',
  },
  {
    question: 'Ce înseamnă prețul pe metru pătrat și de ce este important?',
    answer:
      'Prețul pe metru pătrat este indicatorul principal pentru evaluarea proprietăților imobiliare, obținut prin împărțirea prețului total la suprafața utilă. Acesta permite compararea obiectivă a proprietăților cu dimensiuni diferite și urmărirea evoluției prețurilor pe o anumită zonă. Pe HQS Imobiliare, afișăm prețul/mp pentru fiecare proprietate și zonă.',
  },
  {
    question: 'Cum compar zonele din București?',
    answer:
      'Nu publicăm clasamente de zone fără sursă. Pe pagina fiecărei zone găsești mediana €/m² calculată din anunțurile reale ale platformei, cu numărul de anunțuri (n=) și data calculului, plus transport, școli și parcuri din OpenStreetMap. Compară zonele pe aceste cifre și pe timpul de drum până la destinația ta, nu pe reputație.',
  },
  {
    question: 'Cât durează în medie o tranzacție imobiliară?',
    answer:
      'Durata depinde de pașii implicați: verificarea documentelor, eventuala aprobare a creditului și evaluarea băncii, obținerea extraselor de carte funciară și programarea la notar. Nu promitem un termen mediu; în dosarul de tranzacție urmărești fiecare pas și responsabilul lui, ca să vezi unde se află procesul tău.',
  },
  {
    question: 'Ce avantaje oferă creditele ipotecare în prezent?',
    answer:
      'Condițiile creditelor ipotecare variază în funcție de bancă și de profilul solicitantului. Prin programul Noua Casă, finanțarea beneficiază de garanție de stat, în limitele și condițiile programului; dobânda și costurile totale se stabilesc de bancă. Verificați condițiile actuale direct la bancă înainte de a lua o decizie.',
  },
  {
    question: 'Cum pot verifica istoricul unui imobil?',
    answer:
      'Istoricul unui imobil poate fi verificat prin intermediul extrasului de carte funciară, care poate fi obținut online de pe site-ul Agenției Naționale de Cadastru și Publicitate Imobiliară. Acest document arată deținătorii anteriori, sarcinile și eventualele litigii. Recomandăm și o vizită la primăria de sector pentru a verifica autorizațiile de construcție și eventualele retrocedări.',
  },
  {
    question: 'Care sunt costurile suplimentare la cumpărarea unui apartament?',
    answer:
      'Pe lângă prețul de cumpărare, bugetați: onorariul notarial și taxele de intabulare, comisionul agenției dacă este cazul (în anunțurile noastre îl afișăm când este declarat), iar la credit — evaluarea proprietății, comisioanele băncii și asigurările cerute. Sumele exacte se confirmă în scris de notar, bancă și agenție înainte de semnare; în pagina proprietății arătăm costurile cunoscute și le listăm separat pe cele necunoscute, fără estimări inventate.',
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
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground">
              Pentru pașii generali ai cumpărării, închirierii și vânzării, vezi{' '}
              <a href="/ghiduri" className="font-medium text-primary underline-offset-4 hover:underline">
                ghidurile editoriale
              </a>
              .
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
