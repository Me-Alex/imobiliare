'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { funnelConversionLabel, type FunnelStep } from '@/lib/funnel-analytics'

interface FunnelPayload {
  state: 'd1' | 'log-only' | 'unavailable'
  windowDays: number
  basis: string
  steps: FunnelStep[]
}

/**
 * Admin funnel view (Phase 87): aggregate counts with denominators and
 * basis stated. Null counts (no D1) render as unknown, never zero.
 */
export function FunnelPanel({ accessToken }: { accessToken: string }) {
  const [payload, setPayload] = useState<FunnelPayload | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!accessToken) return
    let active = true
    fetch('/api/admin/funnel', { headers: { Authorization: `Bearer ${accessToken}` } })
      .then(async (response) => {
        if (!response.ok) throw new Error('funnel')
        return (await response.json()) as FunnelPayload
      })
      .then((data) => { if (active) setPayload(data) })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [accessToken, attempt])

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Pâlnie de conversie (ultimele {payload?.windowDays ?? 30} de zile)</CardTitle>
        <CardDescription>
          {payload?.basis ??
            'Numărători agregate, numai cu consimțământ pentru statistici anonime; nu sunt persoane unice.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {failed ? (
          <p className="text-sm text-muted-foreground" role="status">
            Pâlnia nu a putut fi încărcată — nu înseamnă zero evenimente.{' '}
            <Button variant="link" className="min-h-11 px-0"
              onClick={() => { setFailed(false); setAttempt((v) => v + 1) }}>
              Reîncearcă
            </Button>
          </p>
        ) : !payload ? (
          <p className="text-sm text-muted-foreground" role="status">Se încarcă pâlnia…</p>
        ) : payload.state !== 'd1' ? (
          <p className="text-sm text-muted-foreground" role="status">
            {payload.state === 'unavailable'
              ? 'Agregatul pâlniei nu a putut fi citit din D1 — valorile sunt necunoscute, nu zero.'
              : 'Fără legătura D1, evenimentele pâlniei nu sunt stocate agregat — valorile sunt necunoscute, nu zero.'}
          </p>
        ) : (
          <ol className="space-y-2 text-sm">
            {payload.steps.map((step, index) => (
              <li key={step.event} className="flex flex-wrap items-baseline gap-x-3 border-b border-border/60 pb-2 last:border-0">
                <span className="font-medium">{index + 1}. {step.label}</span>
                <span className="tabular-nums text-muted-foreground">{funnelConversionLabel(step)}</span>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  )
}
