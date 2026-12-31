'use client'

import { useState } from 'react'
import { MessageSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import dynamic from 'next/dynamic'
import { emitFunnelEvent } from '@/lib/funnel-client'

// Phase 68: the dialog pulls zod + react-hook-form; load it only when a
// visitor actually asks to contact the agent, not with the profile page.
const ContactFormDialog = dynamic(() => import('@/components/dialogs/contact-form-dialog').then((m) => m.ContactFormDialog))

/**
 * Contact entry point on a public agent profile. Reuses the existing
 * contact-submission flow, prefilled with the agent's name; the
 * submission records which agent was requested. No email/phone of the
 * agent is exposed to make this work.
 */
export function AgentContactButton({
  agentId,
  agentName,
}: {
  agentId: string
  agentName: string
}) {
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  return (
    <>
      <Button className="h-11 gap-2" onClick={() => { emitFunnelEvent('contact_started'); setMounted(true); setOpen(true) }}>
        <MessageSquare className="h-4 w-4" aria-hidden="true" />
        Contactează agentul
      </Button>
      {mounted ? (
        <ContactFormDialog
          open={open}
          onOpenChange={setOpen}
          agentId={agentId}
          agentName={agentName}
        />
      ) : null}
    </>
  )
}
