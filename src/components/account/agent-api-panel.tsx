'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, KeyRound, Loader2, ShieldCheck, Trash2, Webhook } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/contexts/auth-context'
import {
  API_KEY_EXPIRY_DAYS,
  API_KEY_HONESTY,
  API_SCOPES,
  API_SCOPE_LABELS,
  WEBHOOK_DISPATCH_HONESTY,
  WEBHOOK_EVENTS,
  WEBHOOK_EVENT_LABELS,
  type ApiKeyInfo,
  type ApiScope,
  type WebhookEvent,
  type WebhookInfo,
} from '@/lib/agent-api'

/**
 * Agent API keys + webhooks panel (Phase 48), Profil → API și
 * webhook-uri (AGENT/ADMIN). Raw keys and signing secrets are shown
 * exactly once after creation and kept only in component state until
 * dismissed — never in localStorage. Pre-migration the API answers
 * 503 and the panel shows the not-activated state with no fake save.
 * Automatic webhook event dispatch is not active yet; only the
 * manual signed test ping delivers, and its real result is shown.
 */

const SELECT_CLASS = 'mt-2 h-11 w-full rounded-md border bg-background px-3 text-base'

type LoadState = 'loading' | 'ready' | 'unavailable' | 'error'

interface PingResult {
  delivered: boolean
  statusCode: number | null
  errorKind: string | null
  durationMs: number
  recorded: boolean
}

function formatDate(value: string | null): string {
  if (!value) return 'niciodată'
  const date = new Date(value)
  return Number.isFinite(date.getTime())
    ? date.toLocaleDateString('ro-RO', { day: 'numeric', month: 'short', year: 'numeric' })
    : value
}

export function AgentApiPanel() {
  const { session } = useAuth()
  const token = session?.access_token
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [keys, setKeys] = useState<ApiKeyInfo[]>([])
  const [webhooks, setWebhooks] = useState<WebhookInfo[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [copied, setCopied] = useState('')

  const [keyName, setKeyName] = useState('')
  const [keyScopes, setKeyScopes] = useState<ApiScope[]>(['listings:read'])
  const [keyExpiryDays, setKeyExpiryDays] = useState<number>(90)
  const [freshKey, setFreshKey] = useState('')

  const [hookName, setHookName] = useState('')
  const [hookUrl, setHookUrl] = useState('')
  const [hookEvents, setHookEvents] = useState<WebhookEvent[]>(['ping'])
  const [freshSecret, setFreshSecret] = useState('')
  const [pingResults, setPingResults] = useState<Record<string, PingResult>>({})

  const call = useCallback(async (path: string, init?: RequestInit) => {
    if (!token) throw new Error('Sesiunea a expirat. Autentifică-te din nou.')
    const response = await fetch(path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(init?.headers ?? {}),
      },
    })
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>
    if (!response.ok) {
      const message = typeof body.error === 'string' ? body.error : `Eroare ${response.status}`
      const failure = new Error(message) as Error & { status?: number }
      failure.status = response.status
      throw failure
    }
    return body
  }, [token])

  const reload = useCallback(async () => {
    if (!token) return
    setLoadState('loading')
    try {
      const [keysBody, hooksBody] = await Promise.all([
        call('/api/agent-api/keys'),
        call('/api/agent-api/webhooks'),
      ])
      setKeys((keysBody.keys ?? []) as ApiKeyInfo[])
      setWebhooks((hooksBody.webhooks ?? []) as WebhookInfo[])
      setLoadState('ready')
    } catch (failure) {
      const status = (failure as Error & { status?: number }).status
      setLoadState(status === 503 ? 'unavailable' : 'error')
      setError(failure instanceof Error ? failure.message : 'Încărcarea a eșuat.')
    }
  }, [call, token])

  useEffect(() => { void reload() }, [reload])

  const run = async (label: string, action: () => Promise<void>) => {
    setBusy(label)
    setError('')
    try {
      await action()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Operațiunea a eșuat.')
    } finally {
      setBusy('')
    }
  }

  const copy = async (label: string, value: string) => {
    await navigator.clipboard.writeText(value)
    setCopied(label)
  }

  if (loadState === 'loading') {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Încărcăm cheile API și webhook-urile…
      </p>
    )
  }
  if (loadState === 'unavailable') {
    return (
      <div>
        <h2 className="text-xl font-semibold">API și webhook-uri</h2>
        <p role="status" className="mt-3 text-sm leading-relaxed text-muted-foreground">
          API-ul pentru agenți nu este activat încă pe server (migrarea nu a
          fost aplicată). Nu poți crea chei sau webhook-uri până atunci și
          nimic nu este salvat local ca substitut.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-10">
      <div>
        <h2 className="text-xl font-semibold">API și webhook-uri</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Chei API cu scopuri limitate pentru anunțurile și vizionările tale,
          plus webhook-uri semnate pentru sistemele tale (CRM etc.).
          Documentația endpoint-urilor este în <code>docs/agent-api.md</code> din
          repo. Limita API: 120 cereri/minut per cheie.
        </p>
        {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
        {loadState === 'error' && (
          <Button type="button" variant="outline" className="mt-3 min-h-11" onClick={() => void reload()}>
            Reîncearcă încărcarea
          </Button>
        )}
      </div>

      <section aria-labelledby="agent-api-keys-title">
        <h3 id="agent-api-keys-title" className="flex items-center gap-2 font-medium">
          <KeyRound className="h-4 w-4" aria-hidden="true" /> Chei API
        </h3>
        <p className="mt-2 flex gap-2 text-sm leading-relaxed text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {API_KEY_HONESTY}
        </p>

        {freshKey && (
          <div className="mt-4 rounded-md border border-primary/40 bg-primary/5 p-4">
            <p className="text-sm font-medium">Cheia ta nouă — copiaz-o acum, nu va mai fi afișată:</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 break-all rounded bg-background px-2 py-2 text-xs">{freshKey}</code>
              <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={() => void copy('key', freshKey)}>
                {copied === 'key' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                Copiază
              </Button>
              <Button type="button" variant="ghost" className="min-h-11" onClick={() => setFreshKey('')}>
                Am salvat-o
              </Button>
            </div>
          </div>
        )}

        {keys.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">Nu ai nicio cheie API.</p>
        ) : (
          <ul className="mt-4 divide-y border-y">
            {keys.map((key) => (
              <li key={key.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {key.name}{' '}
                    <span className="font-normal text-muted-foreground">
                      ({key.state === 'active' ? 'activă' : key.state === 'revoked' ? 'revocată' : 'expirată'})
                    </span>
                  </p>
                  <p className="mt-1 break-all text-xs text-muted-foreground">
                    <code>{key.keyPrefix}</code> · {key.scopes.join(', ')} · expiră {formatDate(key.expiresAt)}
                    {' '}· folosită ultima dată: {formatDate(key.lastUsedAt)}
                  </p>
                </div>
                {key.state === 'active' && (
                  <Button
                    type="button" variant="outline" className="min-h-11 gap-2"
                    disabled={busy === `revoke-${key.id}`}
                    onClick={() => void run(`revoke-${key.id}`, async () => {
                      await call(`/api/agent-api/keys/${key.id}`, { method: 'DELETE' })
                      await reload()
                    })}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" /> Revocă
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        <form
          className="mt-6 space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            void run('create-key', async () => {
              const body = await call('/api/agent-api/keys', {
                method: 'POST',
                body: JSON.stringify({ name: keyName, scopes: keyScopes, expiryDays: keyExpiryDays }),
              })
              setFreshKey(String(body.apiKey ?? ''))
              setKeyName('')
              await reload()
            })
          }}
        >
          <div>
            <Label htmlFor="api-key-name">Nume cheie (ex. CRM-ul meu)</Label>
            <Input id="api-key-name" value={keyName} onChange={(event) => setKeyName(event.target.value)} maxLength={80} required className="mt-2 min-h-11" />
          </div>
          <fieldset>
            <legend className="text-sm font-medium">Scopuri</legend>
            <div className="mt-2 space-y-2">
              {API_SCOPES.map((scope) => (
                <label key={scope} className="flex min-h-11 items-center gap-3 text-sm">
                  <input
                    type="checkbox" className="h-5 w-5"
                    checked={keyScopes.includes(scope)}
                    onChange={(event) => setKeyScopes((current) => event.target.checked
                      ? [...current, scope]
                      : current.filter((item) => item !== scope))}
                  />
                  <span><code>{scope}</code> — {API_SCOPE_LABELS[scope]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <Label htmlFor="api-key-expiry">Expiră după</Label>
            <select
              id="api-key-expiry" className={SELECT_CLASS} value={keyExpiryDays}
              onChange={(event) => setKeyExpiryDays(Number(event.target.value))}
            >
              {API_KEY_EXPIRY_DAYS.map((days) => (
                <option key={days} value={days}>{days} zile</option>
              ))}
            </select>
            <p className="mt-1 text-xs text-muted-foreground">
              Expirarea este obligatorie; nu există chei fără termen.
            </p>
          </div>
          <Button type="submit" className="min-h-11" disabled={busy === 'create-key' || keyScopes.length === 0}>
            {busy === 'create-key' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
            Creează cheia
          </Button>
        </form>
      </section>

      <section aria-labelledby="agent-webhooks-title" className="border-t pt-8">
        <h3 id="agent-webhooks-title" className="flex items-center gap-2 font-medium">
          <Webhook className="h-4 w-4" aria-hidden="true" /> Webhook-uri
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {WEBHOOK_DISPATCH_HONESTY} URL-ul trebuie să fie https public
          (port 443); adresele private/interne sunt respinse, iar
          redirectările nu sunt urmate.
        </p>

        {freshSecret && (
          <div className="mt-4 rounded-md border border-primary/40 bg-primary/5 p-4">
            <p className="text-sm font-medium">Secretul de semnare — copiază-l acum, nu va mai fi afișat:</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 break-all rounded bg-background px-2 py-2 text-xs">{freshSecret}</code>
              <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={() => void copy('secret', freshSecret)}>
                {copied === 'secret' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                Copiază
              </Button>
              <Button type="button" variant="ghost" className="min-h-11" onClick={() => setFreshSecret('')}>
                L-am salvat
              </Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Verifică antetul <code>X-HQS-Signature</code> (HMAC-SHA256 peste
              „timestamp.corp”) la fiecare livrare; detaliile sunt în documentație.
            </p>
          </div>
        )}

        {webhooks.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">Nu ai niciun webhook.</p>
        ) : (
          <ul className="mt-4 divide-y border-y">
            {webhooks.map((hook) => {
              const ping = pingResults[hook.id]
              return (
                <li key={hook.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">
                        {hook.name}{' '}
                        <span className="font-normal text-muted-foreground">
                          ({hook.isActive ? 'activ' : 'dezactivat'})
                        </span>
                      </p>
                      <p className="mt-1 break-all text-xs text-muted-foreground">
                        {hook.url} · {hook.events.join(', ')}
                      </p>
                    </div>
                    <Button
                      type="button" variant="outline" className="min-h-11"
                      disabled={busy === `ping-${hook.id}` || !hook.isActive}
                      onClick={() => void run(`ping-${hook.id}`, async () => {
                        const body = await call(`/api/agent-api/webhooks/${hook.id}/test`, { method: 'POST' })
                        setPingResults((current) => ({
                          ...current,
                          [hook.id]: body as unknown as PingResult,
                        }))
                      })}
                    >
                      {busy === `ping-${hook.id}` && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                      Trimite ping de test
                    </Button>
                    <Button
                      type="button" variant="outline" className="min-h-11 gap-2"
                      disabled={busy === `delete-${hook.id}`}
                      onClick={() => void run(`delete-${hook.id}`, async () => {
                        await call(`/api/agent-api/webhooks/${hook.id}`, { method: 'DELETE' })
                        await reload()
                      })}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" /> Șterge
                    </Button>
                  </div>
                  {ping && (
                    <p role="status" className="mt-2 text-sm text-muted-foreground">
                      {ping.delivered
                        ? `Livrat: serverul tău a răspuns ${ping.statusCode} în ${ping.durationMs} ms.`
                        : `Nelivrat: ${ping.statusCode ? `serverul tău a răspuns ${ping.statusCode}` : `eroare ${ping.errorKind ?? 'necunoscută'}`} (${ping.durationMs} ms). O singură încercare, fără reîncercări.`}
                      {!ping.recorded && ' Încercarea nu a putut fi înregistrată în jurnal.'}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        )}

        <form
          className="mt-6 space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            void run('create-hook', async () => {
              const body = await call('/api/agent-api/webhooks', {
                method: 'POST',
                body: JSON.stringify({ name: hookName, url: hookUrl, events: hookEvents }),
              })
              setFreshSecret(String(body.signingSecret ?? ''))
              setHookName('')
              setHookUrl('')
              await reload()
            })
          }}
        >
          <div>
            <Label htmlFor="webhook-name">Nume webhook</Label>
            <Input id="webhook-name" value={hookName} onChange={(event) => setHookName(event.target.value)} maxLength={80} required className="mt-2 min-h-11" />
          </div>
          <div>
            <Label htmlFor="webhook-url">URL https public</Label>
            <Input
              id="webhook-url" type="url" inputMode="url" placeholder="https://crm.exemplu.ro/webhook-hqs"
              value={hookUrl} onChange={(event) => setHookUrl(event.target.value)}
              maxLength={500} required className="mt-2 min-h-11"
            />
          </div>
          <fieldset>
            <legend className="text-sm font-medium">Evenimente</legend>
            <div className="mt-2 space-y-2">
              {WEBHOOK_EVENTS.map((eventName) => (
                <label key={eventName} className="flex min-h-11 items-center gap-3 text-sm">
                  <input
                    type="checkbox" className="h-5 w-5"
                    checked={hookEvents.includes(eventName)}
                    onChange={(event) => setHookEvents((current) => event.target.checked
                      ? [...current, eventName]
                      : current.filter((item) => item !== eventName))}
                  />
                  <span><code>{eventName}</code> — {WEBHOOK_EVENT_LABELS[eventName]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <Button type="submit" className="min-h-11" disabled={busy === 'create-hook' || hookEvents.length === 0}>
            {busy === 'create-hook' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
            Creează webhook-ul
          </Button>
        </form>
      </section>
    </div>
  )
}
