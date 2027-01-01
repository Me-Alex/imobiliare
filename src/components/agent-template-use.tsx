'use client'

import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/contexts/auth-context'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import {
  AGENT_TEMPLATES_MAX, TEMPLATE_PLACEHOLDERS, agentTemplateError,
  isAgentTemplatesMissingError, parseAgentTemplateRow, renderAgentTemplate,
  type AgentTemplate, type TemplateContext,
} from '@/lib/agent-templates'

/**
 * Agent response templates (Phase 112): own templates, placeholder
 * preview from the real lead/listing, copy or open own mail client.
 * Nothing is sent from here — the agent reviews and sends manually.
 */

type LoadState =
  | { state: 'ok'; templates: AgentTemplate[] }
  | { state: 'migration-pending' }
  | { state: 'error' }

async function loadTemplates(ownerId: string): Promise<LoadState> {
  const { data, error } = await supabase
    .from('agent_response_templates')
    .select('id,owner_id,title,body,created_at,updated_at')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false })
    .limit(AGENT_TEMPLATES_MAX)
  if (error) return { state: isAgentTemplatesMissingError(error) ? 'migration-pending' : 'error' }
  return {
    state: 'ok',
    templates: (data ?? []).map(parseAgentTemplateRow).filter((t): t is AgentTemplate => t !== null),
  }
}

export function AgentTemplateUse({
  context, leadEmail,
}: {
  context: TemplateContext
  leadEmail?: string | null
}) {
  const { user, profile } = useAuth()
  const queryClient = useQueryClient()
  const [selectedId, setSelectedId] = useState('')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const query = useQuery({
    queryKey: ['agent-response-templates', user?.id],
    queryFn: () => loadTemplates(user!.id),
    enabled: Boolean(user?.id) && isSupabaseConfigured,
    staleTime: 60 * 1000,
    retry: false,
  })
  const templates = query.data?.state === 'ok' ? query.data.templates : []
  const selected = templates.find((t) => t.id === selectedId) ?? templates[0]
  const effectiveContext = useMemo(
    () => ({ ...context, agentName: context.agentName ?? profile?.fullName }),
    [context, profile?.fullName],
  )
  const preview = useMemo(
    () => (selected ? renderAgentTemplate(selected.body, effectiveContext) : null),
    [selected, effectiveContext],
  )

  if (!user) return <p className="text-sm text-muted-foreground">Autentifică-te ca agent pentru șabloane de răspuns.</p>
  if (query.isLoading) return <p className="text-sm text-muted-foreground" role="status">Se încarcă șabloanele…</p>
  if (query.data?.state === 'migration-pending') {
    return (
      <p className="text-sm text-muted-foreground">
        Șabloanele de răspuns nu sunt încă activate în baza de date; nimic nu se salvează până atunci.
      </p>
    )
  }
  if (query.data?.state === 'error' || query.isError) {
    return <p className="text-sm text-muted-foreground">Șabloanele nu au putut fi încărcate acum.</p>
  }

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ['agent-response-templates', user?.id] })
  }

  async function handleCreate() {
    const validation = agentTemplateError(title, body)
    if (validation) { setError(validation); return }
    setBusy(true); setError('')
    const { error: insertError } = await supabase.from('agent_response_templates').insert({
      owner_id: user!.id, title: title.trim(), body: body.trim(),
    })
    setBusy(false)
    if (insertError) {
      setError(isAgentTemplatesMissingError(insertError)
        ? 'Șabloanele nu sunt încă activate în baza de date.'
        : 'Șablonul nu a putut fi salvat. Doar conturile de agent pot crea șabloane.')
      return
    }
    setTitle(''); setBody('')
    toast.success('Șablon salvat în contul tău.')
    await refresh()
  }

  async function handleDelete(template: AgentTemplate) {
    setBusy(true)
    const { error: deleteError } = await supabase
      .from('agent_response_templates').delete().eq('id', template.id).eq('owner_id', user!.id)
    setBusy(false)
    if (deleteError) { toast.error('Șablonul nu a putut fi șters.'); return }
    toast.success('Șablon șters.')
    await refresh()
  }

  return (
    <div className="space-y-3">
      {templates.length > 0 && selected && preview ? (
        <div className="space-y-2">
          <Label htmlFor={`template-${selected.id}`}>Șablon de răspuns (previzualizare, fără trimitere automată)</Label>
          <select
            id={`template-${selected.id}`}
            className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
            value={selected.id}
            onChange={(event) => setSelectedId(event.target.value)}
          >
            {templates.map((template) => (
              <option key={template.id} value={template.id}>{template.title}</option>
            ))}
          </select>
          <div className="whitespace-pre-wrap rounded-md border bg-muted/40 p-3 text-sm" aria-live="polite">
            {preview.text}
          </div>
          {!preview.ready && (
            <p className="text-sm text-amber-700 dark:text-amber-400">
              Lipsesc date reale pentru: {preview.missing.map((key) => `{${key}}`).join(', ')}.
              Completează manual înainte de trimitere — nu le inventăm.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm" variant="outline" disabled={!preview.ready}
              onClick={() => void navigator.clipboard.writeText(preview.text)
                .then(() => toast.success('Text copiat. Îl trimiți tu, manual.'))
                .catch(() => toast.error('Copierea nu a reușit; selectează textul manual.'))}
            >
              Copiază textul
            </Button>
            {leadEmail && preview.ready && (
              <Button size="sm" variant="outline" asChild>
                <a href={`mailto:${leadEmail}?body=${encodeURIComponent(preview.text)}`}>
                  Deschide în clientul meu de email
                </a>
              </Button>
            )}
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void handleDelete(selected)}>
              Șterge șablonul
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Nu ai încă șabloane de răspuns. Creează unul mai jos.</p>
      )}

      <details>
        <summary className="w-fit cursor-pointer py-1 text-sm font-medium">Șablon nou</summary>
        <div className="mt-2 space-y-2">
          <Input
            placeholder="Titlu (ex.: Prim răspuns vizionare)" maxLength={80}
            value={title} onChange={(event) => { setTitle(event.target.value); setError('') }}
            aria-label="Titlul șablonului"
          />
          <textarea
            className="min-h-28 w-full rounded-md border bg-background px-3 py-2 text-sm"
            placeholder={'Bună ziua, {nume_client}! …'}
            maxLength={2000} value={body}
            onChange={(event) => { setBody(event.target.value); setError('') }}
            aria-label="Textul șablonului"
          />
          <p className="text-xs text-muted-foreground">
            Placeholder-e din date reale: {TEMPLATE_PLACEHOLDERS.map((p) => `{${p.key}}`).join(' ')}.
            {body && renderAgentTemplate(body, effectiveContext).missing.length > 0
              ? ` Pentru acest client lipsesc: ${renderAgentTemplate(body, effectiveContext).missing.map((key) => `{${key}}`).join(', ')}.`
              : ''}
          </p>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button size="sm" disabled={busy} onClick={() => void handleCreate()}>Salvează șablonul</Button>
        </div>
      </details>
    </div>
  )
}
