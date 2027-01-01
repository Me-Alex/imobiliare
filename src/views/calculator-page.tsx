'use client'

import { Calculator, Euro, Percent, Calendar, Info } from 'lucide-react'
import { MortgageCalculator } from '@/components/features/mortgage-calculator'
import { MortgageComparison } from '@/components/property/mortgage-comparison'
import { OfferCostsCalculator } from '@/components/property/offer-costs-calculator'
import { PrequalificationPlanner } from '@/components/property/prequalification-planner'
import { BuyerPlanPanel } from '@/components/property/buyer-plan-panel'
import { RentVsBuyCalculator } from '@/components/property/rent-vs-buy-calculator'
import { MortgageHandoffConsentPanel } from '@/components/property/mortgage-handoff-consent-panel'
import { PageHero } from '@/components/layout/page-hero'

export function CalculatorPage() {
  return (
    <>
      <PageHero
        icon={Calculator}
        title="Calculator ipotecar"
        description="Estimează rata lunară și planul de amortizare, cu dobânda din oferta băncii tale"
        breadcrumb={[{ label: 'Acasă', page: 'acasa' }, { label: 'Calculator' }]}
      >
        {/* Quick info cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-6">
          {[
            { icon: Euro, label: 'Dobândă', value: 'Din oferta băncii', desc: 'estimare, nu ofertă' },
            { icon: Calendar, label: 'Perioadă', value: 'Aleasă de tine', desc: 'în funcție de eligibilitate' },
            { icon: Percent, label: 'Avans', value: 'Stabilit de bancă', desc: 'depinde de tipul creditului' },
            { icon: Info, label: 'DAE', value: 'Compară ofertele', desc: 'costul total al creditului' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 shadow-none"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-accent text-primary">
                <stat.icon className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-medium">{stat.value}</div>
                <div className="text-xs text-muted-foreground">{stat.label} · {stat.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </PageHero>

      {/* Calculator */}
      <MortgageCalculator />

      {/* Mortgage scenario comparison (Phase 33): side-by-side user-entered
          offers for one price — no bank rates, lender names or ranking;
          unknown fees stay unknown and deltas need both sides complete. */}
      <section id="comparatie-credite" className="scroll-mt-24 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Ofertele tale, alăturate</p>
            <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-3xl">Compară scenarii de credit pentru aceeași proprietate</h2>
            <p className="text-muted-foreground mt-2">
              Dobândă, perioadă, avans, comisioane și asigurări din ofertele primite de tine —
              total lunar, dobândă totală, cost total și diferența față de scenariul de
              referință. Fără dobânzi de bancă, fără clasamente, fără valori inventate.
            </p>
          </div>
          <MortgageComparison />
        </div>
      </section>

      {/* Prequalification planner (Phase 15): bank-agnostic affordability
          arithmetic + Phase 14 credit document checklist. No eligibility
          or approval claims; threshold/rate/term are editable examples. */}
      <section id="planificare-credit" className="scroll-mt-24 py-16 bg-muted/30">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Planificare, nu preaprobare</p>
            <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-3xl">Cât poți susține lunar, înainte să vorbești cu o bancă</h2>
            <p className="text-muted-foreground mt-2">
              Venit, obligații existente și avans disponibil, raportate la un prag ales de tine —
              cu scenarii de stres la dobândă mai mare și lista orientativă de documente pentru
              cumpărarea cu credit. Nicio bancă nu este implicată și nimic nu este promis.
            </p>
          </div>
          <PrequalificationPlanner />
        </div>
      </section>

      {/* Offer & total acquisition cost (Phase 9 slice 1). Reads the
          shareable Romanian params (pret/oferta/notar/…) from the URL;
          fee inputs start empty — unknown, never defaulted. */}
      <section className="py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Ofertă și achiziție</p>
            <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-3xl">Costul total de achiziție, cu necunoscutele la vedere</h2>
            <p className="text-muted-foreground mt-2">
              Preț, comision, notar, carte funciară, evaluare ANEVAR și costuri lunare —
              completezi ce știi din oferte reale, restul rămâne marcat necunoscut.
            </p>
          </div>
          <OfferCostsCalculator />
        </div>
      </section>

      {/* Buyer plan (Phase 92): one saved plan combining budget/
          prequalification, offer & acquisition costs and monthly costs.
          Browser-local save only; unknowns labelled, totals partial. */}
      <section id="plan-cumparator" className="scroll-mt-24 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Un singur plan</p>
            <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-3xl">Planul tău de cumpărare, cap-coadă</h2>
            <p className="text-muted-foreground mt-2">
              Bugetul lunar, prețul maxim aritmetic, costurile de achiziție și costul lunar,
              în același plan salvat doar în browserul tău. Ce nu știi rămâne marcat
              necunoscut, iar totalurile incomplete sunt etichetate parțiale.
            </p>
          </div>
          <BuyerPlanPanel />
        </div>
      </section>

      {/* Rent vs buy (Phase 21): no default horizon, rate, rent growth
          or appreciation — every assumption is the user's, totals are
          partial until complete, verdict only when both sides are. */}
      <section id="chirie-sau-cumparare" className="scroll-mt-24 py-16 bg-muted/30">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Chirie sau cumpărare</p>
            <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-3xl">Comparația pe orizontul tău, cu necunoscutele la vedere</h2>
            <p className="text-muted-foreground mt-2">
              Chirie, garanție, comision și costuri lunare, față de preț, avans, dobânda din
              oferta băncii și costurile de proprietar — pe câți ani plănuiești să stai. Fără
              valori implicite: concluzia apare doar când ambele părți sunt complete.
            </p>
          </div>
          <RentVsBuyCalculator />
        </div>
      </section>

      {/* Mortgage handoff consent (Phase 115): explicit, revocable
          consent record with exact field scope. No lender partner is
          configured and nothing is sent. */}
      <section id="consimtamant-credit" className="scroll-mt-24 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Datele tale, alegerea ta</p>
            <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-3xl">Consimțământ pentru o discuție despre credit</h2>
            <p className="text-muted-foreground mt-2">
              Bifezi exact ce date ar fi partajate, le vezi înainte, înregistrezi
              consimțământul și îl poți revoca oricând. Nimic nu este trimis către
              vreo bancă sau broker — nu există un partener configurat.
            </p>
          </div>
          <MortgageHandoffConsentPanel />
        </div>
      </section>

      {/* Extra info section below calculator */}
      <section className="py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Credit ipotecar</p>
            <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-3xl">Informații utile despre creditele ipotecare</h2>
            <p className="text-muted-foreground mt-2">Tot ce trebuie să știi înainte de a aplica</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                title: 'Ce este DAE?',
                text: 'DAE (dobânda anuală efectivă) reprezintă costul total al creditului, inclusiv dobânda, comisioanele și alte costuri. Este cel mai important indicator pentru compararea ofertelor de credit.',
              },
              {
                title: 'Avansul necesar',
                text: 'Băncile solicită, de regulă, un avans din valoarea proprietății; procentul depinde de bancă, monedă și profilul solicitantului. Un avans mai mare înseamnă o rată lunară mai mică. Confirmă procentul exact în oferta băncii.',
              },
              {
                title: 'Documente necesare',
                text: 'Acte de identitate, adeverință de venit, extras de cont, acte de proprietate, evaluare imobiliară și certificat fiscal. Lista exactă diferă de la o bancă la alta.',
              },
            ].map((item) => (
              <div key={item.title} className="rounded-lg border border-border bg-card p-6 shadow-none">
                <h3 className="mb-3 font-display text-lg font-medium">{item.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}