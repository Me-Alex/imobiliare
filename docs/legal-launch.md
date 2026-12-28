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

## Finishing steps (code, after text is approved)

1. Replace every `[DE COMPLETAT]`; remove the DEMO banners.
2. Remove `robots: { index: false }` from both pages and the DEMO
   suffix from titles.
3. Add both routes to the sitemap static list in `src/lib/seo.ts`.
4. Bump the document versions shown in the pages and in any consent
   records that reference them.
