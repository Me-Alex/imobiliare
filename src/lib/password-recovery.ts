/**
 * Password reset + account recovery (Phase 101).
 *
 * Flow: login page "Am uitat parola" → Supabase
 * `resetPasswordForEmail` with redirect to
 * `<origin>/login?auth_callback=recovery` → the emailed link returns
 * with a recovery session (Supabase `PASSWORD_RECOVERY` event /
 * `type=recovery` in the URL) → the login page shows the
 * set-new-password form → `auth.updateUser({ password })`.
 *
 * Honesty rules:
 * - A successful reset *request* only means Supabase accepted it.
 *   It does not prove an email was delivered, and Supabase answers
 *   the same way whether or not the address has an account — the UI
 *   copy is neutral ("dacă există un cont…") and never claims
 *   "e-mail trimis" as a fact about delivery.
 * - An expired/used link is an explicit state with a way to request
 *   a new one, never a silent bounce to the login form.
 * - Nothing here invents an account, a sender, or a delivery time.
 *   Delivery depends on the Supabase Auth mailer configuration,
 *   which is an operator step (docs/auth-runbook.md).
 */

export const PASSWORD_RECOVERY_MIN_LENGTH = 8

export interface RecoveryArrival {
  /** The URL carries a recovery marker (callback kind or type). */
  isRecovery: boolean
  /** Supabase reported an error on the link (expired/used/invalid). */
  linkError: string | null
}

/**
 * Detect a recovery-link arrival from a URL string. Pure: callers
 * pass `window.location.href`. Recognises our own
 * `auth_callback=recovery` marker plus Supabase's `type=recovery`
 * (query or hash), and surfaces `error_code`/`error_description`
 * instead of letting the generic callback scrubber hide them.
 */
export function detectRecoveryArrival(url: string): RecoveryArrival {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return { isRecovery: false, linkError: null }
  }
  const hashParams = new URLSearchParams(
    parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash,
  )
  const isRecovery =
    parsed.searchParams.get('auth_callback') === 'recovery'
    || parsed.searchParams.get('type') === 'recovery'
    || hashParams.get('type') === 'recovery'
  if (!isRecovery) return { isRecovery: false, linkError: null }

  const errorCode =
    parsed.searchParams.get('error_code') || hashParams.get('error_code') || ''
  const errorDescription =
    parsed.searchParams.get('error_description')
    || hashParams.get('error_description')
    || ''
  const hasError = Boolean(
    errorCode || errorDescription || parsed.searchParams.get('error') || hashParams.get('error'),
  )
  if (!hasError) return { isRecovery: true, linkError: null }
  return {
    isRecovery: true,
    linkError: recoveryLinkErrorMessage(errorCode, errorDescription),
  }
}

/** Romanian, diacritics included, for a dead recovery link. */
export function recoveryLinkErrorMessage(
  errorCode: string,
  errorDescription: string,
): string {
  const haystack = `${errorCode} ${errorDescription}`.toLowerCase()
  if (haystack.includes('otp_expired') || haystack.includes('expired')) {
    return 'Linkul de resetare a expirat sau a fost deja folosit. Cere un link nou mai jos.'
  }
  return 'Linkul de resetare nu mai este valabil. Cere un link nou mai jos.'
}

export interface NewPasswordValidation {
  ok: boolean
  errors: string[]
}

/**
 * Client-side policy for the replacement password. Stricter than the
 * sign-up minimum (6) on purpose: a reset is the moment to raise the
 * bar, and the copy states the rule before the user types.
 */
export function validateNewPassword(
  password: string,
  confirmation: string,
): NewPasswordValidation {
  const errors: string[] = []
  if (password.length < PASSWORD_RECOVERY_MIN_LENGTH) {
    errors.push(
      `Parola nouă trebuie să aibă cel puțin ${PASSWORD_RECOVERY_MIN_LENGTH} caractere.`,
    )
  }
  if (!/[a-zA-ZăâîșțĂÂÎȘȚ]/.test(password) || !/\d/.test(password)) {
    errors.push('Parola nouă trebuie să conțină litere și cifre.')
  }
  if (confirmation !== password) {
    errors.push('Parolele nu coincid. Scrie aceeași parolă în ambele câmpuri.')
  }
  return { ok: errors.length === 0, errors }
}

/**
 * Neutral confirmation after Supabase accepts a reset request.
 * Deliberately conditional: the request being accepted is not proof
 * of an account or of delivery.
 */
export function recoveryRequestAcceptedMessage(email: string): string {
  return `Cererea a fost acceptată de serviciul de autentificare. Dacă există un cont pentru ${email}, vei primi un e-mail cu un link de resetare — verifică și folderul Spam. Livrarea depinde de furnizorul de e-mail configurat; dacă nu primești nimic în câteva minute, încearcă din nou sau contactează-ne.`
}

/** Map Supabase auth errors on the recovery path to honest copy. */
export function recoveryErrorMessage(error: {
  code?: string
  message?: string
}): string {
  const code = error.code ?? ''
  const message = (error.message ?? '').toLowerCase()
  if (
    code === 'over_email_send_rate_limit'
    || code === 'over_request_rate_limit'
    || message.includes('rate limit')
  ) {
    return 'Prea multe cereri de resetare într-un timp scurt. Așteaptă câteva minute și încearcă din nou.'
  }
  if (code === 'weak_password' || message.includes('password should be')) {
    return 'Parola aleasă este prea slabă pentru politica serviciului de autentificare. Alege una mai lungă, cu litere, cifre și simboluri.'
  }
  if (code === 'same_password' || message.includes('different from the old')) {
    return 'Parola nouă trebuie să fie diferită de parola actuală.'
  }
  if (
    code === 'otp_expired'
    || code === 'session_not_found'
    || message.includes('expired')
    || message.includes('invalid')
  ) {
    return 'Sesiunea de resetare a expirat sau linkul a fost deja folosit. Cere un link nou.'
  }
  return 'Resetarea parolei nu a putut fi finalizată. Încearcă din nou; dacă problema persistă, cere un link nou.'
}
