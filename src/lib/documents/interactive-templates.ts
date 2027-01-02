import type { InlineFieldSpec } from './validation'

export type InteractiveDocumentKind =
  | 'viewing_report'
  | 'brokerage_agreement'
  | 'owner_mandate'
  | 'reservation_offer'
  | 'rental_contract'
  | 'handover_protocol'

export type SignerPartyRole = 'CLIENT' | 'OWNER' | 'AGENT'

export interface DocumentPartyDefinition {
  role: SignerPartyRole
  label: string
  description: string
}

export type ParagraphSegment =
  | { type: 'text'; text: string; bold?: boolean }
  | { type: 'field'; key: string }

export interface DocumentArticle {
  number: string
  title: string
  paragraphs: ParagraphSegment[][]
}

export interface InteractiveDocumentTemplate {
  kind: InteractiveDocumentKind
  title: string
  shortTitle: string
  subtitle: string
  category: string
  estimatedMinutes: number
  parties: DocumentPartyDefinition[]
  fields: InlineFieldSpec[]
  preamble: ParagraphSegment[][]
  articles: DocumentArticle[]
  closingClause: ParagraphSegment[][]
}

export const HQS_LETTERHEAD_DEFAULTS = {
  companyName: 'HQS IMOBILIARE S.R.L.',
  cui: '52014343',
  tradeRegistry: 'J2025044682007',
  registeredOffice: 'București, Sector 6, Str. Sg. Constantin Moise nr. 5D',
  email: 'contact@hqsimobiliare.ro',
  website: 'https://hqsimobiliare.ro',
} as const

export const EIDAS_SES_CONSENT_TEXT =
  'Confirm că am citit integral prezentul document, că datele completate îmi aparțin și sunt corecte, și sunt de acord cu semnarea acestuia prin semnătură electronică simplă (SES), în sensul Regulamentului (UE) nr. 910/2014 (eIDAS). Înțeleg că această semnătură nu reprezintă o semnătură electronică calificată (QES) și că documentul va fi blocat și amprentat criptografic (SHA-256) împreună cu jurnalul de audit.'

const T = (text: string, bold = false): ParagraphSegment => ({ type: 'text', text, bold })
const F = (key: string): ParagraphSegment => ({ type: 'field', key })

export const INTERACTIVE_DOCUMENT_TEMPLATES: Record<InteractiveDocumentKind, InteractiveDocumentTemplate> = {
  viewing_report: {
    kind: 'viewing_report',
    title: 'FIȘĂ DE VIZIONARE ȘI CONFIRMARE DE PREZENTARE',
    shortTitle: 'Fișă de vizionare',
    subtitle: 'Document de confirmare a prezentării proprietății de către agentul HQS Imobiliare',
    category: 'Vizionare',
    estimatedMinutes: 2,
    parties: [
      { role: 'CLIENT', label: 'Client (Vizitator)', description: 'Persoana care a vizionat proprietatea' },
      { role: 'AGENT', label: 'Agent HQS Imobiliare', description: 'Reprezentantul agenției care a realizat prezentarea' },
    ],
    fields: [
      { key: 'viewing_date', label: 'Data vizionării', placeholder: 'AAAA-LL-ZZ', type: 'date', required: true, widthClass: 'w-36' },
      { key: 'signing_place', label: 'Localitatea', placeholder: 'București', type: 'text', required: true, widthClass: 'w-36', defaultValue: 'București' },
      { key: 'client_name', label: 'Nume și prenume client', placeholder: 'Ion Popescu', type: 'text', required: true, widthClass: 'w-52' },
      { key: 'client_address', label: 'Domiciliu client', placeholder: 'Str. Exemplu nr. 10, București', type: 'text', required: true, widthClass: 'w-72' },
      { key: 'client_id_series', label: 'CI seria și numărul', placeholder: 'CI seria RK nr. 123456', type: 'text', required: true, widthClass: 'w-48' },
      { key: 'client_cnp', label: 'CNP client', placeholder: '1900101400012', type: 'cnp', required: true, widthClass: 'w-40' },
      { key: 'client_phone', label: 'Telefon client', placeholder: '07xx xxx xxx', type: 'phone', required: true, widthClass: 'w-36' },
      { key: 'client_email', label: 'E-mail client', placeholder: 'client@exemplu.ro', type: 'email', required: true, widthClass: 'w-52' },
      { key: 'agent_name', label: 'Nume agent HQS', placeholder: 'Andrei Ionescu', type: 'text', required: true, widthClass: 'w-48' },
      { key: 'property_address', label: 'Adresa imobilului vizionat', placeholder: 'Bd. Aviatorilor nr. 24, Sector 1, București', type: 'text', required: true, widthClass: 'w-72' },
      { key: 'property_description', label: 'Tip / descriere imobil', placeholder: 'Apartament 3 camere, et. 4', type: 'text', required: true, widthClass: 'w-60' },
      { key: 'viewing_time', label: 'Ora vizionării', placeholder: '14:30', type: 'text', required: false, widthClass: 'w-24' },
      { key: 'client_notes', label: 'Observații client (opțional)', placeholder: 'Fără observații suplimentare.', type: 'textarea', required: false },
    ],
    preamble: [
      [T('Încheiată astăzi, '), F('viewing_date'), T(', în localitatea '), F('signing_place'), T(', între:')],
    ],
    articles: [
      {
        number: 'Art. 1',
        title: 'Identificarea părților',
        paragraphs: [
          [
            T('Subsemnatul(a) '), F('client_name'), T(', domiciliat(ă) în '), F('client_address'),
            T(', legitimat(ă) cu '), F('client_id_series'), T(', având CNP '), F('client_cnp'),
            T(', telefon '), F('client_phone'), T(', e-mail '), F('client_email'), T(', în calitate de '), T('Client', true), T('.'),
          ],
          [
            T('Și '), T(HQS_LETTERHEAD_DEFAULTS.companyName, true),
            T(', reprezentată la această vizionare de agentul imobiliar '), F('agent_name'), T(', în calitate de '), T('Agenție', true), T('.'),
          ],
        ],
      },
      {
        number: 'Art. 2',
        title: 'Obiectul fișei de vizionare',
        paragraphs: [
          [
            T('Clientul confirmă faptul că, la data de '), F('viewing_date'), T(', în jurul orei '), F('viewing_time'),
            T(', i-a fost prezentat de către Agenție imobilul situat în '), F('property_address'),
            T(', descris ca: '), F('property_description'), T('.'),
          ],
          [
            T('Observații consemnate cu ocazia vizionării: '), F('client_notes'),
          ],
        ],
      },
      {
        number: 'Art. 3',
        title: 'Efecte juridice și informare',
        paragraphs: [
          [
            T('Prezenta fișă atestă exclusiv prezentarea imobilului de către Agenție. Ea nu creează prin ea însăși o obligație de plată a unui comision fără încheierea distinctă a unui contract de intermediere, în condițiile legii.'),
          ],
          [
            T('Datele cu caracter personal completate în prezentul document sunt prelucrate în conformitate cu Regulamentul (UE) 2016/679 (GDPR) exclusiv în scopul evidenței vizionării și al desfășurării relației precontractuale.'),
          ],
        ],
      },
    ],
    closingClause: [
      [T('Prezentul document a fost completat și semnat electronic (semnătură electronică simplă — eIDAS SES) de către părți, fiecare parte primind un exemplar PDF cu certificat de audit.')],
    ],
  },

  brokerage_agreement: {
    kind: 'brokerage_agreement',
    title: 'CONTRACT DE INTERMEDIERE IMOBILIARĂ',
    shortTitle: 'Contract de intermediere',
    subtitle: 'Acord de servicii de intermediere imobiliară între Client și HQS Imobiliare',
    category: 'Contract',
    estimatedMinutes: 4,
    parties: [
      { role: 'CLIENT', label: 'Client (Beneficiar)', description: 'Beneficiarul serviciilor de intermediere' },
      { role: 'AGENT', label: 'Reprezentant HQS Imobiliare', description: 'Reprezentantul agenției imobiliare' },
    ],
    fields: [
      { key: 'contract_date', label: 'Data contractului', placeholder: 'AAAA-LL-ZZ', type: 'date', required: true, widthClass: 'w-36' },
      { key: 'signing_place', label: 'Localitatea', placeholder: 'București', type: 'text', required: true, widthClass: 'w-36', defaultValue: 'București' },
      { key: 'client_name', label: 'Nume și prenume client', placeholder: 'Ion Popescu', type: 'text', required: true, widthClass: 'w-52' },
      { key: 'client_address', label: 'Domiciliu client', placeholder: 'Str. Exemplu nr. 10, București', type: 'text', required: true, widthClass: 'w-72' },
      { key: 'client_id_series', label: 'CI seria și numărul', placeholder: 'CI seria RK nr. 123456', type: 'text', required: true, widthClass: 'w-48' },
      { key: 'client_cnp', label: 'CNP client', placeholder: '1900101400012', type: 'cnp', required: true, widthClass: 'w-40' },
      { key: 'client_phone', label: 'Telefon client', placeholder: '07xx xxx xxx', type: 'phone', required: true, widthClass: 'w-36' },
      { key: 'client_email', label: 'E-mail client', placeholder: 'client@exemplu.ro', type: 'email', required: true, widthClass: 'w-52' },
      { key: 'agent_name', label: 'Reprezentant HQS', placeholder: 'Andrei Ionescu', type: 'text', required: true, widthClass: 'w-48' },
      { key: 'transaction_type', label: 'Tip tranzacție', placeholder: 'cumpărare / închiriere', type: 'text', required: true, widthClass: 'w-44', defaultValue: 'cumpărare' },
      { key: 'property_address', label: 'Imobil / criterii vizate', placeholder: 'Apartament 3 camere, Sector 1, București', type: 'text', required: true, widthClass: 'w-72' },
      { key: 'commission_rate', label: 'Comision (%)', placeholder: '2', type: 'number', required: true, widthClass: 'w-20', defaultValue: '2' },
      { key: 'contract_months', label: 'Durata contractului (luni)', placeholder: '6', type: 'number', required: true, widthClass: 'w-20', defaultValue: '6' },
    ],
    preamble: [
      [T('Încheiat astăzi, '), F('contract_date'), T(', în localitatea '), F('signing_place'), T(', între părțile contractante de mai jos:')],
    ],
    articles: [
      {
        number: 'Art. 1',
        title: 'Părțile contractante',
        paragraphs: [
          [
            T('1.1. '), T(HQS_LETTERHEAD_DEFAULTS.companyName, true), T(', CUI '), T(HQS_LETTERHEAD_DEFAULTS.cui),
            T(', cu sediul în '), T(HQS_LETTERHEAD_DEFAULTS.registeredOffice), T(', reprezentată de '), F('agent_name'),
            T(', denumită în continuare '), T('Intermediar', true), T('.'),
          ],
          [
            T('1.2. Subsemnatul(a) '), F('client_name'), T(', domiciliat(ă) în '), F('client_address'),
            T(', identificat(ă) cu '), F('client_id_series'), T(', CNP '), F('client_cnp'),
            T(', telefon '), F('client_phone'), T(', e-mail '), F('client_email'), T(', denumit(ă) în continuare '), T('Client', true), T('.'),
          ],
        ],
      },
      {
        number: 'Art. 2',
        title: 'Obiectul contractului',
        paragraphs: [
          [
            T('Intermediarul se obligă să identifice, să prezinte și să faciliteze negocierea pentru operațiunea de '), F('transaction_type'),
            T(' privind imobilul / criteriile: '), F('property_address'), T('.'),
          ],
        ],
      },
      {
        number: 'Art. 3',
        title: 'Remunerația (comisionul) și durata',
        paragraphs: [
          [
            T('Pentru serviciile de intermediere finalizate prin încheierea tranzacției pentru un imobil prezentat de Intermediar, Clientul va achita un comision de '),
            F('commission_rate'), T('% din valoarea finală a tranzacției, exigibil la data semnării actului de transfer sau a contractului de închiriere.'),
          ],
          [
            T('Prezentul contract este valabil pe o durată de '), F('contract_months'), T(' luni de la data semnării, cu drept de retragere de 14 zile calendaristice pentru consumatori în cazul contractelor încheiate la distanță (OUG nr. 34/2014).'),
          ],
        ],
      },
    ],
    closingClause: [
      [T('Drept pentru care părțile au semnat prezentul contract electronic (semnătură electronică simplă — eIDAS SES).')],
    ],
  },

  owner_mandate: {
    kind: 'owner_mandate',
    title: 'CONTRACT DE MANDAT ȘI PROMOVARE IMOBILIARĂ (PROPRIETAR)',
    shortTitle: 'Mandat proprietar',
    subtitle: 'Mandat de promovare și intermediere a vânzării sau închirierii unei proprietăți',
    category: 'Proprietar',
    estimatedMinutes: 4,
    parties: [
      { role: 'OWNER', label: 'Proprietar (Mandant)', description: 'Proprietarul imobilului promovat' },
      { role: 'AGENT', label: 'Reprezentant HQS Imobiliare', description: 'Reprezentantul agenției mandatare' },
    ],
    fields: [
      { key: 'contract_date', label: 'Data mandatului', placeholder: 'AAAA-LL-ZZ', type: 'date', required: true, widthClass: 'w-36' },
      { key: 'signing_place', label: 'Localitatea', placeholder: 'București', type: 'text', required: true, widthClass: 'w-36', defaultValue: 'București' },
      { key: 'owner_name', label: 'Nume și prenume proprietar', placeholder: 'Maria Vasilescu', type: 'text', required: true, widthClass: 'w-52' },
      { key: 'owner_address', label: 'Domiciliu proprietar', placeholder: 'Str. Primăverii nr. 5, București', type: 'text', required: true, widthClass: 'w-72' },
      { key: 'owner_id_series', label: 'CI seria și numărul', placeholder: 'CI seria RX nr. 654321', type: 'text', required: true, widthClass: 'w-48' },
      { key: 'owner_cnp', label: 'CNP proprietar', placeholder: '2850515400028', type: 'cnp', required: true, widthClass: 'w-40' },
      { key: 'owner_phone', label: 'Telefon proprietar', placeholder: '07xx xxx xxx', type: 'phone', required: true, widthClass: 'w-36' },
      { key: 'owner_email', label: 'E-mail proprietar', placeholder: 'proprietar@exemplu.ro', type: 'email', required: true, widthClass: 'w-52' },
      { key: 'property_address', label: 'Adresa imobilului', placeholder: 'Str. Aviatorilor nr. 24, Sector 1', type: 'text', required: true, widthClass: 'w-72' },
      { key: 'cadastral_number', label: 'Nr. cadastral / CF (opțional)', placeholder: 'CF 214590-C1-U12', type: 'text', required: false, widthClass: 'w-44' },
      { key: 'asking_price', label: 'Preț cerut (EUR)', placeholder: '185000', type: 'number', required: true, widthClass: 'w-32' },
      { key: 'commission_rate', label: 'Comision (%)', placeholder: '2', type: 'number', required: true, widthClass: 'w-20', defaultValue: '2' },
      { key: 'mandate_months', label: 'Durată mandat (luni)', placeholder: '6', type: 'number', required: true, widthClass: 'w-20', defaultValue: '6' },
      { key: 'agent_name', label: 'Reprezentant HQS', placeholder: 'Andrei Ionescu', type: 'text', required: true, widthClass: 'w-48' },
    ],
    preamble: [
      [T('Încheiat astăzi, '), F('contract_date'), T(', în localitatea '), F('signing_place'), T(', între:')],
    ],
    articles: [
      {
        number: 'Art. 1',
        title: 'Părțile contractante',
        paragraphs: [
          [
            T('1.1. Subsemnatul(a) '), F('owner_name'), T(', domiciliat(ă) în '), F('owner_address'),
            T(', legitimat(ă) cu '), F('owner_id_series'), T(', CNP '), F('owner_cnp'),
            T(', telefon '), F('owner_phone'), T(', e-mail '), F('owner_email'), T(', în calitate de '), T('Proprietar (Mandant)', true), T('.'),
          ],
          [
            T('1.2. '), T(HQS_LETTERHEAD_DEFAULTS.companyName, true), T(', reprezentată de '), F('agent_name'), T(', în calitate de '), T('Agenție (Mandatar)', true), T('.'),
          ],
        ],
      },
      {
        number: 'Art. 2',
        title: 'Imobilul și mandatul de promovare',
        paragraphs: [
          [
            T('Proprietarul mandatează Agenția să promoveze și să prezinte potențialilor clienți imobilul situat în '), F('property_address'),
            T(', înscris în Cartea Funciară / nr. cadastral '), F('cadastral_number'),
            T(', la prețul de listare solicitat de '), F('asking_price'), T(' EUR.'),
          ],
        ],
      },
      {
        number: 'Art. 3',
        title: 'Comision și durată',
        paragraphs: [
          [
            T('Mandatul se acordă pe o perioadă de '), F('mandate_months'), T(' luni. Comisionul datorat Agenției la finalizarea tranzacției cu un client prezentat de Agenție este de '),
            F('commission_rate'), T('% din prețul final al tranzacției.'),
          ],
        ],
      },
    ],
    closingClause: [
      [T('Semnat electronic de către Proprietar și Reprezentantul HQS Imobiliare (semnătură electronică simplă — eIDAS SES).')],
    ],
  },

  reservation_offer: {
    kind: 'reservation_offer',
    title: 'OFERTĂ FERMĂ ȘI ACORD DE REZERVARE IMOBIL',
    shortTitle: 'Ofertă / Rezervare',
    subtitle: 'Consemnarea ofertei financiare și a condițiilor de rezervare a imobilului',
    category: 'Tranzacție',
    estimatedMinutes: 4,
    parties: [
      { role: 'CLIENT', label: 'Ofertant (Client)', description: 'Persoana care formulează oferta' },
      { role: 'OWNER', label: 'Proprietar', description: 'Proprietarul care acceptă rezervarea' },
      { role: 'AGENT', label: 'Agent HQS Imobiliare', description: 'Martor și intermediar' },
    ],
    fields: [
      { key: 'offer_date', label: 'Data ofertei', placeholder: 'AAAA-LL-ZZ', type: 'date', required: true, widthClass: 'w-36' },
      { key: 'signing_place', label: 'Localitatea', placeholder: 'București', type: 'text', required: true, widthClass: 'w-36', defaultValue: 'București' },
      { key: 'client_name', label: 'Nume complet ofertant', placeholder: 'Ion Popescu', type: 'text', required: true, widthClass: 'w-52' },
      { key: 'client_cnp', label: 'CNP ofertant', placeholder: '1900101400012', type: 'cnp', required: true, widthClass: 'w-40' },
      { key: 'client_address', label: 'Domiciliu ofertant', placeholder: 'Str. Exemplu nr. 10, București', type: 'text', required: true, widthClass: 'w-72' },
      { key: 'client_email', label: 'E-mail ofertant', placeholder: 'client@exemplu.ro', type: 'email', required: true, widthClass: 'w-52' },
      { key: 'client_phone', label: 'Telefon ofertant', placeholder: '07xx xxx xxx', type: 'phone', required: true, widthClass: 'w-36' },
      { key: 'owner_name', label: 'Nume proprietar', placeholder: 'Maria Vasilescu', type: 'text', required: true, widthClass: 'w-52' },
      { key: 'property_address', label: 'Adresa imobilului', placeholder: 'Str. Dorobanți nr. 18, Sector 1', type: 'text', required: true, widthClass: 'w-72' },
      { key: 'offered_price', label: 'Preț oferit (EUR)', placeholder: '178000', type: 'number', required: true, widthClass: 'w-32' },
      { key: 'reservation_amount', label: 'Sumă de rezervare (EUR)', placeholder: '2000', type: 'number', required: true, widthClass: 'w-28' },
      { key: 'valid_until', label: 'Ofertă valabilă până la', placeholder: 'AAAA-LL-ZZ', type: 'date', required: true, widthClass: 'w-36' },
      { key: 'offer_conditions', label: 'Condiții speciale (opțional)', placeholder: 'Achiziție prin credit ipotecar / surse proprii.', type: 'textarea', required: false },
    ],
    preamble: [
      [T('Formulat astăzi, '), F('offer_date'), T(', în localitatea '), F('signing_place'), T(':')],
    ],
    articles: [
      {
        number: 'Art. 1',
        title: 'Identificarea ofertantului și a proprietății',
        paragraphs: [
          [
            T('Subsemnatul(a) '), F('client_name'), T(', CNP '), F('client_cnp'), T(', domiciliat(ă) în '), F('client_address'),
            T(', telefon '), F('client_phone'), T(', e-mail '), F('client_email'),
            T(', formulez prezenta ofertă fermă pentru imobilul situat în '), F('property_address'),
            T(', aparținând proprietarului '), F('owner_name'), T('.'),
          ],
        ],
      },
      {
        number: 'Art. 2',
        title: 'Prețul oferit, rezervarea și valabilitatea',
        paragraphs: [
          [
            T('Prețul oferit este de '), F('offered_price'), T(' EUR, cu o sumă de rezervare propusă de '), F('reservation_amount'),
            T(' EUR. Prezenta ofertă este valabilă până la data de '), F('valid_until'), T('.'),
          ],
          [T('Condiții și mențiuni suplimentare: '), F('offer_conditions')],
        ],
      },
      {
        number: 'Art. 3',
        title: 'Restituire și formalizare notarială',
        paragraphs: [
          [
            T('În cazul neacceptării ofertei de către Proprietar sau al constatării unor vicii juridice ale actelor de proprietate, suma de rezervare se restituie integral Ofertantului. Transferul dreptului de proprietate se realizează exclusiv prin act autentic la notarul public.'),
          ],
        ],
      },
    ],
    closingClause: [
      [T('Semnat electronic (semnătură electronică simplă — eIDAS SES) de către părți.')],
    ],
  },

  rental_contract: {
    kind: 'rental_contract',
    title: 'CONTRACT DE ÎNCHIRIERE A LOCUINȚEI',
    shortTitle: 'Contract de închiriere',
    subtitle: 'Contract de locațiune rezidențială cu clauze privind chiria, garanția și durata',
    category: 'Închiriere',
    estimatedMinutes: 5,
    parties: [
      { role: 'OWNER', label: 'Locator (Proprietar)', description: 'Proprietarul care dă în chirie locuința' },
      { role: 'CLIENT', label: 'Locatar (Chiriaș)', description: 'Persoana care închiriază locuința' },
    ],
    fields: [
      { key: 'contract_date', label: 'Data contractului', placeholder: 'AAAA-LL-ZZ', type: 'date', required: true, widthClass: 'w-36' },
      { key: 'signing_place', label: 'Localitatea', placeholder: 'București', type: 'text', required: true, widthClass: 'w-36', defaultValue: 'București' },
      { key: 'owner_name', label: 'Nume complet locator', placeholder: 'Maria Vasilescu', type: 'text', required: true, widthClass: 'w-52' },
      { key: 'owner_cnp', label: 'CNP locator', placeholder: '2850515400028', type: 'cnp', required: true, widthClass: 'w-40' },
      { key: 'owner_address', label: 'Domiciliu locator', placeholder: 'Str. Primăverii nr. 5, București', type: 'text', required: true, widthClass: 'w-72' },
      { key: 'client_name', label: 'Nume complet locatar', placeholder: 'Ion Popescu', type: 'text', required: true, widthClass: 'w-52' },
      { key: 'client_cnp', label: 'CNP locatar', placeholder: '1900101400012', type: 'cnp', required: true, widthClass: 'w-40' },
      { key: 'client_address', label: 'Domiciliu locatar', placeholder: 'Str. Exemplu nr. 10, București', type: 'text', required: true, widthClass: 'w-72' },
      { key: 'client_phone', label: 'Telefon locatar', placeholder: '07xx xxx xxx', type: 'phone', required: true, widthClass: 'w-36' },
      { key: 'client_email', label: 'E-mail locatar', placeholder: 'chirias@exemplu.ro', type: 'email', required: true, widthClass: 'w-52' },
      { key: 'property_address', label: 'Adresa locuinței închiriate', placeholder: 'Str. Floreasca nr. 40, Ap. 12, Sector 1', type: 'text', required: true, widthClass: 'w-72' },
      { key: 'start_date', label: 'Data de început', placeholder: 'AAAA-LL-ZZ', type: 'date', required: true, widthClass: 'w-36' },
      { key: 'duration_months', label: 'Durata (luni)', placeholder: '12', type: 'number', required: true, widthClass: 'w-20', defaultValue: '12' },
      { key: 'monthly_rent', label: 'Chirie lunară (EUR)', placeholder: '750', type: 'number', required: true, widthClass: 'w-28' },
      { key: 'deposit_amount', label: 'Garanție (EUR)', placeholder: '750', type: 'number', required: true, widthClass: 'w-28' },
      { key: 'due_day', label: 'Zi scadență lună', placeholder: '5', type: 'number', required: true, widthClass: 'w-16', defaultValue: '5' },
    ],
    preamble: [
      [T('Încheiat astăzi, '), F('contract_date'), T(', în localitatea '), F('signing_place'), T(', în temeiul art. 1777–1835 din Codul Civil:')],
    ],
    articles: [
      {
        number: 'Art. 1',
        title: 'Părțile contractante',
        paragraphs: [
          [
            T('1.1. '), F('owner_name'), T(', CNP '), F('owner_cnp'), T(', domiciliat(ă) în '), F('owner_address'), T(', în calitate de '), T('Locator (Proprietar)', true), T('.'),
          ],
          [
            T('1.2. '), F('client_name'), T(', CNP '), F('client_cnp'), T(', domiciliat(ă) în '), F('client_address'),
            T(', telefon '), F('client_phone'), T(', e-mail '), F('client_email'), T(', în calitate de '), T('Locatar (Chiriaș)', true), T('.'),
          ],
        ],
      },
      {
        number: 'Art. 2',
        title: 'Obiectul și durata închirierii',
        paragraphs: [
          [
            T('Locatorul cedează Locatarului dreptul de folosință asupra locuinței situate în '), F('property_address'),
            T(', începând cu data de '), F('start_date'), T(', pe o durată de '), F('duration_months'), T(' luni.'),
          ],
        ],
      },
      {
        number: 'Art. 3',
        title: 'Chiria și garanția',
        paragraphs: [
          [
            T('Chiria lunară este de '), F('monthly_rent'), T(' EUR, plătibilă lunar până cel târziu în ziua de '), F('due_day'),
            T(' a fiecărei luni. Locatarul constituie o garanție de bună execuție în cuantum de '), F('deposit_amount'),
            T(' EUR, restituibilă la încetarea contractului după achitarea integrală a utilităților și predarea locuinței în stare corespunzătoare.'),
          ],
        ],
      },
    ],
    closingClause: [
      [T('Semnat electronic de către Locator și Locatar (semnătură electronică simplă — eIDAS SES).')],
    ],
  },

  handover_protocol: {
    kind: 'handover_protocol',
    title: 'PROCES-VERBAL DE PREDARE-PRIMIRE A IMOBILULUI',
    shortTitle: 'Proces-verbal predare',
    subtitle: 'Consemnarea predării cheilor, indexurilor de utilități și inventarului',
    category: 'Predare',
    estimatedMinutes: 3,
    parties: [
      { role: 'OWNER', label: 'Predător (Proprietar)', description: 'Partea care predă imobilul' },
      { role: 'CLIENT', label: 'Primitor (Client)', description: 'Partea care preia imobilul' },
      { role: 'AGENT', label: 'Agent HQS Imobiliare', description: 'Reprezentant prezent la predare' },
    ],
    fields: [
      { key: 'handover_date', label: 'Data predării', placeholder: 'AAAA-LL-ZZ', type: 'date', required: true, widthClass: 'w-36' },
      { key: 'signing_place', label: 'Localitatea', placeholder: 'București', type: 'text', required: true, widthClass: 'w-36', defaultValue: 'București' },
      { key: 'owner_name', label: 'Nume predător', placeholder: 'Maria Vasilescu', type: 'text', required: true, widthClass: 'w-52' },
      { key: 'client_name', label: 'Nume primitor', placeholder: 'Ion Popescu', type: 'text', required: true, widthClass: 'w-52' },
      { key: 'client_cnp', label: 'CNP primitor', placeholder: '1900101400012', type: 'cnp', required: true, widthClass: 'w-40' },
      { key: 'property_address', label: 'Adresa imobilului', placeholder: 'Str. Floreasca nr. 40, Ap. 12', type: 'text', required: true, widthClass: 'w-72' },
      { key: 'keys_count', label: 'Număr seturi chei predate', placeholder: '2', type: 'number', required: true, widthClass: 'w-20', defaultValue: '2' },
      { key: 'meter_electric', label: 'Index energie electrică', placeholder: '14250 kWh', type: 'text', required: true, widthClass: 'w-36' },
      { key: 'meter_gas', label: 'Index gaz (opțional)', placeholder: '3210 mc', type: 'text', required: false, widthClass: 'w-36' },
      { key: 'meter_water', label: 'Index apă (opțional)', placeholder: '145 mc', type: 'text', required: false, widthClass: 'w-36' },
      { key: 'inventory_notes', label: 'Stare imobil și inventar', placeholder: 'Mobilat și utilat conform fotografiilor de predare.', type: 'textarea', required: false },
    ],
    preamble: [
      [T('Încheiat astăzi, '), F('handover_date'), T(', în localitatea '), F('signing_place'), T(', cu ocazia predării-primirii imobilului:')],
    ],
    articles: [
      {
        number: 'Art. 1',
        title: 'Părțile și identificarea imobilului',
        paragraphs: [
          [
            T('Subsemnatul(a) '), F('owner_name'), T(' (Predător) predă, iar subsemnatul(a) '), F('client_name'),
            T(', CNP '), F('client_cnp'), T(' (Primitor), preia folosința imobilului situat în '), F('property_address'), T('.'),
          ],
        ],
      },
      {
        number: 'Art. 2',
        title: 'Chei și indexuri contoare la data predării',
        paragraphs: [
          [
            T('La data predării s-au înmânat '), F('keys_count'), T(' seturi de chei/cartele de acces. Indexurile înregistrate sunt: energie electrică '),
            F('meter_electric'), T(', gaz '), F('meter_gas'), T(', apă '), F('meter_water'), T('.'),
          ],
          [T('Starea imobilului și inventarul constatat: '), F('inventory_notes')],
        ],
      },
    ],
    closingClause: [
      [T('Părțile confirmă exactitatea datelor de mai sus prin semnătură electronică simplă (eIDAS SES).')],
    ],
  },
}

export const INTERACTIVE_DOCUMENT_LIST: InteractiveDocumentTemplate[] = Object.values(INTERACTIVE_DOCUMENT_TEMPLATES)

export function getInteractiveTemplate(kind: string): InteractiveDocumentTemplate | null {
  return (INTERACTIVE_DOCUMENT_TEMPLATES as Record<string, InteractiveDocumentTemplate>)[kind] ?? null
}

function renderSegmentsToPlainText(
  template: InteractiveDocumentTemplate,
  segments: ParagraphSegment[],
  values: Record<string, string>,
): string {
  const fields = segments.filter((seg): seg is Extract<ParagraphSegment, { type: 'field' }> => seg.type === 'field')
  // Omit standalone optional clauses (such as "Observații: ...") when left empty.
  if (
    fields.length === 1 &&
    segments[segments.length - 1]?.type === 'field' &&
    !(values[fields[0].key] ?? '').trim() &&
    template.fields.some((f) => f.key === fields[0].key && !f.required)
  ) {
    return ''
  }
  return segments
    .map((seg) => {
      if (seg.type === 'text') return seg.text
      const val = (values[seg.key] ?? '').trim()
      if (val) return val
      return template.fields.some((f) => f.key === seg.key && !f.required) ? '—' : '[____________]'
    })
    .join('')
}

/** Renders the complete Romanian legal document into canonical plain text for SHA-256 hashing & PDF generation. */
export function renderCanonicalDocumentText(
  template: InteractiveDocumentTemplate,
  documentNumber: string,
  values: Record<string, string>,
): string {
  const lines: string[] = [
    HQS_LETTERHEAD_DEFAULTS.companyName,
    `CUI: ${HQS_LETTERHEAD_DEFAULTS.cui} | Reg. Com.: ${HQS_LETTERHEAD_DEFAULTS.tradeRegistry}`,
    `Sediu: ${HQS_LETTERHEAD_DEFAULTS.registeredOffice}`,
    `Nr. document: ${documentNumber}`,
    '',
    template.title,
    '',
  ]

  for (const para of template.preamble) {
    lines.push(...[renderSegmentsToPlainText(template, para, values)].filter(Boolean))
  }
  lines.push('')

  for (const article of template.articles) {
    lines.push(`${article.number}. ${article.title}`)
    for (const para of article.paragraphs) {
      lines.push(...[renderSegmentsToPlainText(template, para, values)].filter(Boolean))
    }
    lines.push('')
  }

  for (const para of template.closingClause) {
    lines.push(...[renderSegmentsToPlainText(template, para, values)].filter(Boolean))
  }

  return lines.join('\n').trim()
}

export function buildPrefilledDocumentValues(
  template: InteractiveDocumentTemplate,
  context: {
    userName?: string
    userEmail?: string
    userPhone?: string
    userRole?: string
    propertyAddress?: string
    propertyTitle?: string
    propertyPrice?: number | string
    agentName?: string
    viewingDate?: string
    viewingTime?: string
  },
): Record<string, string> {
  const today = new Date().toISOString().slice(0, 10)
  const out: Record<string, string> = {}
  for (const f of template.fields) {
    if (f.defaultValue) out[f.key] = f.defaultValue
    if (f.type === 'date' && !out[f.key]) {
      out[f.key] = context.viewingDate || today
    }
  }

  const isOwner = context.userRole === 'OWNER'
  const isAgent = context.userRole === 'AGENT' || context.userRole === 'ADMIN'

  if (!isOwner && !isAgent) {
    if (context.userName) out.client_name = context.userName
    if (context.userEmail) out.client_email = context.userEmail
    if (context.userPhone) out.client_phone = context.userPhone
  } else if (isOwner) {
    if (context.userName) out.owner_name = context.userName
    if (context.userEmail) out.owner_email = context.userEmail
    if (context.userPhone) out.owner_phone = context.userPhone
  } else if (isAgent) {
    if (context.userName) out.agent_name = context.userName
  }

  if (context.agentName && !out.agent_name) out.agent_name = context.agentName
  if (context.propertyAddress) out.property_address = context.propertyAddress
  if (context.propertyTitle) out.property_description = context.propertyTitle
  if (context.viewingTime) out.viewing_time = context.viewingTime
  if (context.propertyPrice !== undefined && context.propertyPrice !== '') {
    const p = String(context.propertyPrice)
    if (template.fields.some((f) => f.key === 'asking_price')) out.asking_price = p
    if (template.fields.some((f) => f.key === 'offered_price')) out.offered_price = p
  }

  return out
}
