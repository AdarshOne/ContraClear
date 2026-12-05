# ContraClear: build brief for Claude Code

ContraClear reads signed contracts and tells a small-business owner, in plain English, what they owe, to whom and when. It shows the exact quote and page for every item, and it puts the dates on their calendar. It is free and open source, runs local-first, and is not legal advice.

This repo starts from a finished design. **The design is the spec.** Build what the boards show. Don't redesign them.

## Where the design lives
- `docs/final-design-prompt.md`: the product requirements. Every numbered item (1.1 to 15.2, plus the global rules) must be met.
- `design/boards/*.dc.html`: the screens as working HTML/CSS/JS prototypes. Open any of them in a text editor; the markup, the CSS and the `renderVals()` logic show the exact layout, copy, states and behaviour. Notes on reading them:
  - `{{hole}}` = a value from `renderVals()`; `<sc-if value>` = conditional; `<sc-for list as>` = loop.
  - They need the design tool's runtime (`support.js`) to render, so treat them as reference source, not as code to ship.
  - `Checklist.dc.html` maps every numbered requirement to a board, step and state. Use it as the acceptance list.
  - `FlowMap.dc.html` shows how the flows connect.
  - `Workspace1440.dc.html` is the core screen. Its `JS` block holds the real interaction model: review, conflicts, keyboard, trace, tracking, search, library.
  - The `F01`–`F14` and `FX` boards are flow prototypes. The dashed "Prototype" bar at their top is **not product UI**.
  - Files ending in `M` are the 390 px versions.
- `design/tokens.css`: colours, type, spacing, layout widths. Use these values; add no new colours.
- `design/fixtures/*.json`: sample data from the prototype (the Brightwell contract, its 15 items with quotes, pages, formulas and conflicts, plus the library and next-30-days lists). Use them as seed data and test fixtures.

## Non-negotiables
1. **Two main states.** The Drop state and the Workspace. Everything else is a panel, sheet, popover or the Cmd/Ctrl+K bar. No new full pages.
2. **Colour only for confidence.** Green "Both checks agree", yellow "Checks disagree: please confirm", red "Couldn't verify", always with an icon (Lucide) and the words.
3. **Two independent checks per item.** A rules check and an AI check. Show both. Never present a guess as fact. "Not found in this contract" is a real result.
4. **Every item carries its exact quote and page**, and selecting or hovering it instantly scrolls the preview to that quote. No page change, no travelling animation.
5. **Calendar only after review.** Nothing reaches a calendar until "Needs your check" is empty. The not-legal-advice note sits next to calendar creation and computed deadlines.
6. **Local-first privacy.** Files are read in the browser. (The on-screen network badge was removed in Dec 2026 at Adarsh's request; the byte counter remains in `src/lib/net.ts`.) That means self-hosted fonts, no analytics, and no third-party requests in local modes. We store only the user's email.
7. **Keyboard-first.** Arrow keys move, Enter confirms, 1/2 picks a side in a conflict, E edits, Shift+Enter confirms all agreed, C goes to the calendar, Cmd/Ctrl+K searches and runs every command, Esc closes.
8. **Accessibility.** WCAG 2.2 AA, 44 px targets, visible 3 px focus, a full keyboard path, works at 200% zoom, a reduced-motion variant of every animation, and live regions for the badge, toasts and processing stages.
9. **One primary button per screen. Menus one level deep. No control that does nothing.**
10. **Never build:** pricing, plans, seats or roles, an onboarding tour, a settings maze (only the 7 settings in Flow 15), workflow builders, templates, e-sign, redlining, or a chatbot.

## Suggested architecture (confirm before starting)
- **App:** Vite + React + TypeScript, a single-page app. Plain CSS using `tokens.css`, one CSS module per component. Lucide icons.
- **Reading files:** PDF.js for PDFs (text layer plus page coordinates for the trace), mammoth for .docx, and Tesseract.js OCR for scans, with a per-page quality score.
- **Pipeline:** the stages in Flow 3, in this order: read → find clauses → rules check → AI check (important clauses only) → compare → compute deadlines (business days plus provincial holidays). The progress UI must reflect real stage events.
- **Engines:**
  - "Rules only": deterministic regex and grammar for money, dates and durations.
  - "On-device AI": WebLLM/WebGPU, a one-time model download, capability check, fallback to Rules only.
  - "Cloud AI with your own key": the user's key, stored in the vault. A redaction pass masks names, amounts and addresses. Show the preview and get approval before the first send.
- **Vault:** IndexedDB, AES-GCM encrypted. The key comes from a passkey (WebAuthn PRF extension) or a passphrase (Argon2id or PBKDF2), plus a one-time recovery key. It auto-locks after idle and can be exported and imported as an encrypted file.
- **Google (optional):** sign-in, the Drive Picker, Calendar (events tagged so re-sync updates instead of duplicating) and Sheets. Every Google feature has a non-Google fallback (folder access, .ics, CSV).
- **Hosting:** a static app under adarshsharma.ca. The only server piece is the email sign-in record.

## Build order
1. Tokens, the base components (button, chip, card, key cap, panel/sheet/popover, toast, network badge) and the Drop state.
2. The file reading and rules pipeline on the fixture contract, with the processing view driven by real stage events.
3. The Workspace: the three panes, the 90-day strip, the review flow (needs check / confirmed / not found / tracked / dismissed), conflict view, formula, trace, keyboard.
4. The vault (setup, recovery key, unlock, auto-lock, delete everything).
5. Search and commands (Cmd/Ctrl+K), the library tree and list, duplicates and amendments.
6. Calendar (.ics first, then Google), Export (CSV, .ics, handover PDF, vault file, then Sheets).
7. Engines (on-device, then cloud with the redaction preview), report-a-wrong-extraction, settings, the cross-cutting states, and the 390 px stacked layout.
8. An accessibility pass against `docs/final-design-prompt.md` and `Checklist.dc.html`.

## Open questions to raise with Adarsh before building
- Model choice and size for on-device AI (the design assumes about 380 MB).
- File limits (the design says 50 MB and 300 pages) and how long the email sign-in link stays valid (15 min in the design).
- Where the sign-in and email record lives, and how "Delete everything" removes it server-side.
- Google OAuth verification status; the "unverified app" copy is already designed.

## Build status (keep this current)
Run: `npm install`, `npm run dev` (open http://localhost:5173/contraclear/), `npm test`, `npm run build`.

**Hosting (adarshsharma.ca handoff):** the app is served at `https://adarshsharma.ca/contraclear/`, which the main site (a separate repo, don't touch it) proxies to this app's own Cloudflare Pages deployment, path unchanged. So Vite `base` is `/contraclear/` and the build goes to `dist/contraclear/`; `scripts/pages.mjs` writes `dist/_redirects` (`/` → `/contraclear/`) and `dist/_headers`. Deploy the whole `dist/` folder. Signed-out screens wear the main site's nav and footer (`src/ui/SiteChrome.tsx`, scoped CSS in `src/ui/chrome.css`, fonts self-hosted, not Google Fonts). Signed in, there is no nav/footer, only the top-left "ContraClear home" button. Only the landing is indexable; every other screen sets `noindex`. No server code, no API routes, no cookies.

**Testing mode (temporary, for building the extraction):** a "Skip sign-in (testing)" link on the sign-in screen, shown when running locally (`npm run dev`) or with `?dev` in the URL. It opens a separate device-key vault (`contraclear-dev`) with no passkey prompt, stays on across reloads until "Exit" (bottom-left), and hides the 90-day strip, calendar, Next 30 days, portfolio, settings, lock and library groupings. Each item shows its scan details: source file/page/section, what the rules read, the classifier's top two guesses, and the second check's verdict. Normal sign-in is unchanged.

**Storage:** never the file, and never the whole contract text. On save (`src/lib/slim.ts`) each contract keeps only its items (sentence, value, exact quote, file, page, section) and the clause paragraphs those items and tracked text come from. Pages stay as empty placeholders so numbering and the trace line up. Full text exists only in memory for the session the file was added.

**Workspace look (Nov 2026, from Adarsh's reference mock, overrides the boards):** centred title, a search icon and Export pill in the top bar (the engine switch lives in ⌘K); a plain "Files" list on the left with "Files stay on this device"; the document as white page cards on the wash; "To confirm" on the right showing one item at a time with a "1 of 6" pager, pill buttons and a plain "Read two ways…" explanation. The 90-day strip is hidden for everyone. Styles are at the end of `src/styles/app.css`; tokens only, so file icons are monochrome.

**Scanned PDFs (OCR):** PaddleOCR, all on the device, opt-in from the "This is a scan" screen or the file queue. PP-OCRv6 small (detector + recognizer, ~31 MB) through the official `@paddleocr/paddleocr-js` SDK in its own worker, on WebAssembly (ONNX Runtime's WebGPU backend can't yet run these models: MaxPool ceil_mode). Its model files are downloaded at build time by `scripts/models.mjs` into `public/ocr-models/` (not committed) and served by ContraClear. Plus PP-DocLayout_plus-L, the layout model PP-StructureV3 uses (~130 MB, once, from Hugging Face, kept in the Cache API), in `src/lib/layout.worker.ts` (WebGPU with WebAssembly fallback). `assemble()` in `src/lib/ocr.ts` puts lines into layout blocks, orders them, drops headers/footers/page numbers, keeps table cells apart with " | ", and splits paragraphs at section numbers. Each page gets an OCR confidence; pages under 85% are named in the preview. The ONNX Runtime engine loads from jsDelivr (over Cloudflare's 25 MiB file limit; `scripts/pages.mjs` drops the bundled copy). Workers inherit the page CSP here, so the CSP allows 'unsafe-eval' (OpenCV.js), jsDelivr and Hugging Face. Not yet: PP-StructureV3's table-structure and formula models. Measured: one test page in ~10 s on this container's single-threaded CPU, text word-perfect.

**On-device AI model (the real AI check):** Qwen3.5 4B (`Qwen3.5-4B-q4f16_1-MLC`, ~2.4 GB once from Hugging Face, ~3.9 GB graphics memory, WebGPU) through WebLLM in a worker (`src/lib/llm.ts`, `src/lib/llm.worker.ts`, consent in `src/ui/LlmPanel.tsx`). Opt-in: "Check with the on-device AI" in the right pane, or ⌘K "Engine: On-device AI model". Then new files use it at pipeline stage 3; if it can't run, the quick check (`second.ts`) is used. Temperature 0, top_p 1, thinking off, output constrained to a JSON schema (kinds: payment, late_fee, tax, term, renewal, termination, deadline, notice, insurance, condition; amount, percent, frequency, a date structure {type fixed/relative/recurring, anchor, offset, unit, direction, day_of_period}, renewal {automatic, term_months, notice_days}, trigger/consequence, methods, exact quote, summary). A fixed system prompt plus two worked examples. Only clauses with rules items or signal words are sent (max 60, 2,400 chars each). The model extracts, our code calculates dates (business days, holidays). Answers whose quote isn't word-for-word in the clause are dropped. Agreement with the rules check → green; disagreement → side by side; found only by the model → yellow "AI check only: please confirm". `?llm=<model id>` swaps the model for testing.

**Clause anchoring (`src/anchor/`, see its README):** stable clause IDs (BLAKE3 96-bit base32 of normalized text without the label), versionIds, document identification by Jaccard overlap, re-anchoring after edits (exact Map hit, else diff-match-patch with a 0.85 threshold, else `unresolved`), `extract(file)` wrapping `readFile`, `resolveMany` in a worker. `AnchorStore` keeps clause records in IndexedDB `<vault db>-anchors`, each encrypted with the vault's key (`vault.sealJson` / `openJson`); only IDs and hashes stay readable. Testing mode uses its own `contraclear-dev-anchors`. Delete everything removes it. **Wired in** (`src/lib/versions.ts`, called when a file finishes reading in `App.tsx`): every item and tracked phrase gets `anchor` (`clauseId#occurrence`); contracts get `docId`, `versionId`, `version`. A file whose clauses overlap a library contract by ≥ 0.5 (Jaccard; the module default is 0.7, too strict for short contracts) replaces it as the next version: confirmations, edits and dismissals carry over when the clause is unchanged and the reading is the same; otherwise the item gets a history note and asks again. Re-adding the same file is recognised. The finish screen summarises the change; the file list shows the version; testing mode shows each item's clause ID. Only clauses that items or tracked text point at keep their text in the anchor store, the rest are hashes only. Removing a file deletes its anchors once Undo has expired.

**Review screen and viewer (Dec 2026, from Adarsh's sketch; overrides the boards and the clause cards):** the main area is two columns (`.rv` in `Workspace.tsx`, helpers in `src/lib/itemview.ts`). Left: a search bar, a collapsible "For Review" group (selector circle + title + "(Article N Name · §x.y)"), a gap, then done items with no heading; Not found, Dismissed and the AI link below. Right: the selected item's chip, title, ref (opens the viewer at the clause), the full clause quoted with the item's words marked, Type, Date (Due / Renewal / Conditional + value), the value and who fields, a small Dismiss link and "Done" (Enter), which saves the fields into `Contract.edits` and moves the item down. A Conditional date opens `src/ui/CondPopup.tsx`: Trigger / Condition / Action, prefilled only with exact phrases from the clause (`splitCondition`), corrected by picking a part and selecting words in the clause; a part that isn't stated stays empty. There is no page text pane, page nav or zoom on the main screen (both live in the viewer), no scan-details box, no "Rules check / Second check" line, and **no network badge on any screen** (Adarsh's call; the byte counter in `net.ts` and the CSP still exist). Files list: names cut to one line (full name on hover), an eye icon opens the viewer, the trash icon is always visible and asks first. Viewer (`src/ui/DocViewer.tsx`): selecting text keeps it highlighted (`cc-pick`) and opens a side panel (Date | $ | Other, the selection as the clause, reselect to change it); Save adds a "Added by you: please confirm" item (`K` 'u', `addPicked`) to For Review. Quote highlighting (`findQuote`): compares text with whitespace, soft hyphens, zero-width characters and all hyphens/dashes removed, NFKC (ligatures), unified quote marks and lower case; searches the page before, the page and the page after; falls back to the first and last 60 characters of long quotes. The old "Couldn't find the exact words" banner showed for 13.1 because the search ran before that page's text layer had rendered (the scroll observer had started it first); renders are now shared promises. The banner stays for genuine misses and never shows when the whole file is opened. Files are kept in memory only for the session; after a reload the viewer asks for the file again and warns if its versionId differs. The files list and the item panel are resizable (drag or arrow keys on the divider, double-click resets; widths kept in localStorage `cc.lw` / `cc.rw`). Each file is one card with the eye and trash icons stacked on its right. The marked quote in the item panel has drag handles at both ends (`src/ui/QuoteMarks.tsx`; arrow keys move them a word at a time, ends snap to whole words); Done saves the new quote in `Contract.edits[id].quote`, which the viewer then highlights. "Reset the quote" goes back to the original.

**Built and working**
- Flow 1 sign-in screen (email is stored on this device only; there is no server yet).
- Sign-in: passkey (primary), Google (shows "not set up yet" until there is an OAuth client), or email. There is no passphrase.
- Flow 12 vault: locked by a passkey through the WebAuthn PRF extension (HKDF → AES-GCM key wrap), plus a one-time recovery key (PBKDF2). If a device can't make a PRF passkey, the user can continue with a device key (non-extractable, stored in IndexedDB): encrypted at rest but opens on that browser profile without a secret, and the screen says so. Unlock, cancelled/wrong passkey, recovery key → new passkey, old passphrase vaults open once with the recovery key, auto-lock countdown, lock button, export/import vault file locked with a one-time share code (merge or replace), delete everything, storage-blocked and corrupt states. AES-GCM + PBKDF2 in IndexedDB (`src/lib/vault.ts`).
- Flow 2 Drop state: whole-window drop, choose files, device folder with checklist, paste text, and the error states (.doc, wrong type, too large, too many pages, password PDF, French, scan, damaged).
- Flow 3 processing driven by real pipeline events, skip, cancel, batch queue with pause.
- Rules check (`src/lib/rules.ts`): amounts, recurring payments, term, renewal cancel-by with business days and provincial holidays, late interest, tax, notice periods, notice method, plus real "Not found" results.
- Flows 4 to 7, 13, 15: workspace, review, conflict view, formula, trace, track-this, keyboard, 90-day strip, portfolio, preview toolbar, library tree and list, drag to re-file, duplicate merge, Cmd/Ctrl+K search and commands, Next 30 days, the 7 settings.
- Flow 9 and 10: event preview and `.ics` (stable UIDs, so re-importing updates instead of duplicating), CSV, vault file.
- A real byte counter (`src/lib/net.ts`, no longer shown on screen); the build ships a CSP that blocks every other origin; fonts are self-hosted.
- Flow 11 on-device AI (`src/lib/second.ts`, `src/lib/corpus.ts`): the default engine. No download, nothing sent. A Naive Bayes clause classifier trained in the browser on generated sentences, a second reader that parses the written-out words ("sixty (60) days") and uses token proximity, and amendment resolution ("Section 9.2 is changed to..."). An item is "Both checks agree" only if the clause kind matches, the value matches, and the value had separate evidence in the text; otherwise it waits for the user. Switching engines re-checks unreviewed items. It is not a language model: it cannot judge meaning beyond these checks.
- The design's Brightwell contract is available from Cmd/Ctrl+K as "Open the sample contract". It carries both checks, so it shows conflicts.

**Not built yet (each shows an honest "not in this version" state, never a dead control)**
- Google sign-in, Drive picker, Google Calendar, Sheets, handover pack (need an OAuth client and Google verification).
- Email sign-in link and the server-side email record (needs a small backend).
- Cloud AI with your own key: removed on purpose (no Claude or other provider APIs). The menu option says it isn't in this version. An earlier implementation is in git history (commit 6ce923f).
- A downloadable on-device language model (WebLLM). The current on-device engine is classical ML instead.
- Keeping encrypted copies of original files (the setting is stored but nothing is kept).
- Flow 8 amendments and versions, Flow 14 report a wrong extraction, folder re-scan, meaning-based search.

**Deviations from the suggested architecture**
- One stylesheet (`src/styles/app.css`) assembled verbatim from the boards' CSS, instead of a CSS module per component. It keeps the build identical to the design.
- The preview shows the contract's text reflowed (as the boards do), not a rendered PDF canvas.
