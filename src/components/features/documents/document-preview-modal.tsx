'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  X,
  Download,
  FileText,
  Loader2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  AlertCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import type { ViewingDocument } from '@/lib/types'
import { DocumentEventTimeline } from './document-event-timeline'

interface DocumentPreviewModalProps {
  document: ViewingDocument | null
  signedUrl: string | null
  loading: boolean
  error: string | null
  onClose: () => void
  onContinueSigning?: () => void
  onDownload: () => void
}

export function DocumentPreviewModal({
  document,
  signedUrl,
  loading,
  error,
  onClose,
  onDownload,
  onContinueSigning,
}: DocumentPreviewModalProps) {
  return (
    <Dialog open={Boolean(document)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false} className="w-[calc(100vw-1rem)] max-w-none sm:max-w-5xl h-[92dvh] p-0 flex flex-col gap-0">
        <DialogHeader className="px-4 py-3 border-b shrink-0">
          <div className="flex items-center justify-between">
            <DialogTitle className="min-w-0 text-sm font-medium flex items-center gap-2 pr-4">
              <FileText className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
              <span className="line-clamp-2 break-words">{document?.title}</span>
            </DialogTitle>
            <div className="flex items-center gap-1">
              <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0" onClick={onClose} aria-label="Închide previzualizarea">
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
          <DialogDescription className="sr-only">Citește documentul, descarcă o copie sau consultă istoricul lui.</DialogDescription>
        </DialogHeader>
        {/* key remounts inner component when document changes, resetting scale/rotation */}
        <DocumentPreviewInner
          key={document?.id ?? 'null'}
          document={document}
          signedUrl={signedUrl}
          loading={loading}
          error={error}
          onClose={onClose}
          onDownload={onDownload}
        />
        {onContinueSigning && <div className="shrink-0 border-t p-4">
          <p className="mb-3 text-sm text-muted-foreground">Citește documentul și verifică datele. În pasul următor îți confirmi semnătura.</p>
          <Button className="w-full sm:w-auto" disabled={loading || Boolean(error) || !signedUrl} onClick={onContinueSigning}>Continuă la semnare</Button>
        </div>}
      </DialogContent>
    </Dialog>
  )
}

function DocumentPreviewInner({
  document,
  signedUrl,
  loading,
  error,
  onClose,
  onDownload,
}: DocumentPreviewModalProps) {
  const [scale, setScale] = useState(1)
  const [rotation, setRotation] = useState(0)
  const isPdf = document?.fileType === 'application/pdf'
  const isImage = document?.fileType?.startsWith('image/')

  const handleZoomIn = () => setScale((s) => Math.min(s + 0.25, 3))
  const handleZoomOut = () => setScale((s) => Math.max(s - 0.25, 0.5))
  const handleRotate = () => setRotation((r) => (r + 90) % 360)

  return (
    <>
      <div className="shrink-0 border-b px-4 py-2 flex flex-wrap items-center gap-2 bg-background">
        {isImage && <><Button type="button" variant="ghost" size="icon" className="h-11 w-11" onClick={handleZoomOut} disabled={!signedUrl || loading || scale <= 0.5} aria-label="Micșorează documentul">
          <ZoomOut className="h-4 w-4" aria-hidden="true" />
        </Button>
        <span aria-live="polite" className="text-xs text-muted-foreground w-12 text-center">{Math.round(scale * 100)}%</span>
        <Button type="button" variant="ghost" size="icon" className="h-11 w-11" onClick={handleZoomIn} disabled={!signedUrl || loading || scale >= 3} aria-label="Mărește documentul">
          <ZoomIn className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button type="button" variant="ghost" size="icon" className="h-11 w-11" onClick={handleRotate} disabled={!signedUrl || loading} aria-label="Rotește documentul">
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        </Button>
        <div className="w-px h-5 bg-border mx-1" aria-hidden="true" /></>}
        <Button type="button" variant="ghost" className="h-11 gap-2" onClick={onDownload} disabled={!signedUrl || loading} aria-label="Descarcă documentul">
          <Download className="h-4 w-4" aria-hidden="true" />Descarcă
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto bg-muted/30 flex items-center justify-center relative">
        <AnimatePresence mode="wait">
          {loading && (
            <motion.div
              key="loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center gap-2"
            >
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">Se încarcă documentul...</p>
            </motion.div>
          )}

          {error && !loading && (
            <motion.div
              key="error"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center gap-2 text-center px-4"
            >
              <AlertCircle className="h-8 w-8 text-destructive" />
              <p className="text-sm text-destructive">{error}</p>
              <Button variant="outline" size="sm" onClick={onClose}>Închide</Button>
            </motion.div>
          )}

          {signedUrl && !loading && !error && isPdf && (
            <motion.iframe
              key="pdf"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              src={signedUrl}
              className="w-full h-full border-0"
              title={document?.title ?? 'Document'}
            />
          )}

          {signedUrl && !loading && !error && isImage && (
            <motion.img
              key="image"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, scale, rotate: rotation }}
              exit={{ opacity: 0 }}
              src={signedUrl}
              alt={document?.title ?? 'Document'}
              className="max-w-full max-h-full object-contain transition-transform"
              style={{ transform: `scale(${scale}) rotate(${rotation}deg)` }}
            />
          )}

          {signedUrl && !loading && !error && !isPdf && !isImage && (
            <motion.div
              key="unsupported"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center gap-3 text-center px-4"
            >
              <FileText className="h-12 w-12 text-muted-foreground/50" />
              <p className="text-sm text-muted-foreground">
                Previzualizare indisponibilă pentru acest format.
              </p>
              <Button onClick={onDownload} className="gap-2">
                <Download className="h-4 w-4" />
                Descarcă documentul
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {document && (
        <div className="max-h-32 shrink-0 overflow-y-auto border-t px-4 py-3 bg-background">
          <DocumentEventTimeline document={document} />
        </div>
      )}
    </>
  )
}
