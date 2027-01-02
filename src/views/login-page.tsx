'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Building2, Lock, Mail, Eye, EyeOff, ArrowRight, Loader2, Shield, User, AlertTriangle, X, Briefcase, KeyRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { useAuth, type GoogleAuthError } from '@/contexts/auth-context'
import { consumeAuthCallbackError } from '@/lib/auth-return'
import { HQS_DEMO_ACCOUNTS, HQS_DEMO_PASSWORD } from '@/lib/sb-d1/store'
import { PageBreadcrumb } from '@/components/layout/page-hero'
import { PageContainer, PageShell } from '@/components/layout'
import { PageState } from '@/components/ui/page-state'
import { toast } from 'sonner'

export function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [accountRole, setAccountRole] = useState<'CLIENT' | 'OWNER'>('CLIENT')
  const [showPassword, setShowPassword] = useState(false)
  const [isLogin, setIsLogin] = useState(true)
  const [isLoading, setIsLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [demoLoadingEmail, setDemoLoadingEmail] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [googleError, setGoogleError] = useState<GoogleAuthError | null>(null)
  const [confirmationEmail, setConfirmationEmail] = useState('')
  const [forgotMode, setForgotMode] = useState(false)
  const [resetSentEmail, setResetSentEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmNewPassword, setConfirmNewPassword] = useState('')
  const {
    signIn,
    signUp,
    signInWithGoogle,
    resetPassword,
    updatePassword,
    passwordRecoveryMode,
    clearPasswordRecoveryMode,
    user,
    loading,
    profileError,
    refreshProfile,
    signOut,
  } = useAuth()

  useEffect(() => {
    // Read the OAuth return from browser storage after hydration.
    const frame = requestAnimationFrame(() => {
      const callbackError = consumeAuthCallbackError()
      if (callbackError) setGoogleError({
        code: 'oauth_callback_error',
        isProviderNotEnabled: false,
        message: 'Conectarea cu Google a fost anulată sau nu a putut fi finalizată. Încearcă din nou.',
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [])

  if (user && passwordRecoveryMode) {
    return (
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border bg-card p-6 sm:p-8 shadow-sm">
          <div className="text-center mb-6">
            <h1 className="text-2xl font-semibold tracking-tight">Setează o parolă nouă</h1>
            <p className="text-sm text-muted-foreground mt-1.5">
              Alege o parolă nouă de cel puțin 6 caractere pentru contul tău HQS.
            </p>
          </div>
          <form onSubmit={handleRecoveryUpdate} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="recovery-new-password" className="text-sm font-medium">Parola nouă</label>
              <Input
                id="recovery-new-password"
                type="password"
                placeholder="Minim 6 caractere"
                value={newPassword}
                onChange={(e) => { setNewPassword(e.target.value); if (error) setError('') }}
                minLength={6}
                required
                disabled={isLoading}
                autoComplete="new-password"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="recovery-confirm-password" className="text-sm font-medium">Confirmă parola nouă</label>
              <Input
                id="recovery-confirm-password"
                type="password"
                placeholder="Repetă parola nouă"
                value={confirmNewPassword}
                onChange={(e) => { setConfirmNewPassword(e.target.value); if (error) setError('') }}
                minLength={6}
                required
                disabled={isLoading}
                autoComplete="new-password"
              />
            </div>
            {error && (
              <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                {error}
              </div>
            )}
            <Button type="submit" className="w-full h-11" disabled={isLoading}>
              {isLoading ? <><Loader2 className="h-4 w-4 animate-spin mr-2" /> Se salvează…</> : 'Salvează parola nouă'}
            </Button>
          </form>
        </div>
      </div>
    )
  }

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
    if (isLoading || googleLoading || Boolean(demoLoadingEmail)) return
    if (!e.currentTarget.reportValidity()) return
    setError('')
    setGoogleError(null)
    setIsLoading(true)

    try {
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

  const handleForgotSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setResetSentEmail('')
    setIsLoading(true)
    try {
      const { error: resetError } = await resetPassword(email)
      if (resetError) {
        setError(resetError)
      } else {
        setResetSentEmail(email.trim())
        toast.success('Dacă există un cont asociat, am trimis linkul de resetare pe e-mail.')
      }
    } catch {
      setError('Nu am putut trimite cererea de resetare. Încearcă din nou.')
    } finally {
      setIsLoading(false)
    }
  }

  async function handleRecoveryUpdate(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (newPassword.length < 6) {
      setError('Parola nouă trebuie să aibă cel puțin 6 caractere.')
      return
    }
    if (newPassword !== confirmNewPassword) {
      setError('Parolele introduse nu coincid.')
      return
    }
    setIsLoading(true)
    try {
      const { error: updErr } = await updatePassword(newPassword)
      if (updErr) {
        setError(updErr)
      } else {
        toast.success('Parola a fost actualizată cu succes!')
        setNewPassword('')
        setConfirmNewPassword('')
        clearPasswordRecoveryMode()
      }
    } catch {
      setError('Nu am putut actualiza parola. Încearcă din nou.')
    } finally {
      setIsLoading(false)
    }
  }

  const handleGoogleSignIn = async () => {
    if (isLoading || googleLoading || Boolean(demoLoadingEmail)) return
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

  const handleDemoSignIn = async (demoEmail: string, roleLabel: string) => {
    if (isLoading || googleLoading || demoLoadingEmail) return
    setError('')
    setGoogleError(null)
    setDemoLoadingEmail(demoEmail)
    try {
      const result = await signIn(demoEmail, HQS_DEMO_PASSWORD)
      if (result.error) {
        setError(result.error)
      } else {
        toast.success(`Autentificat în contul ${roleLabel}!`, {
          description: 'Te redirecționăm către spațiul de lucru.',
        })
      }
    } catch {
      setError('Autentificarea demonstrativă nu a putut fi finalizată.')
    } finally {
      setDemoLoadingEmail(null)
    }
  }

  return (
    <div className="min-h-[calc(100vh-10rem)] flex items-center justify-center py-12 px-4">
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full max-w-md"
      >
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
              {isLogin ? 'Bine ai revenit!' : 'Creează un cont nou'}
            </h1>
            <p className="text-sm text-muted-foreground mt-2">
              {isLogin
                ? 'Autentifică-te pentru a accesa spațiul contului tău'
                : 'Alege tipul de cont potrivit pentru tine'}
            </p>
          </div>

          {/* Google Sign-In Button */}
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
          {!isLogin && (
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
          <AnimatePresence>
            {googleError && !googleError.isProviderNotEnabled && (
              <motion.div
                initial={{ opacity: 0, y: -4, height: 0 }}
                animate={{ opacity: 1, y: 0, height: 'auto' }}
                exit={{ opacity: 0, y: -4, height: 0 }}
                className="mt-4 overflow-hidden"
              >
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
              </motion.div>
            )}
          </AnimatePresence>

          <div className="relative my-6">
            <Separator />
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-card px-3 text-xs text-muted-foreground">
              sau cu email
            </span>
          </div>

          {/* Form */}
          {confirmationEmail && (
            <div role="status" className="mb-4 rounded-lg border bg-muted/40 p-4 text-sm break-words">
              Verifică mesajul trimis la <strong>{confirmationEmail}</strong> pentru a confirma contul. Dacă nu îl găsești, verifică și folderul Spam.
            </div>
          )}
          {forgotMode ? (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-semibold">Resetare parolă</h2>
                <p className="text-xs text-muted-foreground">
                  Introdu adresa de e-mail a contului tău și îți trimitem un link de resetare.
                </p>
              </div>
              <div className="space-y-2">
                <label htmlFor="reset-email" className="text-sm font-medium">Email</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                  <Input
                    id="reset-email"
                    type="email"
                    placeholder="email@exemplu.ro"
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); if (error) setError('') }}
                    className="pl-10 h-11"
                    required
                    disabled={isLoading}
                    autoComplete="email"
                  />
                </div>
              </div>
              {resetSentEmail && (
                <div role="status" className="rounded-lg border border-primary/25 bg-primary/5 px-4 py-3 text-sm">
                  Dacă adresa <span className="font-medium">{resetSentEmail}</span> are un cont activ, verifică inbox-ul pentru linkul de resetare.
                </div>
              )}
              {error && (
                <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                  {error}
                </div>
              )}
              <Button type="submit" className="w-full h-11" disabled={isLoading}>
                {isLoading ? <><Loader2 className="h-4 w-4 animate-spin mr-2" /> Se trimite…</> : 'Trimite linkul de resetare'}
              </Button>
              <button
                type="button"
                onClick={() => { setForgotMode(false); setError(''); setResetSentEmail('') }}
                className="w-full text-center text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Înapoi la autentificare
              </button>
            </form>
          ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {!isLogin && (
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
                      onChange={(e) => { setFullName(e.target.value); if (error) setError('') }}
                      className="pl-10 h-11"
                      required={!isLogin}
                      disabled={isLoading || googleLoading}
                      autoComplete="name"
                    />
                  </div>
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
                  onChange={(e) => { setEmail(e.target.value); if (error) setError('') }}
                  className="pl-10 h-11"
                  required
                  disabled={isLoading || googleLoading}
                  autoComplete="email"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="password" className="text-sm font-medium">
                  Parola
                </label>
                {isLogin && (
                  <button
                    type="button"
                    disabled={isLoading || googleLoading}
                    onClick={() => { setForgotMode(true); setError(''); setResetSentEmail('') }}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Ai uitat parola?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Minim 6 caractere"
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); if (error) setError('') }}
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
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Error message */}
            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -4, height: 0 }}
                  animate={{ opacity: 1, y: 0, height: 'auto' }}
                  exit={{ opacity: 0, y: -4, height: 0 }}
                  role="alert"
                  className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive overflow-hidden"
                >
                  {error}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Submit */}
            <Button
              type="submit"
              className="w-full h-11 gap-2"
              disabled={isLoading || googleLoading}
            >
              {isLoading ? (
                <><Loader2 className="h-4 w-4 animate-spin" /> Se verifică datele…</>
              ) : (
                <>
                  {isLogin ? 'Autentifică-te' : 'Creează contul'}
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </form>
          )}

          {/* Toggle login/signup */}
          <p className="text-center text-sm text-muted-foreground mt-6">
            {isLogin ? 'Nu ai un cont?' : 'Ai deja un cont?'}
            {' '}
            <button
              type="button"
              disabled={isLoading || googleLoading || Boolean(demoLoadingEmail)}
              onClick={() => { setIsLogin(!isLogin); setError(''); setGoogleError(null); setConfirmationEmail('') }}
              className="font-medium text-primary hover:underline"
            >
              {isLogin ? 'Înregistrează-te' : 'Autentifică-te'}
            </button>
          </p>

          {/* One-click Demo Role Accounts */}
          <div className="mt-6 rounded-xl border border-border/70 bg-muted/20 p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <KeyRound className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>Acces rapid conturi demonstrative HQS</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              Intră cu un clic pentru a testa fluxurile dedicate fiecărui rol din platformă:
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              {HQS_DEMO_ACCOUNTS.map((demo) => {
                const busy = demoLoadingEmail === demo.email
                const Icon =
                  demo.role === 'OWNER'
                    ? Building2
                    : demo.role === 'AGENT'
                      ? Briefcase
                      : demo.role === 'ADMIN'
                        ? Shield
                        : User
                return (
                  <button
                    key={demo.id}
                    type="button"
                    disabled={isLoading || googleLoading || Boolean(demoLoadingEmail)}
                    onClick={() => void handleDemoSignIn(demo.email, demo.label)}
                    className="flex items-center gap-2 rounded-lg border bg-background px-2.5 py-2 text-left text-xs transition-colors hover:border-primary/40 hover:bg-accent/50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" aria-hidden="true" />
                    ) : (
                      <Icon className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                    )}
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-foreground">{demo.label}</span>
                      <span className="block truncate text-[10px] text-muted-foreground">{demo.email}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Branding */}
          <div className="flex items-center justify-center gap-2 mt-6 text-xs text-muted-foreground">
            <Building2 className="h-3.5 w-3.5" />
            <span>HQS Imobiliare</span>
          </div>
        </div>
      </motion.div>
    </div>
  )
}
