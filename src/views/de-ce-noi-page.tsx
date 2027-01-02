'use client'

import { useState } from 'react'
import { Building2, HelpCircle, MessageSquareQuote, Shield, ShieldCheck } from 'lucide-react'
import { TrustSection } from '@/components/marketing/trust-section'
import { HowItWorks } from '@/components/marketing/how-it-works'
import { TestimonialsSection } from '@/components/marketing/testimonials-section'
import { AboutUsSection } from '@/components/marketing/about-us-section'
import { FaqSection } from '@/components/marketing/faq-section'
import { PageHero } from '@/components/layout/page-hero'
import { PageContainer } from '@/components/layout/page-shell'

type GuideTab = 'advantages' | 'about' | 'reviews' | 'faq'

export function DeCeNoiPage() {
  const [activeTab, setActiveTab] = useState<GuideTab>('advantages')

  return (
    <>
      <PageHero
        variant="border"
        icon={Shield}
        title="Cum funcționează HQS Imobiliare"
        description="Pașii clari de la căutarea proprietății până la vizionare, ofertă și semnarea electronică a actelor."
        breadcrumb={[{ label: 'Acasă', page: 'acasa' }, { label: 'Cum funcționează' }]}
      />

      {/* Primary 4-step workflow */}
      <HowItWorks />

      {/* Consolidated single-source information hub */}
      <div className="border-t bg-muted/15 pt-6">
        <PageContainer>
          <div
            role="tablist"
            aria-label="Informații despre platforma HQS"
            className="inline-flex max-w-full gap-1 overflow-x-auto rounded-full border bg-card p-1 shadow-2xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'advantages'}
              onClick={() => setActiveTab('advantages')}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
                activeTab === 'advantages'
                  ? 'bg-primary text-primary-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>De ce HQS</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'about'}
              onClick={() => setActiveTab('about')}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
                activeTab === 'about'
                  ? 'bg-primary text-primary-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Despre noi</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'reviews'}
              onClick={() => setActiveTab('reviews')}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
                activeTab === 'reviews'
                  ? 'bg-primary text-primary-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <MessageSquareQuote className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Experiențe clienți</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'faq'}
              onClick={() => setActiveTab('faq')}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
                activeTab === 'faq'
                  ? 'bg-primary text-primary-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Întrebări frecvente</span>
            </button>
          </div>
        </PageContainer>

        {activeTab === 'advantages' ? (
          <TrustSection />
        ) : activeTab === 'about' ? (
          <AboutUsSection />
        ) : activeTab === 'reviews' ? (
          <TestimonialsSection />
        ) : (
          <FaqSection />
        )}
      </div>
    </>
  )
}
