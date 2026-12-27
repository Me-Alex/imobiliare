'use client'

import { Calculator, ClipboardList, Mail, Scale } from 'lucide-react'
import { PageContainer, PageHero } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store/use-app-store'

export function ContactPage() {
  const navigateTo = useAppStore((state) => state.navigateTo)
  return (
    <>
      <PageHero
        icon={Mail}
        title="Contact"
        description="Scrie-ne sau alege direct pasul potrivit pentru cumpărare, vânzare sau închiriere."
        breadcrumb={[{ label: 'Acasă', page: 'acasa' }, { label: 'Contact' }]}
      />
      <PageContainer as="section" className="py-8 sm:py-10">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border bg-card p-6">
            <Mail className="h-6 w-6 text-primary" aria-hidden="true" />
            <h2 className="mt-4 text-lg font-semibold">Email</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Pentru întrebări despre o proprietate, o vizionare sau contul tău.
            </p>
            <a className="mt-4 inline-flex min-h-11 items-center font-medium text-primary hover:underline" href="mailto:contact@hqsimobiliare.ro">
              contact@hqsimobiliare.ro
            </a>
          </div>
          <div className="rounded-2xl border bg-card p-6">
            <Scale className="h-6 w-6 text-primary" aria-hidden="true" />
            <h2 className="mt-4 text-lg font-semibold">Vinzi o proprietate?</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Începe cu o evaluare orientativă, apoi alege serviciile de prezentare potrivite.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={() => navigateTo('evaluare')}>Evaluează proprietatea</Button>
              <Button variant="outline" onClick={() => navigateTo('servicii')}>Servicii</Button>
            </div>
          </div>
          <div className="rounded-2xl border bg-card p-6">
            <Calculator className="h-6 w-6 text-primary" aria-hidden="true" />
            <h2 className="mt-4 text-lg font-semibold">Cumperi cu credit?</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Estimează rata lunară și costurile înainte să programezi vizionările.
            </p>
            <Button className="mt-4" variant="outline" onClick={() => navigateTo('calculator')}>
              <ClipboardList className="h-4 w-4" aria-hidden="true" /> Calculator ipotecar
            </Button>
          </div>
        </div>
      </PageContainer>
    </>
  )
}
