'use client'

import { useState } from 'react'
import { Eye, Mail, Phone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/auth-context'
import { toast } from 'sonner'

/**
 * Logged contact reveal (Phase 83). Nothing contact-like is in the
 * page before the click: the button fetches after sign-in, the server
 * rate-limits and the database logs the disclosure. Unavailable is
 * stated with its reason; the contact form remains the fallback.
 */
export function ContactRevealButton({
  agentId,
  propertyId,
}: {
  agentId: string
  propertyId?: string
}) {
  const { session } = useAuth()
  const [busy, setBusy] = useState(false)
  const [contact, setContact] = useState<{ phone: string | null; email: string | null } | null>(null)
  const [unavailable, setUnavailable] = useState<string | null>(null)

  if (contact) {
    return (
      <div role="status" className="space-y-1 rounded-lg border bg-muted/40 p-3 text-sm">
        {contact.phone && (
          <a className="flex items-center gap-2 font-medium underline" href={`tel:${contact.phone}`}>
            <Phone className="h-4 w-4" aria-hidden="true" /> {contact.phone}
          </a>
        )}
        {contact.email && (
          <a className="flex items-center gap-2 font-medium underline" href={`mailto:${contact.email}`}>
            <Mail className="h-4 w-4" aria-hidden="true" /> {contact.email}
          </a>
        )}
        <p className="text-xs text-muted-foreground">Afișarea a fost înregistrată în jurnalul de contact al agentului.</p>
      </div>
    )
  }
  if (unavailable) {
    return <p role="status" className="text-xs leading-relaxed text-muted-foreground">{unavailable}</p>
  }

  const reveal = async () => {
    const token = session?.access_token
    if (!token) {
      toast.error('Autentifică-te pentru a afișa datele de contact ale agentului.')
      return
    }
    setBusy(true)
    try {
      const response = await fetch('/api/contact-reveal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ agentId, propertyId: propertyId ?? null }),
      })
      const payload = await response.json().catch(() => ({})) as {
        available?: boolean
        contact?: { phone: string | null; email: string | null }
        error?: string
      }
      if (response.ok && payload.available && payload.contact) {
        setContact(payload.contact)
        return
      }
      setUnavailable(payload.error || 'Datele de contact nu sunt disponibile. Folosește formularul de contact.')
    } catch {
      setUnavailable('Datele de contact nu au putut fi afișate. Folosește formularul de contact.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button type="button" variant="outline" className="h-11 w-full gap-2" disabled={busy} onClick={() => void reveal()}>
      <Eye className="h-4 w-4" aria-hidden="true" />
      {busy ? 'Se afișează…' : 'Afișează telefonul / emailul agentului'}
    </Button>
  )
}
