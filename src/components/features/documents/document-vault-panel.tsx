'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import type { ViewingDocument } from '@/lib/types'
import {
  DOCUMENT_EXPIRY_HONESTY,
  DOCUMENT_SHARE_EXPIRY_DAYS,
  DOCUMENT_SHARE_HONESTY,
  DOCUMENT_SHARE_STATE_LABELS,
  buildVersionChains,
  canReplaceDocument,
  documentExpiry,
  documentShareState,
  expiryInputValue,
  parseDocumentExpiryInput,
  summarizeVaultExpiry,
  type DocumentShare,
  type DocumentShareExpiryDays,
} from '@/lib/document-vault'
import {
  createDocumentShare,
  listDocumentShares,
  revokeDocumentShare,
  setDocumentExpiry,
} from '@/lib/document-vault-data'

interface DocumentVaultPanelProps {
  documents: ViewingDocument[]
  currentUserId: string
  /** Closed dossier: history/expiry stay readable, no writes. */
  readOnly: boolean
  onReplace: (document: ViewingDocument, file: File) => Promise<void>
  onChanged: () => Promise<void>
}

/**
 * Document vault depth (Phase 55): declared-expiry summary, real
 * version chains, replace-with-new-version, and scoped expiring
 * shares for the owner's own documents. Expiry is owner-declared and
 * labelled as such; unknown validity is shown as unknown. Shares are
 * bearer links pinned to one version, always expiring, revocable.
 */
export function DocumentVaultPanel({
  documents,
  currentUserId,
  readOnly,
  onReplace,
  onChanged,
}: DocumentVaultPanelProps) {
  const summary = useMemo(() => summarizeVaultExpiry(documents), [documents])
  const chains = useMemo(() => buildVersionChains(documents), [documents])
  const ownCurrent = useMemo(
    () => chains
      .map((chain) => chain.current)
      .filter((document) => document.userId === currentUserId && document.status !== 'SUPERSEDED'),
    [chains, currentUserId],
  )
  const [shares, setShares] = useState<DocumentShare[]>([])
  const [sharesError, setSharesError] = useState('')
  const [expiryDrafts, setExpiryDrafts] = useState<Record<string, string>>({})
  const [shareLabels, setShareLabels] = useState<Record<string, string>>({})
  const [shareDays, setShareDays] = useState<Record<string, DocumentShareExpiryDays>>({})
  const [createdLinks, setCreatedLinks] = useState<Record<string, string>>({})
  const [busyId, setBusyId] = useState<string | null>(null)
  const replaceInputRef = useRef<HTMLInputElement>(null)
  const replacingRef = useRef<ViewingDocument | null>(null)

  const ownIdsKey = ownCurrent.map((document) => document.id).join(',')
  const refreshShares = useCallback(async () => {
    const ids = ownIdsKey ? ownIdsKey.split(',') : []
    if (ids.length === 0) {
      setShares([])
      return
    }
    try {
      setShares(await listDocumentShares(ids))
      setSharesError('')
    } catch (error) {
      setShares([])
      setSharesError(error instanceof Error ? error.message : 'Partajările nu au putut fi încărcate.')
    }
  }, [ownIdsKey])

  useEffect(() => {
    queueMicrotask(() => void refreshShares())
  }, [refreshShares])

  if (documents.length === 0) return null

  const saveExpiry = async (document: ViewingDocument) => {
    const draft = expiryDrafts[document.id] ?? expiryInputValue(document.expiresAt)
    const parsed = parseDocumentExpiryInput(draft)
    if ('error' in parsed) {
      toast.error(parsed.error)
      return
    }
    setBusyId(document.id)
    try {
      await setDocumentExpiry(document.id, currentUserId, parsed.expiresAt)
      toast.success(parsed.expiresAt
        ? 'Data de expirare declarată a fost salvată.'
        : 'Data de expirare a fost ștearsă; valabilitatea este din nou necunoscută.')
      await onChanged()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Data nu a putut fi salvată.')
    } finally {
      setBusyId(null)
    }
  }

  const startReplace = (document: ViewingDocument) => {
    replacingRef.current = document
    replaceInputRef.current?.click()
  }

  const handleReplaceFile = async (file: File | undefined) => {
    const document = replacingRef.current
    replacingRef.current = null
    if (!file || !document) return
    setBusyId(document.id)
    try {
      await onReplace(document, file)
    } finally {
      setBusyId(null)
    }
  }

  const createShare = async (document: ViewingDocument) => {
    setBusyId(document.id)
    try {
      const created = await createDocumentShare({
        documentId: document.id,
        ownerId: currentUserId,
        label: shareLabels[document.id] ?? '',
        expiryDays: shareDays[document.id] ?? 7,
      })
      setCreatedLinks((current) => ({
        ...current,
        [document.id]: `${window.location.origin}${created.path}`,
      }))
      toast.success('Link de partajare creat. Copiază-l acum — nu mai poate fi afișat.')
      await refreshShares()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Linkul nu a putut fi creat.')
    } finally {
      setBusyId(null)
    }
  }

  const revokeShare = async (share: DocumentShare) => {
    setBusyId(share.id)
    try {
      await revokeDocumentShare(share.id)
      toast.success('Linkul a fost revocat și nu mai deschide documentul.')
      await refreshShares()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Linkul nu a putut fi revocat.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Card className="mt-6">
      <CardHeader>
        <h2 className="text-base font-semibold">Valabilitate, versiuni și partajare</h2>
        <CardDescription>{DOCUMENT_EXPIRY_HONESTY}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="text-sm text-muted-foreground" role="status">
          Documente curente: {summary.expired} expirate, {summary.expiring} expiră în
          următoarele 30 de zile, {summary.valid} valabile după data declarată,{' '}
          {summary.unknown} cu valabilitate necunoscută.
        </p>

        <input
          ref={replaceInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,.pdf,.doc,.docx"
          className="hidden"
          onChange={(event) => {
            void handleReplaceFile(event.target.files?.[0])
            event.target.value = ''
          }}
        />

        {chains.filter((chain) => chain.versions.length > 1).length > 0 && (
          <section aria-label="Istoric versiuni">
            <h3 className="text-sm font-semibold">Istoric versiuni</h3>
            <ul className="mt-2 space-y-3">
              {chains.filter((chain) => chain.versions.length > 1).map((chain) => (
                <li key={chain.current.id} className="border-l-2 pl-3">
                  <p className="text-sm font-medium">{chain.current.title}</p>
                  <ol className="mt-1 space-y-1 text-sm text-muted-foreground">
                    {chain.versions.map((version) => (
                      <li key={version.id}>
                        Versiunea {version.version} · {version.fileName} ·{' '}
                        {new Date(version.uploadedAt).toLocaleDateString('ro-RO')}
                        {version.id === chain.current.id ? ' · curentă' : ' · înlocuită'}
                        {' · '}{documentExpiry(version.expiresAt).label}
                      </li>
                    ))}
                  </ol>
                </li>
              ))}
            </ul>
          </section>
        )}

        {ownCurrent.length > 0 && !readOnly && (
          <section aria-label="Documentele tale" className="space-y-5">
            <div>
              <h3 className="text-sm font-semibold">Documentele tale</h3>
              <p className="mt-1 text-sm text-muted-foreground">{DOCUMENT_SHARE_HONESTY}</p>
              {sharesError && <p className="mt-1 text-sm text-muted-foreground">{sharesError}</p>}
            </div>
            {ownCurrent.map((document) => {
              const documentShares = shares.filter((share) => share.documentId === document.id)
              const createdLink = createdLinks[document.id]
              return (
                <div key={document.id} className="space-y-3 border-t pt-4">
                  <p className="text-sm font-medium">
                    {document.title}
                    {document.version > 1 ? ` · versiunea ${document.version}` : ''}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {documentExpiry(document.expiresAt).label}
                  </p>
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="grid gap-1 text-sm">
                      <span>Data de expirare declarată (opțional)</span>
                      <Input
                        type="date"
                        value={expiryDrafts[document.id] ?? expiryInputValue(document.expiresAt)}
                        onChange={(event) => setExpiryDrafts((current) => ({
                          ...current,
                          [document.id]: event.target.value,
                        }))}
                      />
                    </label>
                    <Button
                      variant="outline"
                      disabled={busyId === document.id}
                      onClick={() => void saveExpiry(document)}
                    >
                      Salvează data
                    </Button>
                    {canReplaceDocument(document, currentUserId) && (
                      <Button
                        variant="outline"
                        disabled={busyId === document.id}
                        onClick={() => startReplace(document)}
                      >
                        Înlocuiește cu versiune nouă
                      </Button>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Înlocuirea păstrează versiunea veche în istoric și marchează
                    documentul nou ca versiunea {document.version + 1}. Documentele
                    semnate sau blocate nu pot fi înlocuite.
                  </p>
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="grid gap-1 text-sm">
                      <span>Partajează cu (notă opțională)</span>
                      <Input
                        value={shareLabels[document.id] ?? ''}
                        maxLength={120}
                        placeholder="Ex.: Notar, banca, proprietar"
                        onChange={(event) => setShareLabels((current) => ({
                          ...current,
                          [document.id]: event.target.value,
                        }))}
                      />
                    </label>
                    <label className="grid gap-1 text-sm">
                      <span>Link valabil</span>
                      <select
                        className="h-10 rounded-md border bg-background px-2 text-sm"
                        value={shareDays[document.id] ?? 7}
                        onChange={(event) => setShareDays((current) => ({
                          ...current,
                          [document.id]: Number(event.target.value) as DocumentShareExpiryDays,
                        }))}
                      >
                        {DOCUMENT_SHARE_EXPIRY_DAYS.map((days) => (
                          <option key={days} value={days}>
                            {days === 1 ? '1 zi' : `${days} zile`}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Button
                      variant="outline"
                      disabled={busyId === document.id}
                      onClick={() => void createShare(document)}
                    >
                      Creează link de partajare
                    </Button>
                  </div>
                  {createdLink && (
                    <p className="break-all text-sm">
                      Link (afișat o singură dată):{' '}
                      <span className="font-medium">{createdLink}</span>
                    </p>
                  )}
                  {documentShares.length > 0 && (
                    <ul className="space-y-2 text-sm">
                      {documentShares.map((share) => {
                        const state = documentShareState(share)
                        return (
                          <li key={share.id} className="flex flex-wrap items-center gap-2">
                            <span>
                              {share.label || 'Link fără notă'} ·{' '}
                              {DOCUMENT_SHARE_STATE_LABELS[state]}
                              {state === 'active'
                                ? ` până la ${new Date(share.expiresAt).toLocaleString('ro-RO')}`
                                : ''}
                            </span>
                            {state === 'active' && (
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={busyId === share.id}
                                onClick={() => void revokeShare(share)}
                              >
                                Revocă
                              </Button>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              )
            })}
          </section>
        )}
      </CardContent>
    </Card>
  )
}
