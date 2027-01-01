import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  detectRecoveryArrival,
  recoveryErrorMessage,
  recoveryRequestAcceptedMessage,
  validateNewPassword,
} from './password-recovery'

describe('password recovery arrival detection (Phase 101)', () => {
  it('recognises our callback marker and Supabase type=recovery', () => {
    expect(detectRecoveryArrival('https://hqs.example/login?auth_callback=recovery'))
      .toEqual({ isRecovery: true, linkError: null })
    expect(detectRecoveryArrival('https://hqs.example/login#access_token=x&type=recovery'))
      .toEqual({ isRecovery: true, linkError: null })
    expect(detectRecoveryArrival('https://hqs.example/login?auth_callback=google'))
      .toEqual({ isRecovery: false, linkError: null })
    expect(detectRecoveryArrival('not a url'))
      .toEqual({ isRecovery: false, linkError: null })
  })

  it('surfaces an expired link instead of hiding it', () => {
    const arrival = detectRecoveryArrival(
      'https://hqs.example/login?auth_callback=recovery&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired',
    )
    expect(arrival.isRecovery).toBe(true)
    expect(arrival.linkError).toContain('expirat')
  })
})

describe('new password policy (Phase 101)', () => {
  it('requires length, letters+digits and a matching confirmation', () => {
    expect(validateNewPassword('scurt1', 'scurt1').ok).toBe(false)
    expect(validateNewPassword('doarliteremulte', 'doarliteremulte').ok).toBe(false)
    expect(validateNewPassword('parola123', 'parola124').ok).toBe(false)
    expect(validateNewPassword('parola123', 'parola123')).toEqual({ ok: true, errors: [] })
  })
})

describe('honest recovery copy (Phase 101)', () => {
  it('never claims the email was delivered or the account exists', () => {
    const message = recoveryRequestAcceptedMessage('cineva@example.ro')
    expect(message).toContain('Dacă există un cont')
    expect(message).toContain('acceptată de serviciul de autentificare')
    expect(message).not.toMatch(/e-mailul a fost trimis|am trimis/i)
  })

  it('maps rate-limit, weak and same-password errors', () => {
    expect(recoveryErrorMessage({ code: 'over_email_send_rate_limit' })).toContain('Prea multe')
    expect(recoveryErrorMessage({ code: 'weak_password' })).toContain('prea slabă')
    expect(recoveryErrorMessage({ code: 'same_password' })).toContain('diferită')
    expect(recoveryErrorMessage({ code: 'otp_expired' })).toContain('expirat')
  })

  it('guard: the real Supabase calls exist and no copy promises delivery', () => {
    const context = readFileSync(
      path.join(process.cwd(), 'src/contexts/auth-context.tsx'),
      'utf8',
    )
    expect(context).toContain('resetPasswordForEmail')
    expect(context).toContain('updateUser')
    const login = readFileSync(
      path.join(process.cwd(), 'src/views/login-page.tsx'),
      'utf8',
    )
    expect(login).toContain('Am uitat parola')
    expect(login).not.toMatch(/e-mailul de resetare a fost trimis/i)
  })
})
