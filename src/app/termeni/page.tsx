import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft, Building2, ExternalLink, Scale, ShieldCheck } from 'lucide-react'

export const metadata: Metadata = {
  title: 'Termeni și Condiții de Utilizare | HQS Imobiliare București',
  description:
    'Termenii și condițiile de utilizare a platformei HQS Imobiliare: programarea vizionărilor, verificarea identității AML, semnarea electronică eIDAS și dreptul de retragere de 14 zile.',
}

const sections = [
  {
    title: '1. Obiectul platformei și rolul HQS Imobiliare',
    content: (
      <>
        Platforma <strong>HQS Imobiliare</strong> (<code>hqsimobiliare.ro</code>) oferă acces la
        anunțuri imobiliare verificate din București, analize orientative de piață, instrumente de
        estimare a valorii și un spațiu digital securizat pentru programarea vizionărilor,
        pregătirea dosarului și semnarea electronică a documentelor aferente colaborării imobiliare.
      </>
    ),
  },
  {
    title: '2. Informațiile din anunțuri și estimările de preț',
    content: (
      <>
        Prețurile, suprafețele, indicatorii pe zone și rezultatele generate de calculatorul de
        evaluare ori de consultantul virtual au caracter informativ și nu substituie un raport de
        evaluare ANEVAR, o ofertă bancară fermă sau verificarea juridică și tehnică a imobilului
        înaintea încheierii actului autentic notarial.
      </>
    ),
  },
  {
    title: '3. Reguli privind programarea și desfășurarea vizionărilor',
    content: (
      <>
        Programarea unei vizionări rezervă intervalul orar al agentului, fără a constitui prin ea
        însăși dovada efectuării vizitei. Prezența efectivă este confirmată la întâlnire, iar{' '}
        <strong>Fișa de vizionare</strong> se generează numai după desfășurarea vizitei. În cazul
        în care nu mai puteți ajunge, vă rugăm să anulați sau să reprogramați din cont cât mai
        curând; neprezentarea poate fi consemnată după expirarea unei perioade de grație de 15
        minute, fără aplicarea automată a unei penalități pecuniare.
      </>
    ),
  },
  {
    title: '4. Verificarea identității și conformitatea AML (Legea nr. 129/2019)',
    content: (
      <>
        În calitate de entitate raportoare conform <strong>Legii nr. 129/2019</strong> pentru
        prevenirea și combaterea spălării banilor, agenția imobiliară are obligația legală de a
        aplica măsuri de cunoaștere a clientelei (KYC/AML) înaintea intermedierii tranzacțiilor
        imobiliare. Documentele încărcate în dosarul digital sunt verificate manual de personalul
        autorizat și păstrate în regim securizat conform termenelor legale.
      </>
    ),
  },
  {
    title: '5. Semnătura electronică și trasabilitatea documentelor (eIDAS)',
    content: (
      <>
        În funcție de natura juridică a fiecărui document, platforma impune nivelul corespunzător
        de semnătură conform <strong>Regulamentului (UE) nr. 910/2014 (eIDAS)</strong>:
        semnătură electronică simplă auditată (tipărită sau desenată, însoțită de amprentă SHA-256,
        marcaj temporal și jurnal de consimțământ) pentru fișe de vizionare și confirmări
        operaționale, respectiv semnătură electronică avansată sau calificată ori formă autentică
        notarială acolo unde legea sau șablonul contractual o impune.
      </>
    ),
  },
  {
    title: '6. Dreptul legal de retragere în 14 zile (OUG nr. 34/2014)',
    content: (
      <>
        Pentru contractele de prestări servicii / intermediere încheiate la distanță de către
        consumatori persoane fizice, consumatorul beneficiază de un termen legal de{' '}
        <strong>14 zile calendaristice</strong> pentru a se retrage din contract fără a fi nevoit
        să justifice decizia, în condițiile <strong>OUG nr. 34/2014</strong>. Dosarul digital
        afișează transparent perioada de retragere activă pe documentele eligibile.
      </>
    ),
  },
  {
    title: '7. Protecția datelor și confidențialitatea',
    content: (
      <>
        Prelucrarea datelor cu caracter personal se realizează în conformitate cu Regulamentul (UE)
        2016/679 (GDPR). Detaliile complete privind categoriile de date, temeiurile legale, durata
        stocării și drepturile persoanelor vizate sunt disponibile în{' '}
        <Link href="/confidentialitate" className="font-medium text-primary underline underline-offset-2">
          Informarea privind protecția datelor
        </Link>
        .
      </>
    ),
  },
]

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="border-b bg-muted/30">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Înapoi la platformă
          </Link>
          <div className="flex items-center gap-2 font-semibold">
            <Building2 className="h-5 w-5 text-primary" aria-hidden="true" />
            HQS Imobiliare
          </div>
        </div>
      </div>

      <article className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
        <header className="mb-10">
          <p className="inline-flex items-center gap-1.5 text-sm font-medium text-primary">
            <Scale className="h-4 w-4" aria-hidden="true" />
            Cadru contractual și operațional · București, România
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            Termeni și Condiții de Utilizare
          </h1>
          <p className="mt-4 text-muted-foreground">
            Reguli transparente pentru navigarea ofertelor, programarea vizionărilor, verificarea
            dosarului digital și semnarea electronică pe platforma HQS Imobiliare.
          </p>
        </header>

        <div className="space-y-8">
          {sections.map((section) => (
            <section key={section.title} className="rounded-2xl border border-border/60 bg-card p-6">
              <h2 className="text-lg font-semibold text-foreground">{section.title}</h2>
              <div className="mt-2.5 text-sm leading-7 text-muted-foreground">{section.content}</div>
            </section>
          ))}
        </div>

        <div className="mt-10 rounded-2xl border bg-muted/30 p-5">
          <div className="flex items-center gap-2 font-semibold">
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2>Referințe legislative aplicabile</h2>
          </div>
          <div className="mt-3 flex flex-col gap-2 text-sm">
            <a
              href="https://eur-lex.europa.eu/eli/reg/2014/910/oj"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-primary hover:underline"
            >
              Regulamentul (UE) nr. 910/2014 (eIDAS) privind identificarea electronică
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <a
              href="https://anpc.ro/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-primary hover:underline"
            >
              Autoritatea Națională pentru Protecția Consumatorilor (ANPC — OUG 34/2014)
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <Link
              href="/confidentialitate"
              className="inline-flex items-center gap-1.5 text-primary hover:underline"
            >
              Politica de confidențialitate și informarea GDPR HQS Imobiliare
            </Link>
          </div>
        </div>
      </article>
    </main>
  )
}
