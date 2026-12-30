# Shortlist collaboration: shared link + local comments (Phase 34)

## Inventory (before this phase)

- Favorites: ids in Supabase `client_favorites` (account) + browser
  fallback; note/status/saved-price in `FavoriteMeta`, account-synced
  when signed in (`shortlist-sync.ts`, migration `20261228140000`),
  otherwise browser-local and labelled.
- Compare already had a shareable ids-in-URL page (`/compara?ids=…`,
  max 3, `noindex`). No way to share the whole shortlist read-only.
- Comments: the only messaging infrastructure is `deal_messages`,
  scoped to authenticated deal participants via
  `private.can_access_deal()`. It cannot serve an anonymous link
  recipient, and an anon-writable comments table would be a
  spam/privacy liability. **No migration was added** (queue unchanged).

## Share link

"Partajează lista" on `/cont/favorite` copies
`/lista-partajata?ids=a,b,c[&titlu=…]` (max 12 ids; truncation is
stated in the panel). The payload type `SharedShortlist` has only
`ids` + optional owner-chosen public `title` — private notes, statuses
and saved prices have no field to travel in, and
`extractShareableShortlist` (the one door from favorites+meta) drops
meta by construction. Crafted extra params are ignored on parse.

The recipient page is read-only, `noindex` (deliberately not
robots-disallowed, so crawlers can fetch and honour the noindex), and
absent from the sitemap. It states that anyone with the link can see
the selection. Demo listings keep their "Demo" card badge and get an
explicit banner; ids that no longer resolve are counted and omitted,
never replaced. Compare reuses `/compara` (first 3).

## Comments — browser-local, labelled

Comments on a shared list are stored only in the commenter's browser
(`pm-shortlist-comments`, keyed by the list's id set; per-list or
per-property, optional self-typed name label, ≤500 chars). They are
**not sent to the list owner, not synced to any account, and not
visible to anyone else** — the UI says exactly that
(`SHORTLIST_COMMENTS_HONESTY`). Real cross-person comments would need
an authenticated, moderated backend; that is a product decision, not
something to fake with local storage.
