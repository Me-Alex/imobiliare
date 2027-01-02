'use client'

import { Building2 } from 'lucide-react'
import { motion } from 'framer-motion'

export function AboutUsSection() {
  return (
    <section id="despre-noi" className="py-10 sm:py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid items-center gap-8 lg:grid-cols-[0.85fr_1.15fr] lg:gap-12">
          <motion.div
            initial={{ opacity: 0, x: -24 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            className="relative mx-auto w-full max-w-sm lg:max-w-none"
          >
            <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border bg-muted/30">
              <div className="absolute inset-0 bg-gradient-to-br from-primary/20 via-primary/5 to-emerald-200/30 dark:to-emerald-900/20" />
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 backdrop-blur-sm">
                  <Building2 className="h-8 w-8 text-primary" />
                </div>
                <span className="text-lg font-bold tracking-tight text-foreground">HQS Imobiliare București</span>
              </div>
            </div>
          </motion.div>

          <div className="space-y-4">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Despre HQS Imobiliare
            </h2>
            <p className="leading-relaxed text-muted-foreground">
              HQS Imobiliare aduce transparență în piața imobiliară din București printr-o platformă bazată pe date verificate, analiză comparativă de preț pe cartiere și un flux digital clar de la programarea vizionării până la semnarea documentelor în Deal Room.
            </p>
            <p className="leading-relaxed text-muted-foreground">
              În loc de anunțuri fragmentate și drumuri inutile, centralizăm într-un singur loc turul 360° în galerie, poziționarea în piață, simularea costurilor și istoricul complet al tranzacției.
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
