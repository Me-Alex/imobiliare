'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { Building2, Lock, Mail, Eye, EyeOff, ArrowRight, Loader2, Shield, User, AlertTriangle, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { useAuth, type GoogleAuthError } from '@/contexts/auth-context'
import { clearAuthCallbackUrl, consumeAuthCallbackError } from '@/lib/auth-return'
import {
  detectRecoveryArrival,
  recoveryRequestAcceptedMessage,
  validateNewPassword,
  type RecoveryArrival,
} from '@/lib/password-recovery'
import { PageBreadcrumb } from '@/components/layout/page-hero'
import { PageContainer, PageShell } from '@/components/layout'
import { PageState } from '@/components/ui/page-state'
import { toast } from 'sonner'
import { buildFormErrorSummary } from '@/lib/accessibility'
import { FormErrorSummary } from '@/components/ui/form-error-summary'
import { isValidEmail } from '@/lib/validators'

const LOGIN_FIELD_LABELS = { fullName: 'Nume complet', email: 'Email', password: 'Parola' } as const
type LoginField = keyof typeof LOGIN_FIELD_LABELS

export function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [accountRole, setAccountRole] = useState<'CLIENT' | 'OWNER'>('CLIENT')
  const [showPassword, setShowPassword] = useState(false)
  const [isLogin, setIsLogin] = useState(true)
  const [isLoading, setIsLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<LoginField, string>>>({})
  const [googleError, setGoogleError] = useState<GoogleAuthError | null>(null)
  const [confirmationEmail, setConfirmationEmail] = useState('')
  // Phase 101: forgot-password request + recovery-link arrival.
  const [forgot, setForgot] = useState(false)
  const [resetAcceptedEmail, setResetAcceptedEmail] = useState('')
  const [recoveryArrival, setRecoveryArrival] = useState<RecoveryArrival | null>(null)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const { signIn, signUp, signInWithGoogle, requestPasswordReset, updatePasswordAfterRecovery, passwordRecovery, user, loading, profileError, refreshProfile, signOut } = useAuth()

  useEffect(() => {
    // Read the OAuth return from browser storage after hydration.
    const frame = requestAnimationFrame(() => {
      const arrival = detectRecoveryArrival(window.location.href)
      if (arrival.isRecovery) {
        setRecoveryArrival(arrival)
        return
      }
      const callbackError = consumeAuthCallbackError()
      if (callbackError) setGoogleError({
        code: 'oauth_callback_error',
        isProviderNotEnabled: false,
        message: 'Conectarea cu Google a fost anulată sau nu a putut fi finalizată. Încearcă din nou.',
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [])

  if (user && profileError) {
    return <PageShell><PageContainer width="narrow" className="py-10">
      <PageState tone="error" title="Nu putem verifica profilul" description={profileError}
        action={<>
          <Button disabled={loading} onClick={() => void refreshProfile()}>Încearcă din nou</Button>
          <Button variant="outline" onClick={async () => {
            const result = await signOut()
            if (result.error) toast.error(result.error)
          }}>Ieși din cont</Button>
        </>} />
    </PageContainer></PageShell>
  }

  // Phase 101: a recovery session must reach the set-new-password
  // form, not the generic "finalizăm autentificarea" redirect.
  if ((passwordRecovery || (recoveryArrival?.isRecovery && !recoveryArrival.linkError)) && user) {
    const handleResetSubmit = async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault()
      if (isLoading) return
      const validation = validateNewPassword(newPassword, confirmPassword)
      if (!validation.ok) { setError(validation.errors.join(' ')); return }
      setError('')
      setIsLoading(true)
      try {
        const result = await updatePasswordAfterRecovery(newPassword)
        if (result.error) setError(result.error)
        else {
          clearAuthCallbackUrl()
          setRecoveryArrival(null)
          setNewPassword('')
          setConfirmPassword('')
          toast.success('Parola a fost actualizată.', {
            description: 'Ești autentificat cu noua parolă.',
          })
        }
      } finally {
        setIsLoading(false)
      }
    }
    return (
      <div className="min-h-[calc(100vh-10rem)] flex items-center justify-center py-12 px-4">
        <div className="animate-rise-in relative w-full max-w-md">
          <PageBreadcrumb items={[{ label: 'Acasă', page: 'acasa' }, { label: 'Resetare parolă' }]} />
          <div className="rounded-2xl border bg-card p-5 shadow-sm sm:p-8">
            <h1 className="text-2xl font-bold tracking-tight">Alege o parolă nouă</h1>
            <p className="text-sm text-muted-foreground mt-2">
              Linkul de resetare este valabil. Parola nouă trebuie să aibă cel puțin 8 caractere, cu litere și cifre.
            </p>
            <form onSubmit={handleResetSubmit} className="mt-6 space-y-4" noValidate>
              <div className="space-y-2">
                <label htmlFor="newPassword" className="text-sm font-medium">Parola nouă</label>
                <Input id="newPassword" type="password" value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password" className="h-11" disabled={isLoading} />
              </div>
              <div className="space-y-2">
                <label htmlFor="confirmPassword" className="text-sm font-medium">Confirmă parola nouă</label>
                <Input id="confirmPassword" type="password" value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password" className="h-11" disabled={isLoading} />
              </div>
              {error && (
                <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">{error}</div>
              )}
              <Button type="submit" className="w-full h-11 gap-2" disabled={isLoading}>
                {isLoading ? <><Loader2 className="h-4 w-4 animate-spin" /> Se actualizează…</> : <>Actualizează parola <ArrowRight className="h-4 w-4" /></>}
              </Button>
            </form>
          </div>
        </div>
      </div>
    )
  }

  if (recoveryArrival?.isRecovery && !user && !loading) {
    // Dead or expired link (or the recovery session never formed):
    // say so plainly and offer a fresh request instead of bouncing
    // silently to the login form.
    return (
      <PageShell><PageContainer width="narrow" className="py-10">
        <PageState tone="error" title="Linkul de resetare nu mai este valabil"
          description={recoveryArrival.linkError ?? 'Sesiunea de resetare nu a putut fi pornită din acest link. Cere un link nou.'}
          action={<Button onClick={() => { clearAuthCallbackUrl(); setRecoveryArrival(null); setForgot(true) }}>Cere un link nou</Button>} />
      </PageContainer></PageShell>
    )
  }

  if (user || loading) {
    return (
      <PageShell>
        <PageContainer width="narrow" className="py-10">
          <PageState
            tone="loading"
            title="Finalizăm autentificarea"
            description="Încărcăm profilul și te redirecționăm către destinația inițială."
          />
        </PageContainer>
      </PageShell>
    )
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (isLoading || googleLoading) return
    // Phase 28: field errors + focusable summary instead of native
    // validity bubbles, which screen readers announce inconsistently.
    const errors: Partial<Record<LoginField, string>> = {}
    if (!isLogin && !forgot && fullName.trim().length < 2) errors.fullName = 'Introdu numele complet.'
    if (!email.trim()) errors.email = 'Introdu adresa de email.'
    else if (!isValidEmail(email.trim())) errors.email = 'Adresa de email nu este validă.'
    if (!forgot && !password) errors.password = 'Introdu parola.'
    else if (!forgot && !isLogin && password.length < 6) errors.password = 'Parola trebuie să aibă cel puțin 6 caractere.'
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return
    setError('')
    setGoogleError(null)
    setIsLoading(true)

    try {
      if (forgot) {
        const reset = await requestPasswordReset(email)
        if (reset.error) setError(reset.error)
        else if (reset.accepted) setResetAcceptedEmail(email.trim())
        return
      }
      const result = isLogin
        ? await signIn(email, password)
        : await signUp(email, password, fullName, accountRole)

      if (result.error) {
        setError(result.error)
      } else if (isLogin) {
        toast.success('Autentificare reușită!', {
          description: 'Bine ai venit pe HQS Imobiliare.',
        })
      } else if ('needsEmailConfirmation' in result && result.needsEmailConfirmation) {
        setConfirmationEmail(email.trim())
        setPassword('')
        toast.success('Cont creat cu succes!', {
          description: 'Verifică e-mailul pentru confirmare.',
        })
      } else toast.success('Cont creat. Bine ai venit!')
    } catch {
      setError('A apărut o eroare. Te rugăm să încerci din nou.')
    } finally {
      setIsLoading(false)
    }
  }

  const handleGoogleSignIn = async () => {
    if (isLoading || googleLoading) return
    setGoogleLoading(true)
    setError('')
    setGoogleError(null)
    try {
      const result = await signInWithGoogle()
      if (result.error) {
        setGoogleError(result.error)
      }
    } catch {
      setGoogleError({
        code: 'exception',
        isProviderNotEnabled: false,
        message: 'Nu s-a putut conecta cu Google. Încearcă din nou.',
      })
    } finally {
      setGoogleLoading(false)
    }
  }

  return (
    <div className="min-h-[calc(100vh-10rem)] flex items-center justify-center py-12 px-4">
      <div className="animate-rise-in relative w-full max-w-md">
        {/* Breadcrumb */}
        <PageBreadcrumb
          items={[{ label: 'Acasă', page: 'acasa' }, { label: isLogin ? 'Autentificare' : 'Înregistrare' }]}
        />

        <div className="rounded-2xl border bg-card p-5 shadow-sm sm:p-8">
          {/* Header */}
          <div className="text-center mb-8">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-primary/10 text-primary mb-4">
              <Shield className="h-7 w-7" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight">
              {forgot ? 'Recuperare cont' : isLogin ? 'Bine ai revenit!' : 'Creează un cont nou'}
            </h1>
            <p className="text-sm text-muted-foreground mt-2">
              {forgot
                ? 'Îți trimitem prin serviciul de autentificare un link de resetare, dacă există un cont pentru adresa introdusă.'
                : isLogin
                  ? 'Autentifică-te pentru a accesa spațiul contului tău'
                  : 'Alege tipul de cont potrivit pentru tine'}
            </p>
          </div>

          {/* Google Sign-In Button */}
          {!forgot && (<>
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={googleLoading || isLoading}
            className="relative flex w-full items-center justify-center gap-3 rounded-lg border border-border bg-background px-4 py-3 text-sm font-medium transition-all hover:bg-accent hover:border-accent-foreground/20 disabled:opacity-60 disabled:cursor-not-allowed group"
          >
            {googleLoading ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <svg className="h-5 w-5" viewBox="0 0 24 24">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
              </svg>
            )}
            {googleLoading ? 'Se conectează...' : 'Continuă cu Google'}
          </button>
          {!isLogin && !forgot && (
            <p className="mt-2 text-center text-xs text-muted-foreground">
              Conturile Google noi pornesc cu profilul Client. Îl poți schimba în Proprietar din profil.
            </p>
          )}

          {googleError?.isProviderNotEnabled && (
            <div role="alert" className="mt-4 rounded-xl border bg-muted/40 p-4 text-sm">
              <p className="font-medium">La acest moment, conectarea cu Google nu este disponibilă.</p>
              <p className="mt-1 text-muted-foreground">Poți continua cu adresa de e-mail și parola mai jos.</p>
              <Button type="button" variant="outline" className="mt-3" onClick={() => document.getElementById('email')?.focus()}>
                Continuă cu e-mail
              </Button>
            </div>
          )}

          {/* Generic Google error (not provider-related) */}
          <>
            {googleError && !googleError.isProviderNotEnabled && (
              <div className="animate-fade-in mt-4 overflow-hidden">
                <div role="alert"
                  className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive flex items-start gap-3">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span className="flex-1">{googleError.message}</span>
                  <button
                    type="button"
                    onClick={() => setGoogleError(null)}
                    className="text-destructive/60 hover:text-destructive transition-colors shrink-0"
                    aria-label="Închide"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </>

          <div className="relative my-6">
            <Separator />
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-card px-3 text-xs text-muted-foreground">
              sau cu email
            </span>
          </div>
          </>)}

          {/* Form */}
          {forgot && resetAcceptedEmail && (
            <div role="status" className="mb-4 rounded-lg border bg-muted/40 p-4 text-sm break-words">
              {recoveryRequestAcceptedMessage(resetAcceptedEmail)}
            </div>
          )}
          {confirmationEmail && (
            <div role="status" className="mb-4 rounded-lg border bg-muted/40 p-4 text-sm break-words">
              Verifică mesajul trimis la <strong>{confirmationEmail}</strong> pentru a confirma contul. Dacă nu îl găsești, verifică și folderul Spam.
            </div>
          )}
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <FormErrorSummary
              entries={buildFormErrorSummary(fieldErrors, LOGIN_FIELD_LABELS)}
              onSelectField={(field) => document.getElementById(field)?.focus()}
            />
            {!isLogin && !forgot && (
              <>
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">Tip de cont</legend>
                  <div className="grid grid-cols-2 gap-2">
                    {([
                      { role: 'CLIENT' as const, label: 'Client', description: 'Caut o proprietate', icon: User },
                      { role: 'OWNER' as const, label: 'Proprietar', description: 'Public o proprietate', icon: Building2 },
                    ]).map((option) => {
                      const Icon = option.icon
                      const selected = accountRole === option.role
                      return (
                        <button
                          key={option.role}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setAccountRole(option.role)}
                          className={`rounded-lg border p-3 text-left transition-colors ${selected ? 'border-primary bg-primary/5' : 'border-border hover:bg-accent'}`}
                        >
                          <Icon className={`mb-2 h-4 w-4 ${selected ? 'text-primary' : 'text-muted-foreground'}`} />
                          <span className="block text-sm font-medium">{option.label}</span>
                          <span className="block text-xs text-muted-foreground">{option.description}</span>
                        </button>
                      )
                    })}
                  </div>
                </fieldset>
                <div className="space-y-2">
                  <label htmlFor="fullName" className="text-sm font-medium">
                    Nume complet
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                    <Input
                      id="fullName"
                      type="text"
                      placeholder="Ion Popescu"
                      value={fullName}
                      onChange={(e) => { setFullName(e.target.value); if (error) setError(''); setFieldErrors((prev) => ({ ...prev, fullName: undefined })) }}
                      aria-invalid={Boolean(fieldErrors.fullName)}
                      aria-describedby={fieldErrors.fullName ? 'fullName-error' : undefined}
                      className="pl-10 h-11"
                      required={!isLogin}
                      disabled={isLoading || googleLoading}
                      autoComplete="name"
                    />
                  </div>
                  {fieldErrors.fullName && <p id="fullName-error" className="text-sm text-destructive">{fieldErrors.fullName}</p>}
                </div>
              </>
            )}

            <div className="space-y-2">
              <label htmlFor="email" className="text-sm font-medium">
                Email
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                <Input
                  id="email"
                  type="email"
                  placeholder="email@exemplu.ro"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); if (error) setError(''); setFieldErrors((prev) => ({ ...prev, email: undefined })) }}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                  className="pl-10 h-11"
                  required
                  disabled={isLoading || googleLoading}
                  autoComplete="email"
                />
              </div>
              {fieldErrors.email && <p id="email-error" className="text-sm text-destructive">{fieldErrors.email}</p>}
            </div>

            {!forgot && (
            <div className="space-y-2">
              <label htmlFor="password" className="text-sm font-medium">
                Parola
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Minim 6 caractere"
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); if (error) setError(''); setFieldErrors((prev) => ({ ...prev, password: undefined })) }}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? 'password-error' : undefined}
                  className="pl-10 pr-10 h-11"
                  required
                  autoComplete={isLogin ? 'current-password' : 'new-password'}
                  minLength={isLogin ? undefined : 6}
                  disabled={isLoading || googleLoading}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  aria-label={showPassword ? 'Ascunde parola' : 'Arată parola'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
              {fieldErrors.password && <p id="password-error" className="text-sm text-destructive">{fieldErrors.password}</p>}
            </div>
            )}

            {isLogin && !forgot && (
              <p className="text-right text-sm">
                <button type="button" disabled={isLoading || googleLoading}
                  onClick={() => { setForgot(true); setError(''); setFieldErrors({}); setResetAcceptedEmail('') }}
                  className="font-medium text-primary hover:underline">
                  Am uitat parola
                </button>
              </p>
            )}

            {/* Error message */}
            <>
              {error && (
                <div
                  role="alert"
                  className="animate-fade-in rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive overflow-hidden"
                >
                  {error}
                </div>
              )}
            </>

            {/* Submit */}
            <Button
              type="submit"
              className="w-full h-11 gap-2"
              disabled={isLoading || googleLoading}
            >
              {isLoading ? (
                <><Loader2 className="h-4 w-4 animate-spin" /> {forgot ? 'Se trimite cererea…' : 'Se verifică datele…'}</>
              ) : (
                <>
                  {forgot ? 'Cere linkul de resetare' : isLogin ? 'Autentifică-te' : 'Creează contul'}
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </form>

          {/* Toggle login/signup */}
          <p className="text-center text-sm text-muted-foreground mt-6">
            {forgot ? 'Ți-ai amintit parola?' : isLogin ? 'Nu ai un cont?' : 'Ai deja un cont?'}
            {' '}
            <button
              type="button"
              disabled={isLoading || googleLoading}
              onClick={() => { if (forgot) { setForgot(false) } else { setIsLogin(!isLogin) } setError(''); setFieldErrors({}); setGoogleError(null); setConfirmationEmail(''); setResetAcceptedEmail('') }}
              className="font-medium text-primary hover:underline"
            >
              {forgot ? 'Înapoi la autentificare' : isLogin ? 'Înregistrează-te' : 'Autentifică-te'}
            </button>
          </p>

          {/* Branding */}
          <div className="flex items-center justify-center gap-2 mt-6 text-xs text-muted-foreground">
            <Building2 className="h-3.5 w-3.5" />
            <span>HQS Imobiliare</span>
          </div>
        </div>
      </div>
    </div>
  )
}
