import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowLeft, Building2, ExternalLink } from 'lucide-react'

export const metadata: Metadata = {
  title: 'Politica de confidențialitate | HQS Imobiliare',
  description:
    'Cum prelucrează HQS IMOBILIARE S.R.L. datele cu caracter personal pe platforma hqsimobiliare.ro, conform GDPR.',
}

const link = 'font-medium text-primary underline underline-offset-2'

const sections: { title: string; content: ReactNode }[] = [
  {
    title: '1. Cine suntem (operatorul de date)',
    content: (
      <>
        <p>
          Operatorul datelor cu caracter personal este <strong>HQS IMOBILIARE S.R.L.</strong>, CUI 52014343,
          nr. Registrul Comerțului J2025044682007, cu sediul în București, Sector 6, Str. Sg. Constantin Moise
          nr. 5D (denumită în continuare „HQS Imobiliare”, „noi”).
        </p>
        <p className="mt-3">
          Pentru orice întrebare sau cerere privind datele personale ne poți scrie la{' '}
          <a href="mailto:contact@hqsimobiliare.ro" className={link}>contact@hqsimobiliare.ro</a>.
        </p>
      </>
    ),
  },
  {
    title: '2. Ce date prelucrăm',
    content: (
      <ul className="list-disc space-y-2 pl-6">
        <li>
          <strong>Contul tău:</strong> nume, adresă de e-mail, parolă (păstrată doar sub formă criptată), tipul
          de cont (client, proprietar, agent), telefon și informațiile pe care le adaugi în profil.
        </li>
        <li>
          <strong>Vizionări:</strong> proprietatea aleasă, data și ora programării, starea programării,
          confirmarea prezenței și observațiile legate de vizionare.
        </li>
        <li>
          <strong>Documente și semnături electronice:</strong> datele completate în documente (de exemplu date
          de identificare, adresă, date despre proprietate), semnătura aplicată și, pentru fiecare acțiune,
          data și ora, adresa IP și informațiile despre browser (user-agent), păstrate ca jurnal de audit al
          semnării.
        </li>
        <li>
          <strong>Favorite, căutări salvate, alerte de preț și monede HQS:</strong> proprietățile și criteriile
          salvate, alertele create și istoricul monedelor din cont.
        </li>
        <li>
          <strong>Contact și newsletter:</strong> numele, e-mailul, telefonul și mesajul trimise prin
          formularele de contact, precum și adresa de e-mail folosită pentru abonarea la newsletter.
        </li>
        <li>
          <strong>Date tehnice:</strong> informații necesare funcționării și securității platformei, cum ar fi
          adresa IP, tipul browserului și jurnalele tehnice, precum și cookie-urile descrise mai jos.
        </li>
      </ul>
    ),
  },
  {
    title: '3. De ce folosim datele și pe ce temei',
    content: (
      <ul className="list-disc space-y-2 pl-6">
        <li>
          Pentru crearea și administrarea contului, programarea vizionărilor, pregătirea documentelor și
          semnarea lor electronică — pentru executarea contractului sau a demersurilor cerute de tine înainte
          de încheierea unui contract (art. 6 alin. (1) lit. b) GDPR).
        </li>
        <li>
          Pentru a răspunde mesajelor și solicitărilor tale — pe același temei sau pe baza interesului nostru
          legitim de a răspunde persoanelor interesate (art. 6 alin. (1) lit. f) GDPR).
        </li>
        <li>
          Pentru newsletter și alertele de preț — pe baza consimțământului tău (art. 6 alin. (1) lit. a)
          GDPR), pe care îl poți retrage oricând.
        </li>
        <li>
          Pentru securitatea platformei, prevenirea abuzurilor și dovedirea semnăturilor — pe baza interesului
          nostru legitim (art. 6 alin. (1) lit. f) GDPR).
        </li>
        <li>
          Pentru îndeplinirea obligațiilor legale, de exemplu cele fiscale sau contabile (art. 6 alin. (1)
          lit. c) GDPR).
        </li>
      </ul>
    ),
  },
  {
    title: '4. Cui transmitem datele',
    content: (
      <>
        <p>
          Datele pot fi văzute de personalul și agenții HQS Imobiliare care se ocupă de cererea ta și, în
          măsura necesară tranzacției, de celelalte părți implicate (de exemplu proprietarul sau clientul).
          Le putem transmite și notarilor, avocaților, contabililor sau autorităților, când legea sau
          tranzacția o cere.
        </p>
        <p className="mt-3">
          Platforma este găzduită și datele sunt stocate folosind serviciile <strong>Cloudflare</strong>{' '}
          (inclusiv baza de date Cloudflare D1), care acționează ca persoană împuternicită. Cloudflare poate
          prelucra date și în afara Spațiului Economic European, inclusiv în Statele Unite. În aceste cazuri,
          transferul se face pe baza clauzelor contractuale standard aprobate de Comisia Europeană (SCC) și a
          garanțiilor prevăzute de GDPR.
        </p>
        <p className="mt-3">Nu vindem datele tale și nu le folosim pentru publicitate.</p>
      </>
    ),
  },
  {
    title: '5. Cât timp păstrăm datele',
    content: (
      <ul className="list-disc space-y-2 pl-6">
        <li>Datele contului: cât timp contul este activ. La cererea ta de ștergere, le ștergem sau le anonimizăm, cu excepția datelor pe care legea ne obligă să le păstrăm.</li>
        <li>Vizionările și mesajele de contact: pe durata gestionării cererii și apoi cel mult 3 ani.</li>
        <li>Documentele semnate și jurnalul lor de audit: pe durata colaborării și apoi pe perioada termenelor legale de păstrare și de prescripție aplicabile.</li>
        <li>Newsletter și alerte de preț: până când te dezabonezi sau îți retragi consimțământul.</li>
        <li>Sesiunile de autentificare: până la expirarea lor sau până când te deconectezi.</li>
      </ul>
    ),
  },
  {
    title: '6. Cookie-uri',
    content: (
      <p>
        Folosim cookie-uri și stocare locală necesare funcționării site-ului, de exemplu pentru autentificare,
        securitate și memorarea preferințelor tale (inclusiv alegerea privind cookie-urile). Cookie-urile
        opționale sunt folosite doar cu acordul tău. Îți poți schimba oricând alegerea din „Preferințe cookies”
        din subsolul paginii sau din setările browserului.
      </p>
    ),
  },
  {
    title: '7. Drepturile tale',
    content: (
      <>
        <p>Conform GDPR, ai dreptul:</p>
        <ul className="mt-2 list-disc space-y-1 pl-6">
          <li>de acces la datele tale;</li>
          <li>de rectificare a datelor inexacte;</li>
          <li>de ștergere a datelor („dreptul de a fi uitat”);</li>
          <li>de restricționare a prelucrării;</li>
          <li>la portabilitatea datelor;</li>
          <li>de a te opune prelucrării;</li>
          <li>de a-ți retrage oricând consimțământul, fără a afecta prelucrarea făcută înainte de retragere.</li>
        </ul>
        <p className="mt-3">
          Pentru a-ți exercita drepturile, scrie-ne la{' '}
          <a href="mailto:contact@hqsimobiliare.ro" className={link}>contact@hqsimobiliare.ro</a>. Îți vom
          răspunde în cel mult o lună de la primirea cererii. Îți putem cere informații suplimentare pentru a
          confirma identitatea.
        </p>
      </>
    ),
  },
  {
    title: '8. Securitate și decizii automate',
    content: (
      <p>
        Folosim măsuri tehnice și organizatorice pentru protejarea datelor, precum conexiuni criptate,
        parole stocate criptat și acces limitat pe roluri. Nu luăm decizii bazate exclusiv pe prelucrare
        automată care să producă efecte juridice asupra ta.
      </p>
    ),
  },
  {
    title: '9. Plângeri',
    content: (
      <p>
        Dacă consideri că datele tale nu sunt prelucrate corect, te rugăm să ne contactezi mai întâi. Ai și
        dreptul de a depune o plângere la Autoritatea Națională de Supraveghere a Prelucrării Datelor cu
        Caracter Personal (ANSPDCP),{' '}
        <a href="https://www.dataprotection.ro/" target="_blank" rel="noreferrer" className={link}>
          www.dataprotection.ro
        </a>.
      </p>
    ),
  },
  {
    title: '10. Modificări ale politicii',
    content: (
      <p>
        Putem actualiza această politică. Versiunea în vigoare este cea publicată pe această pagină, cu data
        ultimei actualizări afișată mai jos.
      </p>
    ),
  },
]

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="border-b bg-muted/30">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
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
        <header className="mb-10">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Politica de confidențialitate
          </h1>
          <p className="mt-4 text-muted-foreground">
            Această politică explică modul în care HQS IMOBILIARE S.R.L. prelucrează datele cu caracter
            personal pe hqsimobiliare.ro, în conformitate cu Regulamentul (UE) 2016/679 (GDPR).
          </p>
        </header>

        <div className="space-y-8">
          {sections.map((section) => (
            <section key={section.title}>
              <h2 className="text-xl font-semibold">{section.title}</h2>
              <div className="mt-3 leading-7 text-muted-foreground">{section.content}</div>
            </section>
          ))}
        </div>

        <div className="mt-10 rounded-2xl border bg-muted/30 p-5">
          <h2 className="font-semibold">Surse oficiale utile</h2>
          <div className="mt-3 flex flex-col gap-2 text-sm">
            <a
              href="https://eur-lex.europa.eu/eli/reg/2016/679/oj"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-primary hover:underline"
            >
              Regulamentul general privind protecția datelor
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href="https://www.dataprotection.ro/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-primary hover:underline"
            >
              Autoritatea Națională de Supraveghere (ANSPDCP)
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        <p className="mt-8 text-sm text-muted-foreground">Ultima actualizare: 2 ianuarie 2027.</p>
      </article>
    </main>
  )
}
