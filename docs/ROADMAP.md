# Roadmap

Written 2026-12-01. Update it as items land or plans change.

## Decisions this rests on

- **One company, several stores, always online.** No offline mode, at the POS or anywhere
  else. Every write still goes through the server; a lost connection blocks the screen
  with a clear message instead of queueing.
- **macOS and Windows**, for the back office and the registers.
- **Client polish first.** When an item needs the server, it is listed under
  "Server asks" with what to build; the client side is built as soon as it lands.
- **Signing and auto-update early**, even though nobody else installs the app yet.

## Where the client is

Built: shell (sign-in, company, language, menu bar, favourites, command bar), lists
(server-side sort, filter pane, saved views, column layout, edit list), record screen
(modals, documents with lines, calculate, actions, history), action dialogs, reports,
row selection and clipboard, override registry (members, role permissions), NAV
shortcuts and grid cell cursor, unit and e2e tests.

Missing: emailing a PDF, receipts (POS), packaging for distribution.

## Phase 0: foundations

- [x] **Tests** (docs/TESTING.md). Vitest unit tests for the client's logic (copy,
      paste, save bodies, links, formatting, autosave timing, keys): `npm test`.
      Playwright Electron smoke tests against the dev server, read-only unless
      `STEMPY_E2E_WRITE=1`, skipped without credentials: `npm run test:e2e`.
  - [ ] More e2e paths as features land (list edit mode, document lines, reports'
        copy, table windows, display settings).
- [x] **Focus management** (`platform/focus.ts`): a page takes the focus when it
      opens (a list its grid, a report its first parameter) and again when the last
      modal over it closes and left it nowhere; a record opens on its first editable
      field (or the field the user was in, after a create); the command bar gives
      the focus back after a command; a record's modal gives it back to what opened
      it (Mantine's return does not run for a modal that unmounts). Covered by
      `e2e/focus.spec.ts`.
- [x] **Unsaved-changes guard** (`platform/unsaved.ts`, `shell/UnsavedGuardHost.tsx`).
      What saves by itself registers a guard: record modals, a list in edit mode,
      panels on `useAutosave`. Before another page, company or language, or signing
      out (from anywhere: menus, command bar, links, back / forward), every pending
      change is saved; what cannot be (refused, a record not complete enough to
      create) is given up only after one question. Closing or reloading a window
      asks natively (Leave / Stay) and saves what it can meanwhile. Not covered:
      another window switching the company (the session follows it at once).
      Covered by `platform/unsaved.test.ts` and `e2e/unsaved.spec.ts`.
- [x] **Diagnostics** (`src/main/log.ts`, `src/main/diagnostics.ts`). The main
      process writes `main.log` in the OS's logs folder (macOS
      `~/Library/Logs/<app>`, Windows `%APPDATA%\<app>\logs`), rotated at 1 MB to
      `main.old.log`: every request (method, path, status, time, request id, error
      code; never a query string, a body or a token), sign-ins, windows, and every
      error a window logs or a crash. Help > Copy Diagnostics (also in the command
      bar) copies the app, system, server, session, each window's page, the last
      failed requests and the last log lines; Help > Show Log File. Error alerts
      worth sending to support (not a refused value or a wrong password) have
      "Copy details": the error first, then the diagnostics. Covered by
      `e2e/diagnostics.spec.ts`.
- [ ] **Signing and auto-update.**
  - macOS: Apple Developer Program, Developer ID certificate, notarization in
    electron-builder.
  - Windows: a code-signing certificate (Azure Trusted Signing is the cheapest current
    route; an OV certificate otherwise). Unsigned builds trigger SmartScreen.
  - `electron-updater` with a generic HTTP feed. Decide where the files live: a static
    folder served next to the ERP server on the LAN, or GitHub Releases.
  - The `UpdateRequired` screen gets an "Update now" button.
- [ ] **Grid virtualization** (TanStack Virtual) once a page holds a few hundred rows.

## Phase 1: finish the generic screens

- [x] **Report screen** (`report/ReportScreen.tsx`) from `/meta.reports`: params as an
      inline request page, figures, rows in the shared grid (cursor, selection, copy),
      `level` indentation on the first column, `emphasis` rows in bold, totals in the
      footer. A run's parameters are in the URL (links, back / forward); the last ones
      used fill the form when a report opens, without running it. Money columns and
      figures in the currency the answer names (`currencyField`, a path from the
      answer's root to a currency code, unlike a field's). A string param with a
      `lookup` is a text box offering the rows of its resource (`fields/LookupInput.tsx`),
      narrowed by its `where`; a param it depends on empties it when changed
      (`fields/paramLookup.ts`). Action dialogs do the same.
  - Not yet seen with real data: indentation and bold headings (the dev chart has
    no heading accounts).
  - [x] Saved parameter sets per report (`report/presets.ts`, `report/PresetsBar.tsx`):
        named, per user, report and company (preference
        `reportPresets.<report>@<company>`); picking one fills the form without
        running it (picked again, it puts its values back); Save, Save as,
        Rename, Delete, "(modified)" when the form differs. Dates are kept as
        typed: a "this month" set would need relative dates (`t`, `cm`) in report
        date params, not done.
  - [ ] Drill-down from a row to another report (needs the server, see below).
- [x] **Row selection and copy** (lists and reports; document lines: "Copy lines" copies all).
  - Selection in `DataGrid`: Shift+arrows / Shift+click for a range of rows,
    Ctrl/Cmd+click to add a row, Ctrl/Cmd+A for the page, a checkbox column optional.
  - Ctrl/Cmd+C copies the selected rows (or the current cell alone when nothing is
    selected) with **two formats at once**:
    - `text/html`: a `<table>` with the visible columns in their current order, the
      server's column labels as a header row, values formatted as on screen
      (`_refs` titles, enum labels, money with the currency, dates in the user's
      language), numbers right-aligned, inline styles only (mail clients drop `<style>`),
      plain borders. Pastes as a real table into Mail, Outlook, Word, Pages, Teams.
    - `text/plain`: tab-separated, with raw-ish values (decimals as plain numbers with a
      dot, dates `YYYY-MM-DD`) so Excel and Numbers paste them as numbers and dates.
  - Written with `navigator.clipboard.write([new ClipboardItem({...})])`; if the
    sandboxed renderer refuses, through a `clipboard.write({ html, text })` call on the
    preload bridge.
  - Also in the page action bar and the row context menu: "Copy rows", "Copy with
    headers", "Copy cell".
  - Same for document lines grids and report rows.
- [x] **Deep links** (`platform/links.ts`): `stempy://<companyCode><route>`, e.g.
      `stempy://LCS/r/salesInvoice/4` (record), `stempy://LCS/r/customer` (list),
      `stempy://LCS/reports/glTrialBalance`, `stempy://LCS/s/member`.
  - "Copy link" in the command bar on every page and record modal: the URL as text,
    and an HTML link named after the page ("Sales invoice INV-000003").
  - A link pasted in the command bar is its only result, "Open link"; pasted anywhere
    outside a field, it opens at once.
  - Another company: leaves the page first (unsaved-changes guard), switches, opens.
    A company the user is not in: a notification. The rest is the server's answer.
  - Still to do:
    - [ ] List filters and report parameters in the link (`?` query, ignored today).
    - [ ] Register `stempy://` with the OS (`app.setAsDefaultProtocolClient`, the
          `open-url` event on macOS, the second-instance argv on Windows) so a link
          clicked in an email opens the app on that page. Needs a packaged build.
    - [ ] Links in the first column of copied HTML tables.
- [x] **Document lines ergonomics** (`record/CollectionGrid.tsx`, `record/linePaste.ts`):
      Up / Down between lines (Down on the last line adds one unless it is empty),
      Enter / Shift+Enter through the editable cells, Ctrl+Insert / Ctrl+Delete (Mac:
      Cmd+Shift+Enter / Cmd+Shift+Backspace) insert below / remove the current line.
      Reference cells no longer open their list on focus in a grid (typing, a click or
      Alt+Down opens it). Paste from a spreadsheet spreads cells over the lines from
      the focused cell, adding lines; numbers in any locale's format, enums by value or
      label, references looked up by their title (not found: left empty and listed).
      "Copy lines" copies them as shown (HTML + TSV). Trailing empty new lines are
      not sent.
  - [ ] Row selection in the lines grid (copy some lines, not all).
- [x] **Quick entry:** Enter / Shift+Enter walk a record's editable fields in layout
      order (read-only ones skipped), then into a document's first line and on from
      cell to cell, and back. Fields with `quickEntry: false` are skipped (Tab still
      reaches them); multi-line texts (notes) are skipped unless `quickEntry: true`.
      Waits on the server to mark the fields (until then every editable field stops).
- [x] **Create from lookup:** reference pickers in records, lines, list cells and
      action dialogs end with "+ New <record>" when `/meta` lets the user create one.
      It opens a blank record in a modal over the current one; once created (its
      first autosave), it becomes the picker's value. Not in filters.
- [ ] **GL manual journal entry** override (API_GUIDE section 9). Waits on the
      "Journal entry form" server ask: `/meta` says nothing yet about who may post,
      and has no words for the form. Decided 2026-12-04: an explicit **Post** button
      (the one exception to autosave: a posted entry is final), with a confirmation
      first, and a new `Idempotency-Key` per entry (kept across retries of it).
- [x] **Back / forward and recent pages:** Cmd+[ / Cmd+] (macOS), Alt+Left /
      Alt+Right (Windows), the mouse's side buttons, a Go menu and the command bar;
      not over an open record. The last 20 pages and records opened (per user and
      company, in the preferences) come first in the command bar and on Home.
- [x] **Density and zoom** (Display dialog: user menu, command bar, View menu): zoom
      80 to 150 % (Cmd/Ctrl + = / - / 0 step through it), Compact or Comfortable
      density (taller rows and controls). Kept with the user's preferences, applied
      to every window; the title bar's window controls follow the zoom.
- [x] **Notifications bar:** in a record modal's header (always in view): errors a
      save or /calculate reports with no input to show them on, then the server's
      warnings. A notice about a field goes to it (a line's cell too); each can be
      dismissed while the record is open; a warning can be hidden for that kind of
      record ("Don't show again", in the preferences), and the command bar brings
      hidden ones back.
- [x] **Housekeeping (2026-12-01).**
  - Lists: only the first column's text opens a row; sized tables fill the width
    (the last column takes the rest), wider ones scroll.
  - The app header is the window's title bar (macOS traffic lights in the band,
    the Windows buttons over its right end).
  - Every record opens in a modal (documents in a large one); modals stack (the
    open button on a reference field opens that record over the current one);
    Escape closes only the front modal or dialog.
  - Autosave on leaving a field or Enter; no Save buttons; "Saving..." / "Not
    saved" beside the title; closing saves first and asks only if refused.
  - Windows: any page in a new app window (command bar, Shift+click in the menu);
    a list alone in a table window (corner button). All share the session; a
    company or language switch, sign-in or sign-out in one reaches the others.
  - Application menu (Stempy ERP, File, Edit, View, Window), in the user's language:
    New Window (Cmd+Shift+N, a blank app window on Home), Sign Out, Copy Link,
    Search Pages and Commands, Home, Filters, Refresh, Pin Menu Bar, zoom, full
    screen. Its page items run the front window's page commands, table windows too.
  - [x] The access screens autosave too (role permissions, members), through
        `platform/useAutosave.ts`: shortly after each change, one write at a time,
        a refused change kept with its error until changed or discarded.
  - [x] **Editable filters and NAV filter syntax** (`list/filterExpression.ts`). A
        filter in the pane opens again on a click (its form, prefilled). The pane's
        Advanced mode (kept per user) types each filter as NAV text: `a|b`, `a&b`,
        `<>a`, `a..b`, `..b`, `>a`, `*a*`, `a*`, `''`, `'quoted'`, grouping, and
        dates `t`, `t-7`, `t+1m`, `cw` / `cm` / `cy`, `2026-12`, `2026`, `15`, `12-24`.
        The client reads it and sends the server's `and` / `or` / `not` conditions;
        a reference is typed by its target's title (a customer number), looked up
        first (at most 100 matches). Kept as text in saved views, so `t` is the day
        the list is opened. Wildcards elsewhere (`w*od`, `*ood`, `wo?d`) are sent as
        `like`; `*x*` and `x*` still go as `contains` / `startsWith`.
  - [x] **Cheatsheets** (`shell/HelpSheets.tsx`): keyboard shortcuts (Help menu,
        Cmd/Ctrl+/, command bar), listing the screen's own shortcuts first; filter
        syntax (Help menu, command bar, the filter pane's "?").

## Phase 2: NAV ergonomics (mostly needs the server)

- [ ] **Multi-window:** open a record or list in its own window (Shift+Enter / context
      menu), each window with its own router but sharing the main-process session.
- [x] **Export to Excel / CSV** (`platform/useExport.ts`): lists (their filters,
      search, sort and visible columns; every matching row) and reports (the run
      shown, the formats `/meta.reports[].export` names). "Open in Excel" writes to
      a temporary folder and opens it; "Export" offers xlsx and csv through a Save
      dialog. The main process fetches the file (`api.download`, `src/main/download.ts`),
      named by the server's `Content-Disposition`. A refusal (`TOO_MANY_ROWS`) shows
      as a closable error with Retry.
- [x] **Printing.** A PDF opens in a preview window of its own (`src/main/preview.ts`:
      Chromium's viewer, with its print and save buttons; sandboxed, no bridge,
      no navigation). Lists and reports: "Print preview" (Cmd/Ctrl+P, File > Print)
      and PDF in the Export menu; a PDF refused (`TOO_MANY_ROWS`, `PDF_UNAVAILABLE`)
      offers "Open in Excel". Records whose resource has `can.print` (sales
      invoices): "Print..." opens a dialog choosing the printout's language (the
      user's by default), then Preview or Save as PDF (`record/PrintDialog.tsx`).
      The company's logo is a custom tab (`overrides/LogoPanel.tsx`): shown, uploaded
      as a raw PUT body (PNG / JPEG, 500 KB checked first), removed after a
      confirmation.
  - [ ] Email a PDF (needs the server).
- [ ] **Bulk actions** on selected rows (post, print).
- [ ] **Role Center home:** cues (counts that open a filtered list), KPIs, shortcuts.
- [ ] **FactBoxes:** side panel with related facts on lists and records.
- [ ] **Drill-down** on amounts and **Navigate / Find entries** from posted documents.
- [ ] **Field importance:** promoted vs additional fields, "Show more" on cards.
- [ ] **Attachments and notes** tabs.
- [ ] **Work date** (default posting date chosen per session).

## Phase 3: follow the server modules

Vendors and purchasing, inventory, bank reconciliation (two-pane matching screen, likely
an override), approvals inbox. Each should need little more than `/meta` if Phase 1-2
went well; anything that doesn't fit gets an override entry with its reason.

## Phase 4: POS

Always online, several stores, macOS and Windows.

**Client**
- Its own route and window, kiosk mode (full screen, no menu bar), its own touch-friendly
  theme (big targets) that still works fully with keyboard and scanner.
- Scan feedback within ~100 ms: the line appears at once from a cached barcode lookup
  with its totals marked pending; the server's `calculate` answer replaces them. The
  client never computes prices, taxes or totals.
- Each sale is posted once with a client-generated `Idempotency-Key`, so a retry after a
  timeout never charges twice.
- Flows: cart, quantity, price override, discounts, attach customer, split tenders
  (cash, card, gift card, store credit), change, returns with and without receipt, void,
  suspend / recall, reprint, layaway.
- Register session screens: open with float, cash drop, close with count, X / Z report.
- Quick cashier switch by PIN; manager override dialog (supervisor PIN for one action).
- Connection lost: full-screen block with retry, never a silent queue.

**Hardware (main process, both OSes)**
- Barcode scanner as keyboard wedge (fast keystrokes ending in Enter, detected globally
  on the POS screen); HID / serial later if needed.
- Receipt printer: ESC/POS over the network (port 9100) first, it avoids USB drivers on
  both OSes; cash drawer kicked through the printer.
- Customer display: a second window on the second screen.
- Payment terminal: semi-integrated (the ERP sends the amount, the terminal handles the
  card; no card data in the app). Pick the processor first, its SDK decides the rest.
- Later: scale, label printer.

**Spike early:** a throwaway POS prototype during Phase 2 to settle the server design
(stores, registers, sessions, tenders) before inventory and payments are built.

## Server asks

Each item is what the client needs from `../stempy-erp-server`. Write the full spec in
the server's ARCHITECTURE.md when it is picked up. Delivered asks leave this table; the
server notes them in its `docs/CLIENT_UPDATES.md`. Live refresh was dropped by the
server (2026-12-03): lists and records refresh on demand (F5).

| For | Ask |
|---|---|
| Bulk actions | Actions with scope `bulk`, `{ ids: [...] }`, one result per id (planned, 23.10). |
| Role Center | `/meta.home` per role: cues (label, resource, `QUERY` filter, count route), KPIs (figure + format), shortcuts. |
| FactBoxes | In the layout: `factbox` entries naming a figure route or a related list, per resource. |
| Drill-down | Per field in `/meta`: `drillDown: { resource, filter }` built from the row. |
| Navigate | `GET {path}/{id}/entries`: the ledger entries a posted document created, grouped by resource. |
| Field importance | `importance: promoted\|standard\|additional` per field in a layout section. |
| Attachments / notes | The planned `ATTACHMENTS` / `NOTES` tabs, with upload through `files/`. |
| Journal entry form | The manual entry (`POST /gl/journal-entries`) described in `/meta`, so the client's override renders it without its own texts, rules or permission check. On the `glJournalEntry` resource, only when the caller holds `gl.journal.post`: `"customCreate": { "name": "manualEntry", "label": "New entry", "fields": [MetaParam...], "lines": { "name": "lines", "min": 2, "max": 1000, "columns": [MetaParam...], "dimensions": true }, "calculate": true, "texts": {...} }`. `label` is the list's button (absent `customCreate`: no button). `fields`: `postingDate` (date, required), `description` (string, 255), in the MetaParam format of actions. `lines.columns`: `accountNo` (string, required, with a `lookup` on `glAccount` / `accountNo` and `where` `isHeading` false, `manualPosting` true, `isEnabled` true), `description`, `debit` and `credit` (decimal, `format: money`, `scale` of the company's currency). `dimensions: true`: each line takes a `dimensions` map; the client adds one column per enabled `glDimension`, its values picked with the same lookup as the reports' (`glDimensionValue` / `code` where `dimension.code` is the column's). **`POST /gl/journal-entries/calculate`** with the same body as the post: never posts, answers `{ "currency", "totalDebit", "totalCredit", "difference" }` (decimal strings) and the 422 the post would give (`UNBALANCED`, `HEADING_ACCOUNT`, `DIMENSION_REQUIRED`... with `lines[i].field` paths), so the form shows totals and problems before Post (debounced, like documents). `texts`, in the user's language: `post` ("Post"), `totalDebit`, `totalCredit`, `difference`, `dimensions`, `addLine`, `confirm` ("Post this entry of {total} dated {postingDate}?": the client puts in the total and date, formatted), `posted` ("Entry {entryNo} posted"). After a post, the client opens the answered entry (its `id`) in the record modal. |
| Work date | A per-session work date (in `/auth/me` or preferences) used as the posting-date default. |
| Report drill-down | Per report column or row: the report (or list) to open and the params to pass, e.g. trial balance row -> `glAccountLedger` with `accountNo`, `from`, `to`. |
| POS | Stores and registers; register sessions (open, drop, count, close, X / Z); tenders; a POS sale endpoint taking an `Idempotency-Key`; barcode lookup; PIN sign-in per register; manager override (a one-action elevation by a supervisor's PIN, audited). Needs inventory and payments first. |
