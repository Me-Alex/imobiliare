'use client'

import { useState } from 'react'
import { Check, Link, Mail, MessageCircle, Share2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { buildShareLinks } from '@/lib/share-cards'

interface ShareButtonsProps {
  /** Canonical path, e.g. /proprietati/apt-1 — origin comes from siteUrl(). */
  path: string
  title: string
  text: string
}

/**
 * Copy-link / WhatsApp / email sharing against the canonical URL
 * (Phase 8 slice 1), so previews resolve to the production origin with
 * its generated share card, not a preview/dev host.
 */
export function ShareButtons({ path, title, text }: ShareButtonsProps) {
  const [copied, setCopied] = useState(false)
  const links = buildShareLinks(title, text, path)

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(links.url)
      setCopied(true)
      toast.success('Link copiat', { description: 'Link-ul a fost copiat în clipboard.' })
      setTimeout(() => setCopied(false), 2500)
    } catch {
      toast.error('Eroare', { description: 'Nu am putut copia link-ul.' })
    }
  }

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title, text, url: links.url })
        return
      } catch {
        // User cancelled — do not fall through to clipboard unasked.
        return
      }
    }
    void handleCopyLink()
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
        <Share2 className="h-4 w-4" />
        Distribuie
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={handleNativeShare}>
          <Share2 className="h-3.5 w-3.5" />
          Distribuie
        </Button>
        <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" asChild>
          <a href={links.whatsapp} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="h-3.5 w-3.5" />
            WhatsApp
          </a>
        </Button>
        <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" asChild>
          <a href={links.email}>
            <Mail className="h-3.5 w-3.5" />
            Email
          </a>
        </Button>
        <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={handleCopyLink}>
          {copied ? <Check className="h-3.5 w-3.5 text-primary" /> : <Link className="h-3.5 w-3.5" />}
          {copied ? 'Copiat' : 'Copiază link'}
        </Button>
      </div>
    </div>
  )
}
