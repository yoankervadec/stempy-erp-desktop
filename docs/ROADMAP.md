# Roadmap

What is left to build. Done work leaves this file (git history and the code keep it);
update it as items land or plans change.

## POS server asks

What the POS (`client/src/pos/`) needs from `../stempy-erp-server`, most pressing first. Apart from
"Server asks" at the end of this file, which holds everything else. As there: write the
full spec in the server's ARCHITECTURE.md when one is picked up, note it in
`docs/CLIENT_UPDATES.md`, and a delivered ask leaves this table.

| For | Ask |
|---|---|
| A new customer | A cashier cannot create a customer: `GET /pos/customers` only finds them. **Ask:** `POST /pos/customers` on a POS token (its own POS permission, or an approval), with the few fields asked at a counter (name, phone, email, language, address), the rest from the store's defaults; the answer a row as the search gives. Say when the phone or email is already someone's, so the cashier picks that one instead of a double. |
| A customer's profile | The till shows the cart's customer in the cart's place (`CustomerProfile` in `client/src/pos/lists.tsx`), read only: `GET /pos/customers` gives a name, number, phone and city, and nothing on a POS token changes a customer. **Ask:** `GET /pos/customers/{id}` with what a counter asks (name, contact name, phone, email, language, the address) and `version`; `PATCH /pos/customers/{id}` with `version` and the changed fields (its own POS permission, or an approval; the usual `409 VERSION_CONFLICT` and field errors), never the credit limit, terms, tax exemption or notes. Say in `GET` whether this customer may be edited (the store's walk-in may not). |
| The customer's details on an order | Once an order is taken, correcting its customer's details changes that order only, never the profile (decided 2026-12-24). Today an order keeps a delivery address and a `customerId`, no name, phone or email of its own. **Ask:** a customer order takes a copy of the customer's name, contact, phone, email and address when it completes, answers them, prints them, and lets them (and a delivery's address) be changed on an open order without a change cart, in its history. Say what a changed delivery province does to its taxes. |
| Card payments on the terminal (Moneris) | The till has one "Credit/debit" button on a mock (`MOCK_CARD` in `client/src/pos/payPanes.tsx`): nothing is charged, and `MOCK` / `0000` are sent because `POST /pos/carts/{id}/payments` requires `reference` and `cardLast4` with a card. **Ask:** stage 2 of ARCHITECTURE 33.5 (`CardTerminal`, a Moneris adapter): the server sends the amount to the terminal paired with the register (the workstation's `paymentTerminalId`) and keeps the result. The till sends the amount only; `reference` and `cardLast4` become the server's, refused from the till on a register with a terminal. **The wait:** a card takes longer than a request should, so the payment is answered at once as pending, with a route to read it until it is approved, declined (with the reason to show), cancelled or timed out, and one to cancel it. Only an approved payment counts in `checkout`; while one is pending the cart cannot change, complete or take another payment. The same `Idempotency-Key` never charges twice, and a till or server that restarts finds the pending payment again and asks the terminal what became of it. **Refunds and voids** go through the terminal too: a void the terminal refuses leaves the payment approved. **Which card:** no card tender is chosen at the till, so the server records the one the terminal read (Visa, Interac...), or a single one: to decide, as the closing count asks for each. To decide too: what a register without a terminal, or with one that is down, may do (the standalone entry of stage 1, perhaps with an approval). |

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

- [ ] The till (2026-12-23), beyond `e2e/pos-sale.spec.ts`: a real receipt printer and its
      drawer kick on a completed sale, a paid in or out, a no sale, the opening and the
      closing count, the X and Z on paper; the category buttons (the dev data has too few);
      a scan and a held cart needing an approval (a price dropped since the discount); a printer that fails (the receipt on screen, "Try
      again"); a real scanner in quick bursts; a touch screen; a cheque over the limit and
      a payment on account over the credit limit, each approved; a late return; a
      register without a cash drawer (`POS-01`); two tills on one held cart; on Windows.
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
      till (the prompt comes back by itself about 30 s later, and on waking a computer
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

## POS

Always online, several stores, macOS and Windows. The till is at `/pos`
(`client/src/pos/Till.tsx`): open and close with a count, X / Z on paper, cash drop, paid in and out by reason, no sale
(slips, the drawer's kick);
scan or search (price, stock here and elsewhere, categories), quantity, price, discounts, note, customer; hold and resume, void;
split payments, change, receipt, copy, gift receipt; returns with a receipt; a
supervisor's approval; connection lost. `client/src/pos/draft/` (route `/pos/draft`, sample data)
is the agreed layout for what is not built yet; each piece leaves it as it lands, the
folder goes with the last one.

**Client, next slices** (the server has them, API_GUIDE 13q to 13y)
- [ ] Post-void of a receipt; returns without a receipt.
- [ ] Price adjustments and past prices.
- [ ] Payments on a customer's account.
- [ ] Tax exemption on a cart; the salesperson of a sale.
- [ ] Customer orders: pickup, delivery, deposits, changes. The quantity of an order's line never changes
      (`isQuantityFixed`, `replacesOrderLineId`); its customer's details, on the order only (POS server asks).
- [ ] Quotes.
- [ ] A new customer from the till, and editing the cart's customer from their profile (POS server asks).
- [ ] Gift cards and store credit (the server refuses them today: `TENDER_NOT_SUPPORTED`).
- [ ] Kiosk mode: its own window, full screen, no menu bar.

**Hardware (main process, both OSes)**
- Barcode scanner as keyboard wedge (fast keystrokes ending in Enter, detected globally
  on the POS screen); HID / serial later if needed.
- Receipt printer: ESC/POS over the network (port 9100) first, it avoids USB drivers on
  both OSes; cash drawer kicked through the printer.
- Customer display: a second window on the second screen.
- Payment terminal: semi-integrated (the ERP sends the amount, the terminal handles the
  card; no card data in the app). Moneris (decided 2026-12-24).
  Until then the till has one "Credit/debit" button, taken as the first enabled card tender,
  and a mock (`MOCK_CARD` in `client/src/pos/payPanes.tsx`): nothing is charged, and
  `MOCK` / `0000` are recorded because the server requires `reference` and `cardLast4`
  with a card. Remove it before a real sale.
- Later: scale, label printer.

## Server asks

What the client needs from `../stempy-erp-server`, the POS apart ("POS server asks", at the top). Write the full spec in the server's
ARCHITECTURE.md when one is picked up; a delivered ask leaves this table (the server
notes it in its `docs/CLIENT_UPDATES.md`).

| For | Ask |
|---|---|
| Journal entry form | The manual entry (`POST /gl/journal-entries`) described in `/meta`, so the client's override renders it without its own texts, rules or permission check. On the `glJournalEntry` resource, only when the caller holds `gl.journal.post`: `"customCreate": { "name": "manualEntry", "label": "New entry", "fields": [MetaParam...], "lines": { "name": "lines", "min": 2, "max": 1000, "columns": [MetaParam...], "dimensions": true }, "calculate": true, "texts": {...} }`. `label` is the list's button (absent `customCreate`: no button). `fields`: `postingDate` (date, required), `description` (string, 255), in the MetaParam format of actions. `lines.columns`: `accountNo` (string, required, with a `lookup` on `glAccount` / `accountNo` and `where` `isHeading` false, `manualPosting` true, `isEnabled` true), `description`, `debit` and `credit` (decimal, `format: money`, `scale` of the company's currency). `dimensions: true`: each line takes a `dimensions` map; the client adds one column per enabled `glDimension`, its values picked with the same lookup as the reports' (`glDimensionValue` / `code` where `dimension.code` is the column's). **`POST /gl/journal-entries/calculate`** with the same body as the post: never posts, answers `{ "currency", "totalDebit", "totalCredit", "difference" }` (decimal strings) and the 422 the post would give (`UNBALANCED`, `HEADING_ACCOUNT`, `DIMENSION_REQUIRED`... with `lines[i].field` paths), so the form shows totals and problems before Post (debounced, like documents). `texts`, in the user's language: `post` ("Post"), `totalDebit`, `totalCredit`, `difference`, `dimensions`, `addLine`, `confirm` ("Post this entry of {total} dated {postingDate}?": the client puts in the total and date, formatted), `posted` ("Entry {entryNo} posted"). After a post, the client opens the answered entry (its `id`) in the record modal. |
| Email a PDF | Send a printable record (`can.print`) by email from the server: e.g. `POST {path}/{id}/email { to, cc?, subject?, message?, language? }`, the PDF attached, defaults (the customer's address, a subject and message in the printout's language) from `GET {path}/{id}/email/new`; `/meta` says which resources can (`can.email`). |
| Scan quantity | A scan into a product picker gives a `quantity` (`GET /masterdata/products/lookup`: units per scan, 12 for a case barcode, 1 for a product number), but nothing says where it goes, so the client drops it and the line is refused with `quantity: REQUIRED` until one is typed. The client must not guess a column name. Two things in `/meta`, both ignored by older clients. **1. On the target resource**, how to look a code up, so `codeLookup.ts` (the client's hard-coded route) can go: on `product`, `"codeLookup": { "path": "/masterdata/products/lookup", "param": "code", "idField": "productId", "quantityField": "quantity" }` (what to call and which keys of the answer are the record's id and the units per scan); only for callers who can read the resource, absent on resources without one. **2. On each reference field or collection column whose picker takes a scan with a quantity**, the field of the same row that receives it: `"scanQuantity": "quantity"` on `salesInvoiceLine.productId`, and on every other line that has a product and a quantity (inventory journal lines, credit notes; not price change lines, which have none). Absent: the scan's quantity is not used. **Rule to state in the docs, which the client applies as written:** the client puts the scan's quantity in that field only when the field is empty; a quantity already there (typed, or from an earlier scan) is left as is. The value is the decimal string from the answer, sent as it is; the server checks it on save as any typed quantity. Note it in `CLIENT_UPDATES.md` with the field list. |
| Tax rate scale | `/meta` gives `taxRate.rate` `scale: 2`, but the `ca-tax` profile's `QST_9_975` is 9.975 %: the field declares no scale, so `MetaRoutes` sends `DEFAULT_SCALE` (2). The client shows it as 9.975 % anyway (a value's significant decimals are never cut, `platform/format.ts`), but a scale of 2 says that two decimals is what the field holds, and an input or a column sized by it is wrong for Quebec. **Ask:** declare `.scale(3)` on `TaxRate.RATE` (`modules/tax/TaxRate.java`), so `/meta` gives `scale: 3` and a rate shows as `9.975 %`, `5.000 %`. The rule narrows with it (ARCHITECTURE 35.6): 4 or more decimals become `422 TOO_MANY_DECIMALS`; no shipped rate has more than 3 (check `company-setup/ca-tax/tax-rates.json`). `recoverablePercent` stays at 2. Note it in `CLIENT_UPDATES.md`; the client needs no change. Worth a look at the same time: any other `percent` field holding rates with more than 2 decimals and no declared scale. |
| Attachments / notes | The planned `ATTACHMENTS` / `NOTES` tabs, with upload through `files/`. |
| Action answers another resource | Since 2026-12-15, `POST /sales/invoices/{id}/post` answers the posted invoice, a record of `postedSalesInvoice` (same id), and the draft is `404` from then on. Nothing in `/meta` or the answer says so: `RecordView`'s `actionDone` sees a body with the record's own id and `_meta`, takes it as the draft's new state, and the next read or autosave of that card fails with `404`. The client must not hard-code that `post` on `salesInvoice` leads to `postedSalesInvoice`. **Ask:** on a record action in `/meta` (`MetaAction`), `"answers": { "resource": "postedSalesInvoice", "replaces": true }` when its answer is a record of another resource: `resource` the answer's resource key; `replaces: true` when the record the action ran on is gone afterwards (the draft), false or absent when it stays (a reversal would keep its original). Absent `answers`: the answer is a record of the action's own resource, as today. **Rule to state in the docs, which the client applies as written:** with `replaces`, the client closes the record's card (dropping its cached copy, no save attempted) and opens the answer on `answers.resource` in its place, seeding it with the body; without it, the answer opens over the record. Bulk actions need nothing: their `BulkResult` carries ids, and the list refreshes. Declare it on `post` (`salesInvoice`); check the other actions for the same case (a credit note's post is the same action). Note it in `CLIENT_UPDATES.md`. |
| Lookups narrowed by the record | A field's `lookup` takes fixed values only (`where: [{field, value}]`, 2026-12-08), and only on string fields; report and action parameters can already narrow by another input (`{field, param}`). Two fields need the record's own values: a credit note line's `creditedLineId` (a plain id box today; CLIENT_UPDATES 2026-12-14 and 2026-12-17 point at `GET /sales/posted-invoices/{id}/creditable-lines`), to pick among the lines of the header's `creditedInvoiceId`; and a register's `workstationId`, among the workstations of its store's site (today `WORKSTATION_OF_ANOTHER_STORE` after the fact). The client must not build a picker per field on a hand-written route. **Ask, one platform feature:** 1. A `where` condition `{field, from}` on resource fields and collection columns: `from` a path in the record being edited (`creditedInvoiceId` the header's; `$row.x` the same line's field), its current value; while it is empty, the picker is not offered (the field stays a plain input). 2. Lookups on id fields too (`field` the target's `id`), the picker filling the id and showing the target's title, as a reference picker does. 3. Optional `columns: [...]` (field names of the target) for the picker to show beside the title. **For `creditedLineId`:** posted invoice lines as a read-only resource (e.g. `postedSalesInvoiceLine`, permission `sales.invoice.read`) with what `creditable-lines` answers per line: `remaining` and `creditableTotal`; then `lookup: { resource: "postedSalesInvoiceLine", field: "id", where: [{ field: "invoiceId", from: "creditedInvoiceId" }], columns: ["lineNo", "productId", "description", "remaining", "creditableTotal"] }`. **For `posRegister.workstationId`:** `where: [{ field: "siteId", from: "storeId.siteId" }]` or whatever path names the store's site. **Rule to state in the docs:** the server checks the value on save as before; a lookup only helps pick. Note it in `CLIENT_UPDATES.md` with the fields it was declared on. |
| Register entry links | A sales register entry's `links` collection (`salesRegisterLink`: `kind`, `targetId`, `targetNo`) opens nothing: no column has a `drillDown`, so the user reads `INV-000012` and has to find it by hand. CLIENT_UPDATES 2026-12-15 asks the client to open each link on its document; the client must not map `kind` to a resource itself. The record link already has the form for it (API_GUIDE 11, "Links"). **Ask:** on `salesRegisterLink.targetNo`, `"drillDown": { "record": { "by": { "row": "kind" }, "resources": { "INVOICE": "postedSalesInvoice", "CREDIT_NOTE": "postedSalesInvoice", "GL_ENTRY": "glJournalEntry", "CUSTOMER_LEDGER_ENTRY": "customerLedgerEntry" } }, "id": { "row": "targetId" } }`, each resource only for callers who can read it (a kind left out leads nowhere), and `STORED_VALUE_ENTRY` added when that resource exists. Worth a look at the same time: the customer ledger entry's `sourceNo` by `sourceType` (`SALES_INVOICE` on `postedSalesInvoice`, `POS_TRANSACTION` on `posTransaction`). Note it in `CLIENT_UPDATES.md`. The client follows field drill-downs in lists and record fields; a collection grid's read-only cell may need the same (client side, small). |
