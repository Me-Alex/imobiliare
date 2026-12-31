import Link from 'next/link'
import type { InternalLinks } from '@/lib/internal-linking'

/**
 * Inventory-backed internal links (Phase 95): zones/projects/guides are
 * linked only where real listings back them, each with its n=. Renders
 * nothing when no inventory qualifies — no padded link lists.
 */
export function InternalLinksSection({
  links,
  locale,
}: {
  links: InternalLinks
  locale: 'ro' | 'en'
}) {
  const en = locale === 'en'
  const groups = [
    {
      title: en ? 'Zones with real listings' : 'Zone cu anunțuri reale',
      items: links.zoneLinks,
    },
    {
      title: en ? 'Projects with real listings' : 'Proiecte cu anunțuri reale',
      items: links.projectLinks,
    },
    {
      title: en ? 'Guides backed by current inventory' : 'Ghiduri susținute de inventarul actual',
      items: links.guideLinks,
    },
  ].filter((group) => group.items.length > 0)
  if (groups.length === 0) return null

  return (
    <section
      aria-label={en ? 'Related pages' : 'Pagini înrudite'}
      className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8"
    >
      <div className="grid gap-8 sm:grid-cols-3">
        {groups.map((group) => (
          <div key={group.title}>
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              {group.title}
            </h2>
            <ul className="mt-3 space-y-2 text-sm">
              {group.items.map((link) => (
                <li key={link.path}>
                  <Link
                    href={link.path}
                    className="underline-offset-4 hover:underline"
                  >
                    {link.label}
                  </Link>{' '}
                  <span className="tabular-nums text-muted-foreground">
                    (n={link.count})
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        {en
          ? 'Links appear only where at least 3 real published listings back the page; n= is that real count.'
          : 'Linkurile apar doar unde cel puțin 3 anunțuri reale publicate susțin pagina; n= este numărul real.'}
      </p>
    </section>
  )
}
