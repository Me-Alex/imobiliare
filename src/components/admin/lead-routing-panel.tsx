'use client'

import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Route, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import type {
  AdminDashboardData,
  AdminLeadRow,
  AdminUserRow,
} from '@/lib/admin-dashboard'
import {
  evaluateLeadRouting,
  leadRoutingReasonLabel,
  validateLeadRoutingConfig,
  LEAD_ROUTING_MAX_RULES,
  LEAD_ROUTING_MIGRATION_FILE,
  LEAD_ROUTING_OUTCOME_LABELS,
  LEAD_ROUTING_STRATEGIES,
  LEAD_ROUTING_STRATEGY_DESCRIPTIONS,
  LEAD_ROUTING_STRATEGY_LABELS,
  type LeadRoutingCandidate,
  type LeadRoutingConfig,
  type LeadRoutingRule,
  type LeadRoutingStrategy,
} from '@/lib/lead-routing'
import { formatDate } from '@/views/admin/admin-shared'

/**
 * Lead routing rules (Phase 63), admin settings.
 *
 * Honesty contract:
 * - Pre-migration (schemaAvailable=false) the panel says the rules are
 *   not active, the form is disabled and nothing can be "saved": the
 *   database still runs the historical hardcoded assignment.
 * - The preview is a simulation over the loaded window only; it never
 *   assigns anything. The database evaluates and audit-logs the real
 *   decision at insert / admin-reassign time.
 * - Workload counts come from the bounded leads window loaded by the
 *   dashboard and are labelled with that bound; they can understate
 *   the full-table load the database sees.
 * - Availability/conversion are stored scores, not measurements.
 */

type LeadRoutingState = NonNullable<AdminDashboardData['leadRouting']>

interface LeadRoutingPanelProps {
  routing: LeadRoutingState
  leads: AdminLeadRow[]
  users: AdminUserRow[]
  busy: boolean
  onSave: (config: LeadRoutingConfig) => void
}

const TERMINAL = new Set(['WON', 'CLOSED', 'LOST'])

function numberOrNull(value: string): number | null {
  if (value.trim() === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export function LeadRoutingPanel({ routing, leads, users, busy, onSave }: LeadRoutingPanelProps) {
  const [draft, setDraft] = useState<LeadRoutingConfig>(routing.config)
  const [previewLeadId, setPreviewLeadId] = useState<string>('')
  const savedJson = useMemo(() => JSON.stringify(routing.config), [routing.config])

  // Draft resets when the saved config changes because the parent
  // remounts this panel with key={saved config JSON}.
  const validation = useMemo(() => validateLeadRoutingConfig(draft), [draft])
  const dirty = JSON.stringify(draft) !== savedJson
  const editable = routing.schemaAvailable && !busy

  const userName = useMemo(() => {
    const map = new Map<string, string>()
    for (const user of users) {
      map.set(user.id, user.full_name || user.name || user.email || user.id.slice(0, 8))
    }
    return map
  }, [users])

  const leadName = useMemo(() => {
    const map = new Map<string, string>()
    for (const lead of leads) map.set(lead.id, lead.name)
    return map
  }, [leads])

  const activeCountByAgent = useMemo(() => {
    const map = new Map<string, number>()
    for (const lead of leads) {
      if (!lead.agent_id || TERMINAL.has(lead.status)) continue
      map.set(lead.agent_id, (map.get(lead.agent_id) ?? 0) + 1)
    }
    return map
  }, [leads])

  const candidates = useMemo<LeadRoutingCandidate[]>(
    () => routing.serviceAreas
      .filter((area) => area.active)
      .map((area) => ({
        agentId: area.agent_id,
        zone: area.zone,
        isPrimary: area.is_primary,
        availabilityScore: Number(area.availability_score) || 0,
        conversionScore: Number(area.conversion_score) || 0,
        activeLeadCount: activeCountByAgent.get(area.agent_id) ?? 0,
        maxActiveLeads: area.max_active_leads,
      })),
    [routing.serviceAreas, activeCountByAgent],
  )

  const unassignedLeads = useMemo(
    () => leads.filter((lead) => !lead.agent_id && !TERMINAL.has(lead.status)),
    [leads],
  )

  const latestDecisionByLead = useMemo(() => {
    const map = new Map<string, LeadRoutingState['decisions'][number]>()
    for (const decision of routing.decisions) {
      if (!map.has(decision.lead_id)) map.set(decision.lead_id, decision)
    }
    return map
  }, [routing.decisions])

  const previewLead = unassignedLeads.find((lead) => lead.id === previewLeadId) ?? unassignedLeads[0]
  const preview = previewLead && validation.ok
    ? evaluateLeadRouting(
      validation.config,
      {
        zone: previewLead.zone_interest ?? null,
        source: previewLead.source ?? null,
        score: previewLead.score ?? null,
      },
      candidates,
    )
    : null

  const updateRule = (index: number, patch: Partial<LeadRoutingRule>) => {
    setDraft((current) => ({
      ...current,
      rules: current.rules.map((rule, i) => (i === index ? { ...rule, ...patch } : rule)),
    }))
  }

  const moveRule = (index: number, delta: number) => {
    setDraft((current) => {
      const target = index + delta
      if (target < 0 || target >= current.rules.length) return current
      const rules = [...current.rules]
      const [moved] = rules.splice(index, 1)
      if (!moved) return current
      rules.splice(target, 0, moved)
      return { ...current, rules }
    })
  }

  const addRule = () => {
    setDraft((current) => {
      if (current.rules.length >= LEAD_ROUTING_MAX_RULES) return current
      let n = current.rules.length + 1
      while (current.rules.some((rule) => rule.id === `regula-${n}`)) n += 1
      return {
        ...current,
        rules: [...current.rules, {
          id: `regula-${n}`,
          name: `Regula ${n}`,
          enabled: true,
          zone: null,
          source: null,
          minScore: null,
          maxScore: null,
          strategy: 'zone_first',
          requireZoneMatch: false,
          respectCapacity: true,
        }],
      }
    })
  }

  const workloadAgents = useMemo(() => {
    const byAgent = new Map<string, { zones: string[]; capacity: number }>()
    for (const area of routing.serviceAreas) {
      if (!area.active) continue
      const entry = byAgent.get(area.agent_id) ?? { zones: [], capacity: area.max_active_leads }
      entry.zones.push(area.zone)
      entry.capacity = Math.max(entry.capacity, area.max_active_leads)
      byAgent.set(area.agent_id, entry)
    }
    return [...byAgent.entries()].sort((a, b) =>
      (userName.get(a[0]) ?? a[0]).localeCompare(userName.get(b[0]) ?? b[0], 'ro'))
  }, [routing.serviceAreas, userName])

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Route className="h-5 w-5 text-primary" />
          Reguli de rutare a solicitărilor
          {routing.schemaAvailable ? (
            <Badge variant={draft.enabled ? 'secondary' : 'outline'}>
              {draft.enabled ? 'Rutare activă' : 'Rutare dezactivată'}
            </Badge>
          ) : (
            <Badge variant="outline">Reguli neactive</Badge>
          )}
        </CardTitle>
        <CardDescription>
          Prima regulă activă care se potrivește (zonă, sursă, bandă de scor) alege agentul
          după strategia ei. Fiecare decizie reală este înregistrată mai jos cu regula și
          motivul; o solicitare fără agent eligibil rămâne explicit fără agent, cu motiv.
          Repartizarea automată nu contează ca prim răspuns.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {!routing.schemaAvailable ? (
          <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
            Regulile configurabile nu sunt încă active și nu pot fi salvate: migrarea Phase 63
            ({LEAD_ROUTING_MIGRATION_FILE}) nu este aplicată în Supabase. Până atunci baza de
            date folosește repartizarea istorică fixă (zonă, arie principală, scoruri stocate,
            încărcare), fără jurnal de decizii.
          </p>
        ) : routing.configSource === 'invalid' ? (
          <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
            Configurația stocată este invalidă ({routing.configErrors.join(' ')}) Rutarea nu
            repartizează nimic până la salvarea unei configurații valide; deciziile sunt
            înregistrate cu motivul „configurație invalidă”.
          </p>
        ) : routing.configSource === 'default' ? (
          <p className="text-sm text-muted-foreground">
            Nu există încă o configurație salvată; se aplică regula implicită istorică afișată
            mai jos. Salvarea o stochează explicit.
          </p>
        ) : null}

        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={draft.enabled}
            disabled={!editable}
            onChange={(event) => setDraft((current) => ({ ...current, enabled: event.target.checked }))}
          />
          Rutare automată activă (dezactivată = solicitările noi rămân fără agent, cu motiv înregistrat)
        </label>

        <div className="space-y-3">
          {draft.rules.map((rule, index) => (
            <div key={`${rule.id}-${index}`} className="space-y-3 rounded-xl border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">#{index + 1}</Badge>
                <Input
                  aria-label={`Numele regulii ${index + 1}`}
                  className="h-9 w-56"
                  value={rule.name}
                  disabled={!editable}
                  onChange={(event) => updateRule(index, { name: event.target.value })}
                />
                <Input
                  aria-label={`Id-ul regulii ${index + 1}`}
                  className="h-9 w-36 font-mono text-xs"
                  value={rule.id}
                  disabled={!editable}
                  onChange={(event) => updateRule(index, { id: event.target.value })}
                />
                <label className="flex items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={rule.enabled}
                    disabled={!editable}
                    onChange={(event) => updateRule(index, { enabled: event.target.checked })}
                  />
                  Activă
                </label>
                <span className="ml-auto flex gap-1">
                  <Button type="button" variant="ghost" size="icon" aria-label="Mută regula mai sus" disabled={!editable || index === 0} onClick={() => moveRule(index, -1)}>
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" aria-label="Mută regula mai jos" disabled={!editable || index === draft.rules.length - 1} onClick={() => moveRule(index, 1)}>
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Șterge regula"
                    disabled={!editable}
                    onClick={() => setDraft((current) => ({ ...current, rules: current.rules.filter((_, i) => i !== index) }))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="grid gap-1 text-xs font-medium">
                  Zonă (gol = orice zonă)
                  <Input className="h-9" value={rule.zone ?? ''} disabled={!editable} placeholder="ex. pipera"
                    onChange={(event) => updateRule(index, { zone: event.target.value.trim() ? event.target.value : null })} />
                </label>
                <label className="grid gap-1 text-xs font-medium">
                  Sursă (gol = orice sursă)
                  <Input className="h-9" value={rule.source ?? ''} disabled={!editable} placeholder="ex. portal"
                    onChange={(event) => updateRule(index, { source: event.target.value.trim() ? event.target.value : null })} />
                </label>
                <label className="grid gap-1 text-xs font-medium">
                  Scor minim (gol = fără)
                  <Input className="h-9 tabular-nums" type="number" value={rule.minScore ?? ''} disabled={!editable}
                    onChange={(event) => updateRule(index, { minScore: numberOrNull(event.target.value) })} />
                </label>
                <label className="grid gap-1 text-xs font-medium">
                  Scor maxim (gol = fără)
                  <Input className="h-9 tabular-nums" type="number" value={rule.maxScore ?? ''} disabled={!editable}
                    onChange={(event) => updateRule(index, { maxScore: numberOrNull(event.target.value) })} />
                </label>
                <label className="grid gap-1 text-xs font-medium sm:col-span-2">
                  Strategie
                  <select
                    className="h-9 rounded-md border bg-background px-2 text-sm font-normal"
                    value={rule.strategy}
                    disabled={!editable}
                    onChange={(event) => updateRule(index, { strategy: event.target.value as LeadRoutingStrategy })}
                  >
                    {LEAD_ROUTING_STRATEGIES.map((strategy) => (
                      <option key={strategy} value={strategy}>{LEAD_ROUTING_STRATEGY_LABELS[strategy]}</option>
                    ))}
                  </select>
                </label>
                <label className="flex items-end gap-1.5 pb-1 text-sm">
                  <input type="checkbox" className="h-4 w-4" checked={rule.requireZoneMatch} disabled={!editable}
                    onChange={(event) => updateRule(index, { requireZoneMatch: event.target.checked })} />
                  Cere zonă exactă
                </label>
                <label className="flex items-end gap-1.5 pb-1 text-sm">
                  <input type="checkbox" className="h-4 w-4" checked={rule.respectCapacity} disabled={!editable}
                    onChange={(event) => updateRule(index, { respectCapacity: event.target.checked })} />
                  Respectă capacitatea
                </label>
              </div>
              <p className="text-xs text-muted-foreground">{LEAD_ROUTING_STRATEGY_DESCRIPTIONS[rule.strategy]}</p>
            </div>
          ))}
          {draft.rules.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nicio regulă: nicio solicitare nu va fi repartizată automat (motiv înregistrat:
              nicio regulă nu se potrivește).
            </p>
          ) : null}
        </div>

        {!validation.ok ? (
          <ul className="list-disc space-y-1 pl-5 text-sm text-destructive">
            {validation.errors.map((error) => <li key={error}>{error}</li>)}
          </ul>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={!editable || draft.rules.length >= LEAD_ROUTING_MAX_RULES} onClick={addRule}>
            <Plus className="mr-1.5 h-4 w-4" /> Adaugă regulă
          </Button>
          <Button
            type="button"
            disabled={!editable || !validation.ok || !dirty}
            onClick={() => { if (validation.ok) onSave(validation.config) }}
          >
            Salvează regulile
          </Button>
          {dirty && routing.schemaAvailable ? (
            <span className="self-center text-xs text-muted-foreground">
              Modificări nesalvate — nu se aplică până la salvare.
            </span>
          ) : null}
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold">
            Solicitare fără agent în fereastra încărcată (n={unassignedLeads.length} din n={leads.length} încărcate)
          </h3>
          {unassignedLeads.length === 0 ? (
            <p className="text-sm text-muted-foreground">Niciuna în fereastra încărcată.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {unassignedLeads.slice(0, 10).map((lead) => {
                const decision = latestDecisionByLead.get(lead.id)
                return (
                  <li key={lead.id} className="flex flex-wrap gap-x-2">
                    <span className="font-medium">{lead.name}</span>
                    <span className="text-muted-foreground">
                      {decision
                        ? `${LEAD_ROUTING_OUTCOME_LABELS[decision.outcome] ?? decision.outcome}: ${leadRoutingReasonLabel(decision.reason)}${decision.rule_name ? ` (regula „${decision.rule_name}”)` : ''}`
                        : 'fără decizie de rutare înregistrată în ultimele 30 (pre-migrare sau neevaluată)'}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
          {previewLead && preview ? (
            <div className="rounded-lg border border-dashed p-3 text-sm">
              <label className="grid max-w-sm gap-1 text-xs font-medium">
                Previzualizare pentru o solicitare fără agent (simulare, nu repartizează nimic)
                <select
                  className="h-9 rounded-md border bg-background px-2 text-sm font-normal"
                  value={previewLead.id}
                  onChange={(event) => setPreviewLeadId(event.target.value)}
                >
                  {unassignedLeads.map((lead) => (
                    <option key={lead.id} value={lead.id}>{lead.name}</option>
                  ))}
                </select>
              </label>
              <p className="mt-2">
                {preview.outcome === 'assigned' && preview.agentId
                  ? <>Ar fi repartizată lui <strong>{userName.get(preview.agentId) ?? preview.agentId.slice(0, 8)}</strong>. </>
                  : <>Ar rămâne <strong>fără agent</strong>. </>}
                {preview.explanation}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Simulare pe fereastra încărcată (n={leads.length} solicitări, n={candidates.length} arii
                active); încărcarea reală din baza de date poate diferi, iar decizia reală este cea
                înregistrată la creare sau la repartizarea manuală din CRM.
              </p>
            </div>
          ) : null}
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Încărcare agenți (din fereastra încărcată)</h3>
          {workloadAgents.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Niciun agent cu arie de acoperire activă în datele încărcate (n=0) — rutarea nu are
              pe cine alege.
            </p>
          ) : (
            <ul className="space-y-1 text-sm tabular-nums">
              {workloadAgents.map(([agentId, entry]) => (
                <li key={agentId} className="flex flex-wrap gap-x-2">
                  <span className="font-medium">{userName.get(agentId) ?? agentId.slice(0, 8)}</span>
                  <span className="text-muted-foreground">
                    {activeCountByAgent.get(agentId) ?? 0}/{entry.capacity} lead-uri active în fereastră
                    {' · '}zone: {entry.zones.join(', ')}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            Numărătorile sunt din cele n={leads.length} solicitări încărcate de panou (limită 200),
            deci pot subestima încărcarea totală; capacitatea este cea stocată pe aria de acoperire.
          </p>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold">
            Decizii recente de rutare (n={routing.decisions.length}, ultimele 30)
          </h3>
          {!routing.schemaAvailable ? (
            <p className="text-sm text-muted-foreground">
              Jurnalul de decizii nu există încă (migrarea neaplicată) — repartizările istorice nu
              au motiv înregistrat.
            </p>
          ) : routing.decisions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nicio decizie înregistrată încă; prima solicitare nouă sau repartizare din CRM o va crea.
            </p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {routing.decisions.map((decision) => (
                <li key={decision.id} className="flex flex-wrap gap-x-2">
                  <span className="text-muted-foreground">{formatDate(decision.created_at)}</span>
                  <span className="font-medium">{leadName.get(decision.lead_id) ?? `solicitare ${decision.lead_id.slice(0, 8)}`}</span>
                  <Badge variant="outline">{LEAD_ROUTING_OUTCOME_LABELS[decision.outcome] ?? decision.outcome}</Badge>
                  <span className="text-muted-foreground">
                    {leadRoutingReasonLabel(decision.reason)}
                    {decision.rule_name ? ` · regula „${decision.rule_name}”` : ''}
                    {decision.agent_id ? ` · agent: ${userName.get(decision.agent_id) ?? decision.agent_id.slice(0, 8)}` : ''}
                    {decision.candidate_count !== null && decision.eligible_count !== null
                      ? ` · n=${decision.eligible_count} eligibili din n=${decision.candidate_count} candidați`
                      : ''}
                    {decision.trigger_source === 'insert' ? ' · la creare' : ' · repartizare admin'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
