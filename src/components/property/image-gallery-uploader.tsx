'use client'

import { useCallback, useRef, useState } from 'react'
import {
  Camera,
  CheckCircle2,
  ImagePlus,
  Images,
  Loader2,
  Plus,
  Star,
  Trash2,
  Upload,
} from 'lucide-react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import {
  assessPhotoReadiness,
  PHOTO_GUIDANCE,
  PHOTO_MAX_COUNT,
  PHOTO_MAX_FILE_BYTES,
  PHOTO_SHOOT_CHECKLIST,
} from '@/lib/photo-standards'
import {
  IMAGE_ENCODE_QUALITY,
  aspectVerdict,
  chooseEncodeFormat,
  decideProcessing,
  hasExifMetadata,
  isSmallPhoto,
  planBlurDimensions,
  planResize,
} from '@/lib/image-processing'
import { alignBlurUrls } from '@/lib/gallery-blur'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

interface ImageGalleryUploaderProps {
  urls: string[]
  /** Parallel blur placeholders already stored for `urls` (slice 9). */
  blurUrls?: (string | null)[]
  onChange: (urls: string[], blurUrls: (string | null)[]) => void
}

const MAX_FILE_SIZE = PHOTO_MAX_FILE_BYTES
const MAX_IMAGES = PHOTO_MAX_COUNT
const REMOTE_IMAGE_TIMEOUT = 10_000

function verifyRemoteImage(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    const timeout = window.setTimeout(() => {
      image.onload = null
      image.onerror = null
      reject(new Error('Imaginea nu a răspuns în timp util. Verifică linkul și încearcă din nou.'))
    }, REMOTE_IMAGE_TIMEOUT)

    const cleanup = () => {
      window.clearTimeout(timeout)
      image.onload = null
      image.onerror = null
    }

    image.onload = () => {
      const isValidImage = image.naturalWidth > 0 && image.naturalHeight > 0
      cleanup()
      if (isValidImage) {
        resolve({ width: image.naturalWidth, height: image.naturalHeight })
      } else {
        reject(new Error('Linkul nu conține o imagine validă.'))
      }
    }
    image.onerror = () => {
      cleanup()
      reject(new Error('Imaginea nu poate fi încărcată de la acest link.'))
    }
    image.src = url
  })
}


function warnAboutDimensions(name: string, width: number, height: number) {
  if (isSmallPhoto(width)) {
    toast.warning(
      `„${name}” este mică (${width}×${height} px) și poate părea neclară. O acceptăm, dar recomandăm cel puțin 1280 px lățime.`,
    )
  }
  const aspect = aspectVerdict(width, height)
  if (aspect === 'portrait') {
    toast.warning(
      `„${name}” este în format portret (${width}×${height} px); în anunț va fi decupată peisaj și poate pierde din cadru.`,
    )
  } else if (aspect === 'extreme') {
    toast.warning(
      `„${name}” are un format extrem (${width}×${height} px); decuparea din anunț va păstra doar o parte din imagine.`,
    )
  }
}

let webpSupport: boolean | null = null
function canvasEncodeFormat(): 'image/webp' | 'image/jpeg' {
  if (webpSupport === null) {
    const probe = document.createElement('canvas')
    probe.width = 1
    probe.height = 1
    webpSupport = chooseEncodeFormat(probe.toDataURL('image/webp')) === 'image/webp'
  }
  return webpSupport ? 'image/webp' : 'image/jpeg'
}

async function decodeImage(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  // imageOrientation: 'from-image' applies EXIF rotation before we
  // strip the metadata, so phone photos are not stored sideways.
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() }
    } catch {
      // Fall through to the Image element path.
    }
  }
  const objectUrl = URL.createObjectURL(file)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('Imaginea nu a putut fi încărcată'))
      img.src = objectUrl
    })
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      close: () => URL.revokeObjectURL(objectUrl),
    }
  } catch (error) {
    URL.revokeObjectURL(objectUrl)
    throw error
  }
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error('Fișierul nu a putut fi citit'))
    reader.readAsDataURL(file)
  })
}

export function ImageGalleryUploader({ urls, blurUrls, onChange }: ImageGalleryUploaderProps) {
  const [isDragging, setIsDragging] = useState(false)
  const [isReading, setIsReading] = useState(false)
  const [isCheckingUrl, setIsCheckingUrl] = useState(false)
  const [showUrlInput, setShowUrlInput] = useState(false)
  const [urlInput, setUrlInput] = useState('')
  const [urlError, setUrlError] = useState('')
  // Blur placeholders generated from the actual uploads, keyed by the
  // resulting gallery URL, seeded from stored values and emitted as a
  // parallel array on every change for persistence (slice 9).
  const [blurByUrl, setBlurByUrl] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      urls.flatMap((url, index) => {
        const blur = blurUrls?.[index]
        return blur ? [[url, blur] as const] : []
      }),
    ),
  )
  const blurRef = useRef(blurByUrl)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const busyRef = useRef(false)
  const urlsRef = useRef(urls)
  urlsRef.current = urls

  const atLimit = urls.length >= MAX_IMAGES
  const isBusy = isReading || isCheckingUrl

  const commitUrls = useCallback((nextUrls: string[]) => {
    urlsRef.current = nextUrls
    onChange(nextUrls, alignBlurUrls(nextUrls, blurRef.current))
  }, [onChange])

  const processImage = useCallback(async (file: File): Promise<string> => {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const decoded = await decodeImage(file)
    try {
      warnAboutDimensions(file.name, decoded.width, decoded.height)

      // Blur placeholder from the actual image; persisted parallel to
      // gallery_urls via onChange (slice 9).
      const blurPlan = planBlurDimensions(decoded.width, decoded.height)
      const blurCanvas = document.createElement('canvas')
      blurCanvas.width = blurPlan.width
      blurCanvas.height = blurPlan.height
      const blurContext = blurCanvas.getContext('2d')
      let blurDataUrl: string | null = null
      if (blurContext) {
        blurContext.drawImage(decoded.source, 0, 0, blurPlan.width, blurPlan.height)
        blurDataUrl = blurCanvas.toDataURL('image/jpeg', 0.6)
      }

      const decision = decideProcessing({
        mimeType: file.type,
        byteSize: file.size,
        width: decoded.width,
        height: decoded.height,
        hasExif: hasExifMetadata(bytes),
      })

      let resultUrl: string
      if (decision.action === 'keep-original') {
        // In-budget and EXIF-free: keep original bytes, no quality loss.
        resultUrl = await readAsDataUrl(file)
      } else {
        // Canvas re-encode strips EXIF/GPS, applies orientation,
        // downscales to the standard and compresses (WebP if real).
        const plan = planResize(decoded.width, decoded.height)
        const canvas = document.createElement('canvas')
        canvas.width = plan.width
        canvas.height = plan.height
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Canvas indisponibil')
        // Transparent PNG/WebP would turn black in JPEG; flatten on white.
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, plan.width, plan.height)
        context.drawImage(decoded.source, 0, 0, plan.width, plan.height)
        resultUrl = canvas.toDataURL(canvasEncodeFormat(), IMAGE_ENCODE_QUALITY)
      }

      if (blurDataUrl) {
        const blur = blurDataUrl
        // Ref first: commitUrls may run before the state flush.
        blurRef.current = { ...blurRef.current, [resultUrl]: blur }
        setBlurByUrl(blurRef.current)
      }
      return resultUrl
    } finally {
      decoded.close()
    }
  }, [])

  const readFilesAsDataUrls = useCallback(async (files: FileList | File[]) => {
    if (busyRef.current) return

    const fileArray = Array.from(files)
    const currentUrls = urlsRef.current

    if (currentUrls.length + fileArray.length > MAX_IMAGES) {
      toast.error(`Poți încărca maximum ${MAX_IMAGES} fotografii`)
      return
    }

    for (const file of fileArray) {
      if (!file.type.startsWith('image/')) {
        toast.error(`„${file.name}” nu este o imagine`)
        return
      }
      if (file.size > MAX_FILE_SIZE) {
        toast.error(`„${file.name}” depășește limita de 10 MB`)
        return
      }
    }

    busyRef.current = true
    setIsReading(true)
    setIsDragging(false)
    try {
      const results = await Promise.all(
        fileArray.map(async (file) => {
          try {
            return await processImage(file)
          } catch {
            toast.error(`Fotografia „${file.name}” nu a putut fi procesată`)
            return null
          }
        }),
      )
      const validResults = results.filter((result): result is string => result !== null)
      if (validResults.length > 0) {
        commitUrls([...urlsRef.current, ...validResults])
      }
    } finally {
      busyRef.current = false
      setIsReading(false)
    }
  }, [commitUrls, processImage])

  const handleDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault()
    event.stopPropagation()
    if (busyRef.current || urlsRef.current.length >= MAX_IMAGES) return
    setIsDragging(true)
  }, [])

  const handleDragLeave = useCallback((event: React.DragEvent) => {
    event.preventDefault()
    event.stopPropagation()
    setIsDragging(false)
  }, [])

  const handleDrop = useCallback((event: React.DragEvent) => {
    event.preventDefault()
    event.stopPropagation()
    setIsDragging(false)
    if (busyRef.current || urlsRef.current.length >= MAX_IMAGES) return
    const files = event.dataTransfer.files
    if (files.length > 0) {
      void readFilesAsDataUrls(files)
    }
  }, [readFilesAsDataUrls])

  const handleFileSelect = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files
    if (files && files.length > 0) {
      void readFilesAsDataUrls(files)
    }
    event.target.value = ''
  }, [readFilesAsDataUrls])

  const addUrl = async () => {
    if (busyRef.current) return

    const trimmed = urlInput.trim()
    if (!trimmed) return

    if (urlsRef.current.length >= MAX_IMAGES) {
      toast.error(`Poți încărca maximum ${MAX_IMAGES} fotografii`)
      return
    }

    let normalizedUrl: string
    try {
      const parsedUrl = new URL(trimmed)
      if (parsedUrl.protocol !== 'https:') {
        throw new Error('Folosește un link HTTPS pentru a proteja încărcarea fotografiei.')
      }
      normalizedUrl = parsedUrl.toString()
    } catch (error) {
      const message = error instanceof Error && error.message.includes('HTTPS')
        ? error.message
        : 'Introdu un link HTTPS valid către fotografie.'
      setUrlError(message)
      toast.error('Linkul nu poate fi folosit', { description: message })
      return
    }

    if (urlsRef.current.includes(normalizedUrl)) {
      const message = 'Fotografia de la acest link este deja în galerie.'
      setUrlError(message)
      toast.info(message)
      return
    }

    busyRef.current = true
    setIsCheckingUrl(true)
    setUrlError('')
    try {
      const remote = await verifyRemoteImage(normalizedUrl)
      warnAboutDimensions('Fotografia din link', remote.width, remote.height)
      if (urlsRef.current.length >= MAX_IMAGES) {
        throw new Error(`Poți încărca maximum ${MAX_IMAGES} fotografii.`)
      }
      commitUrls([...urlsRef.current, normalizedUrl])
      setUrlInput('')
      toast.success('Fotografia a fost adăugată în galerie.')
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : 'Imaginea nu poate fi încărcată de la acest link.'
      setUrlError(message)
      toast.error('Fotografia nu a putut fi verificată', { description: message })
    } finally {
      busyRef.current = false
      setIsCheckingUrl(false)
    }
  }

  const removeUrl = (index: number) => {
    if (busyRef.current) return
    commitUrls(urlsRef.current.filter((_, currentIndex) => currentIndex !== index))
  }

  const setCover = (index: number) => {
    if (busyRef.current || index === 0) return
    const currentUrls = urlsRef.current
    const coverUrl = currentUrls[index]
    if (!coverUrl) return
    commitUrls([coverUrl, ...currentUrls.filter((_, currentIndex) => currentIndex !== index)])
  }

  const openFilePicker = () => {
    if (atLimit || busyRef.current) return
    fileInputRef.current?.click()
  }

  return (
    <div className="space-y-5">
      <div className="overflow-hidden rounded-2xl border border-primary/15 bg-gradient-to-br from-primary/[0.07] via-card to-card">
        <div className="flex flex-col gap-3 border-b border-border/60 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Images className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold">Construiește galeria proprietății</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                Folosește fotografii luminoase, în format landscape, pentru o prezentare cât mai convingătoare.
              </p>
            </div>
          </div>
          <Badge variant={atLimit ? 'default' : 'secondary'} className="w-fit shrink-0 tabular-nums">
            {urls.length} / {MAX_IMAGES} fotografii
          </Badge>
        </div>

        <div className="p-3 sm:p-4">
          <div
            role="button"
            tabIndex={atLimit || isBusy ? -1 : 0}
            aria-disabled={atLimit || isBusy}
            aria-label={atLimit
              ? 'Ai atins numărul maxim de fotografii'
              : isBusy
                ? 'Galeria procesează o fotografie'
                : 'Încarcă fotografii pentru proprietate'}
            aria-busy={isBusy}
            onClick={openFilePicker}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                openFilePicker()
              }
            }}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`relative flex min-h-44 select-none flex-col items-center justify-center gap-3 overflow-hidden rounded-xl border-2 border-dashed px-5 py-7 text-center outline-none transition-all focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background
              ${isDragging
                ? 'scale-[1.01] border-primary bg-primary/10 shadow-sm'
                : 'border-border/80 bg-background/70 hover:border-primary/50 hover:bg-background'
              }
              ${atLimit || isBusy ? 'cursor-default opacity-75' : 'cursor-pointer'}
            `}
          >
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-primary/5 to-transparent" />
            {isReading ? (
              <div
                className="animate-fade-in relative flex flex-col items-center gap-2"
                role="status"
                aria-live="polite"
              >
                <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
                <span className="text-sm font-medium">Se procesează fotografiile…</span>
                <span className="text-xs text-muted-foreground">Optimizăm imaginile pentru încărcare rapidă.</span>
              </div>
            ) : isCheckingUrl ? (
              <div
                className="animate-fade-in relative flex flex-col items-center gap-2"
                role="status"
                aria-live="polite"
              >
                <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
                <span className="text-sm font-medium">Verificăm fotografia din link…</span>
                <span className="text-xs text-muted-foreground">Confirmăm că linkul este sigur și imaginea poate fi afișată.</span>
              </div>
            ) : atLimit ? (
              <div className="relative flex flex-col items-center gap-2">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-700">
                  <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                </span>
                <p className="text-sm font-semibold">Galeria este completă</p>
                <p className="text-xs text-muted-foreground">Elimină o fotografie dacă vrei să încarci alta.</p>
              </div>
            ) : (
              <>
                <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl border bg-card text-primary shadow-sm">
                  <Camera className="h-6 w-6" aria-hidden="true" />
                </span>
                <div className="relative">
                  <p className="text-sm font-semibold sm:text-base">Trage fotografiile aici</p>
                  <p className="mt-1 text-xs text-muted-foreground">sau selectează-le de pe dispozitiv</p>
                </div>
                <span className="relative inline-flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground shadow-sm">
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  Alege fotografii
                </span>
                <p className="relative max-w-lg text-[11px] leading-relaxed text-muted-foreground">
                  {PHOTO_GUIDANCE}
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      <details className="mt-3 rounded-xl border bg-muted/30 p-3">
        <summary className="cursor-pointer text-sm font-medium">
          Pregătirea fotografiilor — listă de verificare înainte de încărcare
        </summary>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-muted-foreground">
          {PHOTO_SHOOT_CHECKLIST.map((step) => (
            <li key={step.id}>
              <span className="font-medium text-foreground">{step.title}.</span> {step.detail}
            </li>
          ))}
        </ol>
        {(() => {
          const readiness = assessPhotoReadiness({
            photoCount: urls.length,
            hasCover: urls.length > 0,
          })
          return readiness.warnings.length > 0 ? (
            <ul className="mt-3 space-y-1 text-xs font-medium text-amber-700 dark:text-amber-400">
              {readiness.warnings.map((warning) => (
                <li key={warning.id}>{warning.message}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-xs text-muted-foreground">
              Galeria îndeplinește recomandările de număr; conținutul fotografiilor rămâne responsabilitatea ta.
            </p>
          )
        })()}
      </details>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        onChange={handleFileSelect}
        disabled={atLimit || isBusy}
      />

        {urls.length > 0 && (
          <div
            className="animate-fade-in"
          >
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-sm font-semibold">Galeria anunțului</p>
                <p className="mt-0.5 text-xs text-muted-foreground">Prima fotografie este coperta afișată în listări.</p>
              </div>
              <Badge variant="outline" className="tabular-nums">
                {urls.length} {urls.length === 1 ? 'fotografie' : 'fotografii'}
              </Badge>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <figure
                key={`cover-${urls[0]?.slice(0, 60) ?? ''}`}
                className="animate-scale-in group relative min-h-64 overflow-hidden rounded-2xl border bg-muted bg-cover bg-center shadow-sm sm:col-span-2 sm:min-h-80 lg:row-span-2"
                style={urls[0] && blurByUrl[urls[0]] ? { backgroundImage: `url(${blurByUrl[urls[0]]})` } : undefined}
              >
                <img loading="lazy" decoding="async"
                  src={urls[0]}
                  alt="Fotografia de copertă a proprietății"
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/5 to-transparent" />
                <div className="absolute left-3 top-3">
                  <Badge className="gap-1.5 border-0 bg-background/90 text-foreground shadow-sm backdrop-blur">
                    <Star className="h-3 w-3 fill-current text-amber-500" aria-hidden="true" />
                    Copertă
                  </Badge>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  onClick={() => removeUrl(0)}
                  disabled={isBusy}
                  className="absolute right-3 top-3 h-9 w-9 bg-background/90 text-destructive shadow-sm backdrop-blur hover:bg-destructive hover:text-destructive-foreground"
                  aria-label="Șterge fotografia de copertă"
                  title="Șterge fotografia de copertă"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
                <figcaption className="absolute inset-x-0 bottom-0 p-4 text-white">
                  <p className="text-sm font-semibold">Imagine principală</p>
                  <p className="mt-0.5 text-xs text-white/75">Aceasta va apărea prima în anunț.</p>
                </figcaption>
              </figure>

              {urls.slice(1).map((url, offset) => {
                const index = offset + 1
                return (
                  <figure
                    key={`${url.slice(0, 60)}-${index}`}
                    className="animate-scale-in overflow-hidden rounded-xl border bg-card shadow-sm"
                  >
                    <div
                      className="aspect-[4/3] overflow-hidden bg-muted bg-cover bg-center"
                      style={blurByUrl[url] ? { backgroundImage: `url(${blurByUrl[url]})` } : undefined}
                    >
                      <img loading="lazy" decoding="async"
                        src={url}
                        alt={`Fotografia ${index + 1} a proprietății`}
                        className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.03]"
                      />
                    </div>
                    <figcaption className="flex items-center justify-between gap-2 p-2.5">
                      <span className="truncate text-xs font-medium text-muted-foreground">Fotografia {index + 1}</span>
                      <span className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => setCover(index)}
                          disabled={isBusy}
                          className="h-8 w-8 text-muted-foreground hover:text-amber-700"
                          aria-label={`Setează fotografia ${index + 1} drept copertă`}
                          title="Setează drept copertă"
                        >
                          <Star className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeUrl(index)}
                          disabled={isBusy}
                          className="h-8 w-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          aria-label={`Șterge fotografia ${index + 1}`}
                          title="Șterge fotografia"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </span>
                    </figcaption>
                  </figure>
                )
              })}
            </div>
          </div>
        )}

      <div className="text-center">
        <button
          type="button"
          onClick={() => setShowUrlInput((visible) => !visible)}
          disabled={isBusy}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:pointer-events-none disabled:opacity-50"
        >
          <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
          {showUrlInput ? 'Ascunde câmpul pentru link' : 'Adaugă o fotografie prin link'}
        </button>
      </div>

        {showUrlInput && (
          <div
            className="animate-fade-in overflow-hidden"
          >
            <div
              className="rounded-xl border bg-muted/20 p-3"
              aria-busy={isCheckingUrl}
            >
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <ImagePlus className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="url"
                    inputMode="url"
                    aria-label="Link HTTPS către fotografie"
                    aria-invalid={Boolean(urlError)}
                    aria-describedby={urlError || isCheckingUrl ? 'property-image-url-feedback' : undefined}
                    placeholder="https://exemplu.ro/imagine.jpg"
                    value={urlInput}
                    disabled={isBusy}
                    onChange={(event) => {
                      setUrlInput(event.target.value)
                      if (urlError) setUrlError('')
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        void addUrl()
                      }
                    }}
                    className="h-10 pl-10"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => { void addUrl() }}
                  disabled={!urlInput.trim() || atLimit || isBusy}
                  className="gap-2 sm:self-center"
                  aria-busy={isCheckingUrl}
                >
                  {isCheckingUrl
                    ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    : <Plus className="h-4 w-4" aria-hidden="true" />}
                  {isCheckingUrl ? 'Verificăm…' : 'Adaugă'}
                </Button>
              </div>

              {isCheckingUrl || urlError ? (
                <p
                  id="property-image-url-feedback"
                  role={urlError ? 'alert' : 'status'}
                  aria-live="polite"
                  className={urlError
                    ? 'mt-2 text-xs leading-relaxed text-destructive'
                    : 'mt-2 flex items-center gap-1.5 text-xs text-muted-foreground'}
                >
                  {isCheckingUrl ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      Verificăm dacă linkul HTTPS poate afișa fotografia.
                    </>
                  ) : urlError}
                </p>
              ) : (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Sunt acceptate numai linkuri HTTPS care deschid direct o imagine publică.
                </p>
              )}
            </div>
          </div>
        )}
    </div>
  )
}
