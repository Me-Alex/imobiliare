'use client'

import { FileSignature, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import type { ViewingDocument } from '@/lib/types'

export interface SigningConfirmState {
  document: ViewingDocument
}

interface SigningConfirmDialogProps {
  signing: SigningConfirmState | null
  name: string
  accepted: boolean
  busy: boolean
  onNameChange: (name: string) => void
  onAcceptedChange: (accepted: boolean) => void
  onClose: () => void
  onConfirm: () => void
}

/** Extracted verbatim from DocumentePage (Phase 6 slice 4); copy unchanged. */
export function SigningConfirmDialog({
  signing,
  name,
  accepted,
  busy,
  onNameChange,
  onAcceptedChange,
  onClose,
  onConfirm,
}: SigningConfirmDialogProps) {
  return (
      <Dialog open={Boolean(signing)} onOpenChange={(open) => !open && !busy && onClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmă semnătura</DialogTitle>
            <DialogDescription>{signing?.document.title}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <details className="text-xs text-muted-foreground"><summary className="cursor-pointer py-2">Identificatorul versiunii verificate</summary>
              Hash document: <span className="font-mono break-all text-foreground">{signing?.document.checksum || 'indisponibil'}</span>
            </details>
            <div className="space-y-2">
              <label htmlFor="signature-name" className="text-sm font-medium">Numele complet</label>
              <Input id="signature-name" value={name} onChange={(event) => onNameChange(event.target.value)} autoComplete="name" />
            </div>
            <label className="flex items-start gap-3 text-sm cursor-pointer">
              <input type="checkbox" checked={accepted} onChange={(event) => onAcceptedChange(event.target.checked)} className="mt-1 h-4 w-4 accent-primary" />
              <span>Confirm că am citit documentul, că datele sunt corecte și că doresc să îl semnez electronic.</span>
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={onClose}>Renunță</Button>
            <Button disabled={busy || !accepted || name.trim().length < 3} onClick={onConfirm} className="gap-2">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSignature className="h-4 w-4" />}
              Confirmă și semnează
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
  )
}
