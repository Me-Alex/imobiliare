import type { Locale } from './i18n'

/**
 * Editorial content guides (Phase 27) — general information only.
 *
 * Inventory before this phase (2026-12-29): no guides hub existed.
 * The FAQ accordion lives on /despre-noi, /servicii sells owner
 * presentation packages, and the English site covered home, catalog,
 * zones and calculator only. These guides fill the editorial gap
 * without duplicating either surface: the hub links to the FAQ and
 * to /servicii instead of restating them.
 *
 * Honesty rules, enforced by guides.test.ts:
 * - No invented statistics, fees, percentages, amounts or durations.
 *   Costs are named as categories to confirm in writing with the
 *   notary, bank, agency or landlord — never quantified here.
 * - Process steps are described in general terms; every guide
 *   carries the dictionary disclaimer and a verify-with-a-
 *   professional note. Nothing here is legal, tax or financial advice.
 * - Tool links point only at real routes that exist today.
 * - Romanian and English carry the same structure (same section
 *   count per guide); neither is a machine-translation claim.
 */

export type GuideTopic = 'buying' | 'costs' | 'zones' | 'renting' | 'selling'

export interface GuideSection {
  heading: string
  paragraphs: readonly string[]
  bullets?: readonly string[]
}

export interface GuideToolLink {
  label: string
  href: string
}

export interface GuideLocaleContent {
  title: string
  description: string
  intro: string
  sections: readonly GuideSection[]
  toolLinks: readonly GuideToolLink[]
}

export interface Guide {
  topic: GuideTopic
  roSlug: string
  enSlug: string
  /** Real first-publication date of this content (Phase 27). */
  publishedAt: string
  content: Record<Locale, GuideLocaleContent>
}

export const GUIDE_PUBLISHED_AT = '2026-12-29'

const guide = (
  topic: GuideTopic,
  roSlug: string,
  enSlug: string,
  ro: GuideLocaleContent,
  en: GuideLocaleContent,
): Guide => ({ topic, roSlug, enSlug, publishedAt: GUIDE_PUBLISHED_AT, content: { ro, en } })

export const GUIDES: readonly Guide[] = [
  guide(
    'buying',
    'proces-cumparare',
    'buying-process',
    {
      title: 'Cum cumperi o proprietate în București: pașii generali',
      description:
        'Ordinea generală a pașilor la cumpărarea unei locuințe: buget, căutare, verificări, ofertă, antecontract, credit, notar și intabulare — fără termene sau sume promise.',
      intro:
        'Cumpărarea unei locuințe urmează, în linii mari, aceeași ordine indiferent de zonă sau de proprietate. Ghidul de mai jos descrie pașii generali și ce merită verificat la fiecare; detaliile concrete depind de tranzacția ta și se confirmă cu profesioniștii implicați.',
      sections: [
        {
          heading: 'Bugetul și finanțarea, înainte de căutare',
          paragraphs: [
            'Pornește de la suma pe care o poți susține, nu doar de la prețul din anunț: pe lângă preț există costuri de achiziție și costuri lunare de locuire, descrise în ghidul de costuri. Dacă iei credit, discută cu banca înainte să faci o ofertă, ca să știi ce finanțare poți obține și ce documente îți va cere.',
          ],
          bullets: [
            'Cere băncii condițiile în scris, inclusiv costurile totale ale creditului.',
            'Verifică ce avans ți se cere în cazul tău concret; nu presupune o valoare standard.',
            'Păstrează o rezervă pentru costurile de semnare și mutare.',
          ],
        },
        {
          heading: 'Căutarea și vizionările',
          paragraphs: [
            'Compară anunțurile pe aceleași criterii: suprafață utilă, compartimentare, etaj, an de construcție, stare și costuri lunare declarate. Prețul pe metru pătrat ajută la comparație, dar nu spune nimic despre starea reală a locuinței — de aceea vizionarea rămâne esențială.',
            'La vizionare, întreabă ce este inclus în preț, ce costuri lunare are locuința și ce documente sunt disponibile. Notează ce ți se spune și cere confirmarea în scris pentru lucrurile care contează în decizie.',
          ],
        },
        {
          heading: 'Verificările înainte de ofertă',
          paragraphs: [
            'Înainte să te angajezi, verifică situația juridică a imobilului: extrasul de carte funciară pentru informare arată proprietarul și eventualele sarcini sau litigii notate. Cere și actul de proprietate, certificatul de performanță energetică și, unde există asociație de proprietari, situația datoriilor la întreținere.',
          ],
          bullets: [
            'Extras de carte funciară pentru informare, cât mai recent.',
            'Actul de proprietate al vânzătorului și, dacă e cazul, documentația cadastrală.',
            'Certificat fiscal și adeverință de la asociația de proprietari, unde se aplică.',
            'Dacă ceva nu este clar, întreabă un notar sau un avocat înainte de semnare, nu după.',
          ],
        },
        {
          heading: 'Oferta, antecontractul și semnarea la notar',
          paragraphs: [
            'Oferta scrisă fixează prețul propus și condițiile; dacă părțile vor, urmează un antecontract (promisiune de vânzare-cumpărare), de regulă atunci când se plătește un avans sau când finalizarea depinde de credit. Contractul final de vânzare-cumpărare se semnează la notar, care verifică actele și autentifică tranzacția.',
            'După semnare, dreptul de proprietate se înscrie în cartea funciară (intabulare). Predarea locuinței, citirea contoarelor și transferul contractelor de utilități se stabilesc între părți și merită consemnate într-un proces-verbal de predare-primire.',
          ],
        },
      ],
      toolLinks: [
        { label: 'Calculator ipotecar și cost total', href: '/calculator-ipotecar' },
        { label: 'Ghidul costurilor de achiziție', href: '/ghiduri/costuri-achizitie' },
        { label: 'Zone și cartiere', href: '/zone' },
        { label: 'Proprietăți de vânzare', href: '/proprietati' },
      ],
    },
    {
      title: 'Buying a property in Bucharest: the general steps',
      description:
        'The general order of steps when buying a home: budget, search, checks, offer, preliminary contract, mortgage, notary and land-book registration — with no promised timelines or amounts.',
      intro:
        'Buying a home broadly follows the same order whatever the neighbourhood or the property. This guide describes the general steps and what is worth checking at each one; the concrete details depend on your transaction and are confirmed with the professionals involved.',
      sections: [
        {
          heading: 'Budget and financing, before searching',
          paragraphs: [
            'Start from what you can sustain, not only from the asking price: beyond the price there are acquisition costs and monthly living costs, described in the costs guide. If you are taking a mortgage, talk to the bank before making an offer, so you know what financing you can obtain and which documents it will ask for.',
          ],
          bullets: [
            'Ask the bank for its terms in writing, including the total cost of the loan.',
            'Check what down payment is required in your specific case; do not assume a standard value.',
            'Keep a reserve for signing and moving costs.',
          ],
        },
        {
          heading: 'Searching and viewings',
          paragraphs: [
            'Compare listings on the same criteria: usable area, layout, floor, year built, condition and declared monthly costs. Price per square metre helps comparison, but says nothing about the real condition of the home — which is why viewing it remains essential.',
            'At the viewing, ask what is included in the price, what the monthly costs are, and which documents are available. Note what you are told and ask for written confirmation of anything that matters to your decision.',
          ],
        },
        {
          heading: 'Checks before making an offer',
          paragraphs: [
            'Before committing, check the legal situation of the property: the land-book excerpt for information shows the owner and any registered encumbrances or disputes. Also ask for the title deed, the energy performance certificate and, where there is an owners’ association, the maintenance-debt situation.',
          ],
          bullets: [
            'A recent land-book excerpt for information.',
            'The seller’s title deed and, where relevant, the cadastral documentation.',
            'Tax certificate and owners’-association certificate, where they apply.',
            'If anything is unclear, ask a notary or a lawyer before signing, not after.',
          ],
        },
        {
          heading: 'Offer, preliminary contract and signing at the notary',
          paragraphs: [
            'A written offer fixes the proposed price and conditions; if the parties wish, a preliminary contract (promise of sale) follows, usually when a deposit is paid or completion depends on a mortgage. The final sale contract is signed at a notary, who checks the documents and authenticates the transaction.',
            'After signing, ownership is registered in the land book. Handover of the home, meter readings and transferring utility contracts are agreed between the parties and are worth recording in a handover protocol.',
          ],
        },
      ],
      toolLinks: [
        { label: 'Mortgage and total cost calculator', href: '/en/calculator' },
        { label: 'Acquisition costs guide', href: '/en/guides/acquisition-costs' },
        { label: 'Zones and neighbourhoods', href: '/en/zones' },
        { label: 'Properties for sale', href: '/en/properties' },
      ],
    },
  ),
  guide(
    'costs',
    'costuri-achizitie',
    'acquisition-costs',
    {
      title: 'Costurile unei achiziții: ce categorii să bugetezi',
      description:
        'Categoriile de cost de la cumpărarea unei locuințe — notar, intabulare, comision, evaluare, comisioane bancare, asigurări și costuri lunare — și de la cine ceri sumele exacte, în scris.',
      intro:
        'Prețul din anunț nu este costul total al achiziției. Mai jos sunt categoriile de cost care apar frecvent; sumele exacte depind de tranzacție și de furnizori, așa că nu publicăm valori orientative — cere-le în scris de la notarul, banca și agenția implicate, înainte de semnare.',
      sections: [
        {
          heading: 'Costuri la semnare',
          paragraphs: [
            'La semnarea contractului la notar se plătesc, de regulă, onorariul notarial și taxele de intabulare în cartea funciară. Onorariul se calculează după o grilă reglementată, în funcție de valoarea tranzacției; notarul îți poate da estimarea scrisă pentru cazul tău.',
          ],
          bullets: [
            'Onorariu notarial — cere estimarea scrisă notarului ales.',
            'Taxe de intabulare / carte funciară — confirmate tot la notar.',
            'Comision de agenție, dacă este cazul — în anunțurile noastre îl afișăm când este declarat; confirmă-l în contractul de intermediere.',
          ],
        },
        {
          heading: 'Costuri legate de credit',
          paragraphs: [
            'Dacă achiziția se face cu credit ipotecar, banca poate cere o evaluare a proprietății de către un evaluator autorizat, comisioane proprii și asigurări. Condițiile diferă de la o bancă la alta și în funcție de profilul solicitantului; compară ofertele pe costul total al creditului, nu doar pe dobândă.',
          ],
          bullets: [
            'Evaluarea proprietății cerută de bancă.',
            'Comisioane bancare de analiză sau administrare, dacă oferta le prevede.',
            'Asigurarea locuinței și, unde banca o cere, asigurarea de viață.',
          ],
        },
        {
          heading: 'Costuri lunare de locuire',
          paragraphs: [
            'După mutare, bugetul lunar include întreținerea (acolo unde există asociație de proprietari), utilitățile, asigurarea locuinței și eventuala rată la credit. Costurile lunare declarate în anunț sunt un punct de plecare; cere vânzătorului sau asociației situația recentă, pentru că ele variază în funcție de consum și de sezon.',
          ],
        },
        {
          heading: 'Cum folosești calculatorul fără presupuneri',
          paragraphs: [
            'Calculatorul nostru de cost total pornește cu câmpurile de cost goale, intenționat: completezi sumele din oferta băncii și din cotațiile tale scrise, iar ce lași gol rămâne „necunoscut”, cu totalul etichetat parțial. Așa vezi exact ce știi și ce mai ai de confirmat, în loc să te bazezi pe procente presupuse.',
          ],
        },
      ],
      toolLinks: [
        { label: 'Calculator ipotecar și cost total', href: '/calculator-ipotecar' },
        { label: 'Ghidul procesului de cumpărare', href: '/ghiduri/proces-cumparare' },
        { label: 'Proprietăți de vânzare', href: '/proprietati' },
      ],
    },
    {
      title: 'The costs of buying: which categories to budget for',
      description:
        'The cost categories when buying a home — notary, land-book registration, commission, valuation, bank fees, insurance and monthly costs — and who to ask for the exact amounts, in writing.',
      intro:
        'The asking price is not the total cost of buying. Below are the cost categories that commonly arise; exact amounts depend on the transaction and the providers, so we publish no indicative values — ask the notary, bank and agency involved for them in writing, before signing.',
      sections: [
        {
          heading: 'Costs at signing',
          paragraphs: [
            'When the contract is signed at the notary, the notary fee and the land-book registration taxes are usually payable. The notary fee follows a regulated scale based on the transaction value; the notary can give you a written estimate for your case.',
          ],
          bullets: [
            'Notary fee — ask your chosen notary for a written estimate.',
            'Land-book registration taxes — also confirmed at the notary.',
            'Agency commission, where it applies — our listings show it when declared; confirm it in the brokerage contract.',
          ],
        },
        {
          heading: 'Mortgage-related costs',
          paragraphs: [
            'If the purchase uses a mortgage, the bank may require a valuation by an authorised valuer, its own fees, and insurance. Terms differ between banks and by applicant profile; compare offers on the total cost of the loan, not only on the interest rate.',
          ],
          bullets: [
            'The property valuation required by the bank.',
            'Bank analysis or administration fees, where the offer includes them.',
            'Home insurance and, where the bank requires it, life insurance.',
          ],
        },
        {
          heading: 'Monthly living costs',
          paragraphs: [
            'After moving in, the monthly budget includes maintenance charges (where there is an owners’ association), utilities, home insurance and any mortgage payment. Monthly costs declared in a listing are a starting point; ask the seller or the association for the recent situation, because they vary with consumption and season.',
          ],
        },
        {
          heading: 'Using the calculator without assumptions',
          paragraphs: [
            'Our total-cost calculator starts with the cost fields empty, on purpose: you enter the amounts from your bank offer and your own written quotes, and anything left blank stays “unknown”, with the total labelled partial. That way you see exactly what you know and what still needs confirming, instead of relying on assumed percentages.',
          ],
        },
      ],
      toolLinks: [
        { label: 'Mortgage and total cost calculator', href: '/en/calculator' },
        { label: 'Buying process guide', href: '/en/guides/buying-process' },
        { label: 'Properties for sale', href: '/en/properties' },
      ],
    },
  ),
  guide(
    'zones',
    'alegerea-zonei',
    'choosing-a-zone',
    {
      title: 'Cum alegi zona în București, pe date verificabile',
      description:
        'Cum compari cartierele din București fără clasamente fără sursă: mediane calculate din anunțuri reale cu mărimea eșantionului, transport și școli din OpenStreetMap, timp de drum și vizite la fața locului.',
      intro:
        'Nu publicăm clasamente de zone fără sursă și nu descriem cartiere pe reputație. Mai jos este metoda pe care o poți aplica singur: cifre calculate din anunțuri reale, împrejurimi din date deschise și verificarea la fața locului.',
      sections: [
        {
          heading: 'Prețul zonei, cu mărimea eșantionului',
          paragraphs: [
            'Pe pagina fiecărei zone afișăm mediana prețului pe metru pătrat calculată din anunțurile reale publicate pe platformă, împreună cu numărul de anunțuri din calcul și data acestuia. Sub pragul minim de anunțuri spunem că datele sunt insuficiente, în loc să estimăm. O mediană dintr-un eșantion mic se mișcă ușor, așa că trateaz-o ca reper, nu ca preț „corect”.',
          ],
        },
        {
          heading: 'Împrejurimile, din date deschise',
          paragraphs: [
            'Pentru fiecare zonă și anunț arătăm transport, școli, grădinițe și parcuri din OpenStreetMap, cu distanțe în linie dreaptă față de un punct de referință declarat. Distanța în linie dreaptă nu este timpul de mers pe jos; verifică traseul real pe hartă și, ideal, parcurge-l la orele la care îl vei folosi.',
          ],
          bullets: [
            'Verifică stațiile și liniile pe care le vei folosi zilnic, nu doar apropierea de o stație oarecare.',
            'Uită-te la școli și parcuri în funcție de nevoile tale concrete.',
            'Datele OpenStreetMap sunt contribuite de comunitate; confirmă la fața locului ce contează.',
          ],
        },
        {
          heading: 'Timpul de drum până la destinațiile tale',
          paragraphs: [
            'O zonă „aproape de centru” poate însemna drumuri lungi la orele de vârf. Compară zonele pe timpul de drum cu mașina până la destinația ta reală — serviciu, școală, familie — folosind căutarea după destinație din catalog, și verifică rezultatul la ore diferite, pentru că traficul variază.',
          ],
        },
        {
          heading: 'Verificarea la fața locului',
          paragraphs: [
            'Cifrele nu arată zgomotul, parcarea, starea străzilor sau cum se simte cartierul seara. Vizitează zona în momente diferite ale zilei și ale săptămânii, vorbește cu locatarii dacă ai ocazia și compară ce vezi cu ce promite anunțul. Decizia bună combină datele cu observația directă.',
          ],
        },
      ],
      toolLinks: [
        { label: 'Zone și cartiere', href: '/zone' },
        { label: 'Proprietăți', href: '/proprietati' },
        { label: 'Calculator ipotecar și cost total', href: '/calculator-ipotecar' },
      ],
    },
    {
      title: 'Choosing a zone in Bucharest, on verifiable data',
      description:
        'How to compare Bucharest neighbourhoods without unsourced rankings: medians computed from real listings with sample sizes, transport and schools from OpenStreetMap, travel time and visits in person.',
      intro:
        'We publish no unsourced zone rankings and do not describe neighbourhoods by reputation. Below is the method you can apply yourself: figures computed from real listings, surroundings from open data, and checking in person.',
      sections: [
        {
          heading: 'The zone price, with its sample size',
          paragraphs: [
            'Each zone page shows the median price per square metre computed from real listings published on the platform, together with how many listings went into it and when. Below the minimum threshold we say the data is insufficient instead of estimating. A median from a small sample moves easily, so treat it as a reference point, not as the “correct” price.',
          ],
        },
        {
          heading: 'Surroundings, from open data',
          paragraphs: [
            'For each zone and listing we show transport, schools, kindergartens and parks from OpenStreetMap, with straight-line distances from a declared reference point. Straight-line distance is not walking time; check the real route on a map and, ideally, walk it at the hours you will use it.',
          ],
          bullets: [
            'Check the stops and lines you will actually use daily, not just closeness to any stop.',
            'Look at schools and parks against your concrete needs.',
            'OpenStreetMap data is community-contributed; confirm in person what matters.',
          ],
        },
        {
          heading: 'Travel time to your destinations',
          paragraphs: [
            'A zone “close to the centre” can still mean long journeys at peak hours. Compare zones by driving time to your real destination — work, school, family — using the destination search in the catalog, and check the result at different hours, because traffic varies.',
          ],
        },
        {
          heading: 'Checking in person',
          paragraphs: [
            'Figures do not show noise, parking, the state of the streets or how the neighbourhood feels in the evening. Visit the zone at different times of day and week, talk to residents if you get the chance, and compare what you see with what the listing promises. A good decision combines data with direct observation.',
          ],
        },
      ],
      toolLinks: [
        { label: 'Zones and neighbourhoods', href: '/en/zones' },
        { label: 'Properties', href: '/en/properties' },
        { label: 'Mortgage and total cost calculator', href: '/en/calculator' },
      ],
    },
  ),
  guide(
    'renting',
    'inchiriere',
    'renting',
    {
      title: 'Închirierea unei locuințe: verificări și contract',
      description:
        'Pașii generali la închiriere: buget total, vizionare, verificarea proprietarului și a locuinței, contractul scris, garanția, predarea și înregistrarea contractului — fără sume sau termene presupuse.',
      intro:
        'Închirierea pare simplă, dar cele mai multe neînțelegeri apar din lucruri neconsemnate în scris: ce include chiria, ce costuri lunare revin chiriașului și în ce stare s-a predat locuința. Ghidul de mai jos acoperă verificările generale, pentru chiriași și proprietari deopotrivă.',
      sections: [
        {
          heading: 'Bugetul total, nu doar chiria',
          paragraphs: [
            'Pe lângă chirie, bugetează întreținerea, utilitățile, eventualul comision de agenție și garanția cerută de proprietar. Întreabă de la început ce costuri lunare are locuința și ce include chiria — mobilier, loc de parcare, boxă — și cere răspunsurile în scris.',
          ],
          bullets: [
            'Chiria și ce include ea, exact.',
            'Întreținere și utilități: cine le plătește și cum se citesc contoarele.',
            'Garanția: cuantum, condiții de returnare, consemnate în contract.',
            'Comision de agenție, dacă este cazul, confirmat înainte de semnare.',
          ],
        },
        {
          heading: 'Vizionarea și verificările',
          paragraphs: [
            'La vizionare verifică starea locuinței, instalațiile, ferestrele, încălzirea și zgomotul, și întreabă cine este proprietarul. Ai dreptul să știi că persoana care închiriază are dreptul să o facă: cere să vezi actul de proprietate sau, dacă semnează altcineva, împuternicirea acestuia.',
          ],
        },
        {
          heading: 'Contractul scris',
          paragraphs: [
            'Încheie întotdeauna un contract scris, chiar și între cunoștințe. Contractul ar trebui să precizeze părțile, locuința, chiria și modalitatea de plată, durata, garanția și condițiile de returnare, cine plătește întreținerea și utilitățile, condițiile de reziliere și de restituire a locuinței.',
            'Contractele de închiriere se înregistrează la organul fiscal, conform regulilor în vigoare; proprietarul ar trebui să se ocupe de acest pas și de obligațiile fiscale aferente. Verifică regulile actuale cu un contabil sau direct la ANAF, pentru că ele se pot schimba.',
          ],
        },
        {
          heading: 'Predarea și pe durata închirierii',
          paragraphs: [
            'La predare, semnați un proces-verbal cu starea locuinței, inventarul mobilierului și electrocasnicelor, citirile contoarelor și numărul de chei predate; fotografiile datate ajută ambele părți. Pe durata închirierii, păstrează dovezile plăților și comunică în scris reparațiile sau problemele apărute.',
          ],
        },
      ],
      toolLinks: [
        { label: 'Proprietăți de închiriat', href: '/proprietati' },
        { label: 'Zone și cartiere', href: '/zone' },
        { label: 'Ghidul alegerii zonei', href: '/ghiduri/alegerea-zonei' },
      ],
    },
    {
      title: 'Renting a home: checks and the contract',
      description:
        'The general steps when renting: total budget, viewing, checking the owner and the home, the written contract, the deposit, handover and registering the contract — with no assumed amounts or terms.',
      intro:
        'Renting looks simple, but most disagreements come from things never put in writing: what the rent includes, which monthly costs fall to the tenant, and the condition the home was handed over in. This guide covers the general checks, for tenants and owners alike.',
      sections: [
        {
          heading: 'The total budget, not just the rent',
          paragraphs: [
            'Beyond the rent, budget for maintenance charges, utilities, any agency commission and the deposit the owner asks for. Ask from the start what the monthly costs are and what the rent includes — furniture, parking space, storage — and get the answers in writing.',
          ],
          bullets: [
            'The rent and exactly what it includes.',
            'Maintenance and utilities: who pays them and how meters are read.',
            'The deposit: amount and return conditions, written into the contract.',
            'Agency commission, where it applies, confirmed before signing.',
          ],
        },
        {
          heading: 'Viewing and checks',
          paragraphs: [
            'At the viewing, check the condition of the home, the installations, windows, heating and noise, and ask who the owner is. You are entitled to know that the person renting it out has the right to do so: ask to see the title deed or, if someone else signs, their authorisation.',
          ],
        },
        {
          heading: 'The written contract',
          paragraphs: [
            'Always conclude a written contract, even between acquaintances. It should state the parties, the home, the rent and how it is paid, the duration, the deposit and its return conditions, who pays maintenance and utilities, and the conditions for termination and returning the home.',
            'Rental contracts are registered with the tax authority under the rules in force; the owner should handle this step and the related tax obligations. Check the current rules with an accountant or directly with ANAF, because they can change.',
          ],
        },
        {
          heading: 'Handover and during the tenancy',
          paragraphs: [
            'At handover, sign a protocol recording the condition of the home, an inventory of furniture and appliances, meter readings and how many keys were handed over; dated photographs help both sides. During the tenancy, keep proof of payments and communicate repairs or problems in writing.',
          ],
        },
      ],
      toolLinks: [
        { label: 'Properties for rent', href: '/en/properties' },
        { label: 'Zones and neighbourhoods', href: '/en/zones' },
        { label: 'Choosing a zone guide', href: '/en/guides/choosing-a-zone' },
      ],
    },
  ),
  guide(
    'selling',
    'vanzare',
    'selling',
    {
      title: 'Vânzarea unei proprietăți: pregătire și pași generali',
      description:
        'Pașii generali la vânzare: documente, preț fundamentat pe comparabile reale, prezentare, vizionări, ofertă, notar și obligațiile de după semnare — fără promisiuni de preț sau de termen.',
      intro:
        'O vânzare bună se pregătește înainte de publicarea anunțului: documentele în ordine, un preț fundamentat pe proprietăți comparabile reale și o prezentare onestă. Mai jos sunt pașii generali; detaliile fiscale și juridice se confirmă cu notarul și, unde e cazul, cu un contabil sau avocat.',
      sections: [
        {
          heading: 'Documentele, pregătite din timp',
          paragraphs: [
            'Cumpărătorii serioși și notarul vor cere aceleași acte. Pregătește-le înainte de listare, ca să nu pierzi o ofertă bună din cauza unui document lipsă.',
          ],
          bullets: [
            'Actul de proprietate și documentația cadastrală, dacă există.',
            'Extras de carte funciară pentru informare.',
            'Certificat fiscal și, unde există asociație, adeverință privind datoriile la întreținere.',
            'Certificat de performanță energetică.',
            'Dacă proprietatea este ipotecată sau are sarcini, discută din timp cu banca și notarul cum se radiază.',
          ],
        },
        {
          heading: 'Prețul, fundamentat pe comparabile',
          paragraphs: [
            'Prețul de listare ar trebui să pornească de la proprietăți comparabile reale — aceeași zonă, suprafață și stare apropiate — nu de la prețul dorit sau de la anunțuri vechi. Mediana zonei, cu mărimea eșantionului afișată, este un reper util; evaluarea orientativă a platformei îți arată comparabilele folosite sau îți spune explicit când datele sunt insuficiente.',
            'Reține că evaluarea orientativă nu înlocuiește evaluarea unui evaluator autorizat, cerută de regulă de banca cumpărătorului.',
          ],
        },
        {
          heading: 'Prezentarea și vizionările',
          paragraphs: [
            'Fotografii reale, plan sau releveu unde există și o descriere care declară și minusurile — comision, costuri lunare, stare — aduc vizionări mai bune decât superlativele. La vizionări, răspunde direct la întrebări și notează feedbackul: obiecțiile repetate spun, de obicei, ceva despre preț sau prezentare.',
          ],
        },
        {
          heading: 'Oferta, semnarea și după',
          paragraphs: [
            'Oferta scrisă și, dacă părțile vor, antecontractul fixează prețul și condițiile până la semnarea la notar. La notar se autentifică contractul de vânzare-cumpărare și se stabilesc plata și predarea; consemnați predarea într-un proces-verbal, cu citirile contoarelor.',
            'După vânzare pot exista obligații fiscale în funcție de situația ta; verifică-le cu notarul sau cu un contabil, pentru că regulile și excepțiile depind de caz.',
          ],
        },
      ],
      toolLinks: [
        { label: 'Evaluare orientativă', href: '/evaluare' },
        { label: 'Servicii pentru proprietari', href: '/servicii' },
        { label: 'Zone și cartiere', href: '/zone' },
        { label: 'Ghidul costurilor de achiziție', href: '/ghiduri/costuri-achizitie' },
      ],
    },
    {
      title: 'Selling a property: preparation and the general steps',
      description:
        'The general steps when selling: documents, a price grounded in real comparables, presentation, viewings, offer, notary and obligations after signing — with no price or timeline promises.',
      intro:
        'A good sale is prepared before the listing is published: documents in order, a price grounded in real comparable properties, and an honest presentation. Below are the general steps; tax and legal details are confirmed with the notary and, where relevant, an accountant or lawyer.',
      sections: [
        {
          heading: 'Documents, prepared in advance',
          paragraphs: [
            'Serious buyers and the notary will ask for the same documents. Prepare them before listing, so a good offer is not lost over a missing paper.',
          ],
          bullets: [
            'The title deed and cadastral documentation, where they exist.',
            'Land-book excerpt for information.',
            'Tax certificate and, where there is an association, a certificate on maintenance debts.',
            'Energy performance certificate.',
            'If the property is mortgaged or encumbered, discuss early with the bank and the notary how the charges are cleared.',
          ],
        },
        {
          heading: 'The price, grounded in comparables',
          paragraphs: [
            'The listing price should start from real comparable properties — same zone, similar area and condition — not from the price you hope for or from stale listings. The zone median, with its sample size shown, is a useful reference; the platform’s indicative valuation shows the comparables it used or tells you explicitly when the data is insufficient.',
            'Note that an indicative valuation does not replace a valuation by an authorised valuer, usually required by the buyer’s bank. The valuation tool is currently in Romanian.',
          ],
        },
        {
          heading: 'Presentation and viewings',
          paragraphs: [
            'Real photographs, a floor plan where one exists, and a description that also declares the downsides — commission, monthly costs, condition — bring better viewings than superlatives. At viewings, answer questions directly and note the feedback: repeated objections usually say something about the price or the presentation.',
          ],
        },
        {
          heading: 'Offer, signing and afterwards',
          paragraphs: [
            'The written offer and, if the parties wish, the preliminary contract fix the price and conditions until signing at the notary. At the notary, the sale contract is authenticated and payment and handover are settled; record the handover in a protocol, with meter readings.',
            'After the sale there may be tax obligations depending on your situation; check them with the notary or an accountant, because the rules and exceptions depend on the case.',
          ],
        },
      ],
      toolLinks: [
        { label: 'Indicative valuation (Romanian)', href: '/evaluare' },
        { label: 'Zones and neighbourhoods', href: '/en/zones' },
        { label: 'Acquisition costs guide', href: '/en/guides/acquisition-costs' },
      ],
    },
  ),
]

export function guidePath(guideEntry: Guide, locale: Locale): string {
  return locale === 'en' ? `/en/guides/${guideEntry.enSlug}` : `/ghiduri/${guideEntry.roSlug}`
}

export function guidesHubPath(locale: Locale): string {
  return locale === 'en' ? '/en/guides' : '/ghiduri'
}

export function findGuideBySlug(slug: string, locale: Locale): Guide | undefined {
  return GUIDES.find((entry) => (locale === 'en' ? entry.enSlug : entry.roSlug) === slug)
}

/** Route pairs for hreflang / language switcher, hub first. */
export const GUIDE_ROUTE_PAIRS: ReadonlyArray<{ ro: string; en: string }> = [
  { ro: guidesHubPath('ro'), en: guidesHubPath('en') },
  ...GUIDES.map((entry) => ({ ro: guidePath(entry, 'ro'), en: guidePath(entry, 'en') })),
]
