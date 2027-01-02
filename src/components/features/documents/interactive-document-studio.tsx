'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Eraser,
  FileCheck2,
  FileSignature,
  FileText,
  Loader2,
  Lock,
  PenTool,
  Save,
  Send,
  ShieldCheck,
  Type,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { AccountProfile } from '@/contexts/auth-context'
import type { Vizionare } from '@/lib/types'
import {
  buildPrefilledDocumentValues,
  EIDAS_SES_CONSENT_TEXT,
  HQS_LETTERHEAD_DEFAULTS,
  INTERACTIVE_DOCUMENT_LIST,
  INTERACTIVE_DOCUMENT_TEMPLATES,
  renderCanonicalDocumentText,
  type InteractiveDocumentKind,
  type InteractiveDocumentTemplate,
  type ParagraphSegment,
  type SignerPartyRole,
} from '@/lib/documents/interactive-templates'
import {
  computeCanonicalDocumentHash,
  computeDocumentProgress,
  type InlineFieldSpec,
} from '@/lib/documents/validation'
import {
  assessDocumentForViewer,
  buildStaffTodoQueue,
  computeJourneySteps,
  type ComputedJourneyStep,
  type SignedDocumentSummary,
} from '@/lib/documents/journey'

interface InteractiveDocumentStudioProps {
  accessToken: string | null
  profile: AccountProfile
  viewings?: Vizionare[]
  selectedViewing?: Vizionare | null
  onSelectViewing?: (viewingId: string | null) => void
  onScheduleViewing?: () => void
}

type WizardStep = 'overview' | 'fill' | 'review' | 'sign' | 'signed'

const STEP_BADGE_STYLES: Record<string, string> = {
  COMPLETED: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  ACTION_REQUIRED: 'bg-amber-100 text-amber-900 border-amber-300',
  WAITING_OTHER: 'bg-blue-100 text-blue-800 border-blue-300',
  NOT_STARTED: 'bg-slate-100 text-slate-600 border-slate-200',
}

export function InteractiveDocumentStudio({
  accessToken,
  profile,
  viewings = [],
  selectedViewing = null,
  onSelectViewing,
  onScheduleViewing,
}: InteractiveDocumentStudioProps) {
  const isStaff = profile.role === 'AGENT' || profile.role === 'ADMIN'
  const [documents, setDocuments] = useState<SignedDocumentSummary[]>([])
  const [loadingDocs, setLoadingDocs] = useState(false)
  const [selectedKind, setSelectedKind] = useState<InteractiveDocumentKind>(
    profile.role === 'OWNER' ? 'owner_mandate' : 'viewing_report',
  )
  const [activeDoc, setActiveDoc] = useState<SignedDocumentSummary | null>(null)
  const [step, setStep] = useState<WizardStep>('overview')
  const [saving, setSaving] = useState(false)
  const [signing, setSigning] = useState(false)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [touched, setTouched] = useState<Record<string, boolean>>({})

  // Agent "Trimite un document clientului" form
  const [showSendForm, setShowSendForm] = useState(false)
  const [sendKind, setSendKind] = useState<InteractiveDocumentKind>('viewing_report')
  const [sendRecipientEmail, setSendRecipientEmail] = useState('')
  const [sendRecipientName, setSendRecipientName] = useState('')
  const [sendPropertyAddress, setSendPropertyAddress] = useState('')
  const [sendingToClient, setSendingToClient] = useState(false)

  // Signature step state
  const [signerRole, setSignerRole] = useState<SignerPartyRole>(() =>
    profile.role === 'OWNER' ? 'OWNER' : isStaff ? 'AGENT' : 'CLIENT',
  )
  const [signerName, setSignerName] = useState(profile.fullName || '')
  const [signerPlace, setSignerPlace] = useState('București')
  const [signatureMethod, setSignatureMethod] = useState<'DRAWN' | 'TYPED'>('DRAWN')
  const [typedSignature, setTypedSignature] = useState(profile.fullName || '')
  const [consentAccepted, setConsentAccepted] = useState(false)
  const [hasDrawnInk, setHasDrawnInk] = useState(false)
  const [previewHash, setPreviewHash] = useState<string>('')

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const drawingRef = useRef(false)
  const fieldRefs = useRef<Record<string, HTMLInputElement | HTMLTextAreaElement | null>>({})

  const template: InteractiveDocumentTemplate = INTERACTIVE_DOCUMENT_TEMPLATES[selectedKind]

  const buildInitialValues = useCallback(
    (tpl: InteractiveDocumentTemplate) =>
      buildPrefilledDocumentValues(tpl, {
        userName: profile.fullName,
        userEmail: profile.email,
        userPhone: profile.phone,
        userRole: profile.role,
        propertyAddress: selectedViewing?.propertyTitle || '',
        propertyTitle: selectedViewing?.propertyTitle || '',
        agentName: isStaff ? profile.fullName : 'Andrei Ionescu',
        viewingDate: selectedViewing?.date || '',
        viewingTime: selectedViewing?.startTime || '',
      }),
    [isStaff, profile.email, profile.fullName, profile.phone, profile.role, selectedViewing],
  )

  const [values, setValues] = useState<Record<string, string>>(() =>
    buildInitialValues(INTERACTIVE_DOCUMENT_TEMPLATES[profile.role === 'OWNER' ? 'owner_mandate' : 'viewing_report']),
  )

  const fieldMap = useMemo(() => {
    const map: Record<string, InlineFieldSpec> = {}
    for (const f of template.fields) map[f.key] = f
    return map
  }, [template.fields])

  const progress = useMemo(
    () => computeDocumentProgress(template.fields, values),
    [template.fields, values],
  )

  const loadDocuments = useCallback(async () => {
    if (!accessToken) return
    setLoadingDocs(true)
    try {
      const res = await fetch('/api/documents', {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      if (res.ok) {
        const data = (await res.json()) as { documents?: SignedDocumentSummary[] }
        setDocuments(data.documents || [])
      }
    } catch {
      // ignore transient load failure
    } finally {
      setLoadingDocs(false)
    }
  }, [accessToken])

  useEffect(() => {
    void loadDocuments()
  }, [loadDocuments])

  // Compute live SHA-256 preview when entering Review or Sign step
  useEffect(() => {
    if (step !== 'review' && step !== 'sign') return
    const docNum = activeDoc?.documentNumber || 'HQS-PREVIEW'
    const rendered = renderCanonicalDocumentText(template, docNum, values)
    void computeCanonicalDocumentHash({
      documentNumber: docNum,
      kind: template.kind,
      title: template.title,
      renderedText: rendered,
      fieldValues: values,
    }).then(setPreviewHash)
  }, [activeDoc?.documentNumber, step, template, values])

  const initCanvas = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1
    const rect = canvas.getBoundingClientRect()
    const w = Math.max(280, Math.round(rect.width || 480))
    const h = 150
    canvas.width = w * dpr
    canvas.height = h * dpr
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(dpr, dpr)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 2.4
    ctx.strokeStyle = '#0f2b5b'
    setHasDrawnInk(false)
  }, [])

  useEffect(() => {
    if (step === 'sign' && signatureMethod === 'DRAWN') {
      const id = requestAnimationFrame(() => initCanvas())
      return () => cancelAnimationFrame(id)
    }
  }, [step, signatureMethod, initCanvas])

  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!
    const rect = canvas.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    canvas.setPointerCapture(e.pointerId)
    drawingRef.current = true
    const pos = getPointerPos(e)
    ctx.beginPath()
    ctx.moveTo(pos.x, pos.y)
    ctx.lineTo(pos.x + 0.1, pos.y + 0.1)
    ctx.stroke()
    setHasDrawnInk(true)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const pos = getPointerPos(e)
    ctx.lineTo(pos.x, pos.y)
    ctx.stroke()
  }

  const handlePointerUp = () => {
    drawingRef.current = false
  }

  const journeySteps = useMemo(
    () =>
      computeJourneySteps({
        viewerRole: profile.role,
        viewerUserId: profile.id,
        viewerEmail: profile.email,
        hasScheduledViewing: viewings.length > 0,
        documents,
        viewingId: selectedViewing?.id ?? null,
      }),
    [documents, profile.email, profile.id, profile.role, selectedViewing?.id, viewings.length],
  )

  const staffTodoQueue = useMemo(
    () => (isStaff ? buildStaffTodoQueue(documents, profile.id, profile.email) : []),
    [documents, isStaff, profile.email, profile.id],
  )

  const openNewDocument = (kind: InteractiveDocumentKind) => {
    const tpl = INTERACTIVE_DOCUMENT_TEMPLATES[kind]
    setSelectedKind(kind)
    setActiveDoc(null)
    setValues(buildInitialValues(tpl))
    setTouched({})
    setConsentAccepted(false)
    setStep('fill')
  }

  const openExistingDocument = (doc: SignedDocumentSummary, jumpToSign = false) => {
    const tpl = INTERACTIVE_DOCUMENT_TEMPLATES[doc.kind]
    setSelectedKind(doc.kind)
    setActiveDoc(doc)
    setValues({ ...buildInitialValues(tpl), ...doc.fieldValues })
    setTouched({})
    setConsentAccepted(false)
    const assessment = assessDocumentForViewer(doc, profile.role, profile.id, profile.email)
    if (assessment.viewerSignRole) setSignerRole(assessment.viewerSignRole)
    setSignerPlace(doc.fieldValues.signing_place || 'București')

    if (doc.status === 'SIGNED') {
      setStep('signed')
    } else if (doc.lockedAt) {
      setStep(jumpToSign && assessment.canViewerSignNow ? 'sign' : 'signed')
    } else {
      setStep('fill')
    }
  }

  const handleStepAction = (jStep: ComputedJourneyStep) => {
    if (jStep.id === 'viewing') {
      onScheduleViewing?.()
      return
    }
    if (jStep.document) {
      openExistingDocument(jStep.document, jStep.canViewerSignNow)
      return
    }
    if (jStep.documentKind) {
      openNewDocument(jStep.documentKind)
    }
  }

  const handleJumpToNextField = () => {
    const targetKey = progress.nextMissingKey || Object.keys(progress.errors)[0]
    if (!targetKey) return
    setTouched((prev) => ({ ...prev, [targetKey]: true }))
    const el = fieldRefs.current[targetKey]
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el.focus()
    }
  }

  const persistDocument = async (targetStatus: 'DRAFT' | 'AWAITING_SIGNATURE'): Promise<SignedDocumentSummary | null> => {
    if (!accessToken) {
      toast.error('Autentifică-te pentru a salva documentul.')
      return null
    }
    setSaving(true)
    try {
      const url = activeDoc ? `/api/documents/${activeDoc.id}` : '/api/documents'
      const method = activeDoc ? 'PATCH' : 'POST'
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          kind: selectedKind,
          viewingId: selectedViewing?.id ?? null,
          propertyId: selectedViewing?.propertyId ?? null,
          fieldValues: values,
          status: targetStatus,
        }),
      })
      const data = (await res.json()) as { document?: SignedDocumentSummary; error?: string }
      if (!res.ok || !data.document) {
        toast.error(data.error || 'Documentul nu a putut fi salvat.')
        return null
      }
      setActiveDoc(data.document)
      void loadDocuments()
      return data.document
    } catch {
      toast.error('Eroare de conexiune la salvarea documentului.')
      return null
    } finally {
      setSaving(false)
    }
  }

  const handleGoToReview = async () => {
    const allTouched: Record<string, boolean> = {}
    for (const f of template.fields) allTouched[f.key] = true
    setTouched(allTouched)

    if (!progress.isValid) {
      toast.error('Mai sunt câteva câmpuri obligatorii de completat.')
      handleJumpToNextField()
      return
    }
    const saved = await persistDocument('AWAITING_SIGNATURE')
    if (saved) {
      const defaultRole = template.parties.some((p) => p.role === signerRole)
        ? signerRole
        : template.parties[0].role
      setSignerRole(defaultRole)
      setSignerPlace(values.signing_place || 'București')
      setStep('review')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  const handleConfirmSign = async () => {
    if (!accessToken || !activeDoc) return
    if (!consentAccepted) {
      toast.error('Bifează căsuța de confirmare înainte de semnare.')
      return
    }
    if (!signerName.trim()) {
      toast.error('Introdu numele tău complet.')
      return
    }
    let dataUrl: string | null = null
    if (signatureMethod === 'DRAWN') {
      if (!hasDrawnInk || !canvasRef.current) {
        toast.error('Desenează semnătura în chenarul de mai sus.')
        return
      }
      dataUrl = canvasRef.current.toDataURL('image/png')
    }

    setSigning(true)
    try {
      const res = await fetch(`/api/documents/${activeDoc.id}/sign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          signerRole,
          signerName: signerName.trim(),
          signerPlace: signerPlace.trim() || 'București',
          signatureMethod,
          signatureDataUrl: dataUrl,
          signatureTypedText: signatureMethod === 'TYPED' ? (typedSignature.trim() || signerName.trim()) : null,
          consentAccepted: true,
        }),
      })
      const data = (await res.json()) as { document?: SignedDocumentSummary; error?: string }
      if (!res.ok || !data.document) {
        toast.error(data.error || 'Semnătura nu a putut fi înregistrată.')
        return
      }
      setActiveDoc(data.document)
      setStep('signed')
      toast.success(
        data.document.status === 'SIGNED'
          ? 'Document finalizat! Îți poți descărca PDF-ul semnat.'
          : 'Ai semnat cu succes! Acum așteptăm contrasemnătura celeilalte părți.',
      )
      void loadDocuments()
    } catch {
      toast.error('Eroare de conexiune la semnare.')
    } finally {
      setSigning(false)
    }
  }

  const handleSendToClient = async () => {
    if (!accessToken) return
    if (!sendRecipientEmail.trim()) {
      toast.error('Introdu adresa de e-mail a clientului sau proprietarului.')
      return
    }
    setSendingToClient(true)
    try {
      const tpl = INTERACTIVE_DOCUMENT_TEMPLATES[sendKind]
      const recipientRole = sendKind === 'owner_mandate' ? 'OWNER' : 'CLIENT'
      const prefill = buildPrefilledDocumentValues(tpl, {
        agentName: profile.fullName,
        propertyAddress: sendPropertyAddress.trim() || selectedViewing?.propertyTitle || '',
        viewingDate: selectedViewing?.date || '',
        viewingTime: selectedViewing?.startTime || '',
      })
      if (recipientRole === 'OWNER') {
        prefill.owner_email = sendRecipientEmail.trim()
        if (sendRecipientName.trim()) prefill.owner_name = sendRecipientName.trim()
      } else {
        prefill.client_email = sendRecipientEmail.trim()
        if (sendRecipientName.trim()) prefill.client_name = sendRecipientName.trim()
      }

      const res = await fetch('/api/documents', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          kind: sendKind,
          viewingId: selectedViewing?.id ?? null,
          propertyId: selectedViewing?.propertyId ?? null,
          fieldValues: prefill,
          status: 'AWAITING_SIGNATURE',
          recipientEmail: sendRecipientEmail.trim(),
          recipientName: sendRecipientName.trim() || null,
          recipientRole,
        }),
      })
      const data = (await res.json()) as { document?: SignedDocumentSummary; error?: string }
      if (!res.ok || !data.document) {
        toast.error(data.error || 'Nu am putut trimite documentul.')
        return
      }
      toast.success(`Documentul ${data.document.documentNumber} a fost trimis către ${sendRecipientEmail.trim()}. Va apărea ca următor pas în contul său.`)
      setShowSendForm(false)
      setSendRecipientEmail('')
      setSendRecipientName('')
      setSendPropertyAddress('')
      void loadDocuments()
    } catch {
      toast.error('Eroare de conexiune la trimiterea documentului.')
    } finally {
      setSendingToClient(false)
    }
  }

  const handleDownloadPdf = async (doc: SignedDocumentSummary) => {
    if (!accessToken) return
    setDownloadingPdf(true)
    try {
      const res = await fetch(`/api/documents/${doc.id}/pdf`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      if (!res.ok) {
        toast.error('PDF-ul nu a putut fi generat.')
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${doc.documentNumber}.pdf`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
    } catch {
      toast.error('Eroare la descărcarea PDF-ului.')
    } finally {
      setDownloadingPdf(false)
    }
  }

  const renderInlineSegment = (seg: ParagraphSegment, idx: number, readOnly: boolean) => {
    if (seg.type === 'text') {
      return seg.bold ? <strong key={idx} className="font-semibold text-slate-950">{seg.text}</strong> : <span key={idx}>{seg.text}</span>
    }

    const spec = fieldMap[seg.key]
    if (!spec) return null
    const val = values[spec.key] ?? ''
    const err = progress.errors[spec.key]
    const showErr = Boolean(err && touched[spec.key])
    const isFilledValid = Boolean(val.trim() && !err)

    if (readOnly) {
      if (!val.trim() && !spec.required) return <span key={idx}>—</span>
      return (
        <span key={idx} className="inline-block border-b border-slate-400 px-1.5 font-semibold text-slate-950">
          {val.trim() || '________________'}
        </span>
      )
    }

    if (spec.type === 'textarea') {
      return (
        <span key={idx} className="mt-2 block">
          <textarea
            ref={(el) => { fieldRefs.current[spec.key] = el }}
            aria-label={spec.label}
            rows={2}
            value={val}
            placeholder={spec.placeholder}
            onBlur={() => setTouched((prev) => ({ ...prev, [spec.key]: true }))}
            onChange={(e) => setValues((prev) => ({ ...prev, [spec.key]: e.target.value }))}
            className="w-full rounded-md border border-dashed border-slate-300 bg-slate-50/70 px-3 py-2 font-sans text-sm text-slate-900 outline-none transition focus:border-teal-600 focus:bg-white focus:ring-2 focus:ring-teal-500/20"
          />
        </span>
      )
    }

    const stateClasses = showErr
      ? 'border-red-500 bg-red-50/80 text-red-900 focus:ring-red-500/20'
      : isFilledValid
        ? 'border-emerald-600/70 bg-emerald-50/40 text-slate-950 focus:ring-emerald-500/20'
        : spec.required
          ? 'border-amber-500 bg-amber-50/70 text-slate-950 focus:ring-amber-500/20'
          : 'border-slate-300 border-dashed bg-slate-50/60 text-slate-900 focus:ring-teal-500/20'

    return (
      <span key={idx} className="inline-flex flex-col align-baseline mx-0.5 my-0.5">
        <input
          ref={(el) => { fieldRefs.current[spec.key] = el }}
          id={`inline-field-${spec.key}`}
          type={spec.type === 'date' ? 'date' : spec.type === 'email' ? 'email' : 'text'}
          aria-label={spec.label}
          aria-invalid={showErr}
          value={val}
          placeholder={spec.placeholder}
          onBlur={() => setTouched((prev) => ({ ...prev, [spec.key]: true }))}
          onChange={(e) => setValues((prev) => ({ ...prev, [spec.key]: e.target.value }))}
          className={`inline-block rounded-t-sm border-b-2 px-1.5 py-0.5 font-sans text-[13.5px] font-medium outline-none transition focus:ring-2 ${spec.widthClass || 'w-44'} max-w-full ${stateClasses}`}
        />
        {showErr && (
          <span className="mt-0.5 font-sans text-[11px] font-medium text-red-600" role="alert">
            {err}
          </span>
        )}
      </span>
    )
  }

  // Primary spotlight action for Overview
  const primarySpotlight = useMemo(() => {
    if (isStaff && staffTodoQueue.length > 0) {
      const top = staffTodoQueue[0]
      return {
        title: top.priority === 'SIGN_NOW' ? 'Ai un document care așteaptă contrasemnătura ta' : 'Document trimis — așteaptă clientul',
        description: `${INTERACTIVE_DOCUMENT_TEMPLATES[top.document.kind]?.shortTitle} (${top.document.documentNumber}) · ${top.summary}`,
        cta: top.ctaLabel,
        onClick: () => openExistingDocument(top.document, top.priority === 'SIGN_NOW'),
      }
    }
    const actionStep = journeySteps.find((s) => s.status === 'ACTION_REQUIRED')
    if (actionStep) {
      return {
        title: `Următorul pas: ${actionStep.title}`,
        description: `${actionStep.whoActsLabel}. ${actionStep.plainDescription}`,
        cta: actionStep.ctaLabel,
        onClick: () => handleStepAction(actionStep),
      }
    }
    const nextUnstarted = journeySteps.find((s) => s.status === 'NOT_STARTED')
    if (nextUnstarted) {
      return {
        title: `Pasul următor: ${nextUnstarted.title}`,
        description: nextUnstarted.plainDescription,
        cta: nextUnstarted.ctaLabel,
        onClick: () => handleStepAction(nextUnstarted),
      }
    }
    return null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStaff, journeySteps, staffTodoQueue])

  const activeDocAssessment = activeDoc
    ? assessDocumentForViewer(activeDoc, profile.role, profile.id, profile.email)
    : null

  // ==================== OVERVIEW MODE (Guided Journey "Dosarul meu") ====================
  if (step === 'overview') {
    return (
      <section aria-label="Dosarul meu — pașii documentelor" className="space-y-6">
        {/* Single Primary Next-Action Card */}
        {primarySpotlight && (
          <div className="rounded-2xl border-2 border-teal-700/25 bg-teal-50/50 p-5 shadow-2xs dark:bg-teal-950/20">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-teal-800 dark:text-teal-300">
                  <FileSignature className="h-3.5 w-3.5" /> Ce ai de făcut acum
                </span>
                <h2 className="text-lg font-semibold text-foreground">{primarySpotlight.title}</h2>
                <p className="text-sm text-muted-foreground">{primarySpotlight.description}</p>
              </div>
              <Button
                type="button"
                className="shrink-0 bg-teal-700 text-white hover:bg-teal-800"
                onClick={primarySpotlight.onClick}
              >
                {primarySpotlight.cta} <ArrowRight className="ml-1.5 h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {/* AGENT / ADMIN "De făcut" Queue + "Trimite document clientului" */}
        {isStaff && (
          <div className="rounded-2xl border bg-card p-5 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">De făcut — coada agentului ({staffTodoQueue.length})</h2>
                <p className="text-xs text-muted-foreground">
                  Documente care așteaptă contrasemnătura ta sau completarea de către client.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant={showSendForm ? 'outline' : 'default'}
                className={showSendForm ? '' : 'bg-teal-700 text-white hover:bg-teal-800'}
                onClick={() => setShowSendForm((v) => !v)}
              >
                <Send className="mr-1.5 h-3.5 w-3.5" />
                {showSendForm ? 'Închide formularul' : 'Trimite un document clientului'}
              </Button>
            </div>

            {showSendForm && (
              <div className="rounded-xl border bg-muted/30 p-4 space-y-3">
                <p className="text-xs font-medium text-foreground">
                  Pregătește un document — clientul îl va vedea imediat ca pas prioritar în contul său.
                </p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label htmlFor="send-kind" className="text-xs text-muted-foreground">Tip document</label>
                    <select
                      id="send-kind"
                      value={sendKind}
                      onChange={(e) => setSendKind(e.target.value as InteractiveDocumentKind)}
                      className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      {INTERACTIVE_DOCUMENT_LIST.map((t) => (
                        <option key={t.kind} value={t.kind}>{t.shortTitle}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="send-email" className="text-xs text-muted-foreground">E-mail client / proprietar</label>
                    <Input
                      id="send-email"
                      type="email"
                      value={sendRecipientEmail}
                      onChange={(e) => setSendRecipientEmail(e.target.value)}
                      placeholder="client@hqsimobiliare.ro"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <label htmlFor="send-name" className="text-xs text-muted-foreground">Nume destinatar (opțional)</label>
                    <Input
                      id="send-name"
                      value={sendRecipientName}
                      onChange={(e) => setSendRecipientName(e.target.value)}
                      placeholder="Elena Marinescu"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <label htmlFor="send-prop" className="text-xs text-muted-foreground">Adresă proprietate (opțional)</label>
                    <Input
                      id="send-prop"
                      value={sendPropertyAddress}
                      onChange={(e) => setSendPropertyAddress(e.target.value)}
                      placeholder="Bd. Primăverii nr. 24"
                      className="mt-1"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    className="bg-teal-700 text-white hover:bg-teal-800"
                    disabled={sendingToClient}
                    onClick={() => void handleSendToClient()}
                  >
                    {sendingToClient ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Send className="mr-1.5 h-3.5 w-3.5" />}
                    Trimite documentul
                  </Button>
                </div>
              </div>
            )}

            {staffTodoQueue.length === 0 ? (
              <p className="rounded-xl border border-dashed p-4 text-center text-xs text-muted-foreground">
                Nu ai documente restante acum. Când un client semnează un document, acesta apare automat aici pentru contrasemnare.
              </p>
            ) : (
              <div className="divide-y rounded-xl border">
                {staffTodoQueue.map((item) => (
                  <div key={item.document.id} className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold">
                          {INTERACTIVE_DOCUMENT_TEMPLATES[item.document.kind]?.shortTitle}
                        </span>
                        <span className="font-mono text-xs text-muted-foreground">{item.document.documentNumber}</span>
                        <Badge
                          variant="outline"
                          className={item.priority === 'SIGN_NOW' ? STEP_BADGE_STYLES.ACTION_REQUIRED : STEP_BADGE_STYLES.WAITING_OTHER}
                        >
                          {item.badgeLabel}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">{item.summary}</p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={item.priority === 'SIGN_NOW' ? 'default' : 'outline'}
                      className={item.priority === 'SIGN_NOW' ? 'bg-teal-700 text-white hover:bg-teal-800' : ''}
                      onClick={() => openExistingDocument(item.document, item.priority === 'SIGN_NOW')}
                    >
                      {item.ctaLabel}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Compact Property / Dossier Selector (when user has viewings) */}
        {viewings.length > 0 && (
          <div className="rounded-2xl border bg-card p-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Proprietatea selectată ({viewings.length} {viewings.length === 1 ? 'dosar' : 'dosare'})
              </span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {viewings.map((v) => {
                const active = selectedViewing?.id === v.id
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onSelectViewing?.(v.id)}
                    className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                      active
                        ? 'border-teal-600 bg-teal-50/70 font-semibold text-teal-950 dark:bg-teal-950/30 dark:text-teal-100'
                        : 'border-border bg-background hover:bg-muted/50'
                    }`}
                  >
                    <CalendarDays className="h-3.5 w-3.5 shrink-0 text-teal-700" />
                    <span className="max-w-[240px] truncate">{v.propertyTitle}</span>
                    <span className="text-muted-foreground">· {v.date}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Guided Step-by-Step Journey Tracker */}
        <div className="rounded-2xl border bg-card p-5 shadow-2xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">
                {profile.role === 'OWNER' ? 'Parcursul proprietarului — pas cu pas' : 'Dosarul meu — pașii tranzacției'}
              </h2>
              <p className="text-xs text-muted-foreground">
                Fiecare document se completează direct în pagină și se semnează electronic în 3 pași simpli.
              </p>
            </div>
            {loadingDocs && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          </div>

          <ol className="space-y-3">
            {journeySteps.map((jStep) => {
              const badgeCls = STEP_BADGE_STYLES[jStep.status] || STEP_BADGE_STYLES.NOT_STARTED
              const isDone = jStep.status === 'COMPLETED'
              const isAction = jStep.status === 'ACTION_REQUIRED'
              return (
                <li
                  key={jStep.id}
                  className={`flex flex-col gap-3 rounded-xl border p-4 transition sm:flex-row sm:items-center sm:justify-between ${
                    isAction
                      ? 'border-amber-400/80 bg-amber-50/40 dark:bg-amber-950/15'
                      : isDone
                        ? 'border-emerald-200 bg-emerald-50/25 dark:bg-emerald-950/10'
                        : 'border-border bg-background'
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        isDone
                          ? 'bg-emerald-600 text-white'
                          : isAction
                            ? 'bg-amber-500 text-white'
                            : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {isDone ? <Check className="h-4 w-4" /> : jStep.stepNumber}
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-foreground">{jStep.title}</h3>
                        <Badge variant="outline" className={badgeCls}>
                          {jStep.badgeLabel}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">{jStep.plainDescription}</p>
                      <p className="text-xs font-medium text-foreground/80">{jStep.whoActsLabel}</p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 pl-11 sm:pl-0">
                    {jStep.document && jStep.document.status === 'SIGNED' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={downloadingPdf}
                        onClick={() => void handleDownloadPdf(jStep.document!)}
                      >
                        <Download className="mr-1.5 h-3.5 w-3.5" /> PDF
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant={isAction ? 'default' : 'outline'}
                      className={isAction ? 'bg-teal-700 text-white hover:bg-teal-800' : ''}
                      onClick={() => handleStepAction(jStep)}
                    >
                      {jStep.ctaLabel} <ArrowRight className="ml-1 h-3.5 w-3.5" />
                    </Button>
                  </div>
                </li>
              )
            })}
          </ol>

          {/* Secondary option to open Contract de închiriere or other document */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-xs text-muted-foreground">
            <span>Ai nevoie de un alt tip de document (ex. contract de închiriere sau mandat)?</span>
            <div className="flex flex-wrap gap-1.5">
              {INTERACTIVE_DOCUMENT_LIST.map((tpl) => (
                <button
                  key={tpl.kind}
                  type="button"
                  onClick={() => openNewDocument(tpl.kind)}
                  className="rounded-md border px-2.5 py-1 text-xs font-medium text-foreground transition hover:border-teal-600 hover:bg-teal-50/50"
                >
                  + {tpl.shortTitle}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* All Saved & Signed Documents List */}
        {documents.length > 0 && (
          <div className="rounded-2xl border bg-card p-5 shadow-2xs">
            <h2 className="text-base font-semibold">Documentele tale ({documents.length})</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Deschide orice document pentru a vedea statusul semnăturilor sau pentru a descărca PDF-ul.
            </p>
            <div className="mt-3 divide-y rounded-xl border">
              {documents.map((doc) => {
                const assessed = assessDocumentForViewer(doc, profile.role, profile.id, profile.email)
                return (
                  <div key={doc.id} className="flex flex-col gap-2 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                      <FileText className="h-4 w-4 shrink-0 text-teal-700" />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium">{INTERACTIVE_DOCUMENT_TEMPLATES[doc.kind]?.shortTitle}</span>
                          <span className="font-mono text-xs text-muted-foreground">{doc.documentNumber}</span>
                          <Badge variant="outline" className={STEP_BADGE_STYLES[assessed.status]}>
                            {assessed.badgeLabel}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">{assessed.whoActsLabel}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 pl-7 sm:pl-0">
                      {doc.lockedAt && (
                        <Button type="button" size="sm" variant="outline" onClick={() => void handleDownloadPdf(doc)}>
                          <Download className="mr-1.5 h-3.5 w-3.5" /> PDF
                        </Button>
                      )}
                      <Button type="button" size="sm" variant="outline" onClick={() => openExistingDocument(doc, assessed.canViewerSignNow)}>
                        {assessed.ctaLabel}
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </section>
    )
  }

  // ==================== 3-STEP WIZARD MODE (1. Completează -> 2. Verifică -> 3. Semnează) ====================
  const wizardIndex = step === 'fill' ? 1 : step === 'review' ? 2 : 3

  return (
    <section aria-label="Completare și semnare document" className="space-y-5">
      {/* Top Wizard Navigation & Clear 3-Step Indicator */}
      <div className="rounded-2xl border bg-card p-4 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button type="button" variant="ghost" size="sm" onClick={() => setStep('overview')}>
            <ArrowLeft className="mr-1.5 h-4 w-4" /> Înapoi la Dosarul meu
          </Button>
          <span className="text-xs font-medium text-muted-foreground">
            {template.shortTitle} {activeDoc ? `· ${activeDoc.documentNumber}` : ''}
          </span>
        </div>

        {/* 3-Step Progress Header */}
        <ol className="grid grid-cols-3 gap-2">
          {[
            { num: 1, label: 'Completează', desc: 'Scrie datele în document' },
            { num: 2, label: 'Verifică', desc: 'Recitește înainte de semnare' },
            { num: 3, label: 'Semnează', desc: 'Semnătură electronică & PDF' },
          ].map((s) => {
            const done = wizardIndex > s.num || step === 'signed'
            const current = wizardIndex === s.num && step !== 'signed'
            return (
              <li
                key={s.num}
                className={`rounded-xl border p-2.5 sm:p-3 ${
                  current
                    ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/30'
                    : done
                      ? 'border-emerald-300 bg-emerald-50/40 dark:bg-emerald-950/20'
                      : 'border-border bg-muted/20 opacity-75'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      done ? 'bg-emerald-600 text-white' : current ? 'bg-teal-700 text-white' : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : s.num}
                  </span>
                  <span className="text-xs font-semibold sm:text-sm">{s.label}</span>
                </div>
                <p className="mt-1 hidden text-[11px] text-muted-foreground sm:block">{s.desc}</p>
              </li>
            )
          })}
        </ol>
      </div>

      {/* Post-Sign Clear Next-Step Banner */}
      {step === 'signed' && activeDoc && activeDocAssessment && (
        <div className="rounded-2xl border-2 border-emerald-500/40 bg-emerald-50/60 p-5 shadow-2xs dark:bg-emerald-950/20">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300">
                {activeDoc.status === 'SIGNED' ? <CheckCircle2 className="h-5 w-5" /> : <Clock className="h-5 w-5" />}
                <h3 className="text-base font-semibold">
                  {activeDoc.status === 'SIGNED' ? 'Document finalizat și semnat de toate părțile!' : 'Documentul a fost semnat și blocat'}
                </h3>
              </div>
              <p className="text-sm text-muted-foreground">{activeDocAssessment.nextStepExplanation}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeDocAssessment.canViewerSignNow && (
                <Button
                  type="button"
                  className="bg-teal-700 text-white hover:bg-teal-800"
                  onClick={() => {
                    if (activeDocAssessment.viewerSignRole) setSignerRole(activeDocAssessment.viewerSignRole)
                    setConsentAccepted(false)
                    setStep('sign')
                  }}
                >
                  <PenTool className="mr-1.5 h-4 w-4" /> Contrasemnează acum
                </Button>
              )}
              <Button
                type="button"
                variant={activeDocAssessment.canViewerSignNow ? 'outline' : 'default'}
                className={activeDocAssessment.canViewerSignNow ? '' : 'bg-teal-700 text-white hover:bg-teal-800'}
                disabled={downloadingPdf}
                onClick={() => void handleDownloadPdf(activeDoc)}
              >
                {downloadingPdf ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />}
                Descarcă PDF semnat
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Sticky Action Bar for Fill / Review */}
      {(step === 'fill' || step === 'review') && (
        <div className="sticky top-2 z-20 rounded-xl border bg-background/95 p-3 shadow-sm backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {step === 'fill' ? (
              <>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium">
                    <strong className="text-teal-700">{progress.completedRequired} din {progress.totalRequired}</strong> câmpuri obligatorii completate
                  </span>
                  <div className="hidden h-2 w-28 overflow-hidden rounded-full bg-slate-200 sm:block">
                    <div className="h-full rounded-full bg-teal-600 transition-all" style={{ width: `${progress.percent}%` }} />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {progress.nextMissingKey && (
                    <Button type="button" variant="outline" size="sm" onClick={handleJumpToNextField}>
                      Câmpul următor <ArrowRight className="ml-1 h-3.5 w-3.5" />
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={saving}
                    onClick={() => void persistDocument('DRAFT').then((d) => d && toast.success('Ciorna a fost salvată. Poți reveni oricând din Dosarul meu.'))}
                  >
                    {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1.5 h-3.5 w-3.5" />}
                    Salvează
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="bg-teal-700 text-white hover:bg-teal-800"
                    disabled={saving}
                    onClick={() => void handleGoToReview()}
                  >
                    Continuă la verificare <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                  </Button>
                </div>
              </>
            ) : (
              <>
                <span className="text-sm font-medium text-foreground">
                  Verifică textul de mai jos. Dacă totul este corect, treci la semnare.
                </span>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setStep('fill')}>
                    Modifică datele
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="bg-teal-700 text-white hover:bg-teal-800"
                    onClick={() => setStep('sign')}
                  >
                    Mergi la semnare <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Step 3: Electronic Signature Panel (shown RIGHT AT TOP in sign step so user doesn't have to hunt for it!) */}
      {step === 'sign' && (
        <div id="document-sign-step" className="mx-auto max-w-[820px] rounded-2xl border-2 border-teal-700/30 bg-card p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <FileSignature className="h-5 w-5 text-teal-700" />
              <h3 className="text-base font-semibold">Semnează electronic documentul</h3>
            </div>
            {!activeDoc?.lockedAt && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setStep('review')}>
                Înapoi la verificare
              </Button>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            După confirmare, documentul se blochează și primești imediat PDF-ul final cu semnătura ta.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="sig-role" className="text-xs font-medium text-muted-foreground">Semnezi în calitate de</label>
              <select
                id="sig-role"
                value={signerRole}
                onChange={(e) => setSignerRole(e.target.value as SignerPartyRole)}
                className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {template.parties.map((p) => (
                  <option key={p.role} value={p.role}>{p.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="sig-name" className="text-xs font-medium text-muted-foreground">Nume complet</label>
              <Input
                id="sig-name"
                value={signerName}
                onChange={(e) => {
                  setSignerName(e.target.value)
                  if (!typedSignature) setTypedSignature(e.target.value)
                }}
                placeholder="Ion Popescu"
                className="mt-1"
              />
            </div>
            <div>
              <label htmlFor="sig-place" className="text-xs font-medium text-muted-foreground">Localitate</label>
              <Input
                id="sig-place"
                value={signerPlace}
                onChange={(e) => setSignerPlace(e.target.value)}
                placeholder="București"
                className="mt-1"
              />
            </div>
          </div>

          <div className="mt-5 flex gap-2">
            <Button
              type="button"
              size="sm"
              variant={signatureMethod === 'DRAWN' ? 'default' : 'outline'}
              onClick={() => setSignatureMethod('DRAWN')}
            >
              <PenTool className="mr-1.5 h-3.5 w-3.5" /> Desenează semnătura
            </Button>
            <Button
              type="button"
              size="sm"
              variant={signatureMethod === 'TYPED' ? 'default' : 'outline'}
              onClick={() => setSignatureMethod('TYPED')}
            >
              <Type className="mr-1.5 h-3.5 w-3.5" /> Tastează semnătura
            </Button>
          </div>

          {signatureMethod === 'DRAWN' ? (
            <div className="mt-3">
              <div className="relative overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-white">
                <canvas
                  ref={canvasRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="h-[150px] w-full touch-none cursor-crosshair"
                />
                {!hasDrawnInk && (
                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400">
                    Desenează aici semnătura cu mouse-ul sau degetul
                  </span>
                )}
              </div>
              <div className="mt-2 flex justify-end">
                <Button type="button" variant="ghost" size="sm" onClick={initCanvas}>
                  <Eraser className="mr-1.5 h-3.5 w-3.5" /> Șterge
                </Button>
              </div>
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              <Input
                aria-label="Text semnătură tipărită"
                value={typedSignature}
                onChange={(e) => setTypedSignature(e.target.value)}
                placeholder="Introdu numele tău complet"
              />
              <div className="flex h-24 items-center justify-center rounded-xl border bg-white px-4">
                <span className="border-b border-slate-300 px-6 pb-1 font-serif text-3xl italic text-blue-950">
                  {typedSignature || signerName || 'Semnătura ta'}
                </span>
              </div>
            </div>
          )}

          <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border bg-muted/40 p-3.5 text-xs leading-relaxed">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-teal-700"
            />
            <span>
              Confirm că am verificat documentul, datele sunt corecte și sunt de acord să semnez electronic (semnătură electronică simplă).
            </span>
          </label>

          <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
            <Button
              type="button"
              className="bg-teal-700 text-white hover:bg-teal-800"
              disabled={signing || !consentAccepted}
              onClick={() => void handleConfirmSign()}
            >
              {signing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileCheck2 className="mr-2 h-4 w-4" />}
              Semnează și blochează documentul
            </Button>
          </div>
        </div>
      )}

      {/* Real A4 Paper Document Sheet */}
      <div className="rounded-2xl border bg-slate-100/90 p-3 sm:p-8 dark:bg-slate-900/60">
        <article
          id="document-a4-sheet"
          className="mx-auto max-w-[820px] rounded-xs border border-slate-200 bg-white text-slate-900 shadow-lg"
        >
          <div className="h-2.5 w-full bg-teal-800" />
          <div className="px-5 py-7 sm:px-14 sm:py-11">
            <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
              <div>
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-md bg-teal-800 text-xs font-bold tracking-wider text-white">
                    HQS
                  </div>
                  <div>
                    <p className="text-sm font-bold tracking-wide text-teal-900">
                      {HQS_LETTERHEAD_DEFAULTS.companyName}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      CUI: {HQS_LETTERHEAD_DEFAULTS.cui} · Reg. Com.: {HQS_LETTERHEAD_DEFAULTS.tradeRegistry}
                    </p>
                  </div>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  {HQS_LETTERHEAD_DEFAULTS.registeredOffice} · {HQS_LETTERHEAD_DEFAULTS.email} · {HQS_LETTERHEAD_DEFAULTS.website.replace(/^https?:\/\//, '')}
                </p>
              </div>
              <div className="text-right">
                <p className="font-mono text-xs font-semibold text-slate-800">
                  Nr. {activeDoc?.documentNumber || 'HQS-CIORNĂ'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {activeDoc?.lockedAt ? 'Document blocat și protejat' : 'Document electronic'}
                </p>
              </div>
            </header>

            <div className="my-7 text-center">
              <h3 className="font-serif text-lg font-bold tracking-wide text-slate-950 sm:text-xl">
                {template.title}
              </h3>
              <p className="mt-1 text-xs text-slate-500">{template.subtitle}</p>
            </div>

            {step === 'fill' && (
              <div className="mb-6 flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs border border-amber-500 bg-amber-100" /> Obligatoriu de completat
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs border border-emerald-600 bg-emerald-100" /> Completat
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs border border-dashed border-slate-400 bg-white" /> Opțional
                </span>
              </div>
            )}

            <div className="space-y-5 font-serif text-[15px] leading-8 text-slate-800">
              {template.preamble.map((para, pIdx) => (
                <p key={`pre-${pIdx}`}>
                  {para.map((seg, sIdx) => renderInlineSegment(seg, sIdx, step !== 'fill'))}
                </p>
              ))}

              {template.articles.map((art) => (
                <div key={art.number} className="space-y-2.5 pt-1">
                  <h4 className="font-sans text-xs font-bold uppercase tracking-wider text-teal-900">
                    {art.number}. {art.title}
                  </h4>
                  {art.paragraphs
                    .filter((para) => {
                      if (step === 'fill') return true
                      const fields = para.filter((seg): seg is Extract<ParagraphSegment, { type: 'field' }> => seg.type === 'field')
                      if (fields.length !== 1 || para[para.length - 1]?.type !== 'field') return true
                      const spec = fieldMap[fields[0].key]
                      return !spec || spec.required || Boolean((values[spec.key] ?? '').trim())
                    })
                    .map((para, pIdx) => (
                      <p key={`${art.number}-${pIdx}`}>
                        {para.map((seg, sIdx) => renderInlineSegment(seg, sIdx, step !== 'fill'))}
                      </p>
                    ))}
                </div>
              ))}

              <div className="border-t border-slate-200 pt-4 text-sm text-slate-700">
                {template.closingClause.map((para, pIdx) => (
                  <p key={`close-${pIdx}`}>
                    {para.map((seg, sIdx) => renderInlineSegment(seg, sIdx, step !== 'fill'))}
                  </p>
                ))}
              </div>
            </div>

            {/* Signature Blocks */}
            <div className="mt-8 border-t border-slate-200 pt-6">
              <div className="mb-3 flex items-center gap-2 font-sans text-xs font-bold uppercase tracking-wider text-teal-900">
                <Users className="h-3.5 w-3.5" /> Semnăturile părților
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {template.parties.map((party) => {
                  const sig = activeDoc?.signatures.find((s) => s.signerRole === party.role)
                  return (
                    <div key={party.role} className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 font-sans">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">{party.label}</span>
                        {sig ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Semnat
                          </span>
                        ) : (
                          <span className="text-[11px] text-amber-700">În așteptare</span>
                        )}
                      </div>
                      <div className="mt-3 flex h-16 items-center justify-center rounded-md border border-dashed border-slate-300 bg-white px-3">
                        {sig ? (
                          sig.signatureMethod === 'DRAWN' && sig.signatureDataUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={sig.signatureDataUrl} alt={`Semnătură ${sig.signerName}`} className="max-h-14 max-w-full object-contain" />
                          ) : (
                            <span className="font-serif text-2xl italic text-blue-950">{sig.signatureTypedText || sig.signerName}</span>
                          )
                        ) : (
                          <span className="text-xs text-slate-400">Spațiu rezervat semnăturii</span>
                        )}
                      </div>
                      {sig && (
                        <div className="mt-2 text-[11px] text-slate-600">
                          <p className="font-semibold text-slate-900">{sig.signerName} · {sig.signerPlace}</p>
                          <p>{sig.signedAt.replace('T', ' ').slice(0, 19)} UTC</p>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Technical Details (SHA-256 & eIDAS SES) tucked neatly inside a collapsible section */}
            {(activeDoc?.contentSha256 || previewHash) && (
              <details className="mt-6 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-sans text-xs text-slate-600">
                <summary className="flex cursor-pointer items-center justify-between font-medium text-slate-700">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-teal-700" /> Detalii tehnice și verificare integritate
                  </span>
                  <ChevronDown className="h-3.5 w-3.5" />
                </summary>
                <div className="mt-2.5 space-y-2 border-t border-slate-200 pt-2.5 text-[11px]">
                  <p>{EIDAS_SES_CONSENT_TEXT}</p>
                  <p className="font-mono break-all text-slate-700">
                    SHA-256: {activeDoc?.contentSha256 || previewHash}
                  </p>
                  {activeDoc?.lockedAt && (
                    <p className="inline-flex items-center gap-1 text-slate-500">
                      <Lock className="h-3 w-3" /> Blocat la: {activeDoc.lockedAt}
                    </p>
                  )}
                </div>
              </details>
            )}
          </div>
        </article>
      </div>
    </section>
  )
}
