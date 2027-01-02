'use client'

import { useRef, useState } from 'react'
import { Upload, FileText, Check, X, AlertCircle, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { DocumentChecklist, DocumentType } from '../../lib/types'
import { DOCUMENT_TYPE_LABELS } from '../../lib/types'

export interface UploadedChecklistFile {
  fileName: string
  fileSize: number
  mimeType: string
  checksum: string
}

interface PrepareStepProps {
  checklists: DocumentChecklist[]
  onUploadDocument: (documentType: DocumentType, fileMeta?: UploadedChecklistFile) => void | Promise<void>
  onVerifyDocument: (checklistId: string) => void
  onRejectDocument: (checklistId: string, reason: string) => void
  onComplete: () => void
  isStaff?: boolean
  isLoading?: boolean
  error?: string | null
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
const ALLOWED_MIME_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png'])

async function computeSha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export function PrepareStep({
  checklists,
  onUploadDocument,
  onVerifyDocument,
  onRejectDocument,
  onComplete,
  isStaff = false,
  isLoading,
  error,
}: PrepareStepProps) {
  const [rejectingId, setRejectingId] = useState<string | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [amlConsentAccepted, setAmlConsentAccepted] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploadedNames, setUploadedNames] = useState<Record<string, string>>({})
  const [uploadingType, setUploadingType] = useState<string | null>(null)
  const pendingTypeRef = useRef<DocumentType | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const requiredDocuments = checklists.filter((d) => d.required)
  const optionalDocuments = checklists.filter((d) => !d.required)
  const uploadedRequired = requiredDocuments.filter(
    (d) => d.status === 'UPLOADED' || d.status === 'VERIFIED',
  )
  const allRequiredUploaded = uploadedRequired.length === requiredDocuments.length

  const triggerFilePicker = (docType: DocumentType) => {
    if (!amlConsentAccepted) {
      setUploadError('Bifează informarea GDPR / Legea 129/2019 AML înainte de încărcarea documentelor.')
      return
    }
    setUploadError(null)
    pendingTypeRef.current = docType
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
      fileInputRef.current.click()
    }
  }

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    const targetType = pendingTypeRef.current
    if (!file || !targetType) return

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setUploadError('Format neacceptat. Încarcă un fișier PDF, JPG sau PNG.')
      return
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError('Fișierul depășește limita maximă de 10 MB.')
      return
    }

    setUploadError(null)
    setUploadingType(targetType)
    try {
      const checksum = await computeSha256Hex(file)
      await onUploadDocument(targetType, {
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type,
        checksum,
      })
      setUploadedNames((prev) => ({ ...prev, [targetType]: file.name }))
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Eroare la încărcarea documentului.')
    } finally {
      setUploadingType(null)
      pendingTypeRef.current = null
    }
  }

  const getStatusIcon = (status: DocumentChecklist['status']) => {
    switch (status) {
      case 'VERIFIED':
        return <Check className="h-5 w-5 text-emerald-500" aria-hidden="true" />
      case 'UPLOADED':
        return <FileText className="h-5 w-5 text-primary" aria-hidden="true" />
      case 'REJECTED':
        return <X className="h-5 w-5 text-destructive" aria-hidden="true" />
      default:
        return <Upload className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
    }
  }

  const getStatusColor = (status: DocumentChecklist['status']) => {
    switch (status) {
      case 'VERIFIED':
        return 'border-emerald-500/50 bg-emerald-500/5'
      case 'UPLOADED':
        return 'border-primary/50 bg-primary/5'
      case 'REJECTED':
        return 'border-destructive/50 bg-destructive/5'
      default:
        return 'border-border'
    }
  }

  return (
    <div className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
        className="sr-only"
        aria-label="Selectează documentul pentru încărcare"
        onChange={(e) => void handleFileChange(e)}
      />

      <div className="text-center mb-6">
        <h2 className="text-2xl font-bold text-foreground mb-2">Pregătește Documentele</h2>
        <p className="text-muted-foreground">
          Încărcați documentele necesare pentru verificarea dosarului (PDF, JPG, PNG · max. 10 MB).
        </p>
      </div>

      {/* GDPR & Legea 129/2019 AML Mandatory Notice */}
      <Card className="border-primary/25 bg-primary/[0.03]">
        <CardContent className="pt-5 space-y-2.5 text-sm">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            <h3>Informare Prelucrare Date Personale (GDPR & Legea 129/2019 AML)</h3>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            <strong>Scop și temei:</strong> Conform Legii nr. 129/2019 privind prevenirea spălării
            banilor și Art. 6(1)(c) GDPR, verificarea identității clienților este obligatorie pentru
            tranzacțiile imobiliare. Documentele sunt verificate manual de agentul alocat și păstrate
            în regim securizat conform termenelor legale (5 ani).
          </p>
          <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={amlConsentAccepted}
              onChange={(e) => {
                setAmlConsentAccepted(e.target.checked)
                if (e.target.checked) setUploadError(null)
              }}
              className="mt-0.5 h-4 w-4 accent-primary"
            />
            <span className="text-xs font-medium text-foreground">
              Am citit și accept informarea privind prelucrarea datelor personale și{' '}
              <a href="/confidentialitate" target="_blank" rel="noreferrer" className="text-primary underline">
                politica de confidențialitate
              </a>
              .
            </span>
          </label>
        </CardContent>
      </Card>

      {(error || uploadError) && (
        <div
          role="alert"
          className="flex items-center gap-2 p-4 bg-destructive/10 border border-destructive/20 rounded-lg text-destructive text-sm"
        >
          <AlertCircle className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
          <span>{uploadError || error}</span>
        </div>
      )}

      {/* Progress */}
      <Card className="bg-muted/30">
        <CardContent className="pt-6">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium">Documente obligatorii pregătite</span>
            <span className="text-sm text-muted-foreground">
              {uploadedRequired.length} / {requiredDocuments.length}
            </span>
          </div>
          <div className="w-full bg-muted rounded-full h-2">
            <div
              className="bg-primary h-2 rounded-full transition-all"
              style={{
                width: `${requiredDocuments.length > 0 ? (uploadedRequired.length / requiredDocuments.length) * 100 : 0}%`,
              }}
            />
          </div>
          {allRequiredUploaded && (
            <p className="text-sm text-emerald-600 mt-2 flex items-center gap-1">
              <Check className="h-4 w-4" aria-hidden="true" />
              Toate documentele obligatorii au fost încărcate
            </p>
          )}
        </CardContent>
      </Card>

      {/* Required Documents */}
      {requiredDocuments.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-lg font-semibold">Documente Obligatorii</h3>
          {requiredDocuments.map((doc) => {
            const fileName = uploadedNames[doc.document_type]
            const isUploadingThis = uploadingType === doc.document_type
            return (
              <Card key={doc.id} className={getStatusColor(doc.status)}>
                <CardContent className="flex items-center justify-between py-4 gap-3">
                  <div className="flex items-center gap-4 min-w-0">
                    {getStatusIcon(doc.status)}
                    <div className="min-w-0">
                      <p className="font-medium">
                        {DOCUMENT_TYPE_LABELS[doc.document_type as DocumentType] || doc.document_type}
                      </p>
                      {fileName && (
                        <p className="text-xs text-primary truncate mt-0.5">Fișier: {fileName}</p>
                      )}
                      {doc.rejection_reason && (
                        <p className="text-sm text-destructive mt-1">
                          Motivul respingerii: {doc.rejection_reason}
                        </p>
                      )}
                      {doc.uploaded_at && (
                        <p className="text-xs text-muted-foreground mt-1">
                          Încărcat: {new Date(doc.uploaded_at).toLocaleDateString('ro-RO')}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    {(doc.status === 'PENDING' || doc.status === 'REJECTED') && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isUploadingThis}
                        onClick={() => triggerFilePicker(doc.document_type as DocumentType)}
                      >
                        <Upload className="h-4 w-4 mr-1" aria-hidden="true" />
                        {isUploadingThis ? 'Se încarcă…' : doc.status === 'REJECTED' ? 'Reîncarcă' : 'Încărcare'}
                      </Button>
                    )}
                    {doc.status === 'UPLOADED' && isStaff && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="text-emerald-600 hover:text-emerald-700"
                          onClick={() => onVerifyDocument(doc.id)}
                        >
                          <Check className="h-4 w-4 mr-1" aria-hidden="true" />
                          Verifică
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="text-destructive hover:text-destructive"
                          onClick={() => setRejectingId(doc.id)}
                        >
                          <X className="h-4 w-4 mr-1" aria-hidden="true" />
                          Respinge
                        </Button>
                      </>
                    )}
                    {doc.status === 'UPLOADED' && !isStaff && (
                      <span className="text-xs text-primary font-medium">Încărcat · În verificare</span>
                    )}
                    {doc.status === 'VERIFIED' && (
                      <span className="text-sm text-emerald-600 font-medium">Verificat</span>
                    )}
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* Optional Documents */}
      {optionalDocuments.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-lg font-semibold text-muted-foreground">Documente Opționale</h3>
          {optionalDocuments.map((doc) => {
            const fileName = uploadedNames[doc.document_type]
            const isUploadingThis = uploadingType === doc.document_type
            return (
              <Card key={doc.id} className={getStatusColor(doc.status)}>
                <CardContent className="flex items-center justify-between py-4 gap-3">
                  <div className="flex items-center gap-4 min-w-0">
                    {getStatusIcon(doc.status)}
                    <div className="min-w-0">
                      <p className="font-medium">
                        {DOCUMENT_TYPE_LABELS[doc.document_type as DocumentType] || doc.document_type}
                      </p>
                      {fileName && (
                        <p className="text-xs text-primary truncate mt-0.5">Fișier: {fileName}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    {doc.status === 'PENDING' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={isUploadingThis}
                        onClick={() => triggerFilePicker(doc.document_type as DocumentType)}
                      >
                        <Upload className="h-4 w-4 mr-1" aria-hidden="true" />
                        {isUploadingThis ? 'Se încarcă…' : 'Încărcare'}
                      </Button>
                    )}
                    {doc.status === 'UPLOADED' && (
                      <span className="text-xs text-primary font-medium">Încărcat</span>
                    )}
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* Rejection Dialog */}
      {rejectingId && (
        <Card className="border-destructive">
          <CardContent className="pt-6 space-y-4">
            <h4 className="font-semibold">Motivul Respingerii</h4>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Descrieți motivul pentru care documentul este respins..."
              className="w-full min-h-[80px] px-3 py-2 rounded-md border border-input bg-background text-sm"
            />
            <div className="flex gap-2 justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setRejectingId(null)
                  setRejectReason('')
                }}
              >
                Anulează
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  onRejectDocument(rejectingId, rejectReason)
                  setRejectingId(null)
                  setRejectReason('')
                }}
              >
                Respinge Document
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Continue Button */}
      <div className="flex justify-end gap-3 pt-4">
        <Button
          type="button"
          onClick={onComplete}
          disabled={!allRequiredUploaded || isLoading}
          className="min-w-[200px]"
        >
          {isLoading ? 'Se procesează...' : 'Continuă spre Semnare'}
        </Button>
      </div>
    </div>
  )
}
