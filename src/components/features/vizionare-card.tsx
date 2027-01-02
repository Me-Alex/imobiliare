'use client'

import { useSyncExternalStore } from 'react'
import { motion } from 'framer-motion'
import {
  CalendarDays, Clock, CalendarClock, CalendarPlus, Download, MessageSquarePlus,
  XCircle, CheckCircle2, UserCheck, UserX, WalletCards, FileSignature,
  MoreHorizontal, ArrowRight,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import { Card, CardContent } from '@/components/ui/card'
import { useAppStore } from '@/store/use-app-store'
import type { Vizionare } from '@/lib/types'
import { formatDateRO } from '@/lib/utils'
import { buildGoogleCalendarUrl, downloadViewingICS } from '@/lib/calendar'
import { computeViewingMilestones } from '@/lib/case-journey'
import { openDealRoomForViewing, openViewingDocuments } from '@/lib/document-navigation'
import type { TransactionProcess } from '@/lib/transaction-process'
import { getViewingCheckInAvailability, getViewingGuidance, type ViewingPrimaryAction, type ViewingGuidance } from '@/lib/viewing-guidance'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

// ─── Helpers ────────────────────────────────────────────────────────────────

function subscribeToClock(callback: () => void) {
  const timer = window.setInterval(callback, 1_000)
  return () => window.clearInterval(timer)
}

function getClockSnapshot() {
  return Math.floor(Date.now() / 1_000)
}

function getServerClockSnapshot() {
  return 0
}

function subscribeWithoutClock() {
  return () => {}
}

// ─── Vizionare Card ─────────────────────────────────────────────────────────

export function VizionareCard({
  vizionare,
  transaction,
  onCancel,
  onAddFeedback,
  onReschedule,
  onConfirm,
  onCheckIn,
  onComplete,
  onNoShow,
  onCancelByAgent,
  canManage,
  currentUserId,
  busy = false,
  transactionUnavailable = false,
}: {
  vizionare: Vizionare
  transaction?: { id: string; process: TransactionProcess }
  onCancel: (id: string) => void
  onAddFeedback: (v: Vizionare) => void
  onReschedule: (v: Vizionare) => void
  onConfirm: (id: string) => void
  onCheckIn: (id: string) => void
  onComplete: (id: string) => void
  onNoShow: (id: string) => void
  onCancelByAgent: (id: string) => void
  canManage: boolean
  currentUserId: string
  busy?: boolean
  transactionUnavailable?: boolean
}) {
  const { navigateTo } = useAppStore()
  const isActive = ['pending', 'confirmed', 'checked_in'].includes(vizionare.status)
  const isCompleted = vizionare.status === 'completed'
  const hasRating = typeof vizionare.rating === 'number' && Number.isFinite(vizionare.rating) && vizionare.rating >= 1 && vizionare.rating <= 5
  const hasFeedback = hasRating || Boolean(vizionare.feedback?.trim())
  const canClientManage = !canManage && vizionare.clientId === currentUserId
  const canClientCancel = canClientManage && ['pending', 'confirmed'].includes(vizionare.status)
  const audience = canManage ? 'staff' : canClientManage ? 'client' : 'observer'
  const guidance: ViewingGuidance = isCompleted && transactionUnavailable
    ? { title: 'Verifică dosarul înainte de a continua', description: 'Informațiile tranzacției nu sunt disponibile momentan. Poți consulta documentele acestei vizite.', action: 'documents', actionLabel: 'Deschide dosarul vizitei', tone: 'warning' }
    : isCompleted && transaction
    ? { title: transaction.process.title, description: transaction.process.description, action: 'deal_room', actionLabel: transaction.process.phase === 'closed' ? 'Consultă tranzacția' : 'Continuă în tranzacție', tone: 'neutral' }
    : getViewingGuidance(vizionare, audience)
  const needsClock = canManage && ['pending', 'confirmed'].includes(vizionare.status)
  const clockSnapshot = useSyncExternalStore(needsClock ? subscribeToClock : subscribeWithoutClock, needsClock ? getClockSnapshot : getServerClockSnapshot, getServerClockSnapshot)
  const currentTime = clockSnapshot * 1_000
  const checkIn = getViewingCheckInAvailability(vizionare, currentTime)
  const checkInBlocked = guidance.action === 'check_in' && !checkIn.available
  const noShowEligible = Boolean(
    vizionare.noShowEligibleAt && currentTime >= new Date(vizionare.noShowEligibleAt).getTime(),
  )

  const handleDealRoom = () => {
    openDealRoomForViewing(navigateTo, vizionare.id, transaction?.id)
  }

  const handleDocuments = () => {
    openViewingDocuments(navigateTo, vizionare.id, transaction?.id ?? null, { focus: 'primary' })
  }

  const handlePrimaryAction = (action: ViewingPrimaryAction) => {
    if (busy) return
    switch (action) {
      case 'confirm':
        onConfirm(vizionare.id)
        break
      case 'check_in':
        if (getViewingCheckInAvailability(vizionare, Date.now()).available) onCheckIn(vizionare.id)
        break
      case 'complete':
        onComplete(vizionare.id)
        break
      case 'feedback':
        onAddFeedback(vizionare)
        break
      case 'documents':
        handleDocuments()
        break
      case 'deal_room':
        handleDealRoom()
        break
      case 'reschedule':
        onReschedule(vizionare)
        break
      case 'none':
        break
    }
  }

  const GuidanceIcon = guidance.action === 'documents'
    ? FileSignature
    : guidance.action === 'deal_room'
      ? WalletCards
      : guidance.action === 'feedback'
        ? MessageSquarePlus
        : guidance.action === 'reschedule'
          ? CalendarClock
          : guidance.action === 'check_in'
            ? UserCheck
            : CheckCircle2

  return (
    <motion.div
      id={`viewing-${vizionare.id}`}
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.2 }}
    >
      <Card className="gap-0 overflow-hidden border bg-card py-0 shadow-none">
        <CardContent className="p-4 sm:p-5">
          {/* Header row */}
          <div className="flex flex-col gap-3 mb-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3 min-w-0">
              <div className="min-w-0">
                <h2 className="break-words font-semibold text-base leading-snug">{vizionare.propertyTitle}</h2>
                <p className="break-words text-sm text-muted-foreground">Agent: {vizionare.staffName}</p>
                {canManage && <p className="break-words text-sm text-muted-foreground">Client: {vizionare.userName}</p>}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={vizionare.status} />
            </div>
          </div>

          {/* Date & Time + Calendar Sync */}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg bg-muted/40 p-3 text-sm mb-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{formatDateRO(vizionare.date)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{vizionare.startTime} — {vizionare.endTime}</span>
              </div>
            </div>
            {isActive && (
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  asChild
                >
                  <a
                    href={buildGoogleCalendarUrl({
                      id: vizionare.id,
                      propertyTitle: vizionare.propertyTitle,
                      agentName: vizionare.staffName || 'Agent HQS',
                      date: vizionare.date,
                      startTime: vizionare.startTime,
                      endTime: vizionare.endTime,
                      notes: vizionare.notes,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Adaugă vizionarea pentru ${vizionare.propertyTitle} în Google Calendar`}
                  >
                    <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    Google Calendar
                  </a>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() =>
                    downloadViewingICS({
                      id: vizionare.id,
                      propertyTitle: vizionare.propertyTitle,
                      agentName: vizionare.staffName || 'Agent HQS',
                      date: vizionare.date,
                      startTime: vizionare.startTime,
                      endTime: vizionare.endTime,
                      notes: vizionare.notes,
                    })
                  }
                  aria-label={`Descarcă fișier calendar ICS pentru ${vizionare.propertyTitle}`}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  .ics
                </Button>
              </div>
            )}
          </div>

          {/* 4-Step Viewing Milestone Strip */}
          {(() => {
            const { cancelled, milestones } = computeViewingMilestones(vizionare.status)
            if (cancelled) return null
            return (
              <ol
                aria-label="Jaloanele vizionării"
                className="mb-4 grid grid-cols-2 gap-1.5 sm:grid-cols-4"
              >
                {milestones.map((m) => (
                  <li
                    key={m.id}
                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                      m.done
                        ? m.active
                          ? 'border-primary/45 bg-primary/10 font-semibold text-primary'
                          : 'border-emerald-500/30 bg-emerald-500/[0.06] font-medium text-emerald-700 dark:text-emerald-300'
                        : 'border-border/60 bg-muted/25 text-muted-foreground'
                    }`}
                  >
                    <CheckCircle2
                      className={`h-3.5 w-3.5 shrink-0 ${
                        m.done
                          ? m.active
                            ? 'text-primary'
                            : 'text-emerald-600 dark:text-emerald-400'
                          : 'text-muted-foreground/45'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{m.label}</span>
                  </li>
                ))}
              </ol>
            )
          })()}

          {isCompleted && hasFeedback && <details className="mb-3 text-sm"><summary className="min-h-11 cursor-pointer py-3 text-muted-foreground">Feedbackul vizitei{hasRating ? ` · ${vizionare.rating}/5` : ''}</summary><p className="whitespace-pre-wrap break-words py-2">{vizionare.feedback || 'Fără comentarii.'}</p></details>}

          {/* Notes */}
          {vizionare.notes && !isCompleted && (
            <p className="text-xs text-muted-foreground mb-3 line-clamp-2 bg-muted/50 rounded-lg p-2.5">
              {vizionare.notes}
            </p>
          )}

          {(vizionare.cancellationReason || vizionare.status === 'no_show') && (
            <p className="text-xs text-muted-foreground mb-3 rounded-lg border border-orange-200 bg-orange-50 p-2.5 dark:border-orange-900 dark:bg-orange-950/20">
              {vizionare.status === 'no_show'
                ? 'Neprezentarea a fost consemnată după expirarea perioadei de grație. Fișa de vizionare nu se generează.'
                : `Motiv anulare: ${vizionare.cancellationReason}`}
            </p>
          )}

          {/* One clear next step, followed by connected dossier bridges. */}
          <div className="mt-3 rounded-xl border border-primary/20 bg-primary/[0.04] p-3.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">Pasul următor în acest dosar</p>
            <p className="mt-0.5 text-sm font-semibold text-foreground">{guidance.title}</p>
            <p id={`viewing-guidance-${vizionare.id}`} className="mt-1 text-sm leading-relaxed text-muted-foreground">{checkInBlocked ? checkIn.description : guidance.description}</p>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/50 pt-3">
            {guidance.action !== 'none' && (
              <Button
                size="sm"
                className="min-h-11 h-auto flex-1 gap-2 whitespace-normal text-sm sm:flex-none"
                onClick={() => handlePrimaryAction(guidance.action)}
                disabled={busy || checkInBlocked}
                aria-describedby={`viewing-guidance-${vizionare.id}`}
                aria-busy={busy}
              >
                <GuidanceIcon className="h-3.5 w-3.5" />
                {busy ? 'Se actualizează…' : guidance.actionLabel}
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            )}

            {guidance.action !== 'documents' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 gap-1.5 text-sm"
                onClick={handleDocuments}
                disabled={busy}
              >
                <FileSignature className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Acte &amp; Semnare
              </Button>
            )}

            {(isActive || isCompleted) && guidance.action !== 'deal_room' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 gap-1.5 text-sm"
                onClick={handleDealRoom}
                disabled={busy}
              >
                <WalletCards className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {transaction ? 'Ofertă & Tranzacție' : 'Trimite / Vezi Ofertă'}
              </Button>
            )}

            {canClientCancel && (
              <Button
                variant="outline"
                size="sm"
                className="min-h-11 gap-2 text-sm"
                onClick={() => onReschedule(vizionare)}
                disabled={busy}
              >
                <CalendarClock className="h-3.5 w-3.5" />
                Reprogramează
              </Button>
            )}

            {canClientManage && isCompleted && guidance.action !== 'feedback' && (
              <Button
                variant="ghost"
                size="sm"
                className="min-h-11 h-auto gap-1.5 whitespace-normal text-sm text-muted-foreground"
                onClick={() => onAddFeedback(vizionare)}
                disabled={busy}
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                Editează feedbackul
              </Button>
            )}

            {(canClientCancel || (canManage && isActive)) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="ml-auto h-11 w-11"
                    aria-label={`Mai multe acțiuni pentru ${vizionare.propertyTitle}`}
                    disabled={busy}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  {canManage && (vizionare.status === 'pending' || vizionare.status === 'confirmed') && (
                    <DropdownMenuItem
                      disabled={!noShowEligible}
                      onSelect={() => onNoShow(vizionare.id)}
                    >
                      <UserX />
                      {!vizionare.noShowEligibleAt ? 'Neprezentare — interval indisponibil' : noShowEligible ? 'Consemnează neprezentarea' : 'Neprezentare — după grație'}
                    </DropdownMenuItem>
                  )}
                  {canManage && (vizionare.status === 'pending' || vizionare.status === 'confirmed') && (
                    <DropdownMenuSeparator />
                  )}
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => canManage ? onCancelByAgent(vizionare.id) : onCancel(vizionare.id)}
                  >
                    <XCircle />
                    {canManage ? 'Anulează din partea agenției' : 'Anulează programarea'}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </CardContent>
      </Card>
    </motion.div>
  )
}
