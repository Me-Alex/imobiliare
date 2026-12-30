import type { Metadata } from 'next'
import { PublicFooter, PublicHeader } from '@/components/public-chrome'
import { MarketReportPage } from '@/components/market-report/market-report-page'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { getRecordedPriceHistoryRows } from '@/lib/supabase-properties'
import { PRICE_INDEX_HISTORY_LIMIT } from '@/lib/price-index'
import {
  buildMarketReport,
  currentReportMonth,
  defaultReportMonth,
  parseReportMonth,
  shiftReportMonth,
} from '@/lib/market-report'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Raport lunar de piață | HQS Imobiliare',
  description:
    'Raport lunar generat doar din schimbările de preț înregistrate pe platformă: înregistrări și direcție în lună, indice pe zone cu n=, instantaneu la generare, goluri declarate, fără luni completate sau tendințe inventate. Printabil / PDF din browser, CSV și text descărcabile.',
  alternates: { canonical: '/raport-piata' },
  openGraph: {
    title: 'Raport lunar de piață | HQS Imobiliare',
    description: 'Doar din înregistrări ale platformei, cu n= și goluri declarate.',
    url: '/raport-piata',
    type: 'website',
  },
}

interface MarketReportRouteProps {
  searchParams: Promise<{ luna?: string | string[] }>
}

export default async function MarketReportRoute({ searchParams }: MarketReportRouteProps) {
  const params = await searchParams
  const requestedMonth = Array.isArray(params.luna) ? (params.luna[0] ?? null) : (params.luna ?? null)
  const now = new Date()
  const catalogue = await getPublishedPropertiesServer(500)
  // Demo listings never enter the report; when the demo catalogue is
  // being served there is no real history to read either.
  const history = catalogue.isDemo
    ? { rows: [], truncated: false, unavailable: false }
    : await getRecordedPriceHistoryRows(catalogue.properties.map((p) => p.id))

  const build = (month: string) =>
    buildMarketReport({
      listings: catalogue.properties,
      historyRows: history.rows,
      month,
      now,
      catalogueIsDemo: catalogue.isDemo,
      historyUnavailable: history.unavailable,
      historyTruncated: history.truncated,
      historyLimit: PRICE_INDEX_HISTORY_LIMIT,
    })

  const parsed = requestedMonth ? parseReportMonth(requestedMonth, now) : null
  let report
  if (parsed?.ok) {
    report = build(parsed.month)
  } else {
    // Default: latest month with usable recordings, else last complete
    // month. A provisional build supplies the recorded-month list.
    const provisionalMonth = shiftReportMonth(currentReportMonth(now), -1) ?? currentReportMonth(now)
    const provisional = build(provisionalMonth)
    const month = defaultReportMonth(provisional.recordedMonths, now)
    report = month === provisionalMonth ? provisional : build(month)
  }

  return (
    <>
      <PublicHeader />
      <MarketReportPage
        report={report}
        monthProblem={parsed && !parsed.ok ? parsed.reason : null}
        requestedMonth={requestedMonth}
      />
      <PublicFooter />
    </>
  )
}
