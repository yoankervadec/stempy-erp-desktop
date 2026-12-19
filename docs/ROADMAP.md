# Roadmap

What is left to build. Done work leaves this file (git history and the code keep it);
update it as items land or plans change.

## Next: app foundations

How the app handles things, not business features. Decided 2026-12-11 to do these
before new business screens, one session each: each is cheaper now than once there
are more screens, installs and real data. Items 1, 3 and 4 are done (error
boundaries; settings on the server, with workstations and pairing; stay signed in and
POS sign-in). 2 waits (decided 2026-12-11); 5 to 8 need no server.

- [ ] **2. Minimum client version.** `/meta.apiVersion` above `SUPPORTED_API_VERSION`
      blocks a client too old for a breaking change (`shell/UpdateRequired.tsx`), but
      nothing says "this server needs client 1.0.3 or later" without one. Server ask: a
      minimum client version (e.g. `/meta.minClientVersion`, or a header on every
      answer); the client compares it with its own version and shows the same update
      screen, with its "Restart to update" (`src/main/updater.ts`). Write the ask in
      "Server asks", then build the client side to it.
- [ ] **5. Field gallery.** A dev-only screen (not in production builds) drawing every
      field type, format and state from fixtures: read-only, error, server-filled hint,
      locked, required, in a header and in a lines grid, light and dark density. Today's
      lines-grid restyle showed how a look spreads; the gallery makes it one place to
      check, and gives Playwright screenshot tests (`toHaveScreenshot`) something stable
      to compare that doesn't depend on the dev data.
- [ ] **6. Contract check against the live server.** The types (`client/src/api/types.ts`)
      are trusted, never checked. An e2e test that reads the live `/meta` (every company
      the test user has, the SYSTEM one included) and fails on a field `type`, `format`,
      layout element, action shape or screen key the client doesn't handle. The next
      server change is then found by the test, not by hand.
- [ ] **7. Windows.** Everything has been built and tested on macOS. Keyboard shortcuts
      (Ctrl+Insert / Ctrl+Delete, `platform/hotkeys.ts`), the title-bar header, file
      dialogs, printing and fonts differ on Windows. Run the e2e suite and a manual pass
      on a Windows machine (needs one: ask) and fix what differs; note Windows specifics
      in docs/TESTING.md.
- [ ] **8. CI.** Lint, typecheck and unit tests run only by hand. A GitHub Actions
      workflow on every push to `main` (and on tags, before a release build): `npm ci`,
      `npm run lint`, `npm run typecheck`, `npm test`. The e2e tests stay local (they
      need the LAN server).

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
      for `multiple` (a `map` it shows only as JSON text), so `MembersScreen` still
      draws them itself.
- [ ] **Multi-window from the keyboard:** open the cursor's row in a window of its
      own with a key or a context menu. Cmd+click (Ctrl+click) on a link does it
      already; app and table windows exist.
- [ ] **Deep links:**
  - [ ] The user's own list filters in the link (only a drill-down's conditions are
        carried today, as `?filter=`; report parameters already are).
  - [ ] Register `stempy://` with the OS (`app.setAsDefaultProtocolClient`, the
        `open-url` event on macOS, the second-instance argv on Windows) so a link
        clicked in an email opens the app on that page. Needs a packaged build.
  - [ ] Links in the first column of copied HTML tables.
- [ ] **Administration: create a company** (CLIENT_UPDATES 2026-12-11, API_GUIDE 12b). In
      the SYSTEM company only (plain routes, not `/meta` resources): the setup profiles to
      offer (`GET /system/setup-profiles`, `base` always applied), `POST /system/companies`,
      `POST /system/companies/{id}/apply-profiles` (show what it skipped), then
      `assign-role` for its first administrator. A new company then shows in the company
      menu without signing in again: opening it reads the list from `GET /auth/session`.
- [ ] **Access across companies** in the members screen: `POST /access/users/{id}/assign-role`
      (one role in several companies) and `copy-access` (API_GUIDE 12, "Across companies").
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

- [ ] **Windows code signing.** macOS releases are signed, notarized and auto-updated
      from GitHub Releases (docs/RELEASING.md). Windows needs a code-signing
      certificate (Azure Trusted Signing is the cheapest current route; an OV
      certificate otherwise): unsigned builds trigger SmartScreen. Then a
      `release:win` beside `release:mac`, on the same feed.

## Client: waits on the server (see Server asks)

- [ ] **GL manual journal entry** override. Decided 2026-12-04: an explicit **Post**
      button (the one exception to autosave: a posted entry is final), with a
      confirmation first, and a new `Idempotency-Key` per entry (kept across retries).
- [ ] **Email a PDF** from the print dialog and the preview.
- [ ] **Attachments and notes** tabs.
- [ ] **Action answers another resource**: posting a draft invoice closes its card and
      opens the posted invoice in its place (`answers` on the action, `replaces`). Until
      then posting from a card leaves a draft view that `404`s on its next read.
- [ ] **Lookups narrowed by the record**: `{field, from}` conditions read from the
      record being edited (header or same line), id-field lookups with the target's
      title, and `columns` in the picker; first on a credit note line's
      `creditedLineId` and a register's `workstationId`.
- [ ] **Register entry links**: open each link of a register entry on its document
      (a `drillDown` on `targetNo`); make sure a collection grid's read-only cell
      follows a field's drill-down, as lists and record fields do.
- [ ] **Scan quantity**: a scan into a line's product fills its empty quantity with the
      scan's units (`scanQuantity`), and the code lookup comes from `/meta`
      (`codeLookup`) instead of `overrides/codeLookup.ts`.

## To check by hand

- [ ] Over the limit beyond `e2e/overlimit.spec.ts` (an invoice discount on a stored
      draft): a line discount in the grid refused with `OVER_LIMIT` on its cell, and a
      new invoice above the limit not created while `/calculate` reports it.
- [ ] Staff and devices (2026-12-12), beyond `e2e/staff.spec.ts`: an employee's other
      stores (a warehouse refused with `NOT_A_STORE`, the home store with
      `HOME_STORE_LISTED`, a store twice with `DUPLICATE_STORE`, each on its cell); a
      commission plan's rates grid (a row with neither category nor product:
      `RATE_TARGET_REQUIRED`); a store account whose user has no access to the company
      (`NOT_AN_ACTIVE_MEMBER`); a workstation's `INVALID_PORT` and `cashDrawer` needing a
      receipt printer; a POS role with `allPermissions` (the tab says so, ticks locked).
- [ ] Stay signed in (2026-12-13), beyond `e2e/staysignedin.spec.ts`: a company created
      in Administration shows in the company menu once it is opened again; a launch with
      the server stopped (the form shows, the next launch with the server up is signed
      in); on Windows (DPAPI); a packaged build (macOS may ask for the keychain once).
- [ ] POS sign-in (2026-12-13), beyond `e2e/pos-signin.spec.ts`: each refusal's
      message (`LOGIN_RATE_LIMITED` after five wrong PINs, `NOT_A_STORE_ACCOUNT` as a
      user with no store account, `STORE_MISMATCH` on a workstation of another store,
      `DEVICE_NOT_PAIRED` after unpairing from another computer); 30 minutes idle on the
      band (the prompt comes back by itself about 30 s later, and on waking a computer
      that slept past it); a launch with a kept POS session the server ended (the
      prompt, not the band); a launch that restores one opens on the POS, a reload
      (time zone change) does not move there again; "Point of sale" leaves the menu
      when this computer's workstation is disabled or its store cleared from this app;
      the store account's own session ending (sign-in form); the log of a refused
      sign-in has no staff ID; on Windows and in a packaged build. Dev data for it (kept): POS role `CASHIER`,
      workstation `POS-01` at store `MTL`, user `STORE_MTL` and its store account
      (reset its password with `POST /access/users/{id}/password`).
- [ ] Pairing (2026-12-13), beyond `e2e/pairing.spec.ts`: on Windows (DPAPI, the
      `win` platform on the row); pairing a second workstation from the same computer
      (the first one shows unpaired); a pair with a stale version (the conflict
      dialog); a workstation paired in one company, then "This computer" in another
      ("not paired"); a packaged build, where macOS may ask for the keychain once.
- [ ] Changing one's time zone (user menu > Time zone): every window reloads and
      shows moments in the new zone; the company's `timeZone` picker on its card
      (the e2e tests do not write either).
- [ ] A real barcode scanner (keyboard wedge) in a product picker: a line per scan, on
      macOS and Windows (the e2e tests type as one does).
- [ ] "Open in Excel" from a list (the e2e tests do not open Excel).
- [ ] Printing on a real printer from the PDF preview window.
- [ ] Report indentation and bold headings with real data (the dev chart has no
      heading accounts).
- [ ] Against the server's foundation baseline (2026-12-11): the SYSTEM company as
      "Administration" (login picker, header menu; only users and scheduling there), a
      schedule's job list narrowed in each company, pickers leaving disabled rows out and
      lists dimming them, percentages shown at their scale, the role editor grouped by
      resource with the cost field permission, and the new tax screens.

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
- The sale screens go under the bare shell's cashier band (`client/src/pos/`, staff
  ID and PIN sign-in, "Switch cashier") and use `api.request({ pos: true })`.
- Manager override dialog: a supervisor's PIN for one action.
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

## Server asks

What the client needs from `../stempy-erp-server`. Write the full spec in the server's
ARCHITECTURE.md when one is picked up; a delivered ask leaves this table (the server
notes it in its `docs/CLIENT_UPDATES.md`).

| For | Ask |
|---|---|
| Journal entry form | The manual entry (`POST /gl/journal-entries`) described in `/meta`, so the client's override renders it without its own texts, rules or permission check. On the `glJournalEntry` resource, only when the caller holds `gl.journal.post`: `"customCreate": { "name": "manualEntry", "label": "New entry", "fields": [MetaParam...], "lines": { "name": "lines", "min": 2, "max": 1000, "columns": [MetaParam...], "dimensions": true }, "calculate": true, "texts": {...} }`. `label` is the list's button (absent `customCreate`: no button). `fields`: `postingDate` (date, required), `description` (string, 255), in the MetaParam format of actions. `lines.columns`: `accountNo` (string, required, with a `lookup` on `glAccount` / `accountNo` and `where` `isHeading` false, `manualPosting` true, `isEnabled` true), `description`, `debit` and `credit` (decimal, `format: money`, `scale` of the company's currency). `dimensions: true`: each line takes a `dimensions` map; the client adds one column per enabled `glDimension`, its values picked with the same lookup as the reports' (`glDimensionValue` / `code` where `dimension.code` is the column's). **`POST /gl/journal-entries/calculate`** with the same body as the post: never posts, answers `{ "currency", "totalDebit", "totalCredit", "difference" }` (decimal strings) and the 422 the post would give (`UNBALANCED`, `HEADING_ACCOUNT`, `DIMENSION_REQUIRED`... with `lines[i].field` paths), so the form shows totals and problems before Post (debounced, like documents). `texts`, in the user's language: `post` ("Post"), `totalDebit`, `totalCredit`, `difference`, `dimensions`, `addLine`, `confirm` ("Post this entry of {total} dated {postingDate}?": the client puts in the total and date, formatted), `posted` ("Entry {entryNo} posted"). After a post, the client opens the answered entry (its `id`) in the record modal. |
| Email a PDF | Send a printable record (`can.print`) by email from the server: e.g. `POST {path}/{id}/email { to, cc?, subject?, message?, language? }`, the PDF attached, defaults (the customer's address, a subject and message in the printout's language) from `GET {path}/{id}/email/new`; `/meta` says which resources can (`can.email`). |
| Scan quantity | A scan into a product picker gives a `quantity` (`GET /masterdata/products/lookup`: units per scan, 12 for a case barcode, 1 for a product number), but nothing says where it goes, so the client drops it and the line is refused with `quantity: REQUIRED` until one is typed. The client must not guess a column name. Two things in `/meta`, both ignored by older clients. **1. On the target resource**, how to look a code up, so `codeLookup.ts` (the client's hard-coded route) can go: on `product`, `"codeLookup": { "path": "/masterdata/products/lookup", "param": "code", "idField": "productId", "quantityField": "quantity" }` (what to call and which keys of the answer are the record's id and the units per scan); only for callers who can read the resource, absent on resources without one. **2. On each reference field or collection column whose picker takes a scan with a quantity**, the field of the same row that receives it: `"scanQuantity": "quantity"` on `salesInvoiceLine.productId`, and on every other line that has a product and a quantity (inventory journal lines, credit notes; not price change lines, which have none). Absent: the scan's quantity is not used. **Rule to state in the docs, which the client applies as written:** the client puts the scan's quantity in that field only when the field is empty; a quantity already there (typed, or from an earlier scan) is left as is. The value is the decimal string from the answer, sent as it is; the server checks it on save as any typed quantity. Note it in `CLIENT_UPDATES.md` with the field list. |
| Tax rate scale | `/meta` gives `taxRate.rate` `scale: 2`, but the `ca-tax` profile's `QST_9_975` is 9.975 %: the field declares no scale, so `MetaRoutes` sends `DEFAULT_SCALE` (2). The client shows it as 9.975 % anyway (a value's significant decimals are never cut, `platform/format.ts`), but a scale of 2 says that two decimals is what the field holds, and an input or a column sized by it is wrong for Quebec. **Ask:** declare `.scale(3)` on `TaxRate.RATE` (`modules/tax/TaxRate.java`), so `/meta` gives `scale: 3` and a rate shows as `9.975 %`, `5.000 %`. The rule narrows with it (ARCHITECTURE 35.6): 4 or more decimals become `422 TOO_MANY_DECIMALS`; no shipped rate has more than 3 (check `company-setup/ca-tax/tax-rates.json`). `recoverablePercent` stays at 2. Note it in `CLIENT_UPDATES.md`; the client needs no change. Worth a look at the same time: any other `percent` field holding rates with more than 2 decimals and no declared scale. |
| Store account title | A store account's record is titled by its id ("Store account 1"): `/meta` gives `storeAccount` `title: "id"`, no `subtitle`. **Ask:** `title: "userId"`, `subtitle: "siteId"`; the client already shows a reference title by its `_refs` title (`STORE_MTL`), no client change. |
| Store account session on a till | A till signs in as its store account, whose session ends after 8 h idle or 7 days at most (`auth.session.idleTimeout`, `maxLifetime`). Overnight it ends; "Stay signed in" keeps a token that is dead by morning, so the till opens on the sign-in form and asks for the store account's password, which cashiers should not hold. Using the POS token keeps the account session alive only while someone works. **Ask:** a store account's session opened from a paired workstation of its store (a valid `X-Device-Key` at `POST /auth/login`) lasts as long as the pairing: no idle end and a long lifetime (e.g. 90 days), and ends at once when the workstation is unpaired, paired again or disabled, the store account is disabled or the user loses access to the company. The POS session keeps its own 30 min idle timeout. Give the session's real limits in the login and `GET /auth/session` answers (`expiresAt`, `idleTimeoutSeconds` null for none), so the client can say when the store password will next be needed. Alternative, if a longer session is unwanted: `POST /auth/device-login` with the device key alone, opening the session of the store account of the workstation's store (needs one store account per store, or one named on the workstation). Note it in `CLIENT_UPDATES.md`. The client needs no change for the first form: "Stay signed in" already keeps and restores the token. |
| Who is a store account | The client offers "Point of sale" on any user signed in on a workstation standing in a store; a manager signed in there with their own account gets `403 NOT_A_STORE_ACCOUNT` at the PIN. **Ask:** in the login and `GET /auth/session` answers, per company in `companies[]`, `storeAccount: { siteId }` when the user is an enabled store account there (absent otherwise). The client then shows the entry only to a store account on a workstation of that store, and opens a store account's sign-in on the POS. A hint only: `POST /pos/sign-in` still checks it. Note it in `CLIENT_UPDATES.md`. |
| Attachments / notes | The planned `ATTACHMENTS` / `NOTES` tabs, with upload through `files/`. |
| Action answers another resource | Since 2026-12-15, `POST /sales/invoices/{id}/post` answers the posted invoice, a record of `postedSalesInvoice` (same id), and the draft is `404` from then on. Nothing in `/meta` or the answer says so: `RecordView`'s `actionDone` sees a body with the record's own id and `_meta`, takes it as the draft's new state, and the next read or autosave of that card fails with `404`. The client must not hard-code that `post` on `salesInvoice` leads to `postedSalesInvoice`. **Ask:** on a record action in `/meta` (`MetaAction`), `"answers": { "resource": "postedSalesInvoice", "replaces": true }` when its answer is a record of another resource: `resource` the answer's resource key; `replaces: true` when the record the action ran on is gone afterwards (the draft), false or absent when it stays (a reversal would keep its original). Absent `answers`: the answer is a record of the action's own resource, as today. **Rule to state in the docs, which the client applies as written:** with `replaces`, the client closes the record's card (dropping its cached copy, no save attempted) and opens the answer on `answers.resource` in its place, seeding it with the body; without it, the answer opens over the record. Bulk actions need nothing: their `BulkResult` carries ids, and the list refreshes. Declare it on `post` (`salesInvoice`); check the other actions for the same case (a credit note's post is the same action). Note it in `CLIENT_UPDATES.md`. |
| Lookups narrowed by the record | A field's `lookup` takes fixed values only (`where: [{field, value}]`, 2026-12-08), and only on string fields; report and action parameters can already narrow by another input (`{field, param}`). Two fields need the record's own values: a credit note line's `creditedLineId` (a plain id box today; CLIENT_UPDATES 2026-12-14 and 2026-12-17 point at `GET /sales/posted-invoices/{id}/creditable-lines`), to pick among the lines of the header's `creditedInvoiceId`; and a register's `workstationId`, among the workstations of its store's site (today `WORKSTATION_OF_ANOTHER_STORE` after the fact). The client must not build a picker per field on a hand-written route. **Ask, one platform feature:** 1. A `where` condition `{field, from}` on resource fields and collection columns: `from` a path in the record being edited (`creditedInvoiceId` the header's; `$row.x` the same line's field), its current value; while it is empty, the picker is not offered (the field stays a plain input). 2. Lookups on id fields too (`field` the target's `id`), the picker filling the id and showing the target's title, as a reference picker does. 3. Optional `columns: [...]` (field names of the target) for the picker to show beside the title. **For `creditedLineId`:** posted invoice lines as a read-only resource (e.g. `postedSalesInvoiceLine`, permission `sales.invoice.read`) with what `creditable-lines` answers per line: `remaining` and `creditableTotal`; then `lookup: { resource: "postedSalesInvoiceLine", field: "id", where: [{ field: "invoiceId", from: "creditedInvoiceId" }], columns: ["lineNo", "productId", "description", "remaining", "creditableTotal"] }`. **For `posRegister.workstationId`:** `where: [{ field: "siteId", from: "storeId.siteId" }]` or whatever path names the store's site. **Rule to state in the docs:** the server checks the value on save as before; a lookup only helps pick. Note it in `CLIENT_UPDATES.md` with the fields it was declared on. |
| Register entry links | A sales register entry's `links` collection (`salesRegisterLink`: `kind`, `targetId`, `targetNo`) opens nothing: no column has a `drillDown`, so the user reads `INV-000012` and has to find it by hand. CLIENT_UPDATES 2026-12-15 asks the client to open each link on its document; the client must not map `kind` to a resource itself. The record link already has the form for it (API_GUIDE 11, "Links"). **Ask:** on `salesRegisterLink.targetNo`, `"drillDown": { "record": { "by": { "row": "kind" }, "resources": { "INVOICE": "postedSalesInvoice", "CREDIT_NOTE": "postedSalesInvoice", "GL_ENTRY": "glJournalEntry", "CUSTOMER_LEDGER_ENTRY": "customerLedgerEntry" } }, "id": { "row": "targetId" } }`, each resource only for callers who can read it (a kind left out leads nowhere), and `STORED_VALUE_ENTRY` added when that resource exists. Worth a look at the same time: the customer ledger entry's `sourceNo` by `sourceType` (`SALES_INVOICE` on `postedSalesInvoice`, `POS_TRANSACTION` on `posTransaction`). Note it in `CLIENT_UPDATES.md`. The client follows field drill-downs in lists and record fields; a collection grid's read-only cell may need the same (client side, small). |
