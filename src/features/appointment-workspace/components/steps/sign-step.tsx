'use client'

import { useState } from 'react'
import { Check, AlertCircle, FileSignature } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { SignatureCapture, type SignatureCaptureResult } from '@/components/features/documents/signature-capture'
import type { Signature } from '../../lib/types'

interface SignStepProps {
  signatures: Signature[]
  onSubmitSignature: (data: {
    documentType: string
    signerName: string
    method: 'TYPED' | 'DRAWN'
    signatureText?: string
    signatureImageUrl?: string
    consentAccepted: boolean
  }) => Promise<void>
  onComplete: () => void
  isLoading?: boolean
  error?: string | null
}

const DOCUMENTS_TO_SIGN = [
  { type: 'vizionare_sign', label: 'Fișă de Vizionare' },
  { type: 'brokerage_contract', label: 'Contract de Intermediere' },
  { type: 'privacy_consent', label: 'Consimțământ Prelucrare Date (GDPR)' },
]

export function SignStep({
  signatures,
  onSubmitSignature,
  onComplete,
  isLoading,
  error,
}: SignStepProps) {
  const [activeDoc, setActiveDoc] = useState<string | null>(null)

  const signedDocTypes = signatures.map((s) => s.document_type)
  const allSigned = DOCUMENTS_TO_SIGN.every((d) => signedDocTypes.includes(d.type))

  const handleCapture = async (docType: string, capture: SignatureCaptureResult) => {
    await onSubmitSignature({
      documentType: docType,
      signerName: capture.signerName,
      method: capture.method,
      signatureText: capture.signatureText,
      signatureImageUrl: capture.signatureDataUrl,
      consentAccepted: capture.consentAccepted,
    })
    setActiveDoc(null)
  }

  return (
    <div className="space-y-6">
      <div className="text-center mb-6">
        <h2 className="text-2xl font-bold text-foreground mb-2">Semnează Documentele</h2>
        <p className="text-muted-foreground">
          Semnați electronic documentele necesare (tipărit sau desenat pe ecran).
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 p-4 bg-destructive/10 border border-destructive/20 rounded-lg text-destructive"
        >
          <AlertCircle className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="space-y-3">
        <h3 className="text-lg font-semibold">Documente de Semnat</h3>
        {DOCUMENTS_TO_SIGN.map((doc) => {
          const isSigned = signedDocTypes.includes(doc.type)
          const isActive = activeDoc === doc.type

          return (
            <Card
              key={doc.type}
              className={`cursor-pointer transition-all ${
                isSigned ? 'border-emerald-500/50 bg-emerald-500/5' : ''
              } ${isActive ? 'border-primary ring-2 ring-primary/20' : ''}`}
              onClick={() => !isSigned && setActiveDoc(isActive ? null : doc.type)}
            >
              <CardContent className="flex items-center justify-between py-4">
                <div className="flex items-center gap-4">
                  {isSigned ? (
                    <Check className="h-6 w-6 text-emerald-500" aria-hidden="true" />
                  ) : (
                    <FileSignature className="h-6 w-6 text-primary" aria-hidden="true" />
                  )}
                  <div>
                    <p className="font-medium">{doc.label}</p>
                    {isSigned && (
                      <p className="text-sm text-emerald-600">
                        Semnat de {signatures.find((s) => s.document_type === doc.type)?.signer_name}
                      </p>
                    )}
                  </div>
                </div>
                {isSigned ? (
                  <span className="text-sm font-medium text-emerald-600">Semnat</span>
                ) : isActive ? (
                  <span className="text-sm text-muted-foreground">Închide</span>
                ) : (
                  <span className="text-sm text-primary font-medium">Semnează</span>
                )}
              </CardContent>
            </Card>
          )
        })}
      </div>

      {activeDoc && (
        <Card className="border-primary">
          <CardHeader>
            <CardTitle className="text-lg">
              {DOCUMENTS_TO_SIGN.find((d) => d.type === activeDoc)?.label}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <SignatureCapture
              documentTitle={DOCUMENTS_TO_SIGN.find((d) => d.type === activeDoc)?.label}
              busy={isLoading}
              onCancel={() => setActiveDoc(null)}
              onConfirm={(capture) => handleCapture(activeDoc, capture)}
              submitLabel="Semnează documentul"
            />
          </CardContent>
        </Card>
      )}

      <div className="flex justify-end gap-3 pt-4">
        <Button
          type="button"
          onClick={onComplete}
          disabled={!allSigned || isLoading}
          className="min-w-[200px]"
        >
          {isLoading ? 'Se procesează...' : 'Finalizează'}
        </Button>
      </div>
    </div>
  )
}
