'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Eraser, FileSignature, Loader2, Pen, ShieldCheck, Type } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export interface SignatureCaptureResult {
  signerName: string
  method: 'TYPED' | 'DRAWN'
  signatureText?: string
  signatureDataUrl?: string
  signatureDigest?: string
  consentAccepted: boolean
}

interface SignatureCaptureProps {
  defaultName?: string
  documentTitle?: string
  documentChecksum?: string | null
  busy?: boolean
  onCancel?: () => void
  onConfirm: (result: SignatureCaptureResult) => void | Promise<void>
  submitLabel?: string
}

async function sha256ShortHex(input: string): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return 'local'
  const bytes = new TextEncoder().encode(input)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest))
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export function SignatureCapture({
  defaultName = '',
  documentTitle,
  documentChecksum,
  busy = false,
  onCancel,
  onConfirm,
  submitLabel = 'Confirmă și semnează',
}: SignatureCaptureProps) {
  const [signerName, setSignerName] = useState(defaultName)
  const [method, setMethod] = useState<'TYPED' | 'DRAWN'>('TYPED')
  const [consentAccepted, setConsentAccepted] = useState(false)
  const [hasDrawnInk, setHasDrawnInk] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawingRef = useRef(false)

  const initCanvas = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1
    const rect = canvas.getBoundingClientRect()
    const width = Math.max(320, Math.round(rect.width || 460))
    const height = 150
    canvas.width = width * dpr
    canvas.height = height * dpr
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(dpr, dpr)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 2.2
    ctx.strokeStyle = '#0f172a'
  }, [])

  useEffect(() => {
    if (method === 'DRAWN') {
      const id = window.requestAnimationFrame(initCanvas)
      return () => window.cancelAnimationFrame(id)
    }
  }, [method, initCanvas])

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (busy) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drawingRef.current = true
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const { x, y } = getCoords(e)
    ctx.beginPath()
    ctx.moveTo(x, y)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || busy) return
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const { x, y } = getCoords(e)
    ctx.lineTo(x, y)
    ctx.stroke()
    if (!hasDrawnInk) setHasDrawnInk(true)
  }

  const handlePointerUp = () => {
    drawingRef.current = false
  }

  const clearCanvas = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    setHasDrawnInk(false)
    initCanvas()
  }

  const trimmedName = signerName.trim()
  const canSubmit =
    !busy &&
    trimmedName.length >= 3 &&
    consentAccepted &&
    (method === 'TYPED' || hasDrawnInk)

  const handleConfirm = async () => {
    if (!canSubmit) return
    if (method === 'DRAWN' && canvasRef.current) {
      const dataUrl = canvasRef.current.toDataURL('image/png')
      const digest = await sha256ShortHex(dataUrl)
      await onConfirm({
        signerName: trimmedName,
        method: 'DRAWN',
        signatureDataUrl: dataUrl,
        signatureDigest: digest,
        consentAccepted: true,
      })
      return
    }

    await onConfirm({
      signerName: trimmedName,
      method: 'TYPED',
      signatureText: trimmedName,
      consentAccepted: true,
    })
  }

  return (
    <div className="space-y-4">
      {/* 2-Step Guided Signing Strip */}
      <div className="grid grid-cols-2 gap-2 rounded-xl border border-border/70 bg-muted/25 p-2 text-xs">
        <div className="flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-2.5 py-1.5 font-medium text-emerald-700 dark:text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>1. Document citit ✓</span>
        </div>
        <div className="flex items-center gap-1.5 rounded-lg bg-primary/12 px-2.5 py-1.5 font-semibold text-primary">
          <FileSignature className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>2. Aplică semnătura</span>
        </div>
      </div>

      {documentTitle && (
        <div className="rounded-lg border border-border/60 bg-muted/30 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-1.5 font-medium text-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
            <span>Semnătură electronică auditată (eIDAS Art. 25)</span>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            După confirmare, documentul se blochează la modificare și primește intrare nominală în jurnalul de audit.
          </p>
          {documentChecksum && (
            <p className="mt-1 text-[11px] text-muted-foreground break-all">
              Amprentă SHA-256: <span className="font-mono text-foreground">{documentChecksum}</span>
            </p>
          )}
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="sig-full-name">Numele complet al semnatarului *</Label>
        <Input
          id="sig-full-name"
          value={signerName}
          onChange={(e) => setSignerName(e.target.value)}
          placeholder="Ex: Maria Ionescu"
          autoComplete="name"
          disabled={busy}
        />
      </div>

      <div className="space-y-2">
        <Label>Metodă de semnare</Label>
        <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="Alege metoda de semnare">
          <button
            type="button"
            aria-pressed={method === 'TYPED'}
            disabled={busy}
            onClick={() => setMethod('TYPED')}
            className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
              method === 'TYPED'
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border bg-background text-muted-foreground hover:text-foreground'
            }`}
          >
            <Type className="h-4 w-4" aria-hidden="true" />
            Semnătură tipărită
          </button>
          <button
            type="button"
            aria-pressed={method === 'DRAWN'}
            disabled={busy}
            onClick={() => setMethod('DRAWN')}
            className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
              method === 'DRAWN'
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border bg-background text-muted-foreground hover:text-foreground'
            }`}
          >
            <Pen className="h-4 w-4" aria-hidden="true" />
            Semnătură desenată
          </button>
        </div>
      </div>

      {method === 'TYPED' ? (
        <div className="rounded-xl border-2 border-dashed border-border bg-muted/20 px-4 py-5 text-center">
          <p
            className="text-2xl italic tracking-wide text-foreground select-none"
            style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
          >
            {trimmedName || 'Semnătura ta electronică'}
          </p>
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            Previzualizare semnătură electronică asociată identității contului
          </p>
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="relative rounded-xl border-2 border-dashed border-border bg-white overflow-hidden">
            <canvas
              ref={canvasRef}
              aria-label="Zonă pentru desenarea semnăturii olografe"
              className="w-full h-[150px] cursor-crosshair touch-none block"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy || !hasDrawnInk}
              onClick={clearCanvas}
              className="absolute top-2 right-2 h-7 px-2 text-xs bg-white/90 text-slate-700 hover:bg-white"
              aria-label="Șterge semnătura desenată"
            >
              <Eraser className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
              Șterge
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Desenează semnătura cu mouse-ul, stylus-ul sau degetul pe ecranul tactil.
          </p>
        </div>
      )}

      <label className="flex items-start gap-3 text-xs leading-relaxed cursor-pointer pt-1">
        <input
          type="checkbox"
          checked={consentAccepted}
          disabled={busy}
          onChange={(e) => setConsentAccepted(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-primary shrink-0"
        />
        <span className="text-muted-foreground">
          Confirm că am citit documentul, că datele înscrise sunt corecte și că sunt de acord să îl
          semnez electronic conform{' '}
          <a href="/termeni" target="_blank" rel="noreferrer" className="text-primary underline">
            Termenilor și Condițiilor
          </a>{' '}
          și{' '}
          <a href="/confidentialitate" target="_blank" rel="noreferrer" className="text-primary underline">
            Informării GDPR
          </a>
          .
        </span>
      </label>

      <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
        {onCancel && (
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
            Renunță
          </Button>
        )}
        <Button
          type="button"
          disabled={!canSubmit}
          onClick={() => void handleConfirm()}
          className="gap-2"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <FileSignature className="h-4 w-4" aria-hidden="true" />
          )}
          {submitLabel}
        </Button>
      </div>
    </div>
  )
}
