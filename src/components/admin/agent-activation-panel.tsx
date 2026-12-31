'use client'

import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { AgentActivationReport } from '@/lib/agent-activation'

/**
 * Agent activation checklist (Phase 80), admin settings.
 *
 * Read-only report over real rows: who opted into a public profile,
 * who declared availability/service areas, and which platform schemas
 * are still unapplied (unknown, not zero). No agent, window, or
 * opt-in is invented; an empty list says so. Listing/lead counts come
 * from the dashboard's bounded windows and are labelled as such.
 */

const VERDICT_LABELS: Record<AgentActivationReport['agents'][number]['verdict'], string> = {
  activated: 'Activat',
  partial: 'Parțial',
  'not-started': 'Neînceput',
  inactive: 'Cont inactiv',
}

const STATE_LABELS = { done: '✓', missing: '—', unknown: '?' } as const

export function AgentActivationPanel({ report }: { report: AgentActivationReport }) {
  const { summary, platform } = report
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Activare agenți</CardTitle>
        <CardDescription>
          Cine e efectiv activat, din date reale: profil public opt-in, disponibilitate
          declarată, arii de serviciu. Nimic nu e presupus — stările necunoscute înseamnă
          schemă neaplicată, nu zero.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{summary.total} agenți/admini în fereastra încărcată</Badge>
          <Badge variant="outline">{summary.activated} activați</Badge>
          <Badge variant="outline">{summary.partial} parțial</Badge>
          <Badge variant="outline">{summary.notStarted} neîncepuți</Badge>
          <Badge variant="outline">{summary.optedIn} cu profil public</Badge>
          <Badge variant="outline">{summary.withAvailability} cu disponibilitate</Badge>
        </div>

        <ul className="space-y-1 text-xs text-muted-foreground">
          <li>
            Profiluri publice: {platform.publicProfileSchemaAvailable
              ? 'schema aplicată; opt-in rămâne decizia fiecărui agent.'
              : 'schema NU e aplicată (migrarea #10) — opt-in necunoscut, /agenti arată starea neactivată.'}
          </li>
          <li>
            Disponibilitate: {platform.availabilitySchemaAvailable
              ? 'schema aplicată; sloturile se generează doar din ferestre declarate.'
              : 'schema NU e aplicată (migrarea #8) — ferestre necunoscute, fără sloturi generate.'}
          </li>
          <li>
            SLA prim răspuns: {platform.leadSlaSchemaAvailable
              ? `țintă configurată ${platform.leadResponseTargetMinutes} minute.`
              : 'schema NU e aplicată (migrarea #5); termenul nu se înregistrează încă.'}
          </li>
        </ul>

        {report.agents.length === 0 ? (
          <p className="rounded-xl border border-dashed p-3 text-sm text-muted-foreground">
            Niciun cont AGENT/ADMIN în datele încărcate. Agenții apar aici după ce conturile
            reale sunt create și li se atribuie rolul — panoul nu inventează agenți.
          </p>
        ) : (
          <ul className="space-y-3">
            {report.agents.map((agent) => (
              <li key={agent.id} className="rounded-xl border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">
                    {agent.name}{' '}
                    <span className="text-xs font-normal text-muted-foreground">
                      {agent.role} · {agent.assignedListings} anunțuri atribuite ·{' '}
                      {agent.openLeads} lead-uri deschise (ferestrele încărcate)
                    </span>
                  </p>
                  <Badge variant={agent.verdict === 'activated' ? 'default' : 'outline'}>
                    {VERDICT_LABELS[agent.verdict]}
                  </Badge>
                </div>
                <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                  {agent.items.map((item) => (
                    <li key={item.id}>
                      <span aria-hidden="true">{STATE_LABELS[item.state]}</span>{' '}
                      <span className="font-medium text-foreground">{item.label}:</span>{' '}
                      {item.detail}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
