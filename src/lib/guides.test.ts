import { describe, expect, it } from 'vitest'
import {
  GUIDES,
  GUIDE_ROUTE_PAIRS,
  findGuideBySlug,
  guidePath,
  guidesHubPath,
} from './guides'
import { counterpartPath, t } from './i18n'
import { articleJsonLd, buildSitemapEntries } from './seo'

const REAL_TOOL_ROUTES = new Set([
  '/calculator-ipotecar',
  '/en/calculator',
  '/evaluare',
  '/servicii',
  '/zone',
  '/en/zones',
  '/proprietati',
  '/en/properties',
  ...GUIDE_ROUTE_PAIRS.flatMap((pair) => [pair.ro, pair.en]),
])

function allText(): string {
  return GUIDES.flatMap((entry) =>
    (['ro', 'en'] as const).flatMap((locale) => {
      const content = entry.content[locale]
      return [
        content.title,
        content.description,
        content.intro,
        ...content.sections.flatMap((section) => [
          section.heading,
          ...section.paragraphs,
          ...(section.bullets ?? []),
        ]),
      ]
    }),
  ).join('\n')
}

describe('editorial guides (Phase 27)', () => {
  it('covers buying, costs, zones, renting and selling with unique slugs', () => {
    expect(GUIDES.map((entry) => entry.topic)).toEqual([
      'buying',
      'costs',
      'zones',
      'renting',
      'selling',
    ])
    expect(new Set(GUIDES.map((entry) => entry.roSlug)).size).toBe(GUIDES.length)
    expect(new Set(GUIDES.map((entry) => entry.enSlug)).size).toBe(GUIDES.length)
    for (const entry of GUIDES) {
      expect(findGuideBySlug(entry.roSlug, 'ro')).toBe(entry)
      expect(findGuideBySlug(entry.enSlug, 'en')).toBe(entry)
      // Slugs are locale-specific: the other locale must not resolve them.
      expect(findGuideBySlug(entry.roSlug, 'en')).toBeUndefined()
      expect(findGuideBySlug(entry.enSlug, 'ro')).toBeUndefined()
    }
    expect(findGuideBySlug('nu-exista', 'ro')).toBeUndefined()
  })

  it('ro/en parity: same structure, real translated content, nothing empty', () => {
    for (const entry of GUIDES) {
      const { ro, en } = entry.content
      expect(en.sections.length, entry.topic).toBe(ro.sections.length)
      expect(ro.sections.length).toBeGreaterThanOrEqual(3)
      for (const content of [ro, en]) {
        expect(content.title.trim()).not.toBe('')
        expect(content.description.trim()).not.toBe('')
        expect(content.intro.trim()).not.toBe('')
        for (const section of content.sections) {
          expect(section.heading.trim()).not.toBe('')
          expect(section.paragraphs.length).toBeGreaterThan(0)
          for (const paragraph of section.paragraphs) expect(paragraph.trim()).not.toBe('')
        }
      }
      expect(en.title).not.toBe(ro.title)
      expect(en.intro).not.toBe(ro.intro)
    }
  })

  it('no invented statistics, fees, amounts or durations in guide copy', () => {
    const text = allText()
    // No percentages, currency amounts, or quantified durations.
    expect(text).not.toMatch(/\d\s*%/)
    expect(text).not.toMatch(/\d[\d.,]*\s*(€|EUR|euro|lei|RON)\b/i)
    expect(text).not.toMatch(
      /\d+\s*(zile|days|luni|months|săptămâni|weeks|ani de|years of)\b/i,
    )
    expect(text).not.toMatch(/în medie|on average|de obicei durează|typically takes/i)
  })

  it('every guide is framed as general information with professional verification', () => {
    expect(t('ro', 'guides.disclaimer')).toContain('informare generală')
    expect(t('ro', 'guides.disclaimer')).toContain('nu este consultanță')
    expect(t('ro', 'guides.disclaimer')).toContain('notarul')
    expect(t('en', 'guides.disclaimer')).toContain('general information only')
    expect(t('en', 'guides.disclaimer')).toContain('not legal, tax or financial advice')
    expect(t('en', 'guides.disclaimer')).toContain('notary')
  })

  it('tool links point only at real routes, in the matching locale where one exists', () => {
    for (const entry of GUIDES) {
      for (const locale of ['ro', 'en'] as const) {
        expect(entry.content[locale].toolLinks.length).toBeGreaterThan(0)
        for (const link of entry.content[locale].toolLinks) {
          expect(REAL_TOOL_ROUTES.has(link.href), `${entry.topic}/${locale} ${link.href}`).toBe(
            true,
          )
          if (locale === 'en' && link.href.startsWith('/ghiduri')) {
            throw new Error(`EN guide links to RO guide: ${link.href}`)
          }
          if (locale === 'ro' && link.href.startsWith('/en/')) {
            throw new Error(`RO guide links to EN page: ${link.href}`)
          }
        }
      }
    }
    // The promised tools are actually linked somewhere: calculator,
    // valuation and zones.
    const hrefs = GUIDES.flatMap((entry) =>
      (['ro', 'en'] as const).flatMap((locale) =>
        entry.content[locale].toolLinks.map((link) => link.href),
      ),
    )
    for (const href of ['/calculator-ipotecar', '/en/calculator', '/evaluare', '/zone', '/en/zones']) {
      expect(hrefs).toContain(href)
    }
  })

  it('hreflang counterparts map hub and every guide both ways', () => {
    expect(counterpartPath('/ghiduri', 'en')).toBe('/en/guides')
    expect(counterpartPath('/en/guides', 'ro')).toBe('/ghiduri')
    for (const entry of GUIDES) {
      expect(counterpartPath(guidePath(entry, 'ro'), 'en')).toBe(guidePath(entry, 'en'))
      expect(counterpartPath(guidePath(entry, 'en'), 'ro')).toBe(guidePath(entry, 'ro'))
    }
    expect(guidesHubPath('ro')).toBe('/ghiduri')
    expect(guidesHubPath('en')).toBe('/en/guides')
  })

  it('sitemap contains hub and every guide in both locales, exactly once', () => {
    const base = 'https://example.test'
    const urls = buildSitemapEntries([], [], base).map((entry) => entry.url)
    for (const pair of GUIDE_ROUTE_PAIRS) {
      expect(urls.filter((url) => url === `${base}${pair.ro}`)).toHaveLength(1)
      expect(urls.filter((url) => url === `${base}${pair.en}`)).toHaveLength(1)
    }
  })

  it('Article JSON-LD carries only guide facts, no rating or invented image', () => {
    const entry = GUIDES[0] as (typeof GUIDES)[number]
    const ld = articleJsonLd(
      {
        title: entry.content.en.title,
        description: entry.content.en.description,
        path: guidePath(entry, 'en'),
        locale: 'en',
        publishedAt: entry.publishedAt,
      },
      'https://example.test',
    ) as Record<string, unknown>
    expect(ld['@type']).toBe('Article')
    expect(ld.url).toBe('https://example.test/en/guides/buying-process')
    expect(ld.inLanguage).toBe('en-GB')
    expect(ld.datePublished).toBe(entry.publishedAt)
    expect(JSON.stringify(ld)).not.toContain('aggregateRating')
    expect(ld.image).toBeUndefined()
  })
})
