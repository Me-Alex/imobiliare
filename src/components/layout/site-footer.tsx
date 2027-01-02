'use client'

import { useRef, useState, type FormEvent } from 'react'
import { writeBrowserPreference } from '@/lib/storage'
import { Building2, Mail, Phone, MapPin, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { toast } from 'sonner'
import { useAppStore } from '@/store/use-app-store'
import { isValidEmail } from '@/lib/validators'
import { LS_KEYS } from '@/lib/constants'
import { PUBLIC_NAVIGATION } from '@/lib/navigation-config'

export function SiteFooter() {
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [newsletterResult, setNewsletterResult] = useState('')
  const submitting = useRef(false)
  const navigateTo = useAppStore((state) => state.navigateTo)

  const handleNewsletterSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (submitting.current) return
    setNewsletterResult('')
    if (!email.trim()) {
      setEmailError('Te rog introdu o adresă de email.')
      return
    }
    if (!isValidEmail(email.trim())) {
      setEmailError('Te rog introdu o adresă de email validă.')
      return
    }
    setEmailError('')
    submitting.current = true
    setIsSubmitting(true)
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || 'Eroare la abonare.')
      }
      const data = await res.json()
      setNewsletterResult(data.message || 'Mulțumim pentru abonare!')
      toast.success(data.message || 'Mulțumim pentru abonare!', {
        description: 'Vei primi noutățile pe ' + email.trim(),
      })
      setEmail('')
    } catch (error) {
      setEmailError(error instanceof Error ? error.message : 'Abonarea nu a reușit. Încearcă din nou.')
      toast.error('Eroare', {
        description: error instanceof Error ? error.message : 'Te rugăm să încerci din nou.',
      })
    } finally {
      submitting.current = false
      setIsSubmitting(false)
    }
  }

  const handleCookiePreferences = () => {
    writeBrowserPreference(LS_KEYS.COOKIES_ACCEPTED, null)
  }

  return (
    <footer id="contact" className="mt-auto border-t bg-muted/30">
      <div className="mx-auto max-w-7xl px-4 pb-16 pt-8 sm:px-6 lg:px-8 lg:pb-10">
        <div className="grid gap-8 lg:grid-cols-12">
          {/* Brand & Direct Contact */}
          <div className="lg:col-span-4">
            <button
              type="button"
              onClick={() => navigateTo('acasa')}
              className="mb-3 flex items-center gap-2"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <Building2 className="h-5 w-5" />
              </div>
              <span className="text-xl font-bold tracking-tight">
                HQS <span>Imobiliare</span>
              </span>
            </button>
            <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
              Proprietăți verificate, analiză de piață și tranzacții digitale în București.
            </p>
            <div className="space-y-1.5 text-sm text-muted-foreground">
              <div className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-primary" />
                <span>+40 21 123 4567</span>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-primary" />
                <a href="mailto:contact@hqsimobiliare.ro" className="hover:text-foreground">
                  contact@hqsimobiliare.ro
                </a>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-primary" />
                <span>București, România</span>
              </div>
            </div>
          </div>

          {/* Essential Navigation */}
          <div className="lg:col-span-4">
            <h3 className="mb-3 text-sm font-semibold text-foreground">Secțiuni</h3>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-2">
              {PUBLIC_NAVIGATION.map((link) => (
                <li key={link.label}>
                  <button
                    type="button"
                    onClick={() => navigateTo(link.page)}
                    className="text-left text-sm text-muted-foreground transition-colors hover:text-foreground hover:underline"
                  >
                    {link.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Newsletter */}
          <div className="lg:col-span-4">
            <h3 className="mb-2 text-sm font-semibold text-foreground">Newsletter</h3>
            <p className="mb-3 text-sm text-muted-foreground">
              Primește tendințe și oferte noi pe email.
            </p>
            <form onSubmit={handleNewsletterSubmit} noValidate aria-busy={isSubmitting}>
              <label htmlFor="footer-newsletter-email" className="sr-only">Adresa de email</label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="footer-newsletter-email"
                  type="email"
                  autoComplete="email"
                  disabled={isSubmitting}
                  aria-invalid={Boolean(emailError)}
                  aria-describedby={emailError ? 'footer-newsletter-error' : undefined}
                  placeholder="adresa@email.ro"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value)
                    if (emailError) setEmailError('')
                  }}
                  className="h-10 min-w-0 flex-1"
                />
                <Button type="submit" className="h-10" disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                  {isSubmitting ? 'Se trimite…' : 'Abonează-te'}
                </Button>
              </div>
              <div className="mt-1.5 min-h-5" aria-live="polite">
                {emailError && (
                  <p id="footer-newsletter-error" role="alert" className="text-xs text-destructive">{emailError}</p>
                )}
                {!emailError && newsletterResult && (
                  <p role="status" className="text-xs text-emerald-700 dark:text-emerald-400">{newsletterResult}</p>
                )}
              </div>
            </form>
          </div>
        </div>

        <Separator className="my-6" />

        <div className="flex flex-col items-center justify-between gap-3 text-xs text-muted-foreground sm:flex-row">
          <p>&copy; {new Date().getFullYear()} HQS Imobiliare. Toate drepturile rezervate.</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <a href="/termeni" className="hover:text-foreground hover:underline">Termeni și condiții</a>
            <a href="/confidentialitate" className="hover:text-foreground hover:underline">Politica de confidențialitate</a>
            <button type="button" onClick={handleCookiePreferences} className="hover:text-foreground hover:underline">
              Preferințe cookies
            </button>
          </div>
        </div>
      </div>
    </footer>
  )
}
