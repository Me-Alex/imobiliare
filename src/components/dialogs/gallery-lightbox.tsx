'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { X, ChevronLeft, ChevronRight, Images, Loader2, Rotate3D } from 'lucide-react'
import { VirtualTourViewer } from '@/components/property/virtual-tour-viewer'
import type { VirtualTour } from '@/lib/virtual-tours'
import type { LightboxMediaMode } from '@/store/slices/ui'

interface GalleryLightboxProps {
  images: string[]
  initialIndex?: number
  open: boolean
  onClose: () => void
  virtualTour?: VirtualTour | null
  initialMode?: LightboxMediaMode
  initialSceneId?: string | null
  title?: string | null
}

export function GalleryLightbox({
  images,
  initialIndex = 0,
  open,
  onClose,
  virtualTour = null,
  initialMode = 'photos',
  initialSceneId = null,
  title = null,
}: GalleryLightboxProps) {
  const hasTour = Boolean(virtualTour)
  const [currentIndex, setCurrentIndex] = useState(initialIndex)
  const [mode, setMode] = useState<LightboxMediaMode>(hasTour && initialMode === 'tour' ? 'tour' : 'photos')
  const [activeSceneId, setActiveSceneId] = useState<string | null>(initialSceneId)
  const [imageLoaded, setImageLoaded] = useState(false)
  const [zoomed, setZoomed] = useState(false)
  const [zoomOrigin, setZoomOrigin] = useState({ x: 50, y: 50 })
  const [swipeStart, setSwipeStart] = useState<{ x: number; y: number } | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const thumbnailStripRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setCurrentIndex(initialIndex)
  }, [initialIndex])

  useEffect(() => {
    setMode(hasTour && initialMode === 'tour' ? 'tour' : 'photos')
  }, [hasTour, initialMode])

  useEffect(() => {
    setActiveSceneId(initialSceneId)
  }, [initialSceneId])

  const goToNext = useCallback(() => {
    if (images.length === 0) return
    setZoomed(false)
    setImageLoaded(false)
    setCurrentIndex((prev) => (prev + 1) % images.length)
  }, [images.length])

  const goToPrev = useCallback(() => {
    if (images.length === 0) return
    setZoomed(false)
    setImageLoaded(false)
    setCurrentIndex((prev) => (prev - 1 + images.length) % images.length)
  }, [images.length])

  const goToIndex = useCallback((index: number) => {
    setMode('photos')
    setZoomed(false)
    setImageLoaded(false)
    setCurrentIndex(index)
  }, [])

  // Keyboard navigation
  useEffect(() => {
    if (!open) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (mode === 'photos' && zoomed) {
          setZoomed(false)
        } else {
          onClose()
        }
      } else if (mode === 'photos' && e.key === 'ArrowLeft') {
        e.preventDefault()
        goToPrev()
      } else if (mode === 'photos' && e.key === 'ArrowRight') {
        e.preventDefault()
        goToNext()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, mode, zoomed, onClose, goToNext, goToPrev])

  // Lock body scroll when open
  useEffect(() => {
    if (open) {
      document.body.style.overflow = 'hidden'
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [open])

  // Scroll active thumbnail into view
  useEffect(() => {
    if (mode !== 'photos' || !thumbnailStripRef.current) return
    const offsetIndex = hasTour ? currentIndex + 1 : currentIndex
    const activeThumb = thumbnailStripRef.current.children[offsetIndex] as HTMLElement | undefined
    if (activeThumb) {
      activeThumb.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
    }
  }, [currentIndex, mode, hasTour])

  const handleDoubleClick = useCallback((e: React.MouseEvent<HTMLImageElement>) => {
    e.stopPropagation()
    if (zoomed) {
      setZoomed(false)
    } else {
      const rect = e.currentTarget.getBoundingClientRect()
      const x = ((e.clientX - rect.left) / rect.width) * 100
      const y = ((e.clientY - rect.top) / rect.height) * 100
      setZoomOrigin({ x, y })
      setZoomed(true)
    }
  }, [zoomed])

  const handleBackdropClick = useCallback((e: React.MouseEvent) => {
    if (mode === 'tour') return
    if (e.target === e.currentTarget && !zoomed) {
      onClose()
    }
  }, [mode, onClose, zoomed])

  // Touch / mouse swipe support (photos mode only so 360° drag is unobstructed)
  const handlePointerDown = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    if (mode === 'tour') return
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY
    setSwipeStart({ x: clientX, y: clientY })
  }, [mode])

  const handlePointerMove = useCallback((_event: React.MouseEvent | React.TouchEvent) => {
    // Just tracking — no-op during move
  }, [])

  const handlePointerUp = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    if (mode === 'tour' || !swipeStart) return
    const clientX = 'changedTouches' in e ? e.changedTouches[0].clientX : e.clientX
    const diff = clientX - swipeStart.x
    const absDiff = Math.abs(diff)

    if (absDiff > 60) {
      if (diff > 0) {
        goToPrev()
      } else {
        goToNext()
      }
    }
    setSwipeStart(null)
  }, [mode, swipeStart, goToNext, goToPrev])

  // Preload adjacent images
  useEffect(() => {
    if (images.length <= 1) return
    const preload = (url: string) => {
      const img = new Image()
      img.src = url
    }
    const nextIdx = (currentIndex + 1) % images.length
    const prevIdx = (currentIndex - 1 + images.length) % images.length
    preload(images[nextIdx])
    preload(images[prevIdx])
  }, [currentIndex, images])

  if (images.length === 0 && !virtualTour) return null

  const currentImage = images[currentIndex]

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={containerRef}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/92 backdrop-blur-md"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: 'easeInOut' }}
          onClick={handleBackdropClick}
          onMouseDown={handlePointerDown}
          onMouseMove={handlePointerMove}
          onMouseUp={handlePointerUp}
          onTouchStart={handlePointerDown}
          onTouchMove={handlePointerMove}
          onTouchEnd={handlePointerUp}
        >
          {/* Close button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              if (mode === 'photos' && zoomed) {
                setZoomed(false)
              } else {
                onClose()
              }
            }}
            className="absolute right-4 top-4 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-white/85 text-black shadow-lg transition-colors hover:bg-white"
            aria-label="Închide galeria"
          >
            <X className="h-5 w-5" />
          </button>

          {/* Top Media Switcher / Image Counter */}
          {hasTour ? (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute left-1/2 top-4 z-20 inline-flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/15 bg-black/70 p-1 text-xs font-semibold text-white shadow-lg backdrop-blur-md"
            >
              {images.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setZoomed(false)
                    setMode('photos')
                  }}
                  aria-pressed={mode === 'photos'}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-colors ${
                    mode === 'photos'
                      ? 'bg-white text-slate-950'
                      : 'text-white/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Images className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    Fotografii ({currentIndex + 1}/{images.length})
                  </span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setZoomed(false)
                  setMode('tour')
                }}
                aria-pressed={mode === 'tour'}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-colors ${
                  mode === 'tour'
                    ? 'bg-emerald-600 text-white'
                    : 'text-white/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Rotate3D className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{virtualTour?.isDemo ? 'Tur 360° demo' : 'Tur 360°'}</span>
              </button>
            </div>
          ) : (
            <div className="absolute left-1/2 top-4 z-20 -translate-x-1/2 rounded-full bg-white/15 px-3 py-1 text-sm font-medium text-white backdrop-blur-sm">
              {currentIndex + 1} / {images.length}
            </div>
          )}

          {/* Main stage: either Photo viewer or Interactive 360° Tour */}
          {mode === 'tour' && virtualTour ? (
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative flex w-full flex-1 items-center justify-center px-3 pb-3 pt-16 sm:px-6"
            >
              <VirtualTourViewer
                tour={virtualTour}
                activeSceneId={activeSceneId ?? undefined}
                onSceneChange={(sceneId) => setActiveSceneId(sceneId)}
                showSceneSelector
                title={title ? `Tur virtual pentru ${title}` : virtualTour.title || 'Tur virtual 360°'}
                className="h-full min-h-0 w-full max-w-7xl rounded-2xl border border-white/15 shadow-2xl"
              />
            </div>
          ) : (
            <div className="relative flex w-full flex-1 items-center justify-center overflow-hidden px-14 pb-4 pt-16">
              {images.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    goToPrev()
                  }}
                  className="absolute left-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/80 text-black shadow-lg transition-colors hover:bg-white"
                  aria-label="Imaginea anterioară"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
              )}

              <motion.div
                className="relative flex max-h-full max-w-full items-center justify-center"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                style={{ cursor: zoomed ? 'zoom-out' : 'zoom-in' }}
              >
                {!imageLoaded && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Loader2 className="h-8 w-8 animate-spin text-white/60" />
                  </div>
                )}
                {currentImage ? (
                  <img
                    key={currentImage}
                    src={currentImage}
                    alt={`Imaginea ${currentIndex + 1}`}
                    className={`max-h-[calc(100vh-170px)] max-w-full select-none rounded-sm object-contain transition-transform duration-200 ${
                      zoomed ? 'scale-150' : ''
                    }`}
                    style={zoomed ? { transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%` } : undefined}
                    onLoad={() => setImageLoaded(true)}
                    onDoubleClick={handleDoubleClick}
                    onClick={(e) => {
                      e.stopPropagation()
                    }}
                    draggable={false}
                  />
                ) : null}
              </motion.div>

              {images.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    goToNext()
                  }}
                  className="absolute right-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/80 text-black shadow-lg transition-colors hover:bg-white"
                  aria-label="Imaginea următoare"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              )}
            </div>
          )}

          {/* Unified Thumbnail Strip (360° tile + Photo thumbnails) */}
          {(images.length > 1 || (hasTour && images.length > 0)) && (
            <div className="w-full px-4 pb-4 pt-2" onClick={(e) => e.stopPropagation()}>
              <div
                ref={thumbnailStripRef}
                className="scroll-horizontal mx-auto flex max-w-3xl items-center justify-center gap-2 overflow-x-auto px-1 py-1"
              >
                {hasTour ? (
                  <button
                    type="button"
                    onClick={() => {
                      setZoomed(false)
                      setMode('tour')
                    }}
                    aria-label="Tur virtual 360°"
                    aria-current={mode === 'tour'}
                    className={`flex h-12 w-20 shrink-0 flex-col items-center justify-center gap-0.5 rounded-md border text-[11px] font-semibold transition-all duration-200 ${
                      mode === 'tour'
                        ? 'border-emerald-400 bg-emerald-600 text-white ring-2 ring-emerald-400 ring-offset-2 ring-offset-black/90'
                        : 'border-white/20 bg-emerald-950/80 text-emerald-200 opacity-85 hover:opacity-100'
                    }`}
                  >
                    <Rotate3D className="h-4 w-4" aria-hidden="true" />
                    <span>360°</span>
                  </button>
                ) : null}

                {images.map((img, i) => (
                  <button
                    key={`${img}-${i}`}
                    type="button"
                    onClick={() => goToIndex(i)}
                    className={`h-12 w-16 shrink-0 overflow-hidden rounded-md transition-all duration-200 ${
                      mode === 'photos' && i === currentIndex
                        ? 'opacity-100 ring-2 ring-white ring-offset-2 ring-offset-black/90'
                        : 'opacity-50 hover:opacity-80'
                    }`}
                    aria-label={`Imaginea ${i + 1}`}
                  >
                    <img
                      src={img}
                      alt=""
                      className="h-full w-full object-cover"
                      draggable={false}
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
