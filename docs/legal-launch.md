# Legal pages — launch checklist

`/termeni` and `/confidentialitate` are structured drafts: section
skeletons with `[DE COMPLETAT]` markers where a real fact or a lawyer's
text must go. Both carry a DEMO banner and `noindex` until finished.
Nothing in them is invented company data.

## To supply (operator)

- [ ] Legal name, CUI, Trade Register number, registered office
- [ ] Official contact e-mail + phone; DPO contact if one is appointed
- [ ] Whether any service is paid (prices, payment, consumer withdrawal)
- [ ] Commission policy as actually practised (who pays, how displayed)
- [ ] Nominal list of processors (hosting, database/auth, e-mail, maps)
      and the processing agreements in place
- [ ] Retention periods per data category (leads, viewings, documents,
      messages) for the records of processing
- [ ] Version + effective date for each document

## To validate (lawyer)

- [ ] Terms: services scope, listing accuracy responsibility, account
      suspension, liability limits, IP, changes notice, governing law,
      online dispute resolution link if applicable
- [ ] Privacy: purposes/legal bases per flow, recipients, transfers
      outside the EEA, rights handling procedure
- [ ] Status of in-platform click-to-sign (no eIDAS provider yet) as
      described to users in documents flows
- [ ] Agency legal profile in the database still contains DEMO-marked
      values from migration `20260715151207` — replace with real data
      before any real document is generated (see
      `supabase/manual/demo-cleanup.sql`, section C)

## Facts already true in code (keep the text honest)

- No analytics/tracking/marketing cookies or scripts are loaded; only
  necessary localStorage (session, preferences, local favorites/saved
  searches, consent choice). The banner says exactly this. Adding any
  analytics later requires updating the banner + privacy section 8
  **before** activation.
- Signing is click-to-sign, not qualified eIDAS.

## Placeholder inventory (Phase 75; counts guard-tested)

Every `[DE COMPLETAT]` in the two pages, grouped by who must supply
it. Placeholders stay until the real fact/text exists — filling one
with a plausible invention is worse than the marker. A guard test
(`src/lib/legal-launch-guard.test.ts`) pins both pages as `noindex`
DEMO drafts with placeholders present, so the draft state cannot be
removed silently ahead of the real text; update that test in the same
change that lands approved text.

| Page / section | Placeholder | Owner |
| --- | --- | --- |
| `/termeni` §1 Operatorul | Legal name, CUI, Trade Register no., registered office, official e-mail, phone | Operator |
| `/termeni` §2 Serviciile | Exact service description, incl. what the platform does NOT offer | Operator + lawyer |
| `/termeni` §3 Conturi | Registration conditions, credential responsibility, suspension/deletion | Lawyer |
| `/termeni` §4 Anunțuri | Listing-accuracy responsibility, commission + display, incorrect-listing reporting | Operator + lawyer |
| `/termeni` §5 Vizionări/oferte/documente | Legal status of in-platform click-to-sign (SIMPLE, no eIDAS yet) | Lawyer |
| `/termeni` §6 Tarife | Whether anything is paid; prices, payment, consumer withdrawal | Operator (decision) + lawyer |
| `/termeni` §7–§8 | Liability limits, availability, force majeure; IP over platform content/listing photos | Lawyer |
| `/termeni` §9–§10 | Change notice + version/effective date; governing law, dispute route, EU ODR link if applicable | Lawyer |
| `/confidentialitate` §1 Operatorul | Legal identity (as above), privacy contact, DPO appointed or not | Operator |
| `/confidentialitate` §4 Destinatari | Nominal processor list + agreements, transfers outside EEA | Operator + lawyer |
| `/confidentialitate` §5 Păstrare | Retention period per data category | Operator + lawyer |
| `/confidentialitate` §8 Cookie-uri | Confirm final cookie/storage list matches code (see facts below) | Operator + code check |
| Both pages | Version + effective/last-updated date | Operator, at publication |

## Contact address verification (Phase 75)

`contact@hqsimobiliare.ro` is shown to users but its ownership is
**unverified** — the mailbox may not exist. It currently appears in:
site footer (`src/components/layout/site-footer.tsx`), contact page
(`src/views/contact-page.tsx`), property page
(`src/views/property-page.tsx`), and the geocode/commute User-Agent
headers (`src/app/api/geocode/route.ts`,
`src/app/api/commute/route.ts`, where OSM operators use it to reach
the operator about fair-use). Until verified, do not present it as a
working support channel anywhere new.

Verification steps (operator, in order):

- [ ] Confirm you control the `hqsimobiliare.ro` domain registrar/DNS.
      If not, stop: pick an address on a domain you control and update
      all five surfaces above in one change.
- [ ] Confirm the mailbox/alias exists and **receives**: send a test
      message from an unrelated provider, confirm arrival, reply, and
      confirm the reply is received back (both directions).
- [ ] Check MX records point at the intended mail provider; add SPF,
      DKIM and DMARC records per that provider's instructions so
      replies are not spam-filtered or spoofable.
- [ ] Decide who monitors it and the response expectation; only then
      may copy promise a response time (currently it must not).
- [ ] Keep this separate from transactional sending: notification
      email needs a verified sender domain at the email provider
      (`RESEND_API_KEY` + `NOTIFICATION_FROM_EMAIL`,
      [`environment.md`](environment.md)). A working inbox does not
      verify a sending domain, and vice versa.
- [ ] The official e-mail that lands in `/termeni` §1 and
      `/confidentialitate` §1 must be this verified address (or its
      replacement) — legal pages and footer must not disagree.
- [ ] Tell Muse "contact verified" (no credentials) so the checklist
      stops carrying the item.

## Finishing steps (code, after text is approved)

1. Replace every `[DE COMPLETAT]`; remove the DEMO banners.
2. Remove `robots: { index: false }` from both pages and the DEMO
   suffix from titles.
3. Add both routes to the sitemap static list in `src/lib/seo.ts`.
4. Bump the document versions shown in the pages and in any consent
   records that reference them.
