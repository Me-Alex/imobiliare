'use client'

/**
 * Documente page sections extracted from documente-page.tsx (Phase 7
 * slice 9): exact JSX moves, no copy/behaviour change. The page
 * keeps all state and data loading; these receive plain props.
 */

import {
  FileCheck2,
  FileSignature,
  ShieldCheck,
  User,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { PageContainer, PageShell } from '@/components/layout'
import { PageState } from '@/components/ui/page-state'
import type { LegalDocumentRequest, Vizionare } from '@/lib/types'
import {
  getLegalDocumentDefinition,
  LEGAL_DOCUMENT_ORDER,
  type LegalDocumentKind,
} from '@/lib/legal-documents'
import { INTERNAL_SIGNING_LABEL } from '@/lib/documents/e-signature'
import { formatDateRO } from '@/lib/utils'
import { getViewingWorkspaceLabel } from '@/lib/document-workspace'

export function DocumenteLoadingState() {
  return (
      <PageShell>
        <PageContainer width="narrow" className="py-10">
          <PageState
            tone="loading"
            title="Încărcăm dosarul digital"
            description="Sincronizăm vizionările, documentele și semnăturile disponibile pentru contul tău."
          />
        </PageContainer>
      </PageShell>
  )
}

export function DocumenteAuthState({ onLogin }: { onLogin: () => void }) {
  return (
      <PageShell>
        <PageContainer width="narrow" className="py-10">
          <PageState
            tone="neutral"
            icon={User}
            title="Autentifică-te"
            description="Documentele sunt disponibile numai utilizatorilor autentificați."
            action={<Button onClick={onLogin}>Autentificare</Button>}
          />
        </PageContainer>
      </PageShell>
  )
}

export function DossierChooser({
  viewingsCount,
  actionableViewings,
  closedViewings,
  query,
  onQueryChange,
  requestedUnavailable,
  canGenerateDocuments,
  onChoose,
  onOpenDealRoom,
}: {
  viewingsCount: number
  actionableViewings: Vizionare[]
  closedViewings: Vizionare[]
  query: string
  onQueryChange: (query: string) => void
  requestedUnavailable: boolean
  canGenerateDocuments: boolean
  onChoose: (id: string) => void
  onOpenDealRoom: () => void
}) {
  return (
            <section aria-label="Alege dosarul" className="space-y-5">
              <div><h2 className="text-lg font-semibold">Pentru ce proprietate?</h2><p className="mt-1 text-sm text-muted-foreground">Alege dosarul în care vrei să completezi date sau să consulți documente. Pentru etapa, oferta și cronologia unei tranzacții, deschide <button type="button" className="font-medium text-primary underline-offset-4 hover:underline" onClick={onOpenDealRoom}>dosarele de tranzacție</button>.</p></div>
              {requestedUnavailable && <p role="alert" className="text-sm text-destructive">Dosarul din link nu este disponibil pentru acest cont. Alege un dosar din listă.</p>}
              {viewingsCount > 3 && <Input aria-label="Caută un dosar" placeholder="Proprietate sau client" value={query} onChange={event => onQueryChange(event.target.value)} />}
              {[{ title: 'În lucru', items: actionableViewings }, { title: 'Închise · doar consultare', items: closedViewings }].map(group => ({ ...group, items: group.items.filter(viewing => [viewing.propertyTitle, viewing.userName, viewing.userEmail].join(' ').toLocaleLowerCase('ro').includes(query.trim().toLocaleLowerCase('ro'))) })).filter(group => group.items.length).map(group => <section key={group.title}>
                <h3 className="mb-2 text-sm font-medium text-muted-foreground">{group.title}</h3>
                <div className="divide-y rounded-xl border">{group.items.map(viewing => <button type="button" key={viewing.id} className="block min-h-20 w-full p-4 text-left hover:bg-muted focus-visible:outline-ring" onClick={() => {
                  onChoose(viewing.id)
                }}>
                  <span className="block font-medium">{viewing.propertyTitle}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{formatDateRO(viewing.date)}, {viewing.startTime} · {getViewingWorkspaceLabel(viewing.status)}{canGenerateDocuments ? ` · ${viewing.userName || viewing.userEmail}` : ''}</span>
                </button>)}</div>
              </section>)}
              {query && ![...actionableViewings, ...closedViewings].some(viewing => [viewing.propertyTitle, viewing.userName, viewing.userEmail].join(' ').toLocaleLowerCase('ro').includes(query.trim().toLocaleLowerCase('ro'))) && <p role="status" className="py-6 text-sm text-muted-foreground">Niciun dosar găsit. Încearcă alt nume sau altă proprietate.</p>}
            </section>
  )
}

export function LegalDocumentChooser({
  viewingStatus,
  isAgent,
  missingRequestRoles,
  activeRequestsForKind,
  onOpenBuilder,
}: {
  viewingStatus: Vizionare['status']
  isAgent: boolean
  missingRequestRoles: (kind: LegalDocumentKind) => string[]
  activeRequestsForKind: (kind: LegalDocumentKind) => LegalDocumentRequest[]
  onOpenBuilder: (kind: LegalDocumentKind) => void
}) {
  return (
              <div className="space-y-5 mb-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Ce document pregătești?</CardTitle>
                    <CardDescription>Datele verificate sunt reutilizate; alegi doar documentul necesar etapei.</CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {LEGAL_DOCUMENT_ORDER.map((kind) => {
                      const definition = getLegalDocumentDefinition(kind)
                      const viewingReportBlocked = kind === 'viewing_report'
                        && viewingStatus !== 'completed'
                      const missingRoles = missingRequestRoles(kind)
                      const requestBlocked = isAgent && missingRoles.length > 0
                      const blocked = viewingReportBlocked || requestBlocked
                      const readyRequests = activeRequestsForKind(kind)
                      return (
                        <Button
                          key={kind}
                          variant="outline"
                          className="h-auto min-h-20 py-4 justify-start gap-3 whitespace-normal"
                          onClick={() => onOpenBuilder(kind)}
                          disabled={blocked}
                        >
                          {kind === 'viewing_report'
                            ? <FileCheck2 className="h-5 w-5 shrink-0 text-primary" />
                            : <FileSignature className="h-5 w-5 shrink-0 text-primary" />}
                          <span className="text-left">
                            <span className="block font-medium">{definition.shortTitle}</span>
                            <span className="block text-xs font-normal text-muted-foreground">
                              {viewingReportBlocked
                                ? 'Disponibilă numai după confirmarea prezenței și finalizarea vizionării.'
                                : requestBlocked
                                  ? `Așteaptă datele de la: ${missingRoles.map((role) => role === 'CLIENT' ? 'client' : 'proprietar').join(' și ')}.`
                                  : readyRequests.length > 0
                                    ? 'Datele participanților sunt pregătite pentru verificare.'
                                    : definition.description}
                            </span>
                          </span>
                        </Button>
                      )
                    })}
                  </CardContent>
                </Card>

                <Alert>
                  <ShieldCheck className="h-4 w-4" />
                  <AlertTitle>Nivelul semnăturii este impus de șablon</AlertTitle>
                  <AlertDescription>
                    {INTERNAL_SIGNING_LABEL} Contractele și documentele cu obligații financiare rămân blocate până la activarea unui furnizor de semnătură avansată sau calificată.
                  </AlertDescription>
                </Alert>
              </div>
  )
}
