'use client'

import {
  CalendarDays, Building2, CalendarCheck, Loader2, ShieldCheck, AlertTriangle,
  BellRing, UserCheck, PenLine,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import type { UserProperty } from '@/lib/types'
import { preferredDayPart } from '@/lib/viewing-availability'
import type { ViewingSelection } from './staff-date-picker-step'
import { formatDateRO } from '@/lib/utils'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'

interface ConfirmationStepProps {
  property: UserProperty
  selection: ViewingSelection
  notes: string
  onNotesChange: (notes: string) => void
  termsAccepted: boolean
  onTermsAcceptedChange: (accepted: boolean) => void
  privacyAccepted: boolean
  onPrivacyAcceptedChange: (accepted: boolean) => void
  privacyNoticeUrl: string | null
  privacyNoticeVersion: string | null
  complianceLoading: boolean
  isSubmitting: boolean
  onSubmit: () => void
}

export function ConfirmationStep({
  property,
  selection,
  notes,
  onNotesChange,
  termsAccepted,
  onTermsAcceptedChange,
  privacyAccepted,
  onPrivacyAcceptedChange,
  privacyNoticeUrl,
  privacyNoticeVersion,
  complianceLoading,
  isSubmitting,
  onSubmit,
}: ConfirmationStepProps) {
  return (
    <div className="space-y-5">
      {/* Summary Card */}
      <Card className="glass-card border-0 shadow-none overflow-hidden">
        <CardContent className="p-5 space-y-4">
          <h3 className="text-sm font-semibold flex items-center gap-2 text-primary">
            <CalendarCheck className="h-4 w-4" />
            Rezumat Programare
          </h3>

          <div className="grid gap-3">
            {/* Property */}
            <div className="flex items-start gap-3 p-3 rounded-lg bg-muted/50">
              <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                <Building2 className="h-4 w-4 text-primary" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Proprietate</p>
                <p className="font-semibold text-sm">{property.title}</p>
                {property.address && (
                  <p className="text-xs text-muted-foreground mt-0.5 truncate">{property.address}</p>
                )}
              </div>
            </div>

            {/* Agent */}
            <div className="flex items-start gap-3 p-3 rounded-lg bg-muted/50">
              <Avatar className="h-9 w-9 flex-shrink-0">
                <AvatarFallback className="bg-primary text-primary-foreground text-xs font-bold">
                  {selection.mode === 'slot' ? selection.slot.agentName.split(/\s+/).slice(0,2).map((part) => part[0]).join('') : '?'}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Agent</p>
                <p className="font-semibold text-sm">{selection.mode === 'slot' ? selection.slot.agentName : 'Nealocat — de confirmat'}</p>
                <p className="text-xs text-muted-foreground">{selection.mode === 'slot' ? 'Agentul confirmă cererea înainte de vizionare.' : 'Echipa alocă un agent și confirmă cererea.'}</p>
              </div>
            </div>

            {/* Date & Time */}
            <div className="flex items-start gap-3 p-3 rounded-lg bg-muted/50">
              <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                <CalendarDays className="h-4 w-4 text-primary" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Data si Ora</p>
                <p className="font-semibold text-sm">{formatDateRO(selection.mode === 'slot' ? selection.slot.date : selection.date)}</p>
                <p className="text-xs text-muted-foreground">{selection.mode === 'slot' ? `${selection.slot.startTime} — ${selection.slot.endTime}, de confirmat de agent` : `Preferință: ${preferredDayPart(selection.dayPart)?.label ?? selection.dayPart} — nu este un interval rezervat`}</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <section className="rounded-xl border border-primary/15 bg-primary/[0.03] p-4 sm:p-5" aria-labelledby="after-booking-title">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <BellRing className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3 id="after-booking-title" className="text-sm font-semibold">Ce se întâmplă după trimitere</h3>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Cererea rămâne în așteptare până când un agent o confirmă. Nu îți cerem date de contract înainte să fie necesare.
            </p>
          </div>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {[
            { icon: CalendarCheck, label: '1. Cerere', text: 'Cererea ajunge la agent și apare în cont.' },
            { icon: UserCheck, label: '2. Confirmare', text: 'Agentul confirmă sau propune altă oră.' },
            { icon: PenLine, label: '3. Fișa de vizionare', text: 'Se completează și se semnează la momentul potrivit.' },
          ].map((item) => (
            <div key={item.label} className="rounded-lg border bg-background/80 p-3">
              <item.icon className="mb-2 h-4 w-4 text-primary" aria-hidden="true" />
              <p className="text-xs font-semibold">{item.label}</p>
              <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">{item.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Optional context for the agent; scheduling stays lightweight. */}
      <div className="space-y-2">
        <Label htmlFor="notes" className="text-sm font-medium">
          Observatii <span className="text-muted-foreground font-normal">(optional)</span>
        </Label>
        <Textarea
          id="notes"
          placeholder="Adaugă observații pentru vizionare (ex.: preferi să vezi zona noaptea, ai întrebări specifice etc.)"
          value={notes}
          onChange={(e) => onNotesChange(e.target.value)}
          rows={3}
          className="resize-none"
        />
      </div>

      <div className="space-y-3 rounded-xl border p-4">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <ShieldCheck className="h-4 w-4 text-primary" />
          Reguli și informare înainte de programare
        </div>
        <p className="text-xs text-muted-foreground">
          Programarea nu dovedește că vizionarea a avut loc. Agentul confirmă prezența la întâlnire,
          iar fișa de vizionare se generează abia după finalizarea vizionării efective.
        </p>
        <label className="flex items-start gap-3 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={termsAccepted}
            onChange={(event) => onTermsAcceptedChange(event.target.checked)}
            className="mt-1 h-4 w-4 accent-primary"
          />
          <span>
            Am citit regulile programării: voi anunța anularea cât mai curând; neprezentarea poate fi
            consemnată după interval și 15 minute de grație; nu se aplică automat o taxă sau o penalizare.
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={privacyAccepted}
            disabled={!privacyNoticeUrl || complianceLoading}
            onChange={(event) => onPrivacyAcceptedChange(event.target.checked)}
            className="mt-1 h-4 w-4 accent-primary"
          />
          <span>
            Am primit informarea privind prelucrarea datelor
            {privacyNoticeUrl && (
              <>{' '}(<a href={privacyNoticeUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline">versiunea {privacyNoticeVersion || 'curentă'}</a>)</>
            )}.
          </span>
        </label>
      </div>

      {!complianceLoading && !privacyNoticeUrl && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Programările sunt temporar blocate</AlertTitle>
          <AlertDescription>
            Administratorul trebuie să completeze profilul juridic și să publice informarea GDPR.
          </AlertDescription>
        </Alert>
      )}

      {/* Submit */}
      <Button
        onClick={onSubmit}
        disabled={
          isSubmitting
          || complianceLoading
          || !privacyNoticeUrl
          || !termsAccepted
          || !privacyAccepted
        }
        className="w-full h-12 text-base font-semibold gap-2"
        size="lg"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Se salveaza...
          </>
        ) : (
          <>
            <CalendarCheck className="h-4 w-4" />
            Trimite cererea de vizionare
          </>
        )}
      </Button>
    </div>
  )
}
