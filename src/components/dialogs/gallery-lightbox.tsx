'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { X, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import { FallbackImage } from '@/components/property/fallback-image'
import { useReducedData } from '@/hooks/use-reduced-data'
import {
  resolveSwipe,
  shouldPreloadGalleryNeighbours,
  shouldRenderGalleryThumbnailImages,
  stepGalleryIndex,
  type SwipePoint,
} from '@/lib/mobile-ux'

interface GalleryLightboxProps {
  images: string[]
  initialIndex?: number
  open: boolean
  onClose: () => void
}

export function GalleryLightbox({ images, initialIndex = 0, open, onClose }: GalleryLightboxProps) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex)
  const [imageLoaded, setImageLoaded] = useState(false)
  const [zoomed, setZoomed] = useState(false)
  const [zoomOrigin, setZoomOrigin] = useState({ x: 50, y: 50 })
  const [swipeStart, setSwipeStart] = useState<SwipePoint | null>(null)
  const reducedData = useReducedData()
  const reducedEnabled = reducedData.ready && reducedData.enabled
  const containerRef = useRef<HTMLDivElement>(null)
  const thumbnailStripRef = useRef<HTMLDivElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)

  const goToNext = useCallback(() => {
    setZoomed(false)
    setImageLoaded(false)
    setCurrentIndex((prev) => stepGalleryIndex(prev, images.length, 'next'))
  }, [images.length])

  const goToPrev = useCallback(() => {
    setZoomed(false)
    setImageLoaded(false)
    setCurrentIndex((prev) => stepGalleryIndex(prev, images.length, 'prev'))
  }, [images.length])

  const goToIndex = useCallback((index: number) => {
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
        if (zoomed) {
          setZoomed(false)
        } else {
          onClose()
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        goToPrev()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        goToNext()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, currentIndex, images.length, zoomed, onClose, goToNext, goToPrev])

  // Modal semantics: move focus in on open, trap Tab inside, restore
  // focus to the opener on close (Escape/arrows handled above).
  useEffect(() => {
    if (!open) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    closeButtonRef.current?.focus()
    const handleTab = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !containerRef.current) return
      const focusables = containerRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      )
      if (focusables.length === 0) return
      const first = focusables[0]!
      const last = focusables[focusables.length - 1]!
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', handleTab)
    return () => {
      window.removeEventListener('keydown', handleTab)
      previouslyFocused?.focus?.()
    }
  }, [open])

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
    if (thumbnailStripRef.current) {
      const activeThumb = thumbnailStripRef.current.children[currentIndex] as HTMLElement | undefined
      if (activeThumb) {
        activeThumb.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest', inline: 'center' })
      }
    }
  }, [currentIndex])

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
    if (e.target === e.currentTarget && !zoomed) {
      onClose()
    }
  }, [onClose, zoomed])

  // Touch / mouse swipe support
  const handlePointerDown = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    const clientX = 'touches' in e ? e.touches[0]?.clientX ?? 0 : e.clientX
    const clientY = 'touches' in e ? e.touches[0]?.clientY ?? 0 : e.clientY
    setSwipeStart({ x: clientX, y: clientY })
  }, [])

  const handlePointerMove = useCallback((_event: React.MouseEvent | React.TouchEvent) => {
    // Just tracking — no-op during move
  }, [])

  const handlePointerUp = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    if (!swipeStart) return
    const touch = 'changedTouches' in e ? e.changedTouches[0] : undefined
    const end = { x: touch?.clientX ?? ('clientX' in e ? e.clientX : swipeStart.x), y: touch?.clientY ?? ('clientY' in e ? e.clientY : swipeStart.y) }
    setSwipeStart(null)
    // While zoomed a drag pans/inspects; it must not flip the photo.
    if (zoomed) return
    const direction = resolveSwipe({ start: swipeStart, end })
    if (direction === 'next') goToNext()
    else if (direction === 'prev') goToPrev()
  }, [swipeStart, zoomed, goToNext, goToPrev])

  // Preload adjacent images — speculative requests, skipped in
  // reduced-data mode (Phase 49). Opening the lightbox was explicit,
  // so the current photo always loads.
  useEffect(() => {
    if (!shouldPreloadGalleryNeighbours({ reducedDataEnabled: reducedEnabled })) return
    const preload = (url: string) => {
      const img = new Image()
      img.src = url
    }
    if (images.length > 1) {
      const nextIdx = (currentIndex + 1) % images.length
      const prevIdx = (currentIndex - 1 + images.length) % images.length
      const nextImage = images[nextIdx]
      const prevImage = images[prevIdx]
      if (nextImage) preload(nextImage)
      if (prevImage) preload(prevImage)
    }
  }, [currentIndex, images, reducedEnabled])

  if (images.length === 0) return null

  const currentImage = images[currentIndex]

  return (
    <>
      {open && (
        <div
          ref={containerRef}
          role="dialog"
          aria-modal="true"
          aria-label={`Galerie foto, imaginea ${currentIndex + 1} din ${images.length}`}
          className="animate-fade-in fixed inset-0 z-[100] flex touch-pan-y flex-col items-center justify-center bg-black/90 backdrop-blur-md"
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
            ref={closeButtonRef}
            onClick={(e) => {
              e.stopPropagation()
              if (zoomed) {
                setZoomed(false)
              } else {
                onClose()
              }
            }}
            className="absolute top-4 right-4 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/80 text-black hover:bg-white transition-colors shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black"
            aria-label="Închide galeria"
          >
            <X className="h-5 w-5" />
          </button>

          {/* Image counter */}
          <div aria-live="polite" className="absolute top-4 left-1/2 -translate-x-1/2 z-10 bg-white/15 text-white text-sm font-medium px-3 py-1 rounded-full backdrop-blur-sm">
            {currentIndex + 1} / {images.length}
          </div>

          {/* Main image area */}
          <div className="relative flex-1 w-full flex items-center justify-center overflow-hidden px-14 py-4">
            {/* Previous button */}
            {images.length > 1 && (
              <button
                onClick={(e) => { e.stopPropagation(); goToPrev() }}
                className="absolute left-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/80 text-black hover:bg-white transition-colors shadow-lg"
                aria-label="Imaginea anterioară"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
            )}

            {/* Image container */}
            <div
              className="animate-scale-in relative max-w-full max-h-full flex items-center justify-center"
              style={{ cursor: zoomed ? 'zoom-out' : 'zoom-in' }}
            >
              {/* Loading spinner */}
              {!imageLoaded && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <Loader2 className="h-8 w-8 animate-spin text-white/60 motion-reduce:animate-none" />
                </div>
              )}
              <FallbackImage loading="eager" decoding="async"
                key={currentImage}
                variant="lightbox"
                src={currentImage}
                alt={`Imaginea ${currentIndex + 1}`}
                className={`max-h-[calc(100dvh-160px)] max-w-full object-contain rounded-sm select-none transition-transform duration-200 motion-reduce:transition-none ${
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
            </div>

            {/* Next button */}
            {images.length > 1 && (
              <button
                onClick={(e) => { e.stopPropagation(); goToNext() }}
                className="absolute right-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/80 text-black hover:bg-white transition-colors shadow-lg"
                aria-label="Imaginea următoare"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            )}
          </div>

          {/* Thumbnail strip */}
          {images.length > 1 && (
            <div className="w-full px-4 pb-4 pt-2">
              <div
                ref={thumbnailStripRef}
                className="flex items-center justify-center gap-2 overflow-x-auto mx-auto max-w-3xl py-1 px-1 scroll-horizontal"
              >
                {images.map((img, i) => (
                  <button
                    key={i}
                    onClick={(e) => {
                      e.stopPropagation()
                      goToIndex(i)
                    }}
                    className={`flex shrink-0 w-16 h-12 items-center justify-center rounded-md overflow-hidden text-sm font-medium tabular-nums text-white transition-all duration-200 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                      i === currentIndex
                        ? 'ring-2 ring-white ring-offset-2 ring-offset-black/90 opacity-100'
                        : 'opacity-50 hover:opacity-80'
                    }`}
                    aria-label={`Imaginea ${i + 1}`}
                    aria-current={i === currentIndex ? 'true' : undefined}
                  >
                    {shouldRenderGalleryThumbnailImages({ reducedDataEnabled: reducedEnabled, userLoaded: false }) ? (
                      <FallbackImage loading="lazy" decoding="async" variant="thumb"
                        src={img}
                        alt=""
                        className="w-full h-full object-cover"
                        draggable={false}
                      />
                    ) : (
                      <span aria-hidden="true">{i + 1}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  )
}
