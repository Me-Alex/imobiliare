# UI improvement progress

The project-wide improvement goal remains open. Review scores describe inspected evidence; they are not a claim that every screen is flawless. Twenty-eight independent review rounds have been completed: four general UI rounds, five document-drafting rounds (see document-drafting-review.md), three administration/saved-search rounds, four admin-header/footer rounds, four administration/profile rounds, four viewing-workflow rounds, and four transaction-workflow rounds. The requested minimum of 100 rounds has not been completed.

## Current batch

Account navigation: visible menu label, grouped destinations, accent-insensitive search, current-section context, fixed Help action, accessible close control, predictable opening scroll position, keyboard focus and reduced-motion support. Role destinations are preserved.

Public browsing: labeled search, transaction and property-type controls; labeled grid/list/map switch; secondary sorting and saving controls; advanced-filter count excludes visible criteria.

## Independent review ledger

| Round | Navigation | Mobile | Accessibility | Hierarchy | Roles | Preservation |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 8 | 8 | 8 | 8 | 9 | 8 |
| 2 | 9 | 8.5 | 9 | 8.5 | 9 | 8.5 |

Round 1 identified opening-scroll displacement, missing reduced-motion overlay handling, and missing explicit quick-link focus indicators. These were corrected. Round 2 inspected those fixes in source and a refreshed desktop screenshot; its ratings preceded completed browser evidence and must not be represented as a full execution review.

## Outstanding work

- Owner performance: continue task-based review after simplified hierarchy, corrected metric periods, conservative comparable-property analysis, nullable feedback, and explicit dossier navigation.
- Documents: staff dossier identity is visible and drafting improvements passed five focused reviews; continue broader workflow coverage beyond the tested scope.
- Public price filter: explicit finite limits now remain visible/effective across grid, map and versioned saved searches; unlimited uses null, legacy saved searches retain their previous unlimited semantics.
- Administration: all ten sections now use a grouped selector at every width; continue reviewing the remaining in-section workflows beyond the tested navigation and exact search-result routes.
- Continue reviewing remaining pages; the mobile footer and newsletter flow now have focused browser coverage.
- Continue meaningful independent reviews of concrete changes; do not manufacture perfect scores or count repeated messages as reviews.

## Owner performance and budget batch

Round 3 found aggregate document/activity actions still targeting the latest appointment (dossier navigation 6/10); other source scores were hierarchy 8.5, data clarity 9, chart accessibility 9 and comparison correctness 9. Responsive evidence was missing at that inspection. Aggregate actions now open explicit dossier/transaction choosers.

Round 4 inspected fresh owner desktop/mobile screenshots and source: dossier navigation 9, responsive clarity 9, data explanation 9, language 8 and visual economy 8.5. It identified raw status codes, empty chart height and stretched empty panels. These were subsequently corrected; no independent revised score is claimed.

Implemented: neutral 30-day results; one recommended action; compact property summary; retained detailed guidance; daily chart table and honest zero state; same-city/zone/type/transaction/currency comparisons requiring at least three candidates; absent-rating/null-decision handling; recent-activity scope explained; known generated activity summaries translated without altering free text.

Budget verification covers explicit zero, 999999, 1000000, 1200000, unlimited, legacy saved searches, JSON serialization and actual API parameter construction. Browser checks exercise grid/map queries and local saved-search reload without external mutations. Owner/admin browser checks cover 1280/390/320 layouts, daily table, guidance, property switching, refresh and aggregate chooser destinations without arbitrary appointment/deal context.

## Administration and saved-search batch — September 10, 2026

Saved searches now use a shared complete criteria description, including explicit minimum/maximum budgets, keyword, area, featured status, virtual tours and ordering. The interface explains that persistence is limited to this browser/device. Every opening starts with a fresh name; failed storage leaves the form open with its input intact. Invalid ranges cannot be saved or applied. Damaged storage is not overwritten. Deletion offers accessible cumulative undo inside the panel; recovery merges with the current stored list, preserving later additions and edits. Search rows use a visible result action and individually named 44px deletion controls.

Administration exposes all ten destinations through a mobile section selector and desktop tabs. The next task precedes optional statistics and operational guidance. Search results identify the exact lead/deal, including closed requests or records beyond the overview's preview limit; a focused transaction opens its own deal context. Role/property filters have accessible names. The account shortcuts retain full labels at 320px.

| Round | Saved clarity | Saved reliability | Admin search | Hierarchy | Compact navigation | Accessibility |
| --- | --- | --- | --- | --- | --- | --- |
| 10 | 6 | 6 | 5 | 6.5 | Not rated | 6.5 |
| 11 | 9 | 9 | 8.5 | 8 | 7 | 8 |
| 12 | 9 | 9 | 9 | 8.5 | 9 | 9 |

Round 10 was a source audit: incomplete/ambiguous summaries, silent storage failure, irreversible immediate deletion, duplicated admin orientation and misleading search destinations. Round 11 inspected changed source and the supplied narrow admin screenshot, finding the focused deal's generic open action, truncated shortcuts and an unlabeled role filter. These were corrected. Round 12 inspected source plus fresh 320px/1280px saved-search and 320px admin screenshots; no further material defect was found in that bounded pass. The reviewer identified mobile admin header density as a remaining refinement opportunity, not a functional blocker. No 10/10 or project-wide completion is claimed.

Validation before commit: ESLint and TypeScript passed; 112 unit tests passed, including six new criteria/storage/recovery tests. Two focused Playwright tests passed: saved searches exercise failure/retry, fresh forms, explicit million-euro restoration, complete summaries at 1280/390/320, failed deletion and undo retaining later saves; administration exercises all ten sections at those widths, readable shortcuts, out-of-preview/closed results and exact deal navigation. Admin search edge cases use synthetic rows substituted into a read-only response. No account roles, live documents, rewards or other production records were changed by these tests.

The production Next.js build also passed, including static generation. Checks were completed before committing, per the user's requested workflow.

## Compact administration header and footer — September 10, 2026

The administration header now shows the task title, a 44px refresh action and the timestamp of the displayed data. Identity, logout and public browsing remain in the existing user menu. When a refresh fails, previously loaded data stays visible with a persistent explanation and retry action. The header stays below 150px at 1280/390/320 widths in the browser regression.

The public footer groups its existing destinations into three disclosures and retains contact information and newsletter access. Category and popular-search shortcuts reset every old criterion before applying their own selection. Room labels now state the actual minimum (1+/2+/3+). Dead social buttons were removed; no destinations or contact information were invented.

Newsletter submission now has labeled 44px controls, duplicate-submission protection, inline errors, retained input on failure and explicit confirmation. The API returns 503 when no database is available, instead of reporting an unsaved subscription as successful. Existing persistence and duplicate-email handling remain intact. Footer scrolling respects reduced-motion preference; mobile legal links reserve horizontal space for the chat launcher.

| Round | Admin header | Footer navigation | Newsletter reliability | Footer accessibility |
| --- | --- | --- | --- | --- |
| 13 | 7 | 5 | 4 | 5 |
| 14 | 9 | 9 | 9 | 8.5 |
| 15 | 9 | 8.5 | Not rerated | 9 |
| 16 | Not rerated | 9 | Not rerated | 9 |

Round 13 audited source and found stale shortcut filters, misleading room labels, false newsletter success without storage, missing newsletter labels and nonpersistent admin refresh errors. Round 14 inspected source and fresh desktop/mobile screenshots; it found the newsletter input rendering around 32px on mobile despite its height utility. The input now has a minimum height and correct flex sizing. Round 15 confirmed that correction and identified chat overlap with the privacy link at intermediate mobile scroll positions. A right gutter now prevents overlap by geometry. Round 16 inspected the final mobile screenshot and source and found no further material defect in this bounded scope. Scores are evidence-specific and do not establish project-wide perfection.

Validation: ESLint/TypeScript and all 115 unit tests passed, including three newsletter route tests. Two Playwright regressions passed for the changed administration and footer flows. They cover failed refresh/retry with retained data, user-menu access, all ten admin sections and exact result navigation; newsletter validation, pending state, mocked failure and success; complete shortcut reset; responsive sizing, cookie preferences, reduced-motion scrolling and legal-link/chat geometry. The final footer regression passed again after the last spacing correction. No real subscription, message, role change or administrative mutation was submitted by QA.

The final production build passed after the spacing correction, including TypeScript and static-page generation. All validation preceded the commit.

## Administration navigation and profile editing — September 14, 2026

Administration now uses one labeled native selector at every width. Its ten existing sections are grouped into daily activity, verification and organization, with a short description of the selected section and a named content region. Task counts, section handlers, permissions and exact search-result navigation remain intact. A successful dashboard retry dismisses its prior error toast.

The profile uses one reading column, three existing sections and a collapsed account-page directory. Duplicate header shortcuts and card borders were removed. Every internal navigation path retains the draft; explicit Cancel discards it. The identity-keyed workspace keeps its editor mounted through navigation and failed verification, while hiding and making it inert whenever verification fails or the account becomes inactive. Retry restores the same draft. Logout or an identity change clears it; role dialogs close when the editor becomes inactive. The draft remains in memory and is not persisted across reload or logout; the unload warning remains active.

Profile saves normalize all editable strings and send only changed fields. Fresh server fields are merged into untouched parts of the draft, preserving local edits and unknown preference keys. Save/role actions prevent duplicate submissions. Required-name validation returns focus to its associated field. Interest preferences explicitly describe their actual storage-only behavior, without claiming to control newsletter or appointment notifications.

| Round | Navigation | Mobile | Accessibility | Hierarchy | Draft/save | Identity | Preservation |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 17 | 8 | 8.5 | 8.5 | 8 | 7 | 9 | 9 |
| 18 | 9 | 8.5 | 8.5 | 9 | 9 | 9 | 9 |
| 19 | Not rerated | 8.5 | 8.5 | Not rerated | Not rerated | Not rerated | Not rerated |
| 20 | Not rerated | 9 | 9 | Not rerated | Not rerated | Not rerated | Not rerated |

Round 17 found draft loss after failed profile verification, inconsistent discard behavior between local and global navigation, a duplicate mobile shortcut and a stale refresh toast. Round 18 confirmed those fixes and found floating-button overlap with draft guidance. Round 19 confirmed the initial gutter correction but identified insufficient evidence that theme controls were unobstructed: viewport intersection alone did not detect coverage by the sticky save bar. Subsequent instantaneous-scroll and hit-testing checks reproduced that coverage. The final save bar is compact, its guidance sits outside it, and profile return-to-top access is an inline action. Round 20 inspected fresh narrow screenshots and source, confirming clear theme controls and usable save actions. No perfect score or project-wide completion is claimed. An earlier reviewer could not access current files because of a stale Windows sandbox; that attempt is not counted.

Validation before commit: ESLint and TypeScript passed; all 130 unit tests passed, including six draft-integrity and nine gate/workspace lifecycle cases. Nine Playwright scenarios passed across administration and profile editing. Coverage includes all four account roles and their permitted destinations; all ten admin sections at 1280/768/390/320; keyboard selection; exact search navigation; required-field focus; internal navigation and browser history; failure/retry and navigation during a pending save; whitespace-only saves; role changes; and logout cleanup. The extended lifecycle regression simulates a same-user Supabase cross-tab event, fails profile reads, retries verification, and verifies that local edits survive while untouched server fields refresh. All profile/role writes and their readback are mocked; QA does not change the demo profiles.

The final 320×568 regression covers a long unbroken name, compact save-bar height, absence of the floating control, actual hit testing and clicks on every theme button, a fitting role dialog and the inline return-to-top action. The lifecycle and narrow-layout regressions were rerun after their final changes. The final production Next.js build passed, including TypeScript and static-page generation. No post-commit testing or deployment verification is part of this batch.

## Viewing workflow — September 15, 2026

The viewing page has three consistent stages: appointments, follow-up and history. One card renderer preserves role-specific next steps, document/transaction context and filtered-empty recovery. Staff can identify the client; unrated written feedback is visible. Loading transactions no longer blocks the appointments list. Failed or stalled reads preserve loaded rows and filters, provide retry, and expire after twelve seconds. Per-appointment locks prevent repeated writes, and failed forms retain their input. Saving feedback does not overwrite booking notes or publish a late success after leaving the form.

| Round | Navigation/comprehension | Mobile/accessibility | Loading/recovery | Role functionality | Overall |
| --- | --- | --- | --- | --- | --- |
| 21 | 6.5 | 6.5 | 4 | 7 | 6 |
| 22 | 8 | 8 | 6.5 | 8 | 7.6 |
| 23 | 8 | 6 | 8.5 | 7.5 | 7.5 |
| 24 | 8.5 | 8.5 | 8.5 | 8.5 | 8.5 |

Round 21 reviewed supplied source excerpts because its agent could not access the filesystem. It found coupled loading, disappearing content during refresh, duplicate action submissions, hidden unrated feedback, inconsistent filtered-empty states, missing client identity and weak action labels. Round 22 inspected current files and identified stalled reads without deadlines, an ambiguous cancellation confirmation and feedback effects after unmount. Those findings were corrected.

Round 23 inspected source and mobile screenshots. It confirmed the preceding reliability fixes but found two actions that conflicted with backend restrictions: client cancellation after check-in, and staff check-in outside the permitted time window. The UI now restricts client cancellation to pending/confirmed visits and explains unavailable check-in, using absolute server timestamps and the appointment's actual grace period, including zero minutes. Supabase remains responsible for authorizing writes. The screenshots also exposed internal dialog overflow that page-level width checks had missed. The viewing dialogs now share a fixed header/footer with a separately scrollable body; tests check internal width, viewport bounds and actual button hit targets.

Round 24 inspected fresh modal screenshots and final source, confirming readable titles, controls and errors. Previous viewing notifications are dismissed when a modal opens so they cannot cover its footer. Two minor review findings were also corrected: only pending/confirmed staff cards subscribe to the clock, and missing real end times disable attendance actions instead of inferring permission from display fallback dates. The reviewer found no remaining concrete defect in the inspected scope and retained 8.5/10 scores; this does not establish project-wide perfection or physical-device/screen-reader coverage.

Validation before commit: ESLint, TypeScript and all 148 unit tests passed, including eight feedback-persistence cases, eight attendance-boundary cases and two late-feedback lifecycle cases. Ten Playwright scenarios passed across all four roles at 1280/390/320 widths. They cover stage navigation and keyboard selection, contextual document/transaction routes, filtering and empty-state recovery, failed and stalled reads, duplicate mutation prevention, failed cancellation/feedback/rescheduling with retained input, optional unrated feedback without overwriting notes, and mobile dialog geometry. Affected role/dialog/time scenarios were rerun after their final changes. The final attendance regression verifies opening/closing boundaries, zero grace and missing end times; its artificial time jumps were shortened to avoid expiring the independent real demo login. All business writes are intercepted, and no demo appointment or feedback was changed. The final production build passed, including TypeScript and generation of all 26 static pages. No post-commit testing or deployment verification is part of this batch.

## Transaction workflow — September 16, 2026

The transaction workspace now starts with a searchable, sortable list, preserving filters when opening a dossier and returning. Detail pages prioritize the phase's next task; history, other phases and management remain available through disclosures. Multiple linked viewings require an explicit choice, and document/viewing navigation publishes its complete context in one history change. Long labels and content wrap, controls meet the 44px minimum, and an inline return-to-top action replaces the overlapping floating control.

Drafts are isolated by dossier and signed-in identity. They survive list/detail navigation, document visits, refresh failures and profile reverification while the account workspace stays mounted. Hidden or unverified workspaces are inert and cannot start reads or writes; logout and identity/role changes reset their editor. Fresh reads update untouched fields while retaining edits. Reads have twelve-second deadlines, old requests cannot overwrite current state, and per-dossier synchronous locks prevent duplicate submissions.

Local deadline fields display browser wall-clock time and convert edited values to UTC; unchanged values retain their original ISO precision. Offer actions and next-step management follow the user's assignment in the specific transaction. Counteroffers store the transaction client's identity separately from the author and retain the parent offer's currency/reference price. A successful offer insert followed by a failed parent transition is reported as partial success, retains a reconciliation warning, and does not invite resubmission while readback is unavailable. This handling does not make the two server operations atomic or resolve transport ambiguity after a server commit.

Round 25 is a source-only baseline captured before implementation. Navigation/comprehension scored 6, mobile/accessibility 6, loading/draft/lifecycle 4, role/context accuracy 6.5, and overall 5.6. The independent critic identified UTC text inserted into a local deadline field; overwritten drafts and unavailable content during refresh; missing request and mutation guards; saved counteroffers reported as unsaved after a separate parent transition failed; a back action targeting the dashboard; arbitrary first-appointment selection; staff identity stored as client identity; and insufficient touch/wrapping constraints. The revised implementation preserves phase-specific workflow and stage gates; Supabase remains responsible for authorization.

Round 26 inspected the changed source and fresh desktop/mobile screenshots. Navigation/comprehension scored 9, mobile/accessibility 8.6, loading/draft/lifecycle 9.1, role/context accuracy 9, and overall 8.9. The critic confirmed the preceding fixes and identified two remaining P2 issues: lost keyboard focus when list/detail navigation unmounts its trigger, and form errors placed too far above their submit actions on narrow screens.

Round 27 confirmed both corrections in source and fresh 320px captures. Focus now moves to the dossier heading when opened and returns to the original list row (or list heading if filtered out); refreshes, typing and appointment selection retain focus. Each form renders one local, described error beside its own action. Navigation/comprehension scored 9.3, mobile/accessibility 9.2, loading/draft/lifecycle 9.2, role/context accuracy 9, and overall 9.2. This review found another P2: accepted fractional offer amounts were displayed as rounded integers. The formatter now preserves fractional values in current offers and history, including its legacy-currency fallback, and the input explicitly accepts fractional amounts.

Round 28 independently inspected that precision correction, both display call sites and its seven focused tests. Data accuracy scored 9.3; other dimensions were not rerated. No new P1/P2 was found in that bounded review. Counteroffer creation still uses separate insert/parent-transition requests; the partial-success state does not establish server atomicity or idempotency. Browser screenshots and mocked regression results do not establish physical-device, screen-reader or production-race coverage. No 10 or project-wide completion is claimed. A reviewer turn interrupted by a usage limit was not counted.

Validation before commit: ESLint and TypeScript passed. The 191-test unit suite passed, covering draft/account lifecycle, local deadlines, room-specific roles, primary-client metadata, currency context, partial offer creation, stage decisions and atomic navigation context. Seven additional display-precision tests passed after the last review finding. Twelve transaction browser scenarios and the existing client-viewing regression passed across the batch. Coverage includes all four roles at 1280/390/320 widths; filters and back navigation; exact document/viewing context; draft retention through refresh failure and cross-page navigation; local-time conversion and unchanged ISO precision; duplicate-submit prevention and partial-offer recovery. Five affected browser scenarios were rerun after the focus/error changes, verifying history without redundant reads, typing through a pending refresh, filtered-row focus fallback, retained input, described error messages within 24px of their actions and the inline return-to-top control. All business mutations were mocked; QA did not change production transaction records. The explicitly requested in-app Browser was unavailable on resumption; no substitute browser automation was run after that request.

The final production build passed after the precision correction, including TypeScript and all 26 static pages. Validation was completed before the commit; no post-commit test or deployment verification is part of this batch.
