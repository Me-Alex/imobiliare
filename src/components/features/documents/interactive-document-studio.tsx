'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Download,
  Eraser,
  FileCheck2,
  FileSignature,
  FileText,
  Loader2,
  Lock,
  PenTool,
  Save,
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
import type {
  DocumentSignatureRow,
  SignedDocumentRecord,
} from '@/lib/documents/signed-documents-store'

interface SignedDocumentWithSignatures extends SignedDocumentRecord {
  signatures: DocumentSignatureRow[]
}

interface InteractiveDocumentStudioProps {
  accessToken: string | null
  profile: AccountProfile
  selectedViewing?: Vizionare | null
}

const STATUS_META: Record<string, { label: string; className: string }> = {
  DRAFT: { label: 'Ciornă', className: 'bg-slate-100 text-slate-700 border-slate-300' },
  AWAITING_SIGNATURE: { label: 'Așteaptă semnătura', className: 'bg-amber-100 text-amber-800 border-amber-300' },
  PARTIALLY_SIGNED: { label: 'Semnat parțial', className: 'bg-blue-100 text-blue-800 border-blue-300' },
  SIGNED: { label: 'Semnat integral', className: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
}

export function InteractiveDocumentStudio({
  accessToken,
  profile,
  selectedViewing,
}: InteractiveDocumentStudioProps) {
  const [documents, setDocuments] = useState<SignedDocumentWithSignatures[]>([])
  const [loadingDocs, setLoadingDocs] = useState(false)
  const [selectedKind, setSelectedKind] = useState<InteractiveDocumentKind>('viewing_report')
  const [activeDoc, setActiveDoc] = useState<SignedDocumentWithSignatures | null>(null)
  const [step, setStep] = useState<'fill' | 'sign' | 'signed'>('fill')
  const [saving, setSaving] = useState(false)
  const [signing, setSigning] = useState(false)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [touched, setTouched] = useState<Record<string, boolean>>({})

  // Signature step state
  const [signerRole, setSignerRole] = useState<SignerPartyRole>(() =>
    profile.role === 'OWNER' ? 'OWNER' : profile.role === 'AGENT' || profile.role === 'ADMIN' ? 'AGENT' : 'CLIENT',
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
        agentName: 'Andrei Ionescu',
        viewingDate: selectedViewing?.date || '',
        viewingTime: selectedViewing?.startTime || '',
      }),
    [profile.email, profile.fullName, profile.phone, profile.role, selectedViewing],
  )

  const [values, setValues] = useState<Record<string, string>>(() =>
    buildInitialValues(INTERACTIVE_DOCUMENT_TEMPLATES.viewing_report),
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
        const data = (await res.json()) as { documents?: SignedDocumentWithSignatures[] }
        setDocuments(data.documents || [])
      }
    } catch {
      // ignore initial load error
    } finally {
      setLoadingDocs(false)
    }
  }, [accessToken])

  useEffect(() => {
    void loadDocuments()
  }, [loadDocuments])

  // Compute live SHA-256 preview when entering Sign step
  useEffect(() => {
    if (step !== 'sign') return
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

  // Initialize high-DPI signature canvas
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

  const handleSelectNewTemplate = (kind: InteractiveDocumentKind) => {
    const tpl = INTERACTIVE_DOCUMENT_TEMPLATES[kind]
    setSelectedKind(kind)
    setActiveDoc(null)
    setValues(buildInitialValues(tpl))
    setTouched({})
    setConsentAccepted(false)
    setStep('fill')
  }

  const handleOpenSavedDoc = (doc: SignedDocumentWithSignatures) => {
    setSelectedKind(doc.kind)
    setActiveDoc(doc)
    setValues({ ...doc.fieldValues })
    setTouched({})
    setConsentAccepted(false)
    if (doc.lockedAt || doc.status === 'SIGNED' || doc.status === 'PARTIALLY_SIGNED') {
      setStep('signed')
    } else {
      setStep('fill')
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

  const persistDocument = async (targetStatus: 'DRAFT' | 'AWAITING_SIGNATURE'): Promise<SignedDocumentWithSignatures | null> => {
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
      const data = (await res.json()) as { document?: SignedDocumentWithSignatures; error?: string }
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

  const handleContinueToSign = async () => {
    const allTouched: Record<string, boolean> = {}
    for (const f of template.fields) allTouched[f.key] = true
    setTouched(allTouched)

    if (!progress.isValid) {
      toast.error('Completează corect toate câmpurile obligatorii evidențiate în document.')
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
      setConsentAccepted(false)
      setStep('sign')
    }
  }

  const handleConfirmSign = async () => {
    if (!accessToken || !activeDoc) return
    if (!consentAccepted) {
      toast.error('Bifează consimțământul pentru semnătura electronică simplă (eIDAS SES).')
      return
    }
    if (!signerName.trim()) {
      toast.error('Introdu numele complet al semnatarului.')
      return
    }
    let dataUrl: string | null = null
    if (signatureMethod === 'DRAWN') {
      if (!hasDrawnInk || !canvasRef.current) {
        toast.error('Desenează semnătura pe suprafața dedicată.')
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
      const data = (await res.json()) as { document?: SignedDocumentWithSignatures; error?: string }
      if (!res.ok || !data.document) {
        toast.error(data.error || 'Semnătura nu a putut fi înregistrată.')
        return
      }
      setActiveDoc(data.document)
      setStep('signed')
      toast.success('Documentul a fost semnat electronic și blocat cu amprentă SHA-256!')
      void loadDocuments()
    } catch {
      toast.error('Eroare de conexiune la semnarea documentului.')
    } finally {
      setSigning(false)
    }
  }

  const handleDownloadPdf = async (doc: SignedDocumentWithSignatures) => {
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
        <span
          key={idx}
          className="inline-block border-b border-slate-400 px-1.5 font-semibold text-slate-950"
        >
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

  const unsignedRolesForActor = useMemo(() => {
    if (!activeDoc) return []
    const signedRoles = new Set(activeDoc.signatures.map((s) => s.signerRole))
    return template.parties.filter((p) => {
      if (signedRoles.has(p.role)) return false
      if (p.role === 'AGENT') return profile.role === 'AGENT' || profile.role === 'ADMIN'
      if (profile.role === 'ADMIN') return true
      return activeDoc.createdBy === profile.id || p.role === profile.role
    })
  }, [activeDoc, profile.id, profile.role, template.parties])

  return (
    <section aria-label="Studio documente și semnătură electronică" className="mb-8 space-y-6">
      {/* Header & Template Picker */}
      <div className="rounded-2xl border bg-card p-5 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <FileSignature className="h-5 w-5 text-teal-700" aria-hidden="true" />
              <h2 className="text-lg font-semibold tracking-tight">
                Documente interactive &amp; Semnătură electronică
              </h2>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Completează datele direct în textul documentului A4, verifică clauzele și semnează electronic (eIDAS SES) cu PDF auditat SHA-256.
            </p>
          </div>
          {activeDoc && (
            <Badge variant="outline" className={STATUS_META[activeDoc.status]?.className || ''}>
              {STATUS_META[activeDoc.status]?.label || activeDoc.status}
            </Badge>
          )}
        </div>

        {/* Template selector pills */}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {INTERACTIVE_DOCUMENT_LIST.map((tpl) => {
            const active = selectedKind === tpl.kind && !activeDoc
            return (
              <button
                key={tpl.kind}
                type="button"
                onClick={() => handleSelectNewTemplate(tpl.kind)}
                className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                  active
                    ? 'border-teal-600 bg-teal-50/70 text-teal-950 shadow-2xs dark:bg-teal-950/40 dark:text-teal-100'
                    : 'border-border bg-background hover:border-teal-400 hover:bg-muted/40'
                }`}
              >
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  {tpl.category}
                </span>
                <span className="mt-1 text-xs font-semibold leading-snug">{tpl.shortTitle}</span>
                <span className="mt-1 text-[11px] text-muted-foreground">~{tpl.estimatedMinutes} min</span>
              </button>
            )
          })}
        </div>

        {/* Saved / Signed documents quick strip */}
        {(loadingDocs || documents.length > 0) && (
          <div className="mt-4 border-t pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Documentele tale salvate și semnate ({documents.length})
              </span>
              {loadingDocs && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {documents.slice(0, 6).map((doc) => {
                const isSelected = activeDoc?.id === doc.id
                const meta = STATUS_META[doc.status] || STATUS_META.DRAFT
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => handleOpenSavedDoc(doc)}
                    className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition ${
                      isSelected ? 'border-teal-600 bg-teal-50/60 font-semibold' : 'border-border bg-background hover:bg-muted/50'
                    }`}
                  >
                    <FileText className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                    <span>{doc.documentNumber}</span>
                    <span className="text-muted-foreground">· {INTERACTIVE_DOCUMENT_TEMPLATES[doc.kind]?.shortTitle}</span>
                    <span className={`rounded-full border px-1.5 py-0.5 text-[10px] ${meta.className}`}>{meta.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* Stepper & Progress Toolbar */}
      <div className="sticky top-2 z-20 rounded-xl border bg-background/95 p-3 shadow-sm backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="text-sm font-medium">
              {step === 'fill' && (
                <span>
                  <strong className="text-teal-700">{progress.completedRequired} din {progress.totalRequired}</strong> câmpuri obligatorii completate
                </span>
              )}
              {step === 'sign' && (
                <span className="inline-flex items-center gap-1.5 text-teal-800">
                  <FileSignature className="h-4 w-4" /> Pasul 2: Verificare și semnătură electronică
                </span>
              )}
              {step === 'signed' && (
                <span className="inline-flex items-center gap-1.5 text-emerald-700">
                  <Lock className="h-4 w-4" /> Document blocat și semnat electronic
                </span>
              )}
            </div>
            {step === 'fill' && (
              <div className="hidden h-2 w-32 overflow-hidden rounded-full bg-slate-200 sm:block">
                <div
                  className="h-full rounded-full bg-teal-600 transition-all duration-300"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {step === 'fill' && (
              <>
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
                  onClick={() => void persistDocument('DRAFT').then((d) => d && toast.success('Ciorna a fost salvată.'))}
                >
                  {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1.5 h-3.5 w-3.5" />}
                  Salvează ciornă
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="bg-teal-700 text-white hover:bg-teal-800"
                  disabled={saving}
                  onClick={() => void handleContinueToSign()}
                >
                  Continuă la semnare <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                </Button>
              </>
            )}

            {step === 'sign' && (
              <Button type="button" variant="outline" size="sm" onClick={() => setStep('fill')}>
                Înapoi la editare
              </Button>
            )}

            {step === 'signed' && activeDoc && (
              <>
                {unsignedRolesForActor.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSignerRole(unsignedRolesForActor[0].role)
                      setConsentAccepted(false)
                      setStep('sign')
                    }}
                  >
                    <PenTool className="mr-1.5 h-3.5 w-3.5" /> Contrasemnează ({unsignedRolesForActor[0].label})
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  className="bg-teal-700 text-white hover:bg-teal-800"
                  disabled={downloadingPdf}
                  onClick={() => void handleDownloadPdf(activeDoc)}
                >
                  {downloadingPdf ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Download className="mr-1.5 h-3.5 w-3.5" />}
                  Descarcă PDF semnat
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Real A4 Paper Document Sheet */}
      <div className="rounded-2xl border bg-slate-100/90 p-3 sm:p-8 dark:bg-slate-900/60">
        <article
          id="document-a4-sheet"
          className="mx-auto max-w-[820px] rounded-xs border border-slate-200 bg-white text-slate-900 shadow-lg"
        >
          {/* Teal brand letterhead bar */}
          <div className="h-2.5 w-full bg-teal-800" />
          <div className="px-5 py-7 sm:px-14 sm:py-11">
            {/* Letterhead */}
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
                  Nr. {activeDoc?.documentNumber || 'HQS-DRAFT'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Document electronic auditat (eIDAS SES)
                </p>
              </div>
            </header>

            {/* Legal Title */}
            <div className="my-7 text-center">
              <h3 className="font-serif text-lg font-bold tracking-wide text-slate-950 sm:text-xl">
                {template.title}
              </h3>
              <p className="mt-1 text-xs text-slate-500">{template.subtitle}</p>
            </div>

            {/* Legend when filling */}
            {step === 'fill' && (
              <div className="mb-6 flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs border border-amber-500 bg-amber-100" /> Câmp obligatoriu de completat
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs border border-emerald-600 bg-emerald-100" /> Completat corect
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs border border-dashed border-slate-400 bg-white" /> Opțional
                </span>
              </div>
            )}

            {/* Legal Body with Inline Fill-In Blanks */}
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
                  {art.paragraphs.filter((para) => {
                    if (step === 'fill') return true
                    const fields = para.filter((seg): seg is Extract<ParagraphSegment, { type: 'field' }> => seg.type === 'field')
                    if (fields.length !== 1 || para[para.length - 1]?.type !== 'field') return true
                    const spec = fieldMap[fields[0].key]
                    return !spec || spec.required || Boolean((values[spec.key] ?? '').trim())
                  }).map((para, pIdx) => (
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

            {/* Multi-Party Signature Blocks on the A4 Document */}
            <div className="mt-8 border-t border-slate-200 pt-6">
              <div className="mb-3 flex items-center gap-2 font-sans text-xs font-bold uppercase tracking-wider text-teal-900">
                <Users className="h-3.5 w-3.5" /> Semnături electronice ale părților
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {template.parties.map((party) => {
                  const sig = activeDoc?.signatures.find((s) => s.signerRole === party.role)
                  return (
                    <div
                      key={party.role}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 font-sans"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                          {party.label}
                        </span>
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
                            <img
                              src={sig.signatureDataUrl}
                              alt={`Semnătură ${sig.signerName}`}
                              className="max-h-14 max-w-full object-contain"
                            />
                          ) : (
                            <span className="font-serif text-2xl italic text-blue-950">
                              {sig.signatureTypedText || sig.signerName}
                            </span>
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

            {/* Tamper-evident SHA-256 footer */}
            {(activeDoc?.contentSha256 || previewHash) && (
              <div className="mt-6 rounded-lg border border-teal-200 bg-teal-50/50 px-3.5 py-2.5 font-mono text-[11px] text-teal-950">
                <div className="flex items-center gap-1.5 font-sans text-xs font-semibold text-teal-900">
                  <ShieldCheck className="h-3.5 w-3.5" /> Amprentă criptografică integritate (SHA-256)
                </div>
                <p className="mt-1 break-all">{activeDoc?.contentSha256 || previewHash}</p>
              </div>
            )}
          </div>
        </article>
      </div>

      {/* Step 2: Electronic Signature Capture Panel */}
      {step === 'sign' && (
        <div id="document-sign-step" className="mx-auto max-w-[820px] rounded-2xl border-2 border-teal-700/30 bg-card p-6 shadow-sm">
          <div className="flex items-center gap-2.5">
            <FileSignature className="h-5 w-5 text-teal-700" />
            <h3 className="text-base font-semibold">Aplică semnătura electronică (eIDAS SES)</h3>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            După semnare, conținutul documentului este blocat definitiv, amprentat SHA-256 împreună cu ora, adresa IP și dispozitivul, și salvat în PDF cu pagină de audit.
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
              <label htmlFor="sig-name" className="text-xs font-medium text-muted-foreground">Nume complet semnatar</label>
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
              <label htmlFor="sig-place" className="text-xs font-medium text-muted-foreground">Locul semnării</label>
              <Input
                id="sig-place"
                value={signerPlace}
                onChange={(e) => setSignerPlace(e.target.value)}
                placeholder="București"
                className="mt-1"
              />
            </div>
          </div>

          {/* Signature Mode Switcher */}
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
                  <Eraser className="mr-1.5 h-3.5 w-3.5" /> Șterge semnătura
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

          {/* Explicit eIDAS SES Consent */}
          <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border bg-muted/40 p-3.5 text-xs leading-relaxed">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-teal-700"
            />
            <span>{EIDAS_SES_CONSENT_TEXT}</span>
          </label>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <AlertCircle className="h-3.5 w-3.5" /> Semnătură electronică simplă (SES — eIDAS), nu semnătură calificată (QES).
            </span>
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
    </section>
  )
}
