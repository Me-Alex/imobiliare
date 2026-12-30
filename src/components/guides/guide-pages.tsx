import Link from 'next/link'
import { EnFooter, EnHeader } from '@/components/en-chrome'
import { LanguageSwitcher } from '@/components/language-switcher'
import { PublicHeader } from '@/components/public-chrome'
import { GUIDES, guidePath, guidesHubPath, type Guide } from '@/lib/guides'
import { t, type Locale } from '@/lib/i18n'
import { articleJsonLd, itemListJsonLd, jsonLdScript } from '@/lib/seo'

/**
 * Editorial guides hub + article (Phase 27), server-rendered for both
 * locales from src/lib/guides.ts. Every guide renders the general-
 * information disclaimer; tool links come from the guide data and
 * point only at real routes.
 */

function GuideChrome({
  locale,
  path,
  children,
}: {
  locale: Locale
  path: string
  children: React.ReactNode
}) {
  if (locale === 'en') {
    return (
      <div lang="en">
        <EnHeader path={path} />
        {children}
        <EnFooter />
      </div>
    )
  }
  return (
    <>
      <PublicHeader />
      {children}
      <footer className="border-t border-border bg-background">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-8 sm:px-6 lg:px-8">
          <p className="text-xs text-muted-foreground">{t('ro', 'footer.rights')}</p>
          <LanguageSwitcher locale="ro" path={path} />
        </div>
      </footer>
    </>
  )
}

function Disclaimer({ locale }: { locale: Locale }) {
  return (
    <aside className="mt-12 rounded-lg border border-border bg-card p-5">
      <p className="text-sm leading-relaxed text-muted-foreground">{t(locale, 'guides.disclaimer')}</p>
    </aside>
  )
}

export function GuidesHub({ locale }: { locale: Locale }) {
  const hubPath = guidesHubPath(locale)
  const structuredData = itemListJsonLd(
    t(locale, 'guides.title'),
    hubPath,
    GUIDES.map((entry) => ({ name: entry.content[locale].title, path: guidePath(entry, locale) })),
  )
  return (
    <GuideChrome locale={locale} path={hubPath}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(structuredData) }}
      />
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
          {t(locale, 'guides.eyebrow')}
        </p>
        <h1 className="mt-2 max-w-3xl font-display text-3xl font-medium tracking-tight sm:text-4xl">
          {t(locale, 'guides.title')}
        </h1>
        <p className="mt-4 max-w-2xl leading-relaxed text-muted-foreground">
          {t(locale, 'guides.lead')}
        </p>

        <ul aria-label={t(locale, 'guides.title')} className="mt-12 grid gap-6 md:grid-cols-2">
          {GUIDES.map((entry) => {
            const content = entry.content[locale]
            return (
              <li key={entry.topic} className="rounded-lg border border-border bg-card p-6">
                <h2 className="font-display text-xl font-medium tracking-tight">
                  <Link href={guidePath(entry, locale)} className="hover:underline">
                    {content.title}
                  </Link>
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                  {content.description}
                </p>
                <Link
                  href={guidePath(entry, locale)}
                  className="mt-4 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline"
                >
                  {t(locale, 'guides.readGuide')}
                </Link>
              </li>
            )
          })}
        </ul>

        <p className="mt-12 text-sm text-muted-foreground">
          {t(locale, 'guides.faqNote')}{' '}
          <Link
            href="/despre-noi#intrebari"
            hrefLang="ro"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            {t(locale, 'guides.faqLink')}
          </Link>
        </p>

        <Disclaimer locale={locale} />
      </main>
    </GuideChrome>
  )
}

export function GuideArticle({ locale, guideEntry }: { locale: Locale; guideEntry: Guide }) {
  const content = guideEntry.content[locale]
  const path = guidePath(guideEntry, locale)
  const structuredData = articleJsonLd({
    title: content.title,
    description: content.description,
    path,
    locale,
    publishedAt: guideEntry.publishedAt,
  })
  const publishedLabel = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'ro-RO', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${guideEntry.publishedAt}T00:00:00Z`))
  const others = GUIDES.filter((entry) => entry.topic !== guideEntry.topic)

  return (
    <GuideChrome locale={locale} path={path}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(structuredData) }}
      />
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
        <Link
          href={guidesHubPath(locale)}
          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          {t(locale, 'guides.backToGuides')}
        </Link>
        <p className="mt-8 text-xs font-semibold uppercase tracking-[0.14em] text-primary">
          {t(locale, 'guides.eyebrow')}
        </p>
        <h1 className="mt-2 font-display text-3xl font-medium tracking-tight sm:text-4xl">
          {content.title}
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">
          {t(locale, 'guides.published')}:{' '}
          <time dateTime={guideEntry.publishedAt}>{publishedLabel}</time>
        </p>
        <p className="mt-6 leading-relaxed text-muted-foreground">{content.intro}</p>

        {content.sections.map((section) => (
          <section key={section.heading} className="mt-10">
            <h2 className="font-display text-2xl font-medium tracking-tight">{section.heading}</h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph.slice(0, 48)} className="mt-4 leading-relaxed text-muted-foreground">
                {paragraph}
              </p>
            ))}
            {section.bullets ? (
              <ul className="mt-4 list-disc space-y-2 pl-5 leading-relaxed text-muted-foreground">
                {section.bullets.map((bullet) => (
                  <li key={bullet.slice(0, 48)}>{bullet}</li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}

        <section className="mt-12 border-t border-border pt-8">
          <h2 className="font-display text-xl font-medium tracking-tight">
            {t(locale, 'guides.toolsTitle')}
          </h2>
          <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
            {content.toolLinks.map((link) => (
              <li key={link.href + link.label}>
                <Link
                  href={link.href}
                  className="text-sm font-medium text-primary underline-offset-4 hover:underline"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-xl font-medium tracking-tight">
            {t(locale, 'guides.otherGuides')}
          </h2>
          <ul className="mt-4 space-y-2">
            {others.map((entry) => (
              <li key={entry.topic}>
                <Link
                  href={guidePath(entry, locale)}
                  className="text-sm font-medium underline-offset-4 hover:underline"
                >
                  {entry.content[locale].title}
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <Disclaimer locale={locale} />
      </main>
    </GuideChrome>
  )
}
