'use client'

import { useState } from 'react'
import { MessageSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ContactFormDialog } from '@/components/dialogs/contact-form-dialog'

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
  return (
    <>
      <Button className="h-11 gap-2" onClick={() => setOpen(true)}>
        <MessageSquare className="h-4 w-4" aria-hidden="true" />
        Contactează agentul
      </Button>
      <ContactFormDialog
        open={open}
        onOpenChange={setOpen}
        agentId={agentId}
        agentName={agentName}
      />
    </>
  )
}
