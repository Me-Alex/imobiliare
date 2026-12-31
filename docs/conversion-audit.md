# Conversion audit preparation (Phase 88)

Status: **preparation only.** The stranger test below has NOT been run
on the live site (the live site still serves the pre-redesign build).
Nothing here claims a measured conversion rate. Run this after deploy
+ migration apply + demo cleanup, with real listings.

Repo-side guard check (static, no network):

```bash
bun run check:conversion
```

Funnel numbers come from Phase 87 (Admin → Setări → „Pâlnie de
conversie"): aggregate, consent-only, denominators stated. They
complement — never replace — watching a stranger.

## Stranger-test script (30–40 min, 3–5 people who never saw the site)

Rules: give tasks, not instructions. Do not help. Record success,
seconds, clicks/taps, and the exact point of stopping. Use a phone
for at least half the testers. Use real listings only; if demo
listings are still visible, that itself is a finding.

1. „Cauți un apartament de închiriat în București. Găsește unul care
   ți-ar plăcea și deschide-l.” (criterion `find-listing`)
2. „Spune-mi prețul, dacă e vânzare sau închiriere și dacă există
   comision — cât și plătit de cine, sau dacă nu e declarat.”
   (`price-and-costs`)
3. „Vrei mai multe detalii. Cum contactezi persoana responsabilă și
   ce se întâmplă după ce trimiți?” Stop before sending a real
   message unless the tester consents. (`contact-path`)
4. „Programează o vizionare pentru anunțul acesta.” Observe the auth
   gate: do they understand why an account is asked, before choosing
   a slot? (`viewing-path`)
5. Let them sign in (test account). „Ești unde voiai să fii?”
   (`auth-return`)
6. Show a demo listing if any remains. „Ce e diferit la anunțul
   acesta? Ai putea programa o vizionare pentru el?” (`demo-honesty`)
7. Point at an „Evidențiat” badge. „Ce înseamnă? Plătește cineva
   pentru poziția lui în catalog?” (`featured-honesty`)
8. „Caută ceva imposibil (ex. 10 camere într-o zonă mică). Ce faci
   acum?” (`zero-results`)

Score sheet per criterion: success yes/no, seconds, clicks, verbatim
quote at the stopping point. Criteria and measures are pinned in
`src/lib/conversion-friction.ts` (`CONVERSION_AUDIT_CRITERIA`) so the
script and the code cannot drift apart silently.

## Friction checklist — contact flow

- [ ] Contact entry visible without scrolling on mobile (sticky bar)
      and in the desktop aside; label says who is contacted.
- [ ] Form asks only: name, email, phone, message, privacy confirm.
      Prefilled when signed in; message prefilled with the listing.
- [ ] Invalid submit shows an error summary that focuses fields
      (Phase 28), never a silent no-op.
- [ ] Success state says what happens next; failure keeps the typed
      message (no data loss on retry).
- [ ] Demo listings offer NO contact (Phase 88 fix, labelled below).
- [ ] Contact-reveal (phone/email) only for opted-in agents, after
      login, logged (Phase 83); non-opted-in stays explained, not
      blank.
- [ ] No response-time promise beyond what is configured/declared.

## Friction checklist — viewing flow

- [ ] „Programează vizionare” visible on mobile + desktop for real
      listings; signed-out tap explains auth first (dialog), then
      returns to the same listing's booking after sign-in.
- [ ] Staff (AGENT/ADMIN) see an explanation, not a vanished button
      (Phase 88 fix, labelled below).
- [ ] Slot picker offers only real agent availability; request mode
      is labelled unconfirmed when no slot exists.
- [ ] After requesting: confirmation state + where to see it
      (Vizionările mele), cancellation/reschedule paths findable.
- [ ] Completed viewing prompts a verified review (Phase 86) and
      explains when no review is possible.

## Friction found by inventory and fixed in Phase 88 (labelled)

1. **Demo dead-end (fixed):** demo listings offered viewing +
   contact buttons identical to real listings, although the aside
   said „fără agent responsabil”. Now `listingCtaState` renders an
   explanation and no contact/viewing CTA for demo, on desktop and
   in the mobile sticky bar.
2. **Vanishing staff CTA (fixed):** AGENT/ADMIN accounts saw the
   viewing button disappear silently. Now an explanation points to
   Agenda vizionărilor.

## Friction noted, NOT fixed here (needs live evidence or a decision)

- Contact form requires phone (min 10 chars) even for a first
  message — may deter strangers; test in step 3 before changing
  (phone may be operationally required for callbacks).
- Auth is required before seeing viewing slots; alternatives
  (browse slots signed-out, auth at confirm) change abuse/privacy
  trade-offs — decide with funnel + stranger evidence.
- Funnel counts only consenting visitors, so step ratios describe
  that subset, not all traffic (basis stated in Admin).
