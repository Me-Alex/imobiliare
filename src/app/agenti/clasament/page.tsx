import type { Metadata } from 'next'
import Link from 'next/link'
import { PublicFooter, PublicHeader } from '@/components/public-chrome'
import { getAgentLeaderboardServer } from '@/lib/agent-leaderboard-server'
import {
  buildLeaderboard,
  MIN_AGENTS_FOR_RANKING,
  type MetricRanking,
} from '@/lib/agent-leaderboard'
import { agentRoleLabel } from '@/lib/public-agents'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Clasamentul agenților, pe indicatori separați | HQS Imobiliare',
  description:
    'Agenții cu profil public, clasați separat pe recenzii verificate, timp de răspuns, vizionări finalizate și anunțuri publicate — fiecare cu prag minim de eșantion și mărimea eșantionului afișată. Fără scor compozit.',
  alternates: { canonical: '/agenti/clasament' },
  openGraph: {
    title: 'Clasamentul agenților, pe indicatori separați | HQS Imobiliare',
    description:
      'Clasări separate pe indicatori reali, cu praguri minime de eșantion. Fără scor compozit, fără date inventate.',
    url: '/agenti/clasament',
    type: 'website',
  },
}

function MetricSection({ ranking }: { ranking: MetricRanking }) {
  const { metric, ranked, unranked, isRanking } = ranking
  return (
    <section aria-labelledby={`metric-${metric.id}`} className="mt-12">
      <h2
        id={`metric-${metric.id}`}
        className="font-display text-xl font-medium tracking-tight sm:text-2xl"
      >
        {metric.title}
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        {metric.methodology}
      </p>
      {isRanking ? (
        <ol className="mt-5 divide-y divide-border border-y border-border">
          {ranked.map((entry) => (
            <li
              key={entry.agent.slug}
              className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3"
            >
              <span className="w-10 shrink-0 font-display text-lg font-medium tabular-nums">
                {entry.rank}.
              </span>
              <span className="min-w-0 flex-1">
                <Link
                  href={`/agenti/${entry.agent.slug}`}
                  className="font-medium hover:underline"
                >
                  {entry.agent.name}
                </Link>
                <span className="block text-xs text-muted-foreground">
                  {agentRoleLabel(entry.agent.role)}
                  {entry.agent.companyName ? ` · ${entry.agent.companyName}` : ''}
                </span>
              </span>
              <span className="text-sm tabular-nums">
                <span className="font-medium">{entry.valueLabel}</span>{' '}
                <span className="text-muted-foreground">
                  (n={entry.sample} {metric.sampleNoun})
                </span>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-5 rounded-lg border border-dashed border-border bg-card p-5 text-sm leading-relaxed text-muted-foreground">
          Încă nu există o clasare pentru acest indicator: clasarea cere cel
          puțin {MIN_AGENTS_FOR_RANKING} agenți cu profil public peste pragul
          de {metric.floor} {metric.sampleNoun}. Nimeni nu este clasat pe un
          eșantion prea mic.
        </p>
      )}
      {unranked.length > 0 ? (
        <div className="mt-4">
          <h3 className="text-sm font-medium">Neclasați la acest indicator</h3>
          <ul className="mt-2 space-y-1.5 text-sm text-muted-foreground">
            {unranked.map((entry) => (
              <li key={entry.agent.slug}>
                <Link
                  href={`/agenti/${entry.agent.slug}`}
                  className="text-foreground hover:underline"
                >
                  {entry.agent.name}
                </Link>{' '}
                — {entry.reasonLabel}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}

export default async function AgentLeaderboardPage() {
  const { agents, unavailable } = await getAgentLeaderboardServer()
  const rankings = buildLeaderboard(agents)
  return (
    <>
      <PublicHeader />
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <p className="text-sm text-muted-foreground">
          <Link href="/agenti" className="hover:underline">
            Agenți
          </Link>{' '}
          / Clasament
        </p>
        <h1 className="mt-2 font-display text-3xl font-medium tracking-tight sm:text-4xl">
          Clasamentul agenților, pe indicatori separați
        </h1>
        <div className="mt-4 max-w-3xl space-y-3 leading-relaxed text-muted-foreground">
          <p>
            Apar aici numai agenții care și-au publicat profilul cu acordul
            lor explicit. Fiecare indicator este clasat separat, cu formula
            scrisă lângă clasare: nu există un scor compozit și nu declarăm
            un „cel mai bun agent”.
          </p>
          <p>
            Fiecare clasare cere un eșantion minim (n=), afișat pentru fiecare
            agent. Sub prag, agentul apare neclasat, cu motivul scris — nu îl
            clasăm pe câteva date. Egalitățile împart același loc. Datele de
            contact personale nu sunt publice, iar anunțurile demonstrative
            nu intră în niciun indicator.
          </p>
        </div>
        {unavailable ? (
          <p className="mt-10 rounded-lg border border-dashed border-border bg-card p-6 text-sm leading-relaxed text-muted-foreground">
            Clasamentul agenților nu este încă activat pe această instalare.
            Până la activare nu afișăm nicio clasare; profilele publice rămân
            disponibile în{' '}
            <Link href="/agenti" className="text-foreground hover:underline">
              lista agenților
            </Link>
            .
          </p>
        ) : agents.length === 0 ? (
          <p className="mt-10 rounded-lg border border-dashed border-border bg-card p-6 text-sm leading-relaxed text-muted-foreground">
            Niciun agent nu și-a publicat încă profilul, deci nu există pe
            cine clasa. Profilele și clasările apar numai după acordul
            explicit al fiecărui agent.
          </p>
        ) : (
          <>
            <p className="mt-8 text-sm tabular-nums text-muted-foreground">
              {agents.length}{' '}
              {agents.length === 1
                ? 'agent cu profil public'
                : 'agenți cu profil public'}{' '}
              intră în calcul; fiecare indicator își aplică propriul prag.
            </p>
            {rankings.map((ranking) => (
              <MetricSection key={ranking.metric.id} ranking={ranking} />
            ))}
          </>
        )}
      </main>
      <PublicFooter />
    </>
  )
}
