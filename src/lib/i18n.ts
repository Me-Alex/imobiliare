/**
 * English i18n foundation (Phase 9 slice 2) — deliberately minimal.
 *
 * Scope: public chrome (nav, home, catalog, listing-detail labels)
 * for the read-only English routes under /en, plus (Phase 38) the
 * search-alert / digest surfaces: price-alerts and saved-searches
 * panel chrome, notifications header/categories, the digest section,
 * the profile notification matrix, and the alert/saved-search/digest
 * notification + email copy produced by the verified senders.
 * Romanian remains the default and its routes are unchanged.
 *
 * Locale preference (Phase 38): account-stored, not browser-stored —
 * `profiles.display_preferences.locale` ('ro' | 'en', default 'ro'),
 * because server senders cannot read browser storage. Signed-out
 * surfaces therefore stay Romanian; the profile UI states this.
 *
 * NOT translated (by design):
 * - Listing content (titles, descriptions, zone names) — stays Romanian
 *   and is labelled as such on English pages and in English alert /
 *   digest copy. No machine-translation claims are made anywhere.
 *   Previously recorded notifications keep their creation language.
 * - The rest of the interactive app (search, account beyond the
 *   preference matrix, deal room, documents, admin), legal pages,
 *   other senders' copy (viewing/deal fan-out), saved-search criteria
 *   descriptions and actions, and SEO copy beyond /en metadata.
 * Editorial guides under /ghiduri and /en/guides ARE translated
 * (Phase 27, src/lib/guides.ts) with the same structure both locales.
 * - The root <html lang="ro">: per-route lang needs a route-group root
 *   layout refactor; English pages wrap content in lang="en" instead.
 */

import { GUIDE_ROUTE_PAIRS } from './guides'

export const LOCALES = ['ro', 'en'] as const
export type Locale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'ro'

/**
 * Chrome dictionary. Romanian is the source of truth; the parity test
 * asserts the English dictionary has exactly the same keys, so a new
 * chrome string cannot ship untranslated.
 */
export const ro = {
  'nav.home': 'Acasă',
  'nav.properties': 'Proprietăți',
  'nav.zones': 'Zone',
  'nav.calculator': 'Calculator',
  'nav.guides': 'Ghiduri',
  'nav.romanianSite': 'Site-ul în română',
  'nav.englishSite': 'English version',
  'nav.mainLabel': 'Navigare principală',
  'switcher.label': 'Limba / Language',
  'home.eyebrow': 'București',
  'home.title': 'Proprietăți în București, cu datele la vedere',
  'home.lead':
    'Anunțuri de vânzare și închiriere cu verificări de transparență, context de preț pe zone și costuri necunoscute marcate explicit.',
  'home.browseCatalog': 'Vezi proprietățile',
  'home.recentListings': 'Proprietăți recente',
  'home.howItWorks': 'Cum funcționează',
  'home.howTrustTitle': 'Transparență declarată',
  'home.howTrustText':
    'Fiecare anunț arată ce este declarat, ce este verificat și ce lipsește — comision, costuri lunare, certificat energetic, cadastru.',
  'home.howPriceTitle': 'Context de preț pe zonă',
  'home.howPriceText':
    'Prețul pe metru pătrat este comparat cu mediana zonei doar când există suficiente anunțuri reale; altfel spunem că datele sunt insuficiente.',
  'home.howCostsTitle': 'Costuri fără presupuneri',
  'home.howCostsText':
    'Calculatorul de ofertă nu inventează taxe: ce nu știi rămâne „necunoscut”, iar totalul este etichetat parțial.',
  'catalog.title': 'Proprietăți în București',
  'catalog.lead': 'Catalog public, doar pentru citire, în engleză. Pentru căutare, filtre și programări folosește site-ul în română.',
  'catalog.empty': 'Nu există încă anunțuri publicate.',
  'catalog.demoNote': 'Anunțuri demonstrative (Demo) — catalogul real nu este încă publicat.',
  'catalog.rooms': 'camere',
  'catalog.viewDetails': 'Vezi detaliile',
  'detail.price': 'Preț',
  'detail.area': 'Suprafață utilă',
  'detail.rooms': 'Camere',
  'detail.bathrooms': 'Băi',
  'detail.zone': 'Zonă',
  'detail.floor': 'Etaj',
  'detail.yearBuilt': 'An construcție',
  'detail.notSpecified': 'Nespecificat',
  'detail.description': 'Descriere',
  'detail.openRomanian': 'Deschide anunțul complet în română',
  'detail.backToCatalog': 'Înapoi la catalog',
  'detail.demo': 'Demo — anunț demonstrativ, nu o proprietate reală.',
  'content.listingLanguageNote':
    'Titlul și descrierea anunțului sunt în română, așa cum au fost publicate; nu sunt traduse automat.',
  'zones.title': 'Zone și cartiere din București',
  'zones.lead':
    'Mediane calculate din anunțurile reale publicate, cu mărimea eșantionului afișată. Sub pragul minim spunem că datele sunt insuficiente, nu estimăm.',
  'zones.medianPerSqm': 'Mediană vânzare',
  'zones.insufficient': 'Date insuficiente pentru o mediană',
  'zones.listings': 'anunțuri reale',
  'zones.demoNote': 'Zone demonstrative (Demo) — catalogul real nu este încă publicat.',
  'zones.backToZones': 'Înapoi la zone',
  'zones.surroundings': 'Împrejurimi (OpenStreetMap)',
  'zones.openRomanian': 'Deschide zona completă în română',
  'zones.inZone': 'Anunțuri în zonă',
  'calculator.title': 'Calculator ipotecar și cost total de achiziție',
  'calculator.lead':
    'Completezi cifrele din oferta băncii și din cotațiile tale. Ce lași gol rămâne necunoscut, iar totalul este etichetat parțial — nu inventăm taxe.',
  'calculator.price': 'Preț (EUR)',
  'calculator.downPaymentPercent': 'Avans (%)',
  'calculator.years': 'Perioadă (ani)',
  'calculator.rate': 'Dobândă anuală (%)',
  'calculator.commissionPercent': 'Comision cumpărător (%)',
  'calculator.notary': 'Taxe notariale (EUR)',
  'calculator.landBook': 'Intabulare / carte funciară (EUR)',
  'calculator.evaluation': 'Evaluare ANEVAR (EUR)',
  'calculator.bankFees': 'Comisioane bancare (EUR)',
  'calculator.monthlyCosts': 'Întreținere + utilități lunar (EUR)',
  'calculator.monthlyPayment': 'Rată lunară estimată',
  'calculator.loanAmount': 'Credit',
  'calculator.downPayment': 'Avans',
  'calculator.totalInterest': 'Dobândă totală pe perioadă',
  'calculator.knownTotal': 'Total cunoscut de achiziție',
  'calculator.cashToClose': 'Numerar cunoscut la semnare',
  'calculator.monthlyTotal': 'Cost lunar cunoscut',
  'calculator.partial': 'parțial — costuri necunoscute excluse',
  'calculator.unknown': 'necunoscut',
  'calculator.enterPrice': 'Introdu un preț pentru a vedea calculele.',
  'calculator.mortgageNeedsInputs':
    'Rata lunară apare după ce completezi avansul, perioada și dobânda din oferta băncii.',
  'guides.eyebrow': 'Ghiduri editoriale',
  'guides.title': 'Ghiduri imobiliare pentru București',
  'guides.lead':
    'Pașii generali ai cumpărării, închirierii și vânzării, categoriile de cost de bugetat și metoda de comparare a zonelor — informații generale, fără statistici, taxe sau termene inventate.',
  'guides.readGuide': 'Citește ghidul',
  'guides.backToGuides': 'Înapoi la ghiduri',
  'guides.toolsTitle': 'Instrumente și pagini utile',
  'guides.otherGuides': 'Alte ghiduri',
  'guides.published': 'Publicat',
  'guides.disclaimer':
    'Acest ghid are caracter de informare generală și nu este consultanță juridică, fiscală sau financiară. Pașii, documentele și costurile exacte depind de cazul tău concret; verifică-le cu notarul, banca, avocatul sau contabilul, după caz, înainte să iei o decizie.',
  'guides.faqNote': 'Ai o întrebare punctuală? Vezi și întrebările frecvente.',
  'guides.faqLink': 'Întrebări frecvente',
  'footer.note':
    'Versiune în engleză, doar pentru citire: pagina principală, catalogul, zonele, calculatorul și detaliile de bază ale anunțurilor. Restul platformei este în română.',
  'footer.rights': 'HQS Imobiliare — București',
  // Phase 38: search alerts + digest (UI + sender copy).
  'alerts.localeLabel': 'Limba alertelor și a rezumatului',
  'alerts.localeHelp': 'Preferința se salvează în contul tău (nu doar în acest browser) și se aplică panourilor de alerte, notificărilor noi și emailurilor de alertă/rezumat. Restul platformei rămâne în română, cu excepția paginilor publice /en. Titlurile anunțurilor rămân în română, așa cum au fost publicate; nu sunt traduse automat.',
  'alerts.localeRomanian': 'Română',
  'alerts.localeEnglish': 'English (engleză)',
  'alerts.localeSaveError': 'Limba nu a putut fi salvată în cont. Încearcă din nou.',
  'alerts.localePendingNote': 'Emailurile pentru căutări salvate și rezumat folosesc imediat limba aleasă. Emailurile alertelor de preț o folosesc după activarea în baza de date; până atunci rămân în română.',
  'alerts.newListingTitle': 'Proprietate nouă potrivită alertei tale',
  'alerts.newListingMessage': '{title}{zone} a fost publicată la {price}.',
  'alerts.priceDropTitle': 'Preț redus la o proprietate potrivită alertei tale',
  'alerts.priceDropMessage': '{title}{zone}: {oldPrice} → {newPrice}{percent}.',
  'alerts.newMatchTitle': 'O proprietate a intrat în criteriile alertei tale',
  'alerts.newMatchMessage': '{title}{zone} este acum {price}, în intervalul urmărit de tine.',
  'alerts.savedNewTitle': 'Potrivire nouă pentru „{name}”',
  'alerts.savedNewMessage': '{title}{zone} — {price} — se potrivește căutării tale salvate „{name}”.',
  'alerts.savedDropTitle': 'Preț scăzut pentru „{name}”',
  'alerts.savedDropMessageFrom': '{title}{zone} a scăzut de la {from} la {price} și se potrivește căutării tale salvate „{name}”.',
  'alerts.savedDropMessage': '{title}{zone} a scăzut la {price} și se potrivește căutării tale salvate „{name}”.',
  'alerts.listingTitleNote': 'Titlul anunțului este în română, așa cum a fost publicat; nu este tradus automat.',
  'alerts.emailViewListing': 'Vezi proprietatea: {url}',
  'alerts.emailWhyPriceAlert': 'Primești acest email pentru că ai o alertă de preț activă în contul tău HQS Imobiliare.',
  'alerts.emailDisablePriceAlert': 'O poți dezactiva oricând din cont, la Alerte de preț (autentificare necesară).',
  'alerts.emailWhySavedSearch': 'Primești acest email pentru că ai o căutare salvată în contul tău HQS Imobiliare.',
  'alerts.emailDeleteSavedSearch': 'O poți șterge oricând din cont, la Căutări salvate (autentificare necesară).',
  'digest.categoryPriceAlerts': 'Alerte de preț (din istoricul de preț înregistrat)',
  'digest.categorySavedSearches': 'Căutări salvate',
  'digest.categoryAccount': 'Cont (mesaje și vizionări)',
  'digest.categoryOther': 'Alte notificări',
  'digest.summaryEmpty': 'Nicio notificare înregistrată în ultimele {days} zile.',
  'digest.summary': '{total} notificări în ultimele {days} zile ({parts}), dintre care {unread} necitite.',
  'digest.emailSubject': 'Rezumatul ultimelor {days} zile — HQS Imobiliare',
  'digest.emailIntro': 'Rezumatul tău HQS Imobiliare pentru {from} – {to} (ultimele {days} zile).',
  'digest.emailMore': '…și încă {count} notificări în contul tău.',
  'digest.emailHonesty': 'Acest rezumat a fost generat la cererea ta, din notificările înregistrate în cont (alerte de preț și căutări salvate verificate din istoricul de preț înregistrat). Nu există încă o trimitere automată săptămânală programată.',
  'digest.emailOptOut': 'Poți opri rezumatul din cont, la Profil → Notificări (autentificare necesară).',
  'digest.emailContentNote': 'Titlurile anunțurilor din notificări sunt în română, așa cum au fost publicate; notificările înregistrate anterior păstrează limba din momentul creării. Nimic nu este tradus automat.',
  'digest.title': 'Rezumatul ultimelor 7 zile',
  'digest.loadError': 'Rezumatul nu a putut fi generat acum.',
  'digest.generating': 'Generăm rezumatul…',
  'digest.emptyBasis': 'Nicio notificare înregistrată în ultimele 7 zile. Rezumatul se bazează pe alertele de preț și căutările salvate deja verificate; dacă verificarea nu a rulat, nu apar schimbări noi aici.',
  'digest.basis': 'Bază: n={rows} notificări înregistrate',
  'digest.basisTruncated': ' (cele mai recente {bound})',
  'digest.basisActiveAlerts': ' · {count} alerte de preț active',
  'digest.basisSavedSearches': ' · {count} căutări salvate în cont',
  'digest.basisSavedPending': ' · căutările salvate în cont așteaptă activarea în baza de date',
  'digest.basisGenerated': '. Generat la vizită; trimiterea automată săptămânală nu este încă programată.',
  'digest.preferenceOff': 'Rezumatul pe email este oprit din Profil → Notificări.',
  'digest.recorded': 'Rezumatul acestei săptămâni a fost deja înregistrat',
  'digest.recordedSent': ' și trimis pe email',
  'digest.recordedNotConfigured': '; emailul nu era configurat, deci nu a fost trimis',
  'digest.recordedFailed': '; trimiterea a eșuat',
  'digest.sendButton': 'Trimite-mi rezumatul pe email',
  'digest.sending': 'Trimitem…',
  'digest.emailNotConfiguredNote': 'Emailul nu este configurat pe server; cererea va fi înregistrată ca netrimisă.',
  'digest.statusSent': 'Rezumatul a fost trimis pe email.',
  'digest.statusSkippedNotConfigured': 'Emailul nu este configurat pe server, deci rezumatul nu a fost trimis; încercarea a fost înregistrată.',
  'digest.statusFailed': 'Trimiterea a eșuat și a fost înregistrată ca atare; nu retrimitem automat în aceeași săptămână.',
  'digest.statusEmpty': 'Nu ai notificări înregistrate în ultimele 7 zile, deci nu am trimis nimic.',
  'digest.statusOptedOut': 'Rezumatul este oprit din Profil → Notificări.',
  'digest.statusAlreadyRecorded': 'Rezumatul acestei săptămâni a fost deja înregistrat; nu îl trimitem de două ori.',
  'digest.statusRecorded': 'Cererea a fost înregistrată.',
  'digest.sendError': 'Nu am putut trimite rezumatul. Încearcă din nou.',
  'notifications.title': 'Notificări',
  'notifications.unreadInAccount': '{count} necitite în cont',
  'notifications.markAllRead': 'Marchează toate ca citite',
  'notifications.markCategoryRead': 'Marchează „{category}” ca citite',
  'notifications.filterLabel': 'Filtru categorie',
  'notifications.all': 'Toate',
  'notifications.categoryAlerts': 'Alerte de preț',
  'notifications.categorySavedSearch': 'Căutări salvate',
  'notifications.categoryViewing': 'Vizionări',
  'notifications.categoryDealMessage': 'Mesaje în dosare',
  'notifications.categoryOffer': 'Oferte',
  'notifications.categoryDigest': 'Rezumat',
  'notifications.categoryOther': 'Altele',
  'alerts.panelTitle': 'Alerte de preț',
  'alerts.noneActive': 'Nu ai nicio alertă activă.',
  'alerts.activeOne': '{count} alertă activă',
  'alerts.activeMany': '{count} alerte active',
  'alerts.howItWorks': 'Când o proprietate publicată intră în criteriile tale sau prețul ei înregistrat scade, primești o notificare în cont (clopoțelul din antet).',
  'alerts.howEmailConfigured': ' Primești și un email pentru fiecare notificare.',
  'alerts.howEmailNotConfigured': ' Emailul nu este încă configurat pe platformă, deci notificările apar doar în cont.',
  'alerts.howSavedSearchesPrefix': 'Căutările salvate se gestionează separat, la ',
  'alerts.savedSearchesLink': 'căutările salvate',
  'alerts.createTitle': 'Creează o alertă nouă',
  'alerts.checkingAccount': 'Verificăm contul…',
  'alerts.associatedAccount': 'Alerta va fi asociată contului {email}.',
  'alerts.signInToManage': 'Autentifică-te pentru a crea și administra alertele tale.',
  'alerts.zoneOptional': 'Zonă (opțional)',
  'alerts.allZones': 'Toate zonele',
  'alerts.typeOptional': 'Tip proprietate (opțional)',
  'alerts.anyType': 'Orice tip',
  'alerts.priceOptional': 'Preț (EUR, opțional)',
  'alerts.roomsOptional': 'Număr camere minim (opțional)',
  'alerts.anyRooms': 'Orice',
  'alerts.roomsPlus': '{count}+ camere',
  'alerts.createButton': 'Creează alerta',
  'alerts.creating': 'Se creează…',
  'alerts.existingTitle': 'Alerte existente',
  'alerts.emptyList': 'Nu ai nicio alertă activă. Creează una mai sus pentru a fi notificat.',
  'alerts.accountAlert': 'Alerta contului tău',
  'alerts.active': 'Activ',
  'alerts.deactivate': 'Dezactivează',
  'alerts.typeApartment': 'Apartament',
  'alerts.typeHouse': 'Casă',
  'alerts.typeVilla': 'Vilă',
  'alerts.typeLand': 'Teren',
  'alerts.typeCommercial': 'Comercial',
  'alerts.fromPrice': 'de la {price}',
  'alerts.upToPrice': 'până la {price}',
  'alerts.allProperties': 'Toate proprietățile',
  'alerts.toastSignIn': 'Autentifică-te pentru a administra alertele de preț.',
  'alerts.toastPriceRange': 'Prețul maxim trebuie să fie mai mare decât prețul minim.',
  'alerts.toastCreateError': 'Eroare la crearea alertei.',
  'alerts.toastCreated': 'Alerta a fost creată. Te notificăm în cont când apare o potrivire.',
  'alerts.toastGenericError': 'A apărut o eroare. Te rugăm încearcă din nou.',
  'alerts.toastDeactivated': 'Alerta a fost dezactivată.',
  'alerts.toastDeactivateError': 'Eroare la dezactivarea alertei.',
  'saved.title': 'Căutări salvate',
  'saved.syncedNote': 'Sincronizate în contul tău când sincronizarea e activă; altfel rămân în acest browser.',
  'saved.browserOnlyNote': 'Doar în acest browser, pe acest dispozitiv. Autentifică-te pentru sincronizare în cont.',
  'saved.closeLabel': 'Închide căutările salvate',
  'saved.listLabel': 'Lista căutărilor salvate',
  'saved.readError': 'Căutările salvate nu pot fi citite. Verifică setările de stocare ale browserului. Datele existente nu au fost modificate.',
  'saved.deleteError': 'Ștergerea nu a reușit. Căutările au fost păstrate. Verifică stocarea browserului și încearcă din nou.',
  'saved.undoError': 'Căutările nu au putut fi recuperate. Verifică stocarea browserului și apasă din nou „Anulează ștergerea”.',
  'saved.unavailable': 'Căutări indisponibile',
  'saved.noneSaved': 'Nicio căutare salvată',
  'saved.emptyHelp': 'Alege filtrele din lista de proprietăți, apoi apasă „Salvează căutarea”.',
  'saved.browseProperties': 'Caută proprietăți',
  'saved.searchesLabel': 'Căutări',
  'saved.oneDeleted': 'O căutare ștearsă.',
  'saved.manyDeleted': '{count} căutări șterse.',
  'saved.undoDelete': 'Anulează ștergerea',
  'saved.openMatchesPage': 'Deschide pagina cu potriviri și noutăți',
  'saved.deleteAll': 'Șterge toate căutările ({count})',
  'saved.dateUnavailable': 'Dată indisponibilă',
  'saved.deleteSearchLabel': 'Șterge căutarea „{name}”',
  'saved.criteriaLabel': 'Criterii pentru {name}',
  'saved.viewPropertiesLabel': 'Vezi proprietățile: {name}',
  'saved.viewProperties': 'Vezi proprietățile',
  'saved.filtersApplied': 'Filtrele „{name}” au fost aplicate.',
  'prefs.category': 'Categorie',
  'prefs.notifications': 'Notificări',
  'prefs.email': 'Email',
  'prefs.help': 'Fiecare rând corespunde unui expeditor real. Primul comutator oprește categoria complet (în aplicație și pe email); al doilea oprește doar emailul, notificarea din aplicație rămâne. Email fără notificare în aplicație nu oferim: înregistrarea din aplicație este cea care împiedică retrimiterile. Alertele individuale se gestionează separat, la Alerte de preț și Căutări salvate.',
  'prefs.migrationNote': ' Se aplică după activarea în baza de date; până atunci notificările continuă ca înainte.',
  'prefs.noEmailColumnTitle': 'Rezumatul este el însuși emailul; înregistrarea din aplicație este chitanța trimiterii.',
  'notifications.today': 'Azi',
  'notifications.yesterday': 'Ieri',
  'notifications.undated': 'Fără dată',
  'notifications.empty': 'Nicio notificare',
  'notifications.localUnsynced': 'local, nesincronizat',
  'notifications.unreadCount': '{count} necitite',
  'notifications.searchPlaceholder': 'Caută în notificări…',
  'notifications.searchLabel': 'Caută în notificări',
  'notifications.unreadOnly': 'Doar necitite',
  'notifications.groupLabel': 'Grupare',
  'notifications.groupDay': 'Zi',
  'notifications.groupCategory': 'Tip',
  'notifications.showing': 'Afișăm {loaded} din {total} notificări din cont',
  'notifications.showingPlusLocal': ', plus {count} locale',
  'notifications.countsLoadedNote': '. Numărătoarele pe categorii sunt pentru cele încărcate.',
  'notifications.loading': 'Încărcăm notificările…',
  'notifications.loadError': 'Notificările din cont nu au putut fi încărcate. Încearcă din nou mai târziu.',
  'notifications.noneForFilter': 'Nicio notificare pentru filtrul ales.',
  'notifications.loadingMore': 'Încărcăm…',
  'notifications.showMore': 'Arată mai multe din cont',
  'notifications.clearLocal': 'Șterge doar cele locale',
  'notifications.loadMoreError': 'Nu am putut încărca mai multe notificări.',
  'notifications.markAllError': 'Marcarea ca citite nu a fost salvată pe server. Am revenit la starea anterioară.',
  'notifications.markOneError': 'Marcarea ca citită nu a fost salvată pe server.',
} as const

export type ChromeKey = keyof typeof ro

export const en: Record<ChromeKey, string> = {
  'nav.home': 'Home',
  'nav.properties': 'Properties',
  'nav.zones': 'Zones',
  'nav.calculator': 'Calculator',
  'nav.guides': 'Guides',
  'nav.romanianSite': 'Romanian site',
  'nav.englishSite': 'English version',
  'nav.mainLabel': 'Main navigation',
  'switcher.label': 'Language / Limba',
  'home.eyebrow': 'Bucharest',
  'home.title': 'Property in Bucharest, with the data in plain sight',
  'home.lead':
    'Homes for sale and rent with transparency checks, zone price context, and unknown costs marked explicitly instead of guessed.',
  'home.browseCatalog': 'Browse properties',
  'home.recentListings': 'Recent listings',
  'home.howItWorks': 'How it works',
  'home.howTrustTitle': 'Declared transparency',
  'home.howTrustText':
    'Every listing shows what is declared, what is verified, and what is missing — commission, monthly costs, energy certificate, cadastre.',
  'home.howPriceTitle': 'Zone price context',
  'home.howPriceText':
    'Price per square metre is compared with the zone median only when there are enough real listings; otherwise we say the data is insufficient.',
  'home.howCostsTitle': 'Costs without assumptions',
  'home.howCostsText':
    'The offer calculator invents no fees: what you do not know stays “unknown”, and the total is labelled partial.',
  'catalog.title': 'Properties in Bucharest',
  'catalog.lead': 'Read-only public catalog in English. For search, filters, and viewings, use the Romanian site.',
  'catalog.empty': 'No listings have been published yet.',
  'catalog.demoNote': 'Demonstration listings (Demo) — the real catalog is not published yet.',
  'catalog.rooms': 'rooms',
  'catalog.viewDetails': 'View details',
  'detail.price': 'Price',
  'detail.area': 'Usable area',
  'detail.rooms': 'Rooms',
  'detail.bathrooms': 'Bathrooms',
  'detail.zone': 'Zone',
  'detail.floor': 'Floor',
  'detail.yearBuilt': 'Year built',
  'detail.notSpecified': 'Not specified',
  'detail.description': 'Description',
  'detail.openRomanian': 'Open the full listing in Romanian',
  'detail.backToCatalog': 'Back to the catalog',
  'detail.demo': 'Demo — a demonstration listing, not a real property.',
  'content.listingLanguageNote':
    'The listing title and description are in Romanian, as published; they are not machine-translated.',
  'zones.title': 'Bucharest zones and neighbourhoods',
  'zones.lead':
    'Medians computed from real published listings, with the sample size shown. Below the minimum threshold we say the data is insufficient instead of estimating.',
  'zones.medianPerSqm': 'Sale median',
  'zones.insufficient': 'Insufficient data for a median',
  'zones.listings': 'real listings',
  'zones.demoNote': 'Demonstration zones (Demo) — the real catalog is not published yet.',
  'zones.backToZones': 'Back to zones',
  'zones.surroundings': 'Surroundings (OpenStreetMap)',
  'zones.openRomanian': 'Open the full zone page in Romanian',
  'zones.inZone': 'Listings in this zone',
  'calculator.title': 'Mortgage and total acquisition cost calculator',
  'calculator.lead':
    'Enter the figures from your bank offer and your own quotes. Anything left blank stays unknown and the total is labelled partial — we invent no fees.',
  'calculator.price': 'Price (EUR)',
  'calculator.downPaymentPercent': 'Down payment (%)',
  'calculator.years': 'Term (years)',
  'calculator.rate': 'Annual interest rate (%)',
  'calculator.commissionPercent': 'Buyer commission (%)',
  'calculator.notary': 'Notary fees (EUR)',
  'calculator.landBook': 'Land-book registration (EUR)',
  'calculator.evaluation': 'ANEVAR valuation (EUR)',
  'calculator.bankFees': 'Bank fees (EUR)',
  'calculator.monthlyCosts': 'Maintenance + utilities monthly (EUR)',
  'calculator.monthlyPayment': 'Estimated monthly payment',
  'calculator.loanAmount': 'Loan amount',
  'calculator.downPayment': 'Down payment',
  'calculator.totalInterest': 'Total interest over the term',
  'calculator.knownTotal': 'Known acquisition total',
  'calculator.cashToClose': 'Known cash needed at signing',
  'calculator.monthlyTotal': 'Known monthly cost',
  'calculator.partial': 'partial — unknown costs excluded',
  'calculator.unknown': 'unknown',
  'calculator.enterPrice': 'Enter a price to see the calculations.',
  'calculator.mortgageNeedsInputs':
    'The monthly payment appears once you enter the down payment, term, and rate from your bank offer.',
  'guides.eyebrow': 'Editorial guides',
  'guides.title': 'Property guides for Bucharest',
  'guides.lead':
    'The general steps of buying, renting and selling, the cost categories to budget for, and how to compare zones — general information, with no invented statistics, fees or timelines.',
  'guides.readGuide': 'Read the guide',
  'guides.backToGuides': 'Back to the guides',
  'guides.toolsTitle': 'Useful tools and pages',
  'guides.otherGuides': 'Other guides',
  'guides.published': 'Published',
  'guides.disclaimer':
    'This guide is general information only and is not legal, tax or financial advice. The exact steps, documents and costs depend on your specific case; verify them with the notary, bank, lawyer or accountant, as applicable, before making a decision.',
  'guides.faqNote': 'Have a specific question? See also the frequently asked questions (Romanian).',
  'guides.faqLink': 'Frequently asked questions',
  'footer.note':
    'Read-only English version: home, catalog, zones, calculator, guides, and basic listing details. The rest of the platform is in Romanian.',
  'footer.rights': 'HQS Imobiliare — Bucharest',
  // Phase 38: search alerts + digest (UI + sender copy).
  'alerts.localeLabel': 'Language for alerts and the digest',
  'alerts.localeHelp': 'This preference is saved in your account (not only in this browser) and applies to the alert panels, new notifications, and alert/digest emails. The rest of the platform stays in Romanian, apart from the public /en pages. Listing titles stay in Romanian, as published; they are not machine-translated.',
  'alerts.localeRomanian': 'Romanian',
  'alerts.localeEnglish': 'English',
  'alerts.localeSaveError': 'The language could not be saved to your account. Try again.',
  'alerts.localePendingNote': 'Saved-search and digest emails use the chosen language immediately. Price-alert emails use it after database activation; until then they stay in Romanian.',
  'alerts.newListingTitle': 'New property matching your alert',
  'alerts.newListingMessage': '{title}{zone} was published at {price}.',
  'alerts.priceDropTitle': 'Price reduced on a property matching your alert',
  'alerts.priceDropMessage': '{title}{zone}: {oldPrice} → {newPrice}{percent}.',
  'alerts.newMatchTitle': 'A property now matches your alert criteria',
  'alerts.newMatchMessage': '{title}{zone} is now {price}, within the range you are tracking.',
  'alerts.savedNewTitle': 'New match for “{name}”',
  'alerts.savedNewMessage': '{title}{zone} — {price} — matches your saved search “{name}”.',
  'alerts.savedDropTitle': 'Price dropped for “{name}”',
  'alerts.savedDropMessageFrom': '{title}{zone} dropped from {from} to {price} and matches your saved search “{name}”.',
  'alerts.savedDropMessage': '{title}{zone} dropped to {price} and matches your saved search “{name}”.',
  'alerts.listingTitleNote': 'The listing title is in Romanian, as published; it is not machine-translated.',
  'alerts.emailViewListing': 'View the property: {url}',
  'alerts.emailWhyPriceAlert': 'You are receiving this email because you have an active price alert in your HQS Imobiliare account.',
  'alerts.emailDisablePriceAlert': 'You can turn it off at any time in your account, under Price alerts (sign-in required).',
  'alerts.emailWhySavedSearch': 'You are receiving this email because you have a saved search in your HQS Imobiliare account.',
  'alerts.emailDeleteSavedSearch': 'You can delete it at any time in your account, under Saved searches (sign-in required).',
  'digest.categoryPriceAlerts': 'Price alerts (from the recorded price history)',
  'digest.categorySavedSearches': 'Saved searches',
  'digest.categoryAccount': 'Account (messages and viewings)',
  'digest.categoryOther': 'Other notifications',
  'digest.summaryEmpty': 'No notifications recorded in the last {days} days.',
  'digest.summary': '{total} notifications in the last {days} days ({parts}), of which {unread} unread.',
  'digest.emailSubject': 'Your last {days} days — HQS Imobiliare',
  'digest.emailIntro': 'Your HQS Imobiliare digest for {from} – {to} (the last {days} days).',
  'digest.emailMore': '…and {count} more notifications in your account.',
  'digest.emailHonesty': 'This digest was generated at your request, from the notifications recorded in your account (price alerts and saved searches checked against the recorded price history). There is no automatic weekly send scheduled yet.',
  'digest.emailOptOut': 'You can turn the digest off in your account, under Profile → Notifications (sign-in required).',
  'digest.emailContentNote': 'Listing titles in the notifications are in Romanian, as published; previously recorded notifications keep the language from when they were created. Nothing is machine-translated.',
  'digest.title': 'Your last 7 days',
  'digest.loadError': 'The digest could not be generated right now.',
  'digest.generating': 'Generating your digest…',
  'digest.emptyBasis': 'No notifications recorded in the last 7 days. The digest is based on price alerts and saved searches already checked; if the check has not run, no new changes appear here.',
  'digest.basis': 'Basis: n={rows} recorded notifications',
  'digest.basisTruncated': ' (the most recent {bound})',
  'digest.basisActiveAlerts': ' · {count} active price alerts',
  'digest.basisSavedSearches': ' · {count} saved searches in your account',
  'digest.basisSavedPending': ' · saved searches in your account are waiting for database activation',
  'digest.basisGenerated': '. Generated on visit; the automatic weekly send is not scheduled yet.',
  'digest.preferenceOff': 'The digest email is turned off in Profile → Notifications.',
  'digest.recorded': 'This week’s digest has already been recorded',
  'digest.recordedSent': ' and sent by email',
  'digest.recordedNotConfigured': '; email was not configured, so it was not sent',
  'digest.recordedFailed': '; sending failed',
  'digest.sendButton': 'Email me the digest',
  'digest.sending': 'Sending…',
  'digest.emailNotConfiguredNote': 'Email is not configured on the server; the request will be recorded as not sent.',
  'digest.statusSent': 'The digest was sent by email.',
  'digest.statusSkippedNotConfigured': 'Email is not configured on the server, so the digest was not sent; the attempt was recorded.',
  'digest.statusFailed': 'Sending failed and was recorded as such; we do not retry automatically in the same week.',
  'digest.statusEmpty': 'You have no notifications recorded in the last 7 days, so we sent nothing.',
  'digest.statusOptedOut': 'The digest is turned off in Profile → Notifications.',
  'digest.statusAlreadyRecorded': 'This week’s digest has already been recorded; we will not send it twice.',
  'digest.statusRecorded': 'The request was recorded.',
  'digest.sendError': 'We could not send the digest. Try again.',
  'notifications.title': 'Notifications',
  'notifications.unreadInAccount': '{count} unread in your account',
  'notifications.markAllRead': 'Mark all as read',
  'notifications.markCategoryRead': 'Mark “{category}” as read',
  'notifications.filterLabel': 'Category filter',
  'notifications.all': 'All',
  'notifications.categoryAlerts': 'Price alerts',
  'notifications.categorySavedSearch': 'Saved searches',
  'notifications.categoryViewing': 'Viewings',
  'notifications.categoryDealMessage': 'Deal-room messages',
  'notifications.categoryOffer': 'Offers',
  'notifications.categoryDigest': 'Digest',
  'notifications.categoryOther': 'Other',
  'alerts.panelTitle': 'Price alerts',
  'alerts.noneActive': 'You have no active alerts.',
  'alerts.activeOne': '{count} active alert',
  'alerts.activeMany': '{count} active alerts',
  'alerts.howItWorks': 'When a published property enters your criteria or its recorded price drops, you get a notification in your account (the bell in the header).',
  'alerts.howEmailConfigured': ' You also get an email for each notification.',
  'alerts.howEmailNotConfigured': ' Email is not configured on the platform yet, so notifications appear only in your account.',
  'alerts.howSavedSearchesPrefix': 'Saved searches are managed separately, under ',
  'alerts.savedSearchesLink': 'saved searches',
  'alerts.createTitle': 'Create a new alert',
  'alerts.checkingAccount': 'Checking your account…',
  'alerts.associatedAccount': 'The alert will be associated with the {email} account.',
  'alerts.signInToManage': 'Sign in to create and manage your alerts.',
  'alerts.zoneOptional': 'Zone (optional)',
  'alerts.allZones': 'All zones',
  'alerts.typeOptional': 'Property type (optional)',
  'alerts.anyType': 'Any type',
  'alerts.priceOptional': 'Price (EUR, optional)',
  'alerts.roomsOptional': 'Minimum rooms (optional)',
  'alerts.anyRooms': 'Any',
  'alerts.roomsPlus': '{count}+ rooms',
  'alerts.createButton': 'Create alert',
  'alerts.creating': 'Creating…',
  'alerts.existingTitle': 'Existing alerts',
  'alerts.emptyList': 'You have no active alerts. Create one above to be notified.',
  'alerts.accountAlert': 'Your account alert',
  'alerts.active': 'Active',
  'alerts.deactivate': 'Deactivate',
  'alerts.typeApartment': 'Apartment',
  'alerts.typeHouse': 'House',
  'alerts.typeVilla': 'Villa',
  'alerts.typeLand': 'Land',
  'alerts.typeCommercial': 'Commercial',
  'alerts.fromPrice': 'from {price}',
  'alerts.upToPrice': 'up to {price}',
  'alerts.allProperties': 'All properties',
  'alerts.toastSignIn': 'Sign in to manage price alerts.',
  'alerts.toastPriceRange': 'The maximum price must be higher than the minimum price.',
  'alerts.toastCreateError': 'Error creating the alert.',
  'alerts.toastCreated': 'The alert was created. We will notify you in your account when a match appears.',
  'alerts.toastGenericError': 'Something went wrong. Please try again.',
  'alerts.toastDeactivated': 'The alert was deactivated.',
  'alerts.toastDeactivateError': 'Error deactivating the alert.',
  'saved.title': 'Saved searches',
  'saved.syncedNote': 'Synced to your account when sync is active; otherwise they stay in this browser.',
  'saved.browserOnlyNote': 'Only in this browser, on this device. Sign in to sync to your account.',
  'saved.closeLabel': 'Close saved searches',
  'saved.listLabel': 'Saved searches list',
  'saved.readError': 'Saved searches cannot be read. Check the browser storage settings. Existing data was not modified.',
  'saved.deleteError': 'Deleting failed. The searches were kept. Check browser storage and try again.',
  'saved.undoError': 'The searches could not be restored. Check browser storage and press “Undo delete” again.',
  'saved.unavailable': 'Searches unavailable',
  'saved.noneSaved': 'No saved searches',
  'saved.emptyHelp': 'Choose filters in the property list, then press “Save search”.',
  'saved.browseProperties': 'Browse properties',
  'saved.searchesLabel': 'Searches',
  'saved.oneDeleted': 'One search deleted.',
  'saved.manyDeleted': '{count} searches deleted.',
  'saved.undoDelete': 'Undo delete',
  'saved.openMatchesPage': 'Open the matches and updates page',
  'saved.deleteAll': 'Delete all searches ({count})',
  'saved.dateUnavailable': 'Date unavailable',
  'saved.deleteSearchLabel': 'Delete the “{name}” search',
  'saved.criteriaLabel': 'Criteria for {name}',
  'saved.viewPropertiesLabel': 'View properties: {name}',
  'saved.viewProperties': 'View properties',
  'saved.filtersApplied': 'The “{name}” filters were applied.',
  'prefs.category': 'Category',
  'prefs.notifications': 'Notifications',
  'prefs.email': 'Email',
  'prefs.help': 'Each row corresponds to a real sender. The first switch turns the category off entirely (in the app and by email); the second turns off only the email, the in-app notification stays. We do not offer email without an in-app notification: the in-app record is what prevents re-sends. Individual alerts are managed separately, under Price alerts and Saved searches.',
  'prefs.migrationNote': ' Applies after database activation; until then notifications continue as before.',
  'prefs.noEmailColumnTitle': 'The digest is itself the email; the in-app record is the send receipt.',
  'notifications.today': 'Today',
  'notifications.yesterday': 'Yesterday',
  'notifications.undated': 'Undated',
  'notifications.empty': 'No notifications',
  'notifications.localUnsynced': 'local, not synced',
  'notifications.unreadCount': '{count} unread',
  'notifications.searchPlaceholder': 'Search notifications…',
  'notifications.searchLabel': 'Search notifications',
  'notifications.unreadOnly': 'Unread only',
  'notifications.groupLabel': 'Grouping',
  'notifications.groupDay': 'Day',
  'notifications.groupCategory': 'Type',
  'notifications.showing': 'Showing {loaded} of {total} account notifications',
  'notifications.showingPlusLocal': ', plus {count} local',
  'notifications.countsLoadedNote': '. Category counts cover the loaded ones.',
  'notifications.loading': 'Loading notifications…',
  'notifications.loadError': 'Account notifications could not be loaded. Try again later.',
  'notifications.noneForFilter': 'No notifications for the chosen filter.',
  'notifications.loadingMore': 'Loading…',
  'notifications.showMore': 'Show more from your account',
  'notifications.clearLocal': 'Delete only the local ones',
  'notifications.loadMoreError': 'We could not load more notifications.',
  'notifications.markAllError': 'Marking as read was not saved on the server. We restored the previous state.',
  'notifications.markOneError': 'Marking as read was not saved on the server.',
}

export const DICTIONARIES: Record<Locale, Record<ChromeKey, string>> = { ro, en }

export function t(locale: Locale, key: ChromeKey): string {
  return DICTIONARIES[locale][key]
}

/**
 * Fill `{placeholder}` slots in a dictionary template. Unknown slots
 * are left visible rather than silently blanked, so a missing param
 * is obvious in review/tests. Placeholder parity RO/EN is tested.
 */
export function fillTemplate(
  locale: Locale,
  key: ChromeKey,
  params: Record<string, string | number>,
): string {
  return t(locale, key).replace(/\{(\w+)\}/g, (slot, name: string) =>
    name in params ? String(params[name]) : slot,
  )
}

/** Key inside `profiles.display_preferences` (jsonb) for the locale. */
export const LOCALE_PREFERENCE_KEY = 'locale'

/** Only an explicit 'en' opts into English; anything else is Romanian. */
export function normalizeLocale(value: unknown): Locale {
  return value === 'en' ? 'en' : 'ro'
}

/**
 * Locale from a stored display-preferences value (account row or
 * profile object). Malformed/absent values degrade to Romanian —
 * the previous behaviour — never to a guessed language.
 */
export function localeFromDisplayPreferences(preferences: unknown): Locale {
  if (!preferences || typeof preferences !== 'object') return DEFAULT_LOCALE
  return normalizeLocale(
    (preferences as Record<string, unknown>)[LOCALE_PREFERENCE_KEY],
  )
}

/**
 * Route pairs covered by the English foundation. Anything outside this
 * map has no English equivalent yet — the switcher falls back to the
 * other locale's home page rather than linking to a 404.
 */
export const LOCALE_ROUTE_PAIRS: ReadonlyArray<{ ro: string; en: string }> = [
  { ro: '/', en: '/en' },
  { ro: '/proprietati', en: '/en/properties' },
  { ro: '/zone', en: '/en/zones' },
  { ro: '/calculator-ipotecar', en: '/en/calculator' },
  // Editorial guides (Phase 27): hub + one pair per guide, slugs differ per locale.
  ...GUIDE_ROUTE_PAIRS,
]

export function counterpartPath(path: string, target: Locale): string {
  const clean = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path
  for (const pair of LOCALE_ROUTE_PAIRS) {
    if (pair.ro === clean || pair.en === clean) return pair[target]
  }
  // Listing detail pairs follow the slug pattern.
  const roDetail = clean.match(/^\/proprietati\/(.+)$/)
  if (roDetail) return target === 'en' ? `/en/properties/${roDetail[1]}` : clean
  const enDetail = clean.match(/^\/en\/properties\/(.+)$/)
  if (enDetail) return target === 'ro' ? `/proprietati/${enDetail[1]}` : clean
  // Zone detail pairs follow the slug pattern.
  const roZone = clean.match(/^\/zone\/(.+)$/)
  if (roZone) return target === 'en' ? `/en/zones/${roZone[1]}` : clean
  const enZone = clean.match(/^\/en\/zones\/(.+)$/)
  if (enZone) return target === 'ro' ? `/zone/${enZone[1]}` : clean
  return target === 'en' ? '/en' : '/'
}

/**
 * Next.js metadata alternates with hreflang for a covered route pair.
 * Romanian is x-default, matching it being the default locale.
 */
export function languageAlternates(roPath: string, enPath: string) {
  return {
    languages: {
      ro: roPath,
      en: enPath,
      'x-default': roPath,
    },
  }
}
