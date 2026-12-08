# Roadmap

What is left to build. Done work leaves this file (git history and the code keep it);
update it as items land or plans change.

## Decisions this rests on

- **One company, several stores, always online.** No offline mode, at the POS or anywhere
  else. Every write still goes through the server; a lost connection blocks the screen
  with a clear message instead of queueing.
- **macOS and Windows**, for the back office and the registers.
- **Client polish first.** When an item needs the server, it is listed under
  "Server asks" with what to build; the client side is built as soon as it lands.
- **Signing and auto-update early**, even though nobody else installs the app yet.

## Client: can be built now

- [ ] **Members screen on its `fields`** (`fields.member`): `roles` (`multiple`, a
      `lookup`) and `overrides` (`map`) are described now; FieldInput has no input
      for `multiple` or `map` yet, so `MembersScreen` still draws them itself.
- [ ] **Multi-window:** open a record in its own window (Shift+Enter / context menu),
      sharing the main-process session. App and table windows exist already.
- [ ] **Deep links:**
  - [ ] The user's own list filters in the link (only a drill-down's conditions are
        carried today, as `?filter=`; report parameters already are).
  - [ ] Register `stempy://` with the OS (`app.setAsDefaultProtocolClient`, the
        `open-url` event on macOS, the second-instance argv on Windows) so a link
        clicked in an email opens the app on that page. Needs a packaged build.
  - [ ] Links in the first column of copied HTML tables.
- [ ] **Row selection in the document lines grid** (copy some lines, not all).
- [ ] **Relative dates in report date params** (`t`, `cm`, `cy`, as in list filters),
      so a saved parameter set like "this month" stays current.
- [ ] **Unsaved changes across windows:** another window switching the company makes
      this one follow at once, without saving or asking first (needs the main process
      to ask every window before the switch).
- [ ] **More e2e paths:** list edit mode, document lines, reports' copy, table windows,
      display settings.
- [ ] **Grid virtualization** (TanStack Virtual), once a page holds a few hundred rows
      (pages are at most 200 today).

## Client: needs a decision first

- [ ] **Signing and auto-update.**
  - macOS: Apple Developer Program, Developer ID certificate, notarization in
    electron-builder.
  - Windows: a code-signing certificate (Azure Trusted Signing is the cheapest current
    route; an OV certificate otherwise). Unsigned builds trigger SmartScreen.
  - `electron-updater` with a generic HTTP feed. Decide where the files live: a static
    folder served next to the ERP server on the LAN, or GitHub Releases.
  - The `UpdateRequired` screen gets an "Update now" button.

## Client: waits on the server (see Server asks)

- [ ] **GL manual journal entry** override. Decided 2026-12-04: an explicit **Post**
      button (the one exception to autosave: a posted entry is final), with a
      confirmation first, and a new `Idempotency-Key` per entry (kept across retries).
- [ ] **Email a PDF** from the print dialog and the preview.
- [ ] **Attachments and notes** tabs.
- [ ] **Scheduler and numbering on the generic list and record**: delete `SchedulerScreen`,
      `NumberSeriesScreen`, their dialogs, `api/scheduler.ts`, `api/numbering.ts`,
      `api/screenTypes.ts` and the two `screens` registry entries; keep only the preview
      tab (and maybe a `parameters` field editor) as overrides.

## To check by hand

- [ ] Changing one's time zone (user menu > Time zone): every window reloads and
      shows moments in the new zone; the company's `timeZone` picker on its card
      (the e2e tests do not write either).
- [ ] "Open in Excel" from a list (the e2e tests do not open Excel).
- [ ] Printing on a real printer from the PDF preview window.
- [ ] Report indentation and bold headings with real data (the dev chart has no
      heading accounts).

## Later: follow the server modules

Vendors and purchasing, inventory, bank reconciliation (two-pane matching screen, likely
an override), approvals inbox. Each should need little more than `/meta`; anything that
doesn't fit gets an override entry with its reason.

## Later: POS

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

**Spike early:** a throwaway POS prototype to settle the server design (stores,
registers, sessions, tenders) before inventory and payments are built.

## Server asks

What the client needs from `../stempy-erp-server`. Write the full spec in the server's
ARCHITECTURE.md when one is picked up; a delivered ask leaves this table (the server
notes it in its `docs/CLIENT_UPDATES.md`).

| For | Ask |
|---|---|
| Journal entry form | The manual entry (`POST /gl/journal-entries`) described in `/meta`, so the client's override renders it without its own texts, rules or permission check. On the `glJournalEntry` resource, only when the caller holds `gl.journal.post`: `"customCreate": { "name": "manualEntry", "label": "New entry", "fields": [MetaParam...], "lines": { "name": "lines", "min": 2, "max": 1000, "columns": [MetaParam...], "dimensions": true }, "calculate": true, "texts": {...} }`. `label` is the list's button (absent `customCreate`: no button). `fields`: `postingDate` (date, required), `description` (string, 255), in the MetaParam format of actions. `lines.columns`: `accountNo` (string, required, with a `lookup` on `glAccount` / `accountNo` and `where` `isHeading` false, `manualPosting` true, `isEnabled` true), `description`, `debit` and `credit` (decimal, `format: money`, `scale` of the company's currency). `dimensions: true`: each line takes a `dimensions` map; the client adds one column per enabled `glDimension`, its values picked with the same lookup as the reports' (`glDimensionValue` / `code` where `dimension.code` is the column's). **`POST /gl/journal-entries/calculate`** with the same body as the post: never posts, answers `{ "currency", "totalDebit", "totalCredit", "difference" }` (decimal strings) and the 422 the post would give (`UNBALANCED`, `HEADING_ACCOUNT`, `DIMENSION_REQUIRED`... with `lines[i].field` paths), so the form shows totals and problems before Post (debounced, like documents). `texts`, in the user's language: `post` ("Post"), `totalDebit`, `totalCredit`, `difference`, `dimensions`, `addLine`, `confirm` ("Post this entry of {total} dated {postingDate}?": the client puts in the total and date, formatted), `posted` ("Entry {entryNo} posted"). After a post, the client opens the answered entry (its `id`) in the record modal. |
| Email a PDF | Send a printable record (`can.print`) by email from the server: e.g. `POST {path}/{id}/email { to, cc?, subject?, message?, language? }`, the PDF attached, defaults (the customer's address, a subject and message in the printout's language) from `GET {path}/{id}/email/new`; `/meta` says which resources can (`can.email`). |
| Scheduler and numbering as resources | Schedules and number series are screens today (hand-written `GET` lists with `limit` / `offset` only), so the client keeps its own lists, filters, dialogs and row types (`api/screenTypes.ts`, `api/scheduler.ts`, `api/numbering.ts`). Make them resources, as the GL did (`registerQuery`, `action`, `layout`, `decorate`; the hand-written routes may stay), and drop the `schedule` and `numberSeries` screens. **Platform gaps first:** (1) `visibleWhen` on a record layout's fields (screens have it, layouts don't, ARCHITECTURE 23.14): `cronExpression` / `interval` by `scheduleType`. (2) A `json` (or `map`) entity field type for a schedule's `parameters`; otherwise the client keeps a field override for it. (3) Company scope with nullable `company_id`: `scheduled_jobs` holds install-wide (`SYSTEM`) schedules, so `QUERY` must return this company's rows plus the null-company ones to holders of `scheduler.system.manage` (or two resources). (4) A `map` `ActionParam` for `setNext`'s `params` (keys per document type; none declares any yet, so `nextNumber` alone does for now). **Scheduler:** a `schedule` resource on `scheduled_jobs` (QUERY, `GET /new`, create / update / delete, `RecordRules` for `can` and `scope` create-only, `_refs` for `createdBy` / `updatedBy`); a read-only `scheduleRun` resource on `scheduled_job_runs`, filterable by schedule, status and trigger, reached from the schedule by a factbox list or drill-down on `scheduleId`; a `runNow` action with its optional `parameters`; the job type's default timing applied by the server when a new schedule leaves it empty (the client copies `defaultSchedule` today); the next-runs preview as a custom tab (`customTab("preview")`). **Numbering:** a `numberSeries` resource on `number_series` (`documentType` an enum, `RecordRules` for `locked` once used and delete only when unused and not the default), its counters a read-only layout `collection` (like journal lines), and a `setNext` action. The job type and document type tables list code, not rows: drop them (`/meta` has their names as enum values) or make them small reports. Supersedes the former asks for screen `listColumns` and screen history `actionLabel`s. |
| Attachments / notes | The planned `ATTACHMENTS` / `NOTES` tabs, with upload through `files/`. |
| POS | Stores and registers; register sessions (open, drop, count, close, X / Z); tenders; a POS sale endpoint taking an `Idempotency-Key`; barcode lookup; PIN sign-in per register; manager override (a one-action elevation by a supervisor's PIN, audited). Needs inventory and payments first. |
