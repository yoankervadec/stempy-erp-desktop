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

- [ ] **Multi-window:** open a record in its own window (Shift+Enter / context menu),
      sharing the main-process session. App and table windows exist already.
- [ ] **Deep links:**
  - [ ] List filters and report parameters in the link (`?` query, ignored today).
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
- [ ] **Bulk actions** on selected rows (post, print).
- [ ] **Role Center home:** cues (counts that open a filtered list), KPIs, shortcuts.
- [ ] **FactBoxes:** side panel with related facts on lists and records.
- [ ] **Drill-down** on amounts, and **Navigate / Find entries** from posted documents.
- [ ] **Report drill-down** from a row to another report.
- [ ] **Field importance:** promoted vs additional fields, "Show more" on cards.
- [ ] **Attachments and notes** tabs.
- [ ] **Work date** (default posting date chosen per session).

## To check by hand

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
| Bulk actions | Actions with scope `bulk`, `{ ids: [...] }`, one result per id (planned, 23.10). |
| Role Center | `/meta.home` per role: cues (label, resource, `QUERY` filter, count route), KPIs (figure + format), shortcuts. |
| FactBoxes | In the layout: `factbox` entries naming a figure route or a related list, per resource. |
| Drill-down | Per field in `/meta`: `drillDown: { resource, filter }` built from the row. |
| Navigate | `GET {path}/{id}/entries`: the ledger entries a posted document created, grouped by resource. |
| Report drill-down | Per report column or row: the report (or list) to open and the params to pass, e.g. trial balance row -> `glAccountLedger` with `accountNo`, `from`, `to`. |
| Field importance | `importance: promoted\|standard\|additional` per field in a layout section. |
| Attachments / notes | The planned `ATTACHMENTS` / `NOTES` tabs, with upload through `files/`. |
| Work date | A per-session work date (in `/auth/me` or preferences) used as the posting-date default. |
| POS | Stores and registers; register sessions (open, drop, count, close, X / Z); tenders; a POS sale endpoint taking an `Idempotency-Key`; barcode lookup; PIN sign-in per register; manager override (a one-action elevation by a supervisor's PIN, audited). Needs inventory and payments first. |
