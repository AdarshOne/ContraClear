# ContraClear: build handoff for Claude Code

## 0. How to use this document
- `ContraClear-reference.dc.html` is the **approved design prototype**. It is a visual and behavioural reference, not code to ship. It uses a custom "Design Component" format (an HTML-ish template plus a small script with a `Component` class). Do not copy its markup or runtime. **Do read its script**: `data()` holds the sample data model and `renderVals()` holds every derivation rule (statuses, filters, due dates, grouping). Those rules are the spec.
- Live prototype: https://claude.ai/artifact/3hwShBB3Xdga42dtkJeCTR (open it side by side while building).
- Where this document and the prototype disagree, **ask**. Where the prototype is silent, follow sections 2 and 10 and ask before inventing product behaviour.
- All clause data in the prototype is invented. The prototype's "today" is hard-coded to **Dec 12, 2026**; the real build uses the real date.

## 1. Product in one paragraph
ContraClear is a free tool for small businesses with no legal team. Users add signed contracts (PDF, Word). The app extracts the clauses that create **obligations after signing** (deadlines, payments, renewals, notice periods), lets the user verify each one against the original wording, and tracks what is due and when. Core promises: **every clause traces back to the exact source text**, files **stay on the user's device**, and the UI never needs legal knowledge. Target scale: ~1,000 clauses across many files, still fast to scan and search.

## 2. Design principles (do not violate)
1. **Scan, don't read.** One clause = one short plain-language line. No walls of text. Source wording lives in the right panel only.
2. **Never hide verified clauses by default.** Review is a one-time step per file, not a filter the user lives in.
3. **Only exceptions get an icon.** A clause that needs review gets an amber triangle. Verified clauses show nothing (no green checks, no "Confirmed" labels anywhere).
4. **One concept, one word.** Ten clause types, no overlaps, each with a plain definition (section 4). One status concept: "Needs review".
5. **Details on demand.** Rows show the minimum. Anything else (file, section, who, consequence) appears in the right panel after a click.
6. **Apple-HIG style restraint**: split view (sidebar / list / inspector), persistent selection, real tables, disclosure controls, clear hover and focus states, minimal chrome. Accessible by default (section 8).
7. Plain language for non-technical users. Never say "check", "flag", "confidence", "extraction" in the UI.

## 3. Layout (1440 x 900 reference; must degrade to a stacked layout under 900px)
Three panes under a 56px header.

**Header**: left, the text wordmark "ContraClear" (19px, weight 600, tight tracking; no button, no border, no back arrow). Centre: page title ("All contracts" or the selected file's full title). Right: **Export** pill button.

**Sidebar (244px, #f7f7f4)**
- Three-tab pill switch: **List | Timeline | Triggers** (this replaces any "All clauses" counter row).
- "Files" label, then one row per file. Row = file icon + file name (ellipsis) + optional subtext.
  - File icon: document outline with a **blue "W"** for Word files and a **red "PDF"** tag for PDFs. Real extension drives it.
  - Subtext is **"N need review" in amber, shown only when N > 0**. Fully verified files show no subtext at all.
  - Clicking a file selects it; clicking it again deselects. A **"Show all files"** underline link appears under the list whenever a file is selected.
- "Add files" button, then the privacy note: "Files stay on this device. How it works".

**Main pane**
- Toolbar: search field (placeholder "Search wording, type or file", Clear button, removable filter **tokens** such as `Type: Renewal`) and a **Sort** button that opens a popover (320px, max-height 70vh, scrolls) containing, in order:
  1. **Sort by**: Document order, Clause A to Z, Type, Needs review first.
  2. **Group by** (List view only): File, Type, Nothing.
  3. **Filter by type**: the 10 types, each with its one-line definition under the name; multi-select with checkmarks.
- Second row: segmented control **All N | Needs review N**; in the Timeline view a third segment **Renewals N**. There is **no "Confirmed" segment anywhere**. When "Needs review" is active, show a bulk button **"Confirm N that look right"** (only clauses the extractor was confident about). List view also has Collapse all / Expand all.
- Body: List, Timeline or Triggers (sections 5 to 7).

**Inspector (360px, right)** for the selected clause
- Needs-review banner (amber) with "Check this against the original wording, then confirm." Verified clauses have **no banner**.
- Plain-language title (24px), source link `Article · §section · p. N` (opens the source text at that spot), the verbatim quote in a serif face with the key words highlighted.
- Field list: **Type** (with an info icon; hover or keyboard focus shows that type's definition in a dark tooltip, nothing else), Date (if dated), Key term, **If / Then / Within / If missed / Happened** (trigger clauses only), Who.
- Actions: **Confirm and next** (only when needs review; jumps to the next clause needing review), **Mark as happened / Undo happened** (trigger clauses that are marked by hand), Edit, Dismiss. "View all text" button at the top opens the full contract text.

## 4. Clause types (exactly these 10, mutually exclusive)
| Type | Definition shown to the user |
|---|---|
| Payment | Money one side must pay the other, including late fees. |
| Deadline | An action that must happen within a set time or by a set date. |
| Renewal | The contract renews on its own unless someone gives notice first. |
| Cancellation | A side can end the contract early by giving notice. |
| End date | The date the contract or project ends or expires. |
| Liability | A limit on who pays, and how much, if something goes wrong. |
| Confidentiality | Information that must be kept private, including personal data. |
| Ownership | Who owns the work, ideas or shares, and when ownership passes. |
| Notice | How official messages between the sides must be sent. |
| Ongoing duty | Something a side must keep doing, with no single due date. |

Mapping used when merging older labels: Late fee to Payment; Response time to Deadline; Term to End date; Data to Confidentiality; Vesting to Ownership; Obligation to Ongoing duty. **Open decision**: a clause that is both Payment and Deadline needs one primary type. Suggested rule: if money moves, it is Payment. Confirm with the product owner.
The user must never be able to rename system types; the definitions are the product's own.

## 5. List view
- Sticky table header. Columns: status icon (no heading), clause (no heading), **Type** (sortable), **Key term**, **Location**. Group header rows (file or type): disclosure chevron, name, count, "N need review" in amber.
- Row = amber triangle (only if needs review) + one-line plain-language clause + type + key term + section reference. Tight gap between icon and text. Persistent highlighted selection. 40px rows.
- Group collapse state is remembered. Search filters live across wording, type, key term and file name. Empty state: "Clear search and filters".
- Must stay smooth at 1,000+ rows: **virtualize** rows, and keep search and filters off the main thread if needed.

## 6. Timeline view
- Shows only clauses that have a date. Grouped by month with sticky headers; an **Overdue** group first. Each row: day and relative text ("in 15 days", "7 days ago"), a vertical spine with dot, the clause line, a meta line `Type · file §section` (plus `· triggered <date>` when applicable), amber triangle if it needs review.
- Segments: All | Needs review | Renewals (Renewals = type Renewal).
- Footer note: "N clauses have no date yet and aren't shown here. Switch to List to see them."
- **Date rule (`dueOf`)**: a clause's date is its fixed date if it has one; for a hand-triggered clause it is `triggeredDate + windowDays` once the user marks it as happened; for "Before a date" it is `anchorDate - windowDays`. Everything else is undated.

## 7. Triggers view (conditional / if-then clauses)
Purpose: clauses of the form "if X happens, then Y must be done within Z." Rows are grouped by **trigger kind** (7 kinds, covering the patterns contracts use; based on how obligation tools model one-time, recurring, conditional and perpetual obligations).

| Kind (group header) | Meaning | Hand-marked? | Example |
|---|---|---|---|
| After an event | Something happens, then a clock starts. | Yes | Customer finds a defect, then reports it within 10 days |
| After a breach | A missed duty starts a time to fix it. | Yes | Provider breaches a warranty, then fixes it within 30 days |
| When a limit is crossed | A number passes a set threshold. | Yes | Uptime under 99.9%, then a credit within 30 days |
| When nobody responds | No reply in time, so a default applies. | Yes | Work delivered; no objection in 10 days, so it counts as accepted |
| Before a date | Act ahead of a known date. | No (computed) | Renewal Mar 1: send notice 60 days before |
| On a schedule | Repeats on a cycle. | No (computed) | Every year: renew insurance and send proof |
| After the contract ends | A duty continues for a set time after the end. | Yes | Contract ends, keep information secret for 3 years |

**Data per trigger clause**: `kind`, `if` (trigger text), `then` (action text), `who`, `days` (window length), `win` (short label, e.g. "30 days"), `phrase` (e.g. "within 30 days" / "for 3 years"), `miss` (stated consequence, optional), `anchor` (for before-a-date), `next` (for schedules), `until` (true for survival periods, so the due text reads "Until" instead of "Due").

**Row design (final, approved)**
- Header row shown once: `If this happens → Then → Within`.
- One line per trigger: `[amber triangle if needs review] [bolt button] Trigger text  →  Action text  →  Window`. Arrows stay. Nothing else on the row: **no file name, section, who, or "if missed" text** (those live in the inspector).
- The **bolt is a separate round 28px button to the left of the trigger text**. The trigger text is a plain bold button. Long trigger text wraps; the bolt stays aligned left.
  - Click the **text**: select the row and show it in the inspector.
  - Hover the **bolt**: the bolt turns orange and the **entire row highlights orange** with a 3px orange left edge; a small tooltip says "Mark as happened".
  - Click the **bolt**: the row stays orange ("armed") and the **confirm dialog** opens. The orange clears on confirm or cancel.
  - After it has happened: the bolt becomes solid dark on soft grey (click opens the inspector, where Undo lives); the Window cell gains a second line "due Jan 24" (or "until ..." for survival).
- "Before a date" and "On a schedule" rows show a **calendar icon** instead of a bolt (nothing to mark) and already have their date.

**Confirm dialog** (modal, `role=dialog`, focus trapped, Esc closes)
- Title "Confirm this happened". Text: "You're confirming that this has happened: **<trigger text>**".
- "When did it happen?" with a date input, **default today**, max today, helper "Today is selected. Pick an earlier date if it already happened."
- Preview box: "**Then:** <action> <phrase>." and "Due <date> · in N days" (or "Until <date>" for survival).
- Buttons: Cancel, Confirm (disabled look if the date is invalid).
- On confirm: store `happenedOn`; the clause now has a due date and **appears in the Timeline**. Undo removes it.

## 8. Accessibility and interaction requirements
- Everything operable by keyboard: tabs, list rows (arrow keys move selection; Enter opens), popovers (Esc closes, focus returns), dialog (focus trap). Visible focus ring on every control.
- Real `button`/`input`/`table` semantics; icon-only controls have `aria-label`; status icons carry `role="img"` and a label ("Needs review"). Table headers expose `aria-sort`.
- Colour is never the only signal (triangle shape plus the word in the inspector). Meet WCAG AA contrast; honour reduced-motion.
- Hover and focus show the same affordance. Tooltips appear on keyboard focus too.
- Touch targets at least 28px for in-row controls (bolt), 44px for dialog and inspector buttons.

## 9. Design tokens
Ink `#151515`; muted text `#5b5b57`; hairline `#e6e6e1`; sidebar `#f7f7f4`; hover `#f5f5f2`; selected `#e9e9e3`; needs-review amber stroke `#8a5a00`, banner `#fdf1d8` with text `#7a4f00`; trigger orange `#e8890c`, armed row `#ffe7c2`, bolt idle `#b46b00`; Word blue `#1f5fbf`; PDF red `#c62828`; focus `#2457d6`. Fonts: **Inter** (UI, 14px base), **Source Serif 4** (quoted contract text). Primary buttons: black pill, white text. Icons: 2px stroke line icons, rounded caps.

## 10. What exists in the prototype vs what you must build
**Prototype already demonstrates (re-implement faithfully)**: all three views and the sidebar tab switch; file selection and "Show all files"; search with tokens; Sort/Group/Filter popover; All/Needs review/Renewals segments; collapsing groups; clause selection; "Confirm and next"; bulk confirm; trigger bolt, armed row, confirm dialog, undo; timeline integration of triggered dates; type definitions and info tooltip; file icons by extension.

**Prototype fakes or omits (build for real)**
1. **File ingestion**: add PDF and DOCX, store locally, show in sidebar. No upload leaves the device.
2. **Clause extraction** into the data model in section 11, with the source quote and its exact location (page, section, character range) so the "source link" can jump to and highlight the text. Review the extraction pipeline choice with the product owner before building; do not silently send contract text to a third-party service.
3. **Review state**: "needs review" is set by the extractor when uncertain; the user's confirmation is persisted per clause.
4. **Persistence**: everything in local storage (IndexedDB), survives reload; export/import backup.
5. **Real dates**: compute due dates from the contract's own dates plus windows; real "today"; timezone-safe date handling (store dates as plain ISO dates, not timestamps).
6. **Inspector actions not wired in the prototype**: Edit (edit the plain-language line, type, key term, date), Dismiss (hide a wrong clause; recoverable), "View all text" (full document text view with the clause highlighted), source link jump.
7. **Export**: at minimum CSV and an .ics calendar file of upcoming dates.
8. **Reminders**: simple, local (calendar file first; push or email later). Default off.
9. **Search** over 1,000 clauses with instant results and highlighted matches.
10. **Multiple triggers per clause** (for example "pay in 30 days, late fee after 60"): the prototype allows one trigger per clause. Model it as a clause with 1..n trigger rows.
11. **Empty and first-run states**: no files yet, extraction in progress, extraction failed (plain language, retry).
12. **Responsive stacking** under 900px and window-resize behaviour.
13. **Settings**: none in the prototype. Do not add any without asking.

## 11. Suggested data model
```
File     { id, name, ext, title, addedAt, storedBlobKey }
Clause   { id, fileId, type, title (plain-language line), keyTerm, who,
           source { article, section, page, quote, highlightStart, highlightEnd },
           review: 'needs_review' | 'verified', dismissed: boolean,
           date?: 'YYYY-MM-DD' }                       // fixed date, if any
Trigger  { id, clauseId, kind, if, then, windowDays?, windowLabel,
           phrase, consequence?, anchorDate?, nextDate?, survival?: boolean,
           happenedOn?: 'YYYY-MM-DD' }
Derived  dueDate(clause|trigger): see section 6 (pure function, unit tested)
```
Keep derivation functions pure and unit-tested (dueOf, status counts, filtering, grouping, sorting, timeline grouping, trigger due text).

## 12. Suggested stack (only if none is decided)
React + TypeScript + Vite; Zustand or similar for state; IndexedDB via Dexie; `pdfjs-dist` for PDF text, `mammoth` for DOCX; a virtual list library for the list view; Playwright for visual and interaction tests; Vitest for the pure functions. Local-first, no backend.

## 13. Acceptance checklist
- [ ] No "Confirmed" label, segment or green check anywhere; verified rows are blank.
- [ ] Sidebar subtext appears only when a file has clauses to review.
- [ ] Word files show a blue W icon, PDFs a red PDF icon.
- [ ] Sort menu holds sort, group (list only) and type filter with definitions.
- [ ] Type info tooltip shows only the definition, on hover and on focus.
- [ ] Timeline segments: All / Needs review / Renewals.
- [ ] Trigger rows show only trigger, action and window; the bolt arms the whole row orange and opens the dialog; the title opens the inspector.
- [ ] Marking a trigger as happened adds its due date to the Timeline; Undo removes it.
- [ ] 1,000 clauses scroll and filter without jank (target: under 100 ms per filter change).
- [ ] Full keyboard operation and screen-reader labels pass an axe audit.
- [ ] Side-by-side screenshots at 1440x900 match the prototype for all three views, the open Sort menu, the open dialog and the inspector.

## 14. Working agreement for Claude Code
- Start in **plan mode**. Produce a milestone plan and list every product question first. Do not start coding until the plan is approved.
- Suggested milestones: (1) static shell and design tokens; (2) data model, pure derivation functions and tests; (3) List view with sample data; (4) Timeline; (5) Triggers and dialog; (6) inspector and actions; (7) ingestion and extraction; (8) persistence, export, reminders; (9) accessibility and polish.
- Build against sample data first, real ingestion later. Visual-diff each milestone against the prototype with Playwright screenshots.
- Never add a status, type, trigger kind or UI element that is not in this document without asking.
