/**
 * Deploy / configuration self-diagnosis (Phase 102), admin-only.
 *
 * What existed: public /api/health (config names/states, labelled
 * config-only) and the admin dashboard's env list + dependency
 * probes (Phase 99). What was missing: an interpretation layer that
 * says, in plain Romanian, what each missing/invalid variable
 * actually breaks, which feature groups are off, and — honestly —
 * what the running app cannot know about its own deployment (which
 * deploy path built it, whether the dashboard build command matches
 * the repo, whether NEXT_PUBLIC_* values were present at build time
 * rather than only as runtime vars).
 *
 * Rules: names and coarse states only. This module receives the env
 * map to test presence/shape, but its output must never contain a
 * value; a guard test feeds secret-looking values and asserts they
 * do not appear in the diagnosis. Feature-group states are derived
 * from presence, not from live calls — the probes stay separate.
 */

import { checkEnvironment, type EnvCheck } from './env'
import type { DependencyProbes } from './health-depth'

export type DiagnosisLevel = 'blocker' | 'warning' | 'manual' | 'ok'

export interface DiagnosisFinding {
  level: DiagnosisLevel
  id: string
  /** Plain-language consequence + next step, Romanian with diacritics. */
  message: string
}

export interface FeatureGroupState {
  id: string
  label: string
  state: 'configured' | 'partial' | 'off' | 'unknown'
  /** Variable names involved — never values. */
  variables: string[]
  note: string
}

export interface DeployDiagnosis {
  /** One-line verdict for the admin card. */
  verdict: string
  findings: DiagnosisFinding[]
  featureGroups: FeatureGroupState[]
  basis: string
}

type EnvSource = Record<string, string | undefined>

function stateOf(checks: EnvCheck[], name: string): EnvCheck['state'] {
  return checks.find((check) => check.name === name)?.state ?? 'missing'
}

function present(env: EnvSource, name: string): boolean {
  return Boolean(env[name]?.trim())
}

function group(
  checks: EnvCheck[],
  id: string,
  label: string,
  variables: string[],
  notes: { configured: string; partial: string; off: string },
): FeatureGroupState {
  const states = variables.map((name) => stateOf(checks, name))
  const okCount = states.filter((state) => state === 'ok').length
  const state =
    okCount === variables.length ? 'configured' : okCount === 0 ? 'off' : 'partial'
  return { id, label, state, variables, note: notes[state] }
}

export function diagnoseDeployment(
  env: EnvSource,
  probes?: DependencyProbes,
): DeployDiagnosis {
  const checks = checkEnvironment(env)
  const findings: DiagnosisFinding[] = []
  const add = (level: DiagnosisLevel, id: string, message: string) =>
    findings.push({ level, id, message })

  // --- Blockers: the site cannot be the real product without these.
  for (const check of checks.filter((item) => item.required && item.state !== 'ok')) {
    add('blocker', `env:${check.name}`,
      check.state === 'missing'
        ? `${check.name} lipsește: autentificarea și datele reale nu funcționează, iar aplicația cade pe căi demonstrative etichetate. Setează variabila în calea de deploy aleasă și RECONSTRUIEȘTE — variabilele NEXT_PUBLIC_* se îngheață la build, nu la runtime.`
        : `${check.name} este setată, dar nu are o formă validă (valoarea nu este afișată). Corectează-o în calea de deploy și reconstruiește.`)
  }

  // --- Warnings: real consequences short of total breakage.
  if (stateOf(checks, 'NEXT_PUBLIC_SITE_URL') !== 'ok') {
    add('warning', 'env:NEXT_PUBLIC_SITE_URL',
      'NEXT_PUBLIC_SITE_URL lipsește sau este invalidă: linkurile canonice, sitemap-ul și callback-urile de autentificare pot cădea pe originea de tip workers.dev. Setează originea canonică de producție și reconstruiește.')
  }
  if (present(env, 'NEXT_PUBLIC_DEMO_MODE')) {
    add('warning', 'env:NEXT_PUBLIC_DEMO_MODE',
      'NEXT_PUBLIC_DEMO_MODE este setată: verifică dacă valoarea activează catalogul demonstrativ. În producție, cu inventar real, modul demo trebuie să fie oprit; nu lăsa anunțuri demonstrative lângă cele reale.')
  }
  if (present(env, 'NEXT_PUBLIC_ENABLE_DEV_PREVIEWS')) {
    add('warning', 'env:NEXT_PUBLIC_ENABLE_DEV_PREVIEWS',
      'NEXT_PUBLIC_ENABLE_DEV_PREVIEWS este setată: rutele /dev/* de previzualizare pot fi accesibile. În producție această variabilă trebuie să rămână nesetată.')
  }
  const emailKey = present(env, 'RESEND_API_KEY')
  const emailFrom = present(env, 'NOTIFICATION_FROM_EMAIL')
  if (emailKey !== emailFrom) {
    add('warning', 'feature:email',
      `E-mailul de notificare este pe jumătate configurat: ${emailKey ? 'RESEND_API_KEY este setată, dar NOTIFICATION_FROM_EMAIL lipsește' : 'NOTIFICATION_FROM_EMAIL este setată, dar RESEND_API_KEY lipsește'}. Până la completare, notificările rămân doar în aplicație și niciun e-mail nu pleacă.`)
  }
  const signingProvider = env.SIGNING_PROVIDER?.trim().toLowerCase()
  if (signingProvider === 'external') {
    const missing = ['SIGNING_PROVIDER_NAME', 'SIGNING_API_KEY', 'SIGNING_WEBHOOK_SECRET']
      .filter((name) => !present(env, name))
    if (missing.length > 0) {
      add('warning', 'feature:signing',
        `SIGNING_PROVIDER indică un furnizor extern, dar lipsesc: ${missing.join(', ')}. Semnarea externă raportează indisponibil până la completare; semnarea internă rămâne de tip simplu (necalificată).`)
    }
  }
  if (stateOf(checks, 'OSRM_API_URL') !== 'ok') {
    add('warning', 'feature:commute',
      'OSRM_API_URL nu este setată spre un endpoint propriu/comercial: timpii de navetă cu mașina folosesc serviciul public implicit, fără garanții de producție.')
  }
  if (probes) {
    if (probes.supabase === 'unavailable') {
      add('warning', 'probe:supabase',
        'Sonda Supabase nu răspunde deși configurarea există: verifică starea proiectului Supabase și rețeaua Worker-ului. Configurarea verde nu înseamnă că baza răspunde.')
    }
    if (probes.d1 === 'unavailable') {
      add('warning', 'probe:d1',
        'Sonda D1 nu răspunde: mesajele/fallback-ul D1 sunt degradate. Verifică binding-ul D1 în configurația Worker-ului.')
    }
    if (probes.d1 === 'not_configured') {
      add('warning', 'probe:d1',
        'D1 nu este configurat în acest mediu: funcțiile bazate pe D1 (mesaje, erori client agregate) rulează în modul de rezervă etichetat.')
    }
  }

  // --- Manual: what the running app cannot know about itself.
  add('manual', 'deploy:path',
    'Aplicația nu își poate vedea propria cale de deploy: nu știe dacă a fost construită de Workers Builds, de workflow-ul GitHub sau manual, nici dacă comanda de build din dashboard coincide cu cea din repo. Verifică în Cloudflare dashboard că există o singură cale activă și că build-ul rulează prisma generate + build-ul OpenNext.')
  add('manual', 'deploy:build-time-vars',
    'Variabilele NEXT_PUBLIC_* de mai sus sunt citite la runtime pentru acest diagnostic; valorile înghețate în bundle la build pot diferi dacă au fost setate doar ca variabile de runtime. După orice schimbare, reconstruiește și verifică /api/health plus o autentificare reală.')
  add('manual', 'deploy:secrets-rotation',
    'Diagnosticul nu poate verifica vechimea sau expunerea secretelor. Token-urile lipite vreodată în chat trebuie rotite de operator; aici apar doar nume și stări, niciodată valori.')

  const featureGroups: FeatureGroupState[] = [
    group(checks, 'auth', 'Autentificare și date (Supabase)',
      ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'],
      {
        configured: 'Configurată; funcționarea reală se dovedește prin sondă și autentificare live.',
        partial: 'Incompletă: autentificarea nu poate funcționa corect.',
        off: 'Neconfigurată: doar căi demonstrative etichetate.',
      }),
    group(checks, 'email', 'E-mail de notificare',
      ['RESEND_API_KEY', 'NOTIFICATION_FROM_EMAIL'],
      {
        configured: 'Cheie și expeditor prezente; livrarea depinde și de verificarea domeniului expeditorului.',
        partial: 'Pe jumătate configurat: niciun e-mail nu pleacă.',
        off: 'Oprit: notificări doar în aplicație.',
      }),
    group(checks, 'alerts', 'Rularea programată a alertelor',
      ['ALERT_RUN_SECRET'],
      {
        configured: 'Secret prezent; programarea externă (scheduler) rămâne pas manual.',
        partial: 'Incomplet.',
        off: 'Fără secret: rularea alertelor rămâne manuală din admin.',
      }),
    group(checks, 'saved-search-matching', 'Potrivire căutări salvate pe server',
      ['SUPABASE_SERVICE_ROLE_KEY'],
      {
        configured: 'Cheie de serviciu prezentă (doar secret de Worker, niciodată publică).',
        partial: 'Incomplet.',
        off: 'Oprit: potrivirea server-side a căutărilor salvate nu rulează.',
      }),
    group(checks, 'signing', 'Semnare externă (eIDAS)',
      ['SIGNING_PROVIDER', 'SIGNING_PROVIDER_NAME', 'SIGNING_API_KEY', 'SIGNING_WEBHOOK_SECRET'],
      {
        configured: 'Variabile prezente; alegerea furnizorului și nivelul calificat rămân decizii de operator.',
        partial: 'Incomplet: semnarea externă raportează indisponibil; intern rămâne simplu/necalificat.',
        off: 'Neconfigurată: doar semnare internă simplă (necalificată).',
      }),
    group(checks, 'ai', 'Asistent AI',
      ['ZAI_API_KEY'],
      {
        configured: 'Cheie prezentă.',
        partial: 'Incomplet.',
        off: 'Oprit: asistentul raportează indisponibil, fără răspunsuri inventate.',
      }),
  ]

  const blockers = findings.filter((finding) => finding.level === 'blocker').length
  const warnings = findings.filter((finding) => finding.level === 'warning').length
  const verdict = blockers > 0
    ? `Configurare blocantă: ${blockers} ${blockers === 1 ? 'problemă obligatorie' : 'probleme obligatorii'} — site-ul nu poate funcționa ca produs real în starea aceasta.`
    : warnings > 0
      ? `Configurare de bază prezentă, cu ${warnings} ${warnings === 1 ? 'avertisment' : 'avertismente'} de rezolvat sau de acceptat explicit.`
      : 'Configurare de bază prezentă și fără avertismente din variabile; pașii manuali de mai jos rămân de verificat de operator.'

  return {
    verdict,
    findings,
    featureGroups,
    basis:
      'Diagnostic din nume/stări de variabile plus sondele admin; nicio valoare de secret nu este citită în rezultat, iar calea de deploy și valorile de build nu pot fi văzute din interiorul aplicației.',
  }
}
