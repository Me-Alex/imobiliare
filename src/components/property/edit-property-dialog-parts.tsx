'use client'

import { useState } from 'react'
import { ImagePlus, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { sanitizeBlurUrls } from '@/lib/gallery-blur'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { UserProperty } from '@/lib/types'
import {
  createEmptyTrustFormFields,
  trustFormFieldsFromProperty,
  type PropertyTrustFields,
  type TrustFormFields,
} from '@/lib/trust-fields'

/* ─── Form data (camelCase for UI) ─── */

export interface EditFormData {
  title: string
  description: string
  type: string
  transaction: string
  price: string
  currency: string
  areaSqm: string
  rooms: string
  bathrooms: string
  floor: string
  totalFloors: string
  yearBuilt: string
  address: string
  zone: string
  sector: string
  featured: boolean
  galleryUrls: string[]
  galleryBlurUrls: (string | null)[]
  /** Comma-separated amenities text (Phase 43 coach fix field). */
  amenities: string
  trust: TrustFormFields
}

export function emptyForm(): EditFormData {
  return {
    title: '', description: '', type: '', transaction: 'VANZARE',
    price: '', currency: 'EUR', areaSqm: '', rooms: '', bathrooms: '',
    floor: '', totalFloors: '', yearBuilt: '', address: '',
    zone: '', sector: '', featured: false, galleryUrls: [], galleryBlurUrls: [], amenities: '',
    trust: createEmptyTrustFormFields(),
  }
}

export function propertyToForm(prop: UserProperty): EditFormData {
  let galleryUrls: string[] = []
  try {
    const raw = prop.gallery_urls
    if (typeof raw === 'string' && raw) {
      galleryUrls = JSON.parse(raw)
    } else if (Array.isArray(raw)) {
      galleryUrls = raw as string[]
    }
  } catch {
    galleryUrls = []
  }

  const galleryBlurUrls = sanitizeBlurUrls(prop.galleryBlurUrls, galleryUrls.length)

  // Ensure cover_url is first in the gallery
  const coverUrl = (prop.cover_url as string) || ''
  if (coverUrl && !galleryUrls.includes(coverUrl)) {
    galleryUrls.unshift(coverUrl)
    galleryBlurUrls.unshift(null)
  }

  return {
    title: (prop.title as string) || '',
    description: (prop.description as string) || '',
    type: (prop.type as string) || '',
    transaction: (prop.transaction as string) || 'VANZARE',
    price: prop.price != null ? String(prop.price) : '',
    currency: (prop.currency as string) || 'EUR',
    areaSqm: prop.area_sqm != null ? String(prop.area_sqm) : '',
    rooms: prop.rooms != null ? String(prop.rooms) : '',
    bathrooms: prop.bathrooms != null ? String(prop.bathrooms) : '',
    floor: prop.floor != null ? String(prop.floor) : '',
    totalFloors: prop.total_floors != null ? String(prop.total_floors) : '',
    yearBuilt: prop.year_built != null ? String(prop.year_built) : '',
    address: (prop.address as string) || '',
    zone: (prop.zone as string) || '',
    sector: (prop.sector as string) || '',
    featured: !!(prop.featured),
    galleryUrls,
    galleryBlurUrls,
    amenities: Array.isArray(prop.amenities) ? prop.amenities.join(', ') : '',
    trust: trustFormFieldsFromProperty(prop as unknown as PropertyTrustFields),
  }
}


/* ─── Image Editor (URL-based, simplified for dialog) ─── */

export function ImageEditor({
  urls,
  blurUrls,
  onChange,
}: {
  urls: string[]
  blurUrls: (string | null)[]
  onChange: (urls: string[], blurUrls: (string | null)[]) => void
}) {
  const [urlInput, setUrlInput] = useState('')
  const [erroredIndices, setErroredIndices] = useState<Set<number>>(new Set())
  const MAX_IMAGES = 15

  const addUrl = () => {
    const trimmed = urlInput.trim()
    if (!trimmed) return
    if (urls.length >= MAX_IMAGES) {
      toast.error(`Maximum ${MAX_IMAGES} imagini permise`)
      return
    }
    if (urls.includes(trimmed)) {
      toast.error('Aceasta imagine este deja adaugata')
      return
    }
    // URL-added photos have no generated blur (null, never invented).
    onChange([...urls, trimmed], [...sanitizeBlurUrls(blurUrls, urls.length), null])
    setUrlInput('')
  }

  const removeUrl = (index: number) => {
    onChange(
      urls.filter((_, i) => i !== index),
      sanitizeBlurUrls(blurUrls, urls.length).filter((_, i) => i !== index),
    )
  }

  return (
    <div className="space-y-3">
      {/* Existing thumbnails */}
        {urls.length > 0 && (
          <div
            className="animate-fade-in"
          >
            <div className="flex flex-wrap gap-2">
              {urls.map((url, i) => (
                <div
                  key={`${url.slice(0, 80)}-${i}`}
                  className="animate-scale-in relative group"
                >
                  <div className="h-20 w-20 rounded-lg overflow-hidden border border-border">
                    {erroredIndices.has(i) ? (
                      <div className="h-full w-full flex items-center justify-center bg-muted text-muted-foreground text-[10px]">
                        Eroare
                      </div>
                    ) : (
                      <img loading="lazy" decoding="async"
                        src={url}
                        alt={`Poza ${i + 1}`}
                        className="h-full w-full object-cover"
                        onError={() => {
                          setErroredIndices(prev => new Set(prev).add(i))
                        }}
                      />
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeUrl(i)}
                    className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                    aria-label={`Sterge poza ${i + 1}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                  {i === 0 && (
                    <Badge className="absolute bottom-0.5 left-0.5 text-[8px] px-1 h-3.5 bg-primary">
                      Cover
                    </Badge>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

      {/* URL input */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <ImagePlus className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="https://exemplu.ro/imagine.jpg"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addUrl()
              }
            }}
            className="pl-10 h-10"
            aria-label="URL imagine"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={addUrl}
          disabled={!urlInput.trim()}
          aria-label="Adaugă imaginea din URL"
        >
          <Plus className="h-4 w-4" />
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">
        Prima imagine va fi folosita ca coperta.
      </p>
    </div>
  )
}

/* ─── Main Component ─── */

