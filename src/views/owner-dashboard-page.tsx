'use client'

import { AccountHelp } from '@/components/account/account-help'
import { OwnerInsightsPanel } from '@/components/account/owner-insights-panel'
import { OwnerWeeklyReportPanel } from '@/components/account/owner-weekly-report-panel'
import { SellerPricingScenariosPanel } from '@/components/account/seller-pricing-scenarios-panel'
import { OfferAnalyticsCard } from '@/components/account/offer-analytics-card'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  ArrowRight,
  BarChart3,
  Building2,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileWarning,
  Heart,
  HelpCircle,
  ImagePlus,
  Lightbulb,
  Loader2,
  MessageSquare,
  RefreshCw,
  Scale,
  Sparkles,
  Star,
  Users,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { StatusBadge } from '@/components/ui/status-badge'
import { useAuth } from '@/contexts/auth-context'
import { useAppStore } from '@/store/use-app-store'
import {
  type PropertyMetric,
  fetchOwnerSnapshot,
  listingQuality,
  relationOne,
} from '@/lib/transaction-workspace'
import { getStatusLabel } from '@/lib/presentation'
import {
  getOwnerDashboardPriority,
  type OwnerDashboardActionTarget,
} from '@/lib/owner-dashboard-guidance'
import {
  getOwnerDashboardJourney,
  type OwnerDashboardJourney,
} from '@/lib/owner-dashboard-journey'

import { analyzeOwnerProperty, ownerEventSummary } from '@/lib/owner-performance'
import {
  buildStaleQueue,
  trustCompleteness,
  STALE_AFTER_DAYS,
} from '@/lib/workbench'
import {
  aggregateFeedbackByListing,
  aggregateListingFeedback,
  FEEDBACK_AGGREGATE_FLOOR,
  type ViewingFeedbackRow,
} from '@/lib/viewing-feedback'
import { isSuspectedDemo } from '@/lib/demo-detection'
import { aggregateOffers } from '@/lib/offer-analytics'

type OwnerSnapshot = Awaited<ReturnType<typeof fetchOwnerSnapshot>>

function formatMoney(value: number, currency = 'EUR') {
  return new Intl.NumberFormat('ro-RO', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value)
}

function formatDate(value: unknown) {
  if (typeof value !== 'string') return '—'
  return new Intl.DateTimeFormat('ro-RO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}

function relationPropertyId(value: unknown): string | null {
  const relation = relationOne(value as { property_id?: string } | Array<{ property_id?: string }> | null)
  return relation?.property_id || null
}

export function OwnerDashboardPage() {
  const { user, profile, loading: authLoading } = useAuth()
  const navigateTo = useAppStore((state) => state.navigateTo)
  const [snapshot, setSnapshot] = useState<OwnerSnapshot | null>(null)
  const [selectedId, setSelectedId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const role = profile?.role
  const canViewOwnerPerformance = role === 'OWNER' || role === 'AGENT' || role === 'ADMIN'
  const isAdminPerformance = role === 'ADMIN'

  const load = useCallback(async () => {
    if (!user || (role !== 'OWNER' && role !== 'AGENT' && role !== 'ADMIN')) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const data = await fetchOwnerSnapshot(user.id, role)
      setSnapshot(data)
      setSelectedId((current) => current && data.properties.some((property) => property.id === current) ? current : data.properties[0]?.id || '')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Dashboardul nu a putut fi încărcat.')
    } finally {
      setLoading(false)
    }
  }, [role, user])

  useEffect(() => { void load() }, [load])

  const property = snapshot?.properties.find((item) => item.id === selectedId) || null
  const metrics = useMemo(() => snapshot?.metrics.filter((item) => item.property_id === selectedId) || [], [selectedId, snapshot?.metrics])
  const appointments = useMemo(() => snapshot?.appointments.filter((item) => item.property_id === selectedId) || [], [selectedId, snapshot?.appointments])
  const requirements = useMemo(() => snapshot?.requirements.filter((item) => relationPropertyId(item.deal_rooms) === selectedId) || [], [selectedId, snapshot?.requirements])
  const events = useMemo(() => snapshot?.events.filter((item) => relationPropertyId(item.deal_rooms) === selectedId) || [], [selectedId, snapshot?.events])
  const analysis = useMemo(() => property ? analyzeOwnerProperty(property, snapshot?.comparables || []) : null, [property, snapshot?.comparables])
  const quality = useMemo(() => property ? listingQuality(property) : null, [property])
  const staleQueue = useMemo(
    () => (snapshot ? buildStaleQueue(snapshot.properties, snapshot.metrics) : []),
    [snapshot],
  )
  const demoPropertyIds = useMemo(
    () => new Set((snapshot?.properties ?? []).filter((item) => isSuspectedDemo(item)).map((item) => item.id)),
    [snapshot],
  )
  const selectedIsDemo = demoPropertyIds.has(selectedId)
  const feedbackSummary = useMemo(
    () => aggregateListingFeedback(appointments as unknown as ViewingFeedbackRow[], selectedId || null),
    [appointments, selectedId],
  )
  const feedbackByListing = useMemo(
    () => aggregateFeedbackByListing(
      (snapshot?.appointments ?? []) as unknown as ViewingFeedbackRow[],
      demoPropertyIds,
    ),
    [snapshot, demoPropertyIds],
  )
  const offerAnalytics = useMemo(
    () => aggregateOffers(snapshot?.offerRows ?? [], { propertyId: selectedId || null }),
    [snapshot, selectedId],
  )
  const portfolioOfferAnalytics = useMemo(
    () => aggregateOffers(snapshot?.offerRows ?? [], { excludedPropertyIds: demoPropertyIds }),
    [snapshot, demoPropertyIds],
  )
  const trust = useMemo(() => (property ? trustCompleteness(property) : null), [property])
  const lowQualityCount = useMemo(
    () => (snapshot ? snapshot.properties.filter((item) => listingQuality(item).score < 70).length : 0),
    [snapshot],
  )
  const totalFeedbackResponses = useMemo(
    () => feedbackByListing.reduce((sum, item) => sum + item.responses, 0),
    [feedbackByListing],
  )

  if (authLoading || loading) return <div className="flex min-h-[65vh] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
  if (!user || !profile) return <StateBlock icon={Users} title="Autentificare necesară" description="Dashboardul proprietarului conține date private despre anunț și tranzacții." />
  if (!canViewOwnerPerformance) return <StateBlock icon={Building2} title="Profil de proprietar, agent sau administrator necesar" description="Acest spațiu de lucru este disponibil proprietarilor, agenților care gestionează anunțuri și administratorilor care auditează portofoliul." />
  if (error) return <StateBlock icon={HelpCircle} title="Date indisponibile" description={error} action={<Button onClick={() => void load()}><RefreshCw className="mr-2 h-4 w-4" /> Reîncearcă</Button>} />
  if (!snapshot || !property || !analysis || !quality) {
    return <StateBlock
      icon={ImagePlus}
      title={isAdminPerformance ? 'Nu există proprietăți de analizat' : role === 'AGENT' ? 'Nu gestionezi încă proprietăți' : 'Publică prima proprietate'}
      description={isAdminPerformance
        ? 'Când există proprietăți publicate sau în lucru, admin-ul va vedea aici interesul, feedbackul, documentele și recomandările de preț.'
        : 'După publicare vei vedea aici vizualizările, cererile, feedbackul și recomandările de optimizare.'}
      action={<Button onClick={() => navigateTo('adauga-proprietate')}>{isAdminPerformance ? 'Adaugă proprietate demo' : 'Adaugă proprietate'}</Button>}
    />
  }

  const totals = sumMetrics(metrics)
  const openSelectedDeal = () => navigateTo('deal-room')
  const feedbackCount = selectedIsDemo ? 0 : feedbackSummary.responses
  const missingDocuments = requirements.filter((item) => !['APPROVED', 'WAIVED'].includes(String(item.status)))
  const ownerPriority = getOwnerDashboardPriority({
    qualityScore: quality.score,
    qualityNextAction: quality.nextAction,
    missingDocuments: missingDocuments.length,
    adjustmentPercent: analysis.adjustmentPercent,
    views: totals.views,
    inquiries: totals.inquiries,
    viewings: totals.viewings,
    feedbackCount,
  })
  if (ownerPriority.guidance.target === 'documents') {
    ownerPriority.guidance.title = `${missingDocuments.length} documente de verificat`
    ownerPriority.guidance.description = 'Cerințe nefinalizate în dosarele proprietății. Alege dosarul pentru a vedea ce lipsește sau așteaptă verificarea.'
    ownerPriority.guidance.actionLabel = 'Alege dosarul'
  }
  const ownerJourney = getOwnerDashboardJourney({
    qualityScore: quality.score,
    adjustmentPercent: analysis.adjustmentPercent,
    views: totals.views,
    inquiries: totals.inquiries,
    viewings: totals.viewings,
    feedbackCount,
    missingDocuments: missingDocuments.length,
  })
  const openSelectedDocuments = () => navigateTo('documente')
  const scrollToOwnerSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' })
  }
  const handleOwnerPriority = (target: OwnerDashboardActionTarget) => {
    if (target === 'documents') {
      openSelectedDocuments()
      return
    }
    if (target === 'listing-quality') {
      scrollToOwnerSection('owner-listing-quality')
      return
    }
    if (target === 'pricing') {
      scrollToOwnerSection('owner-pricing')
      return
    }
    if (target === 'appointments') {
      navigateTo('vizionarile-mele')
      return
    }
    scrollToOwnerSection('owner-metrics')
  }

  return (
    <div className="min-h-screen bg-muted/20">
      <header className="border-b bg-background">
        <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                {isAdminPerformance ? 'Performanța proprietăților administrate' : role === 'AGENT' ? 'Performanța proprietăților gestionate' : 'Performanța proprietății tale'}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {isAdminPerformance
                  ? 'Rezultatele anunțurilor și starea dosarelor din portofoliu.'
                  : 'Vezi interesul pentru anunț și ce poți face în continuare.'}
              </p>
            </div>
            <div className="flex min-w-0 flex-wrap items-end gap-2 lg:max-w-sm">
              <label className="w-full text-sm font-medium" htmlFor="owner-property">Selectează proprietatea</label>
              <select id="owner-property" className="h-11 min-w-0 w-full flex-1 sm:w-64 rounded-md border bg-background px-3 text-sm" value={property.id} onChange={(event) => setSelectedId(event.target.value)}>{snapshot.properties.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select>
              <Button variant="outline" size="icon" aria-label="Reîncarcă dashboardul" onClick={() => void load()}><RefreshCw className="h-4 w-4" /></Button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-7 sm:px-6 lg:px-8">
        <section aria-label="Proprietatea selectată" className="flex flex-col gap-4 border-b pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="break-words text-lg font-semibold">{property.title}</h2><StatusBadge status={property.status} /></div><p className="mt-1 text-sm text-muted-foreground">{property.address || property.zone || property.city}</p><p className="mt-2 font-semibold">{formatMoney(Number(property.price || 0), property.currency || 'EUR')}</p></div>
          <Button variant="outline" className="shrink-0" onClick={() => navigateTo('proprietatile-mele')}>{isAdminPerformance ? 'Gestionează portofoliul' : 'Gestionează proprietățile'}</Button>
        </section>

        <OwnerPriorityPanel priority={ownerPriority} onAction={handleOwnerPriority} />

        <section aria-label="Cozi de lucru" className="border-y py-5">
          <h2 className="mb-4 text-lg font-semibold">Cozi de lucru</h2>
          <div className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4">
            <QueueCount label="Anunțuri învechite" value={staleQueue.length} detail={`publicate de ${STALE_AFTER_DAYS}+ zile, fără cereri sau vizionări în ultimele 30 de zile`} onClick={() => scrollToOwnerSection('owner-stale')} />
            <QueueCount label="Calitate sub 70/100" value={lowQualityCount} detail="anunțuri cu criterii de completat" onClick={() => scrollToOwnerSection('owner-listing-quality')} />
            <QueueCount label="Răspunsuri după vizionări" value={totalFeedbackResponses} detail="răspunsuri după vizionări finalizate, fără anunțurile suspecte demo" onClick={() => scrollToOwnerSection('owner-feedback')} />
            <QueueCount label="Documente de rezolvat" value={missingDocuments.length} detail="cerințe nefinalizate pentru proprietatea selectată" onClick={openSelectedDocuments} />
          </div>
        </section>

        <section id="owner-metrics" className="scroll-mt-36"><h2 className="mb-4 text-lg font-semibold">Rezultate în ultimele 30 de zile</h2><div className="grid grid-cols-2 gap-x-6 gap-y-5 border-y py-5 lg:grid-cols-4">
          <MetricCard icon={Eye} label="Vizualizări" value={totals.views} detail="accesări ale anunțului" />
          <MetricCard icon={Heart} label="Favorite" value={totals.favorites} detail={ratio(totals.favorites, totals.views, 'din vizualizări')} />
          <MetricCard icon={MessageSquare} label="Cereri" value={totals.inquiries} detail={ratio(totals.inquiries, totals.views, 'rată de interes')} />
          <MetricCard icon={CalendarCheck} label="Vizionări" value={totals.viewings} detail="înregistrate în statisticile anunțului" />
        </div>
        <p className="mt-3 text-xs leading-5 text-muted-foreground">Contorizare reală, din ultimele 30 de zile: vizualizările numără vizitatori unici înregistrați, iar favoritele, cererile și vizionările sunt adăugate la înregistrare. Lipsa rândurilor înseamnă zero evenimente, nu date lipsă.</p>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)]">
          <Card>
            <CardHeader className="pb-3"><div className="flex items-center justify-between"><CardTitle className="flex items-center gap-2 text-base"><BarChart3 className="h-4 w-4 text-primary" /> Interes în ultimele 14 zile</CardTitle></div></CardHeader>
            <CardContent><MetricChart metrics={metrics} /></CardContent>
          </Card>

          <Card id="owner-pricing" className="scroll-mt-36">
            <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-base"><Scale className="h-4 w-4 text-primary" /> Poziționare în piață</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div><p className="text-sm text-muted-foreground">Prețul tău / m²</p><p className="text-2xl font-bold tabular-nums">{analysis.propertyPricePerSqm === null ? 'Suprafață sau preț lipsă' : formatMoney(analysis.propertyPricePerSqm, property.currency || 'EUR')}</p></div>
              <div className="grid grid-cols-2 gap-3 border-y py-3 text-sm tabular-nums">
                <div><p className="text-xs text-muted-foreground">Mediana comparabilelor</p><p className="mt-1 font-semibold">{analysis.marketMedian === null ? 'Date insuficiente' : formatMoney(analysis.marketMedian, property.currency || 'EUR')}</p></div>
                <div><p className="text-xs text-muted-foreground">Anunțuri comparate</p><p className="mt-1 font-semibold">n={analysis.comparableCount}</p></div>
                <div><p className="text-xs text-muted-foreground">Interval intercuartilic (Q1–Q3)</p><p className="mt-1 font-semibold">{analysis.marketQ1 === null || analysis.marketQ3 === null ? 'Necesită n≥4' : `${formatMoney(analysis.marketQ1, property.currency || 'EUR')} – ${formatMoney(analysis.marketQ3, property.currency || 'EUR')}`}</p></div>
                <div><p className="text-xs text-muted-foreground">Față de mediană</p><p className="mt-1 font-semibold">{analysis.differencePercent === null ? '—' : `${analysis.differencePercent > 0 ? '+' : ''}${analysis.differencePercent.toFixed(1)}%`}</p></div>
              </div>
              {!analysis.hasComparison ? <p className="text-sm leading-6 text-muted-foreground">Nu sunt cel puțin 3 anunțuri comparabile publicate în aceeași zonă, pentru același tip, aceeași tranzacție și aceeași monedă, deci nu afișăm o referință de preț. Discută prețul cu agentul.</p> : (
                <p className="text-sm leading-6">
                  {analysis.position === 'above-quartiles' && <>Prețul pe m² este <strong>peste intervalul obișnuit</strong> al comparabilelor (peste Q3). Revizuiește prețul sau justifică diferența în descriere.</>}
                  {analysis.position === 'within-quartiles' && <>Prețul pe m² este <strong>în intervalul obișnuit</strong> al comparabilelor (între Q1 și Q3).</>}
                  {analysis.position === 'below-quartiles' && <>Prețul pe m² este <strong>sub intervalul obișnuit</strong> al comparabilelor (sub Q1). Verifică dacă prețul și suprafața sunt corecte.</>}
                  {analysis.position === 'unknown' && <>Comparația are n={analysis.comparableCount}; intervalul intercuartilic apare de la n≥4.</>}
                </p>
              )}
              {analysis.suggestedRange && <p className="text-sm leading-6 text-muted-foreground">Interval orientativ pentru suprafața ta, din Q1–Q3: <span className="font-medium text-foreground tabular-nums">{formatMoney(analysis.suggestedRange.min, property.currency || 'EUR')} – {formatMoney(analysis.suggestedRange.max, property.currency || 'EUR')}</span>.</p>}
              <p className="text-[11px] leading-relaxed text-muted-foreground">Estimare orientativă din anunțurile comparabile publicate pe platformă (aceeași zonă, tip, tranzacție și monedă), nu raport de evaluare ANEVAR. Prețurile cerute nu sunt prețuri de tranzacție.</p>
            </CardContent>
          </Card>
        </div>

        <OwnerInsightsPanel property={property} />

        {/* Owner weekly report (Phase 113): on-visit, copy/email-self
            only — no scheduler, nothing sent by HQS. */}
        <OwnerWeeklyReportPanel
          propertyId={property.id}
          propertyTitle={property.title}
          currency={property.currency}
          metrics={metrics}
          appointments={appointments}
          feedback={feedbackSummary}
          price={analysis}
          ownEmail={profile.email || user.email}
          isDemo={selectedIsDemo}
        />

        {/* Seller pricing scenarios (Phase 93): user-chosen percents,
            recorded drops + feedback context with n= floors. */}
        <SellerPricingScenariosPanel
          property={property}
          feedback={feedbackSummary}
          isDemo={selectedIsDemo}
        />

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
          <Card id="owner-listing-quality" className="scroll-mt-36">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-3">
                <CardTitle className="flex items-center gap-2 text-base"><Sparkles className="h-4 w-4 text-primary" /> Calitatea anunțului</CardTitle>
                <div className="text-right">
                  <span className="text-2xl font-bold">{quality.score}<span className="text-sm text-muted-foreground">/100</span></span>
                  <p className="text-xs text-muted-foreground">{quality.label}</p>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="mb-4 h-2.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${quality.score}%` }} /></div>
              <p className="mb-3 text-xs leading-5 text-muted-foreground">Scorul este ponderea criteriilor îndeplinite din {quality.criteria.length}; toate cântăresc egal. Nu este o evaluare a proprietății.</p>
              <ul className="divide-y">
                {quality.criteria.map((criterion) => (
                  <li key={criterion.id} className="flex items-start gap-2 py-2 text-sm">
                    {criterion.passed
                      ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      : <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />}
                    <div className="min-w-0">
                      <p className={criterion.passed ? 'text-muted-foreground' : 'font-medium'}>{criterion.label}{criterion.passed ? '' : ' — lipsește'}</p>
                      {!criterion.passed && <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{criterion.fixTitle}. {criterion.fixDescription}</p>}
                    </div>
                  </li>
                ))}
              </ul>
              {trust && (
                <div className="mt-4 border-t pt-3 text-sm leading-6">
                  <p><span className="font-medium">Transparență pentru cumpărător: {trust.complete}/{trust.total}</span> <span className="text-muted-foreground">elemente declarate în anunț.</span></p>
                  {trust.missingLabels.length > 0 && <p className="mt-1 text-xs leading-5 text-muted-foreground">Necompletate: {trust.missingLabels.join(', ')}. Le poți completa din editarea anunțului, la secțiunea de transparență.</p>}
                </div>
              )}
              <Button variant="outline" className="mt-4 w-full" onClick={() => navigateTo('proprietatile-mele')}>Editează anunțul</Button>
            </CardContent>
          </Card>

          <Card id="owner-feedback" className="scroll-mt-36">
            <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-base"><Star className="h-4 w-4 text-primary" /> Feedback după vizionări</CardTitle></CardHeader>
            <CardContent>
              {selectedIsDemo ? <p className="text-sm leading-6 text-muted-foreground">Anunț suspect demo: feedbackul lui este exclus din agregate și nu este afișat aici.</p>
              : feedbackSummary.responses ? <>
                <div className="flex items-end gap-2"><span className="text-3xl font-bold tabular-nums">{feedbackSummary.averageRating !== null ? feedbackSummary.averageRating.toFixed(1) : '—'}</span><span className="pb-1 text-sm text-muted-foreground">{feedbackSummary.ratedCount ? `din 5 · n=${feedbackSummary.ratedCount} evaluări` : 'fără evaluări numerice'} · n={feedbackSummary.responses} răspunsuri după vizionări finalizate</span></div>
                <dl className="mt-4 grid grid-cols-3 gap-3 border-y py-3 text-center text-sm tabular-nums">
                  <div><dt className="text-xs text-muted-foreground">Vor să continue</dt><dd className="mt-1 font-semibold">{feedbackSummary.wouldProceed}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Nu continuă</dt><dd className="mt-1 font-semibold">{feedbackSummary.wouldNotProceed}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Fără decizie</dt><dd className="mt-1 font-semibold">{feedbackSummary.undecided}</dd></div>
                </dl>
                {feedbackSummary.sufficient ? <>
                  <h3 className="mt-4 text-sm font-medium">Pe dimensiuni (medie din 5)</h3>
                  <dl className="mt-2 space-y-1 text-sm tabular-nums">
                    {feedbackSummary.dimensions.map((dimension) => (
                      <div key={dimension.key} className="flex items-baseline justify-between gap-3">
                        <dt className="text-muted-foreground">{dimension.label}</dt>
                        <dd className="font-medium">{dimension.average !== null ? `${dimension.average.toFixed(1)} · n=${dimension.n}` : `date insuficiente · n=${dimension.n} (necesar n≥${FEEDBACK_AGGREGATE_FLOOR})`}</dd>
                      </div>
                    ))}
                  </dl>
                  {feedbackSummary.tags.length ? <div className="mt-3 flex flex-wrap gap-2">{feedbackSummary.tags.map((tag) => (
                    <span key={tag.key} className="rounded-full border px-2.5 py-1 text-xs tabular-nums">{tag.label} · {tag.count} din n={feedbackSummary.responses} ({Math.round(tag.share * 100)}%)</span>
                  ))}</div> : <p className="mt-3 text-sm text-muted-foreground">Nicio etichetă înregistrată încă.</p>}
                </> : <p className="mt-3 text-sm leading-6 text-muted-foreground">Date insuficiente pentru dimensiuni și etichete: n={feedbackSummary.responses}, necesar n≥{FEEDBACK_AGGREGATE_FLOOR} răspunsuri. Până atunci nu afișăm medii pe dimensiuni, ca un singur răspuns să nu pară un tipar.</p>}
                {feedbackSummary.comments.length ? <div className="mt-2 divide-y">{feedbackSummary.comments.slice(0, 4).map((comment, index) => (
                  <figure key={index} className="py-3 text-sm">
                    <blockquote className="leading-6">„{comment.text}”</blockquote>
                    <figcaption className="mt-1 text-xs text-muted-foreground">{comment.at ? formatDate(comment.at) : 'Dată nespecificată'}{comment.rating ? ` · ${comment.rating}/5` : ''}</figcaption>
                  </figure>
                ))}</div> : <p className="mt-3 text-sm text-muted-foreground">Răspunsuri fără comentarii scrise.</p>}
                <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">Comentariile sunt afișate exact cum au fost înregistrate, fără numele sau datele de contact ale clientului. Dimensiunile și etichetele apar doar agregat, de la n≥{FEEDBACK_AGGREGATE_FLOOR}.</p>
              </> : <Empty message="Feedbackul apare după vizionările finalizate, fără numele sau datele de contact ale clientului." />}
              <h3 className="mt-5 border-t pt-4 text-sm font-medium">Pe anunțuri</h3>
              <ul className="mt-2 divide-y">
                {snapshot.properties.map((item) => {
                  const aggregate = feedbackByListing.find((entry) => entry.propertyId === item.id)
                  const isDemo = demoPropertyIds.has(item.id)
                  return <li key={item.id}>
                    <button type="button" onClick={() => setSelectedId(item.id)} className="flex min-h-11 w-full items-center justify-between gap-3 py-2 text-left text-sm">
                      <span className="min-w-0 truncate">{item.title}</span>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{isDemo ? 'suspect demo · exclus' : aggregate && aggregate.responses ? `n=${aggregate.responses}${aggregate.averageRating !== null ? ` · ${aggregate.averageRating.toFixed(1)}/5` : ''}${aggregate.sufficient ? '' : ' · date insuficiente'}` : 'n=0'}</span>
                    </button>
                  </li>
                })}
              </ul>
            </CardContent>
          </Card>

          <OfferAnalyticsCard
            selected={offerAnalytics}
            portfolio={portfolioOfferAnalytics}
            selectedIsDemo={selectedIsDemo}
            unavailable={snapshot.offersUnavailable}
            truncated={snapshot.offersTruncated}
          />

          <Card>
            <CardHeader className="pb-3"><div className="flex items-center justify-between"><CardTitle className="flex items-center gap-2 text-base"><FileWarning className="h-4 w-4 text-primary" /> Documente din toate dosarele</CardTitle><Badge variant={missingDocuments.length ? 'destructive' : 'secondary'}>{missingDocuments.length} de rezolvat</Badge></div></CardHeader>
            <CardContent className="space-y-2">{requirements.length ? requirements.slice(0, 6).map((item) => <div key={String(item.id)} className="flex items-center gap-3 border-b py-3 last:border-0"><ClipboardCheck className={`h-4 w-4 shrink-0 ${['APPROVED', 'WAIVED'].includes(String(item.status)) ? 'text-emerald-500' : 'text-amber-500'}`} /><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{String(item.label)}</p><p className="text-xs text-muted-foreground">{getStatusLabel(item.status)}</p></div></div>) : <Empty message="Cerințele apar automat după prima vizionare." />}<Button variant="outline" className="mt-2 w-full" onClick={openSelectedDocuments}>Alege dosarul pentru documente</Button></CardContent>
          </Card>
        </div>

        <section id="owner-stale" aria-label="Anunțuri învechite" className="scroll-mt-36 border-y py-6">
          <h2 className="text-lg font-semibold">Anunțuri învechite</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">Publicate de cel puțin {STALE_AFTER_DAYS} de zile și fără cereri sau vizionări înregistrate în ultimele 30 de zile, ordonate după vechime și lipsa interesului. Nu există promovare plătită; acțiunile sunt revizuirea prețului, fotografiilor și completarea anunțului.</p>
          {staleQueue.length ? <div className="mt-4 divide-y">
            {staleQueue.map(({ property: item, assessment, activity }) => {
              const itemAnalysis = analyzeOwnerProperty(item, snapshot.comparables)
              const galleryCount = Array.isArray(item.gallery_urls) ? item.gallery_urls.length : 0
              const actions = [
                itemAnalysis.position === 'above-quartiles' ? 'Revizuiește prețul: este peste intervalul comparabilelor' : null,
                galleryCount < 5 ? `Adaugă fotografii (acum ${galleryCount})` : null,
                listingQuality(item).score < 70 ? `Completează anunțul (calitate ${listingQuality(item).score}/100)` : null,
                'Reconfirmă disponibilitatea și actualizează anunțul',
              ].filter(Boolean) as string[]
              return (
                <article key={item.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <h3 className="font-medium">{item.title}</h3>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">{assessment.reasons.join(' · ')}</p>
                    <p className="mt-1 text-xs tabular-nums text-muted-foreground">Ultimele 30 de zile: {activity.views} vizualizări · {activity.favorites} favorite · {activity.inquiries} cereri · {activity.viewings} vizionări</p>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{actions.map((action) => <li key={action}>{action}</li>)}</ul>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => { setSelectedId(item.id); scrollToOwnerSection('owner-pricing') }}>Vezi prețul</Button>
                    <Button size="sm" onClick={() => navigateTo('proprietatile-mele')}>Editează</Button>
                  </div>
                </article>
              )
            })}
          </div> : <p className="mt-4 text-sm text-muted-foreground">Niciun anunț publicat nu îndeplinește criteriul de învechire în acest moment.</p>}
        </section>

        <Card>
          <CardHeader className="pb-3"><div className="flex items-center justify-between"><CardTitle className="flex items-center gap-2 text-base"><Activity className="h-4 w-4 text-primary" /> Activitatea agentului</CardTitle><Button variant="ghost" size="sm" onClick={openSelectedDeal}>Alege tranzacția</Button></div></CardHeader>
          <CardContent><p className="mb-4 text-sm text-muted-foreground">Activitate pentru această proprietate din ultimele 40 de evenimente ale portofoliului. Pentru istoricul complet, alege tranzacția.</p>{events.length ? <div className="grid gap-3 md:grid-cols-2">{events.slice(0, 6).map((event) => <div key={String(event.id)} className="flex items-start gap-3 border-b py-3"><div className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-primary" /><div><p className="text-sm font-medium">{ownerEventSummary(event.summary)}</p><p className="mt-1 text-xs text-muted-foreground">{formatDate(event.created_at)}</p></div></div>)}</div> : <Empty message="Nu există evenimente pentru această proprietate în activitatea recentă a portofoliului." />}</CardContent>
        </Card>
        <AccountHelp title="Etapele vânzării și recomandări"><OwnerJourneyPanel journey={ownerJourney} onAction={handleOwnerPriority} /></AccountHelp>
      </main>
    </div>
  )
}

function OwnerJourneyPanel({ journey, onAction }: { journey: OwnerDashboardJourney; onAction: (target: OwnerDashboardActionTarget) => void }) {
  return <div className="divide-y">{journey.stages.map(stage => <div key={stage.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"><div><h3 className="font-medium">{stage.title}</h3><p className="mt-1 max-w-2xl text-sm text-muted-foreground">{stage.description}</p></div><Button variant="outline" className="shrink-0" onClick={() => onAction(stage.target)}>{stage.value}<ArrowRight className="ml-2 h-4 w-4" /></Button></div>)}</div>
}

function OwnerPriorityPanel({ priority, onAction }: { priority: ReturnType<typeof getOwnerDashboardPriority>; onAction: (target: OwnerDashboardActionTarget) => void }) {
  return <section aria-label="Următorul pas recomandat" className="flex flex-col gap-4 rounded-xl bg-muted/60 p-5 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-lg font-semibold">{priority.guidance.title}</h2><p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">{priority.guidance.description}</p></div><Button className="h-auto min-h-11 shrink-0 whitespace-normal py-2 sm:max-w-60" onClick={() => onAction(priority.guidance.target)}>{priority.guidance.actionLabel}<ArrowRight className="ml-2 h-4 w-4 shrink-0" /></Button></section>
}

function sumMetrics(metrics: PropertyMetric[]) {
  return metrics.reduce((totals, item) => ({ views: totals.views + item.views, favorites: totals.favorites + item.favorites, inquiries: totals.inquiries + item.inquiries, viewings: totals.viewings + item.viewings }), { views: 0, favorites: 0, inquiries: 0, viewings: 0 })
}

function ratio(part: number, total: number, suffix: string) {
  return total ? `${(part / total * 100).toFixed(1)}% ${suffix}` : `0% ${suffix}`
}

function MetricChart({ metrics }: { metrics: PropertyMetric[] }) {
  const days = Array.from({ length: 14 }, (_, index) => {
    const date = new Date()
    date.setUTCDate(date.getUTCDate() - (13 - index))
    const key = date.toISOString().slice(0, 10)
    const row = metrics.find(item => item.metric_date === key)
    return { key, label: new Intl.DateTimeFormat('ro-RO', { day: '2-digit', month: 'short', timeZone: 'UTC' }).format(date), views: row?.views || 0, interest: (row?.favorites || 0) + (row?.inquiries || 0) }
  })
  const max = Math.max(1, ...days.map(day => Math.max(day.views, day.interest)))
  const total = days.reduce((sum, day) => sum + day.views, 0)
  return <div>
    <p className="mb-4 text-sm text-muted-foreground">{total} vizualizări în perioada afișată. Acțiuni = favorite și cereri.</p>
    {days.some(day => day.views > 0 || day.interest > 0) ? <><div aria-hidden="true" className="flex h-40 items-end gap-1 sm:h-56 sm:gap-2">{days.map(day => <div key={day.key} className="flex h-full flex-1 items-end justify-center gap-0.5"><div className="w-1/2 rounded-t bg-primary/35" style={{ height: `${day.views / max * 100}%` }} /><div className="w-1/2 rounded-t bg-primary" style={{ height: `${day.interest / max * 100}%` }} /></div>)}</div>
    <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground"><span>{days[0]?.label}</span><div className="flex gap-4"><span className="flex items-center gap-1"><i className="h-2 w-2 rounded-sm bg-primary/35" />Vizualizări</span><span className="flex items-center gap-1"><i className="h-2 w-2 rounded-sm bg-primary" />Acțiuni</span></div><span>{days[13]?.label}</span></div></> : <p className="border-y py-5 text-sm text-muted-foreground">Nu sunt înregistrate vizualizări sau acțiuni în aceste 14 zile.</p>}
    <details className="mt-5 border-t pt-3"><summary className="cursor-pointer rounded text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Vezi valorile pe zile</summary><table className="mt-3 w-full text-left text-sm tabular-nums"><caption className="sr-only">Interesul zilnic pentru anunț</caption><thead><tr className="border-b"><th scope="col" className="py-2">Data</th><th scope="col" className="py-2 text-right">Vizualizări</th><th scope="col" className="py-2 text-right">Acțiuni</th></tr></thead><tbody>{days.map(day => <tr key={day.key} className="border-b last:border-0"><th scope="row" className="py-2 font-normal">{day.label}</th><td className="text-right">{day.views}</td><td className="text-right">{day.interest}</td></tr>)}</tbody></table></details>
  </div>
}

function QueueCount({ label, value, detail, onClick }: { label: string; value: number; detail: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
    <p className="text-sm font-medium">{label}</p>
    <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
    <p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p>
  </button>
}

function MetricCard({ icon: Icon, label, value, detail }: { icon: React.ElementType; label: string; value: number; detail: string }) {
  return <div><p className="flex items-center gap-2 text-sm font-medium"><Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />{label}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p><p className="mt-1 text-xs text-muted-foreground">{detail}</p></div>
}

function Empty({ message }: { message: string }) { return <div className="rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground">{message}</div> }

function StateBlock({ icon: Icon, title, description, action }: { icon: React.ElementType; title: string; description: string; action?: React.ReactNode }) {
  return <div className="mx-auto flex min-h-[65vh] max-w-lg flex-col items-center justify-center px-4 text-center"><Icon className="h-11 w-11 text-primary" /><h1 className="mt-4 text-2xl font-bold">{title}</h1><p className="mt-2 text-sm text-muted-foreground">{description}</p>{action ? <div className="mt-5">{action}</div> : null}</div>
}
