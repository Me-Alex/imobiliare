'use client'

import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/** Keep the viewing identity scrollable while close and decision actions remain reachable. */
export function ViewingDialogContent({ title, description, closeLabel, busy, children, footer }: {
  title: string
  description: string
  closeLabel: string
  busy: boolean
  children: ReactNode
  footer: ReactNode
}) {
  return <DialogContent showCloseButton={false} className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0">
    <DialogHeader className="relative shrink-0 px-4 pb-4 pt-5 text-left sm:px-6">
      <DialogTitle className="pr-10 leading-snug">{title}</DialogTitle>
      <DialogDescription className="pr-5">{description}</DialogDescription>
      <DialogClose asChild><Button type="button" variant="ghost" size="icon" disabled={busy} className="absolute right-2 top-2 size-11" aria-label={closeLabel}><X className="size-4" /></Button></DialogClose>
    </DialogHeader>
    <div className="min-h-0 min-w-0 space-y-4 overflow-y-auto overscroll-contain px-4 pb-4 [overflow-wrap:anywhere] sm:px-6">{children}</div>
    <DialogFooter className="shrink-0 border-t p-4 sm:px-6 [&>button]:h-auto [&>button]:min-h-11 [&>button]:min-w-0 [&>button]:whitespace-normal">{footer}</DialogFooter>
  </DialogContent>
}
