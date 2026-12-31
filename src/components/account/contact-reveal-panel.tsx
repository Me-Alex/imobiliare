'use client'

import { useCallback, useEffect, useState } from 'react'
import { Eye } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/contexts/auth-context'
import { toast } from 'sonner'

/**
 * Agent opt-in for direct contact reveal (Phase 83). Default off;
 * only the agent can turn it on. Shows the recorded reveal count
 * from contact_reveal_log (null = unknown, never invented).
 */
export function ContactRevealPanel() {
  const { session } = useAuth()
  const [state, setState] = useState<'loading' | 'ready' | 'migration-pending' | 'error'>('loading')
  const [optIn, setOptIn] = useState(false)
  const [hasContact, setHasContact] = useState(false)
  const [revealCount, setRevealCount] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const token = session?.access_token
    if (!token) return
    try {
      const response = await fetch('/api/contact-reveal', {
        headers: { Authorization: `Bearer ${token}` },
      })
      const payload = await response.json().catch(() => ({})) as {
        optIn?: boolean
        hasContact?: boolean
        revealCount?: number | null
        code?: string
      }
      if (response.status === 503 && payload.code === 'migration_pending') {
        setState('migration-pending')
        return
      }
      if (!response.ok) {
        setState('error')
        return
      }
      setOptIn(Boolean(payload.optIn))
      setHasContact(Boolean(payload.hasContact))
      setRevealCount(payload.revealCount ?? null)
      setState('ready')
    } catch {
      setState('error')
    }
  }, [session?.access_token])

  useEffect(() => { void load() }, [load])

  const toggle = async () => {
    const token = session?.access_token
    if (!token) return
    setBusy(true)
    try {
      const response = await fetch('/api/contact-reveal', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ optIn: !optIn }),
      })
      const payload = await response.json().catch(() => ({})) as {
        optIn?: boolean
        hasContact?: boolean
        notice?: string
        error?: string
      }
      if (!response.ok) {
        toast.error(payload.error || 'Opțiunea nu a putut fi salvată.')
        return
      }
      setOptIn(Boolean(payload.optIn))
      setHasContact(Boolean(payload.hasContact))
      toast.success(payload.notice || 'Opțiune salvată.')
    } catch {
      toast.error('Opțiunea nu a putut fi salvată. Verifică conexiunea.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Eye className="h-5 w-5 text-primary" aria-hidden="true" />
          Afișarea directă a contactului
        </CardTitle>
        <CardDescription>
          Implicit oprit. Dacă o activezi, utilizatorii autentificați îți pot afișa telefonul/emailul din profil; fiecare afișare este înregistrată în jurnal. Datele nu apar în pagină înainte de afișare.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {state === 'loading' && <p className="text-sm text-muted-foreground">Încărcăm opțiunea…</p>}
        {state === 'migration-pending' && (
          <p className="text-sm text-muted-foreground">
            Funcția nu este încă activă în baza de date (migrare în așteptare: 20261231050000). Contactul rămâne doar prin formular.
          </p>
        )}
        {state === 'error' && <p className="text-sm text-destructive">Opțiunea nu a putut fi încărcată.</p>}
        {state === 'ready' && (
          <>
            <p className="text-sm">
              Stare: <strong>{optIn ? 'activată' : 'oprită'}</strong>
              {optIn && !hasContact ? ' — dar nu ai telefon/email în profil, deci vizitatorii văd „indisponibil”.' : ''}
            </p>
            <p className="text-sm text-muted-foreground">
              Afișări înregistrate: {revealCount === null ? 'necunoscut' : revealCount}
            </p>
            <Button type="button" variant={optIn ? 'outline' : 'default'} className="h-10" disabled={busy} onClick={() => void toggle()}>
              {busy ? 'Se salvează…' : optIn ? 'Oprește afișarea directă' : 'Activează afișarea directă'}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  )
}
