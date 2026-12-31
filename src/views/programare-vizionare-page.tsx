'use client'


import { useState, useEffect } from 'react'
import {
  CalendarCheck,
  ChevronRight,
  ChevronLeft,
  LogIn,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/auth-context'
import { useAppStore } from '@/store/use-app-store'
import type { UserProperty } from '@/lib/types'
import { toast } from 'sonner'
import { PageContainer, PageHero, PageShell, PageSurface } from '@/components/layout'
import { PageState } from '@/components/ui/page-state'
import { StepIndicator } from '@/components/vizionare/step-indicator'
import { PropertyPickerStep } from '@/components/vizionare/property-picker-step'
import { StaffDatePickerStep, type ViewingSelection } from '@/components/vizionare/staff-date-picker-step'
import { bucharestWallToInstant, preferredDayPart } from '@/lib/viewing-availability'
import { supabase } from '@/lib/supabase'
import { ConfirmationStep } from '@/components/vizionare/confirmation-step'
import { createViewing, getAgencyLegalProfile } from '@/lib/viewing-documents'
import { emitFunnelEvent } from '@/lib/funnel-client'
// ─── Main Page ──────────────────────────────────────────────────────────────

export function ProgramareVizionarePage() {
  const { user, loading: authLoading } = useAuth()
  const { vizionarePropertyId, vizionarePropertyTitle, setVizionareProperty, navigateTo } = useAppStore()

  const [step, setStep] = useState(() => vizionarePropertyId ? 2 : 1)
  const [selectedProperty, setSelectedProperty] = useState<UserProperty | null>(() =>
    vizionarePropertyId && vizionarePropertyTitle
      ? { id: vizionarePropertyId, title: vizionarePropertyTitle } as UserProperty
      : null
  )
  const [selection, setSelection] = useState<ViewingSelection | null>(null)
  const [notes, setNotes] = useState('')
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [privacyAccepted, setPrivacyAccepted] = useState(false)
  const [privacyNoticeUrl, setPrivacyNoticeUrl] = useState<string | null>(null)
  const [privacyNoticeVersion, setPrivacyNoticeVersion] = useState<string | null>(null)
  const [complianceLoading, setComplianceLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  useEffect(() => {
    getAgencyLegalProfile()
      .then((agency) => {
        if (agency?.status === 'ACTIVE' && agency.privacyNoticeUrl) {
          setPrivacyNoticeUrl(agency.privacyNoticeUrl)
          setPrivacyNoticeVersion(agency.privacyNoticeVersion)
        }
      })
      .catch(() => {
        setPrivacyNoticeUrl(null)
        setPrivacyNoticeVersion(null)
      })
      .finally(() => setComplianceLoading(false))
  }, [])

  const handlePropertySelect = (prop: UserProperty) => {
    setSelectedProperty(prop)
    setSelection(null)
    setNotes('')
    setTermsAccepted(false)
    setPrivacyAccepted(false)
  }

  const handleSubmit = async () => {
    if (!user || !selectedProperty || !selection) return
    if (!termsAccepted || !privacyAccepted || !privacyNoticeUrl) {
      toast.error('Acceptă regulile programării și informarea de confidențialitate.')
      return
    }

    const dayPart = selection.mode === 'request'
      ? preferredDayPart(selection.dayPart)
      : null
    const startInstant = selection.mode === 'slot'
      ? new Date(selection.slot.startAt)
      : dayPart
        ? bucharestWallToInstant(selection.date, dayPart.startTime)
        : null
    const endInstant = selection.mode === 'slot'
      ? new Date(selection.slot.endAt)
      : dayPart
        ? bucharestWallToInstant(selection.date, dayPart.endTime)
        : null
    if (!startInstant || !endInstant) {
      toast.error('Intervalul selectat nu este valid.')
      return
    }

    setIsSubmitting(true)
    try {
      const viewing = await createViewing({
        user,
        propertyId: selectedProperty.id,
        propertyTitle: selectedProperty.title,
        staffId: selection.mode === 'slot' ? selection.slot.agentId : null,
        staffName: selection.mode === 'slot' ? selection.slot.agentName : null,
        startAt: startInstant.toISOString(),
        endAt: endInstant.toISOString(),
        notes: [
          selection.mode === 'request' && dayPart
            ? `Preferință (cerere, interval neconfirmat): ${selection.date}, ${dayPart.label}.`
            : null,
          notes.trim() || null,
        ].filter(Boolean).join('\n'),
        termsAccepted,
        privacyAccepted,
      })

      // Best-effort agent notification; the request itself is saved
      // and visible in the team agenda either way.
      try {
        const { data: sessionData } = await supabase.auth.getSession()
        const token = sessionData.session?.access_token
        if (token) {
          await fetch('/api/viewings/notify', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ appointmentId: viewing.id }),
          })
        }
      } catch {
        // Notification failure never undoes a saved request.
      }

      emitFunnelEvent('viewing_requested')
      setVizionareProperty(null, null)
      toast.success('Cerere de vizionare trimisă', {
        description: selection.mode === 'slot'
          ? `${selection.slot.agentName} confirmă cererea înainte de vizionare.`
          : 'Echipa alocă un agent și confirmă cererea sau propune altă oră.',
      })
      navigateTo('vizionarile-mele')
    } catch (error) {
      toast.error('Cererea nu a putut fi trimisă.', {
        description: error instanceof Error ? error.message : undefined,
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const canProceedStep2 = !!selectedProperty
  const canProceedStep3 = !!selection
  const handleStepClick = (newStep: number) => {
    if (newStep === 1) {
      setStep(1)
    } else if (newStep === 2 && canProceedStep2) {
      setStep(2)
    } else if (newStep === 3 && canProceedStep3) {
      setStep(3)
    }
  }

  const goNext = () => {
    if (step < 3) {
      setStep(step + 1)
    }
  }
  const goBack = () => {
    if (step > 1) {
      setStep(step - 1)
    }
  }

  if (authLoading) {
    return (
      <PageShell>
        <PageContainer width="narrow" className="py-10">
          <PageState
            tone="loading"
            title="Pregătim programarea"
            description="Verificăm sesiunea și disponibilitatea contului tău."
          />
        </PageContainer>
      </PageShell>
    )
  }

  if (!user) {
    return (
      <PageShell>
        <PageContainer width="narrow" className="py-10">
          <PageState
            tone="neutral"
            icon={LogIn}
            title="Autentifică-te pentru a programa vizionarea"
            description="Păstrăm proprietatea selectată și continui imediat după autentificare."
            action={<Button onClick={() => navigateTo('login')}>Autentificare</Button>}
          />
        </PageContainer>
      </PageShell>
    )
  }

  return (
    <PageShell>
      <PageContainer width="narrow" className="py-8 sm:py-10">
        <PageHero
          variant="simple"
          icon={CalendarCheck}
          title="Programează o vizionare"
          description="Alege proprietatea, data și ora, apoi verifică cererea."
          showBackButton
          onBack={() => navigateTo('proprietati')}
          backLabel="Înapoi la proprietăți"
        />

        {/* Step Indicator */}
        <StepIndicator currentStep={step} onStepClick={handleStepClick} />

        {step === 2 && selectedProperty && <div className="mb-4 flex items-start justify-between gap-3 border-b pb-4"><div className="min-w-0"><p className="text-xs text-muted-foreground">Proprietatea aleasă</p><p className="mt-1 break-words font-medium">{String(selectedProperty.title)}</p></div><Button variant="link" className="shrink-0" onClick={() => setStep(1)}>Schimbă</Button></div>}

        {/* Step Content */}
        <PageSurface tone="elevated" className="min-h-[400px] p-5 sm:p-8">
            <div
              key={step}
            className="animate-rise-in"
          >
              {step === 1 && (
                <PropertyPickerStep
                  selectedId={selectedProperty?.id ?? null}
                  onSelect={handlePropertySelect}
                />
              )}

              {step === 2 && (
                <StaffDatePickerStep
                  propertyReference={selectedProperty?.id ?? null}
                  selection={selection}
                  onSelect={setSelection}
                />
              )}

              {step === 3 && selectedProperty && selection && (
                <ConfirmationStep
                  property={selectedProperty}
                  selection={selection}
                  notes={notes}
                  onNotesChange={setNotes}
                  termsAccepted={termsAccepted}
                  onTermsAcceptedChange={setTermsAccepted}
                  privacyAccepted={privacyAccepted}
                  onPrivacyAcceptedChange={setPrivacyAccepted}
                  privacyNoticeUrl={privacyNoticeUrl}
                  privacyNoticeVersion={privacyNoticeVersion}
                  complianceLoading={complianceLoading}
                  isSubmitting={isSubmitting}
                  onSubmit={handleSubmit}
                />
              )}
            </div>
        </PageSurface>

        {/* Navigation Buttons */}
        <div className="flex items-center justify-between mt-6">
          <Button
            variant="outline"
            onClick={goBack}
            disabled={step === 1}
            className="gap-2"
          >
            <ChevronLeft className="h-4 w-4" />
            Înapoi
          </Button>

          {step < 3 && (
            <Button
              onClick={goNext}
              disabled={step === 1 ? !canProceedStep2 : !canProceedStep3}
              className="gap-2"
            >
              {step === 1 ? 'Alege data și ora' : 'Verifică programarea'}
              <ChevronRight className="h-4 w-4" />
            </Button>
          )}
        </div>
      </PageContainer>
    </PageShell>
  )
}
