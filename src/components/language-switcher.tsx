import Link from 'next/link'
import { counterpartPath, t, type Locale } from '@/lib/i18n'
import { cn } from '@/lib/utils'

/**
 * RO/EN switcher for the routes covered by the i18n foundation
 * (home, catalog, listing detail). Uncovered routes link to the other
 * locale's home page — see counterpartPath. Plain links, server-safe.
 */
export function LanguageSwitcher({
  locale,
  path,
  className,
}: {
  locale: Locale
  /** Current path, used to find the counterpart route. */
  path: string
  className?: string
}) {
  const other: Locale = locale === 'ro' ? 'en' : 'ro'
  return (
    <nav aria-label={t(locale, 'switcher.label')} className={cn('flex items-center gap-1 text-sm', className)}>
      <span aria-current="true" className="rounded-md bg-accent px-2 py-1 font-semibold uppercase">
        {locale}
      </span>
      <Link
        href={counterpartPath(path, other)}
        hrefLang={other}
        className="rounded-md px-2 py-1 font-medium uppercase text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        {other}
      </Link>
    </nav>
  )
}
