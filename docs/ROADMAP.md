# Roadmap

What is left to build. Done work leaves this file (git history and the code keep it);
update it as items land or plans change.

## Next: app foundations

How the app handles things, not business features. Decided 2026-12-11 to do these
next, one session each, before new business screens. Each is cheaper now than once
there are more screens, more installs and real data. 1 (error boundaries) is done.
3 and 4 are decided and wait on the server (Server asks: Workstations, Session
restore, PIN sign-in); their client side is built when those land. 2 waits (decided
2026-12-11); 5 to 8 need no server.

- [ ] **2. Minimum client version.** `/meta.apiVersion` above `SUPPORTED_API_VERSION`
      blocks a client too old for a breaking change (`shell/UpdateRequired.tsx`), but
      nothing says "this server needs client 1.0.3 or later" without one. Server ask: a
      minimum client version (e.g. `/meta.minClientVersion`, or a header on every
      answer); the client compares it with its own version and shows the same update
      screen, with the updater's "Update now" (`src/main/updater.ts`). Write the ask in
      "Server asks", then build the client side to it.
- [ ] **3. Where settings live.** Decided 2026-12-11: on the server, as far as it can
      go. Three layers: the user's (`/auth/me/preferences`, docs/PREFERENCES_API.md),
      the company's (server resources), and each computer's, which is **also a server
      resource**: a `workstation` row per computer (its printers, cash drawer, customer
      display, payment terminal), drawn by the generic screens, set up centrally,
      audited, kept when a computer is replaced. See "Workstations" in Server asks.
      The computer keeps only what the server cannot hold:
      - `machine.json` in the app's data folder (done 2026-12-11, `src/main/machine.ts`):
        the server address (moved from `server.json`) and an `installId` (shown in
        Copy Diagnostics).
      - The device keys from pairing, one per server and company, encrypted with
        `safeStorage` (a credential: never in the renderer, never in the log or
        diagnostics). Sent as `X-Device-Key` on that company's requests. Waits on the
        ask: a later `machine.json` version, read by this one without loss.
      - Window positions (`window-state.json`, a cache, not a setting).
      Client side, once the ask lands: pairing ("Pair this computer" on a workstation,
      an override: the client adds `installId`, the host name and its version to the
      body), "This computer" in the user menu (`GET .../current`: the paired row, or
      none), the key dropped on `DEVICE_NOT_PAIRED`.
- [ ] **4. Session model.** Decided 2026-12-11:
      - **Stay signed in**: a checkbox on the sign-in form, off by default. Ticked, the
        token is kept across restarts, encrypted with `safeStorage` (the OS keychain /
        DPAPI) in `session.json` beside `machine.json`, one per server; never written
        when `safeStorage` is unavailable, never on a register (a workstation with a
        register, item 3). Dropped on sign-out, on any 401 and when the server is
        changed. The server's lifetime stands (8 h idle, 7 days at most): it mostly
        spares a sign-in after an update, a crash or a reopen during the day. At launch:
        the stored token, then `GET /auth/session` ("Session restore" in Server asks)
        for the user and companies; a 401 shows the sign-in form. Decided 2026-12-11
        to wait for the ask rather than keep a copy of the session info meanwhile.
      - **Cashiers switch by PIN** on a register: a PIN signs in to a **full session**
        (what the user's roles allow, as a password would), but only from a paired,
        enabled workstation that is a register ("PIN sign-in" in Server asks). The
        register's screen offers user number and PIN, "Switch cashier" ends the current
        session and asks again; the sign-in form keeps the password for everywhere
        else. Built with the POS screens, on the ask.
      - CLAUDE.md, Security, already allows the keychain for "stay signed in".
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
- [ ] **Administration: create a company** (CLIENT_UPDATES 2026-12-11, API_GUIDE 12b). In
      the SYSTEM company only (plain routes, not `/meta` resources): the setup profiles to
      offer (`GET /system/setup-profiles`, `base` always applied), `POST /system/companies`,
      `POST /system/companies/{id}/apply-profiles` (show what it skipped), then
      `assign-role` for its first administrator. The session's company list comes from the
      login, so a new company shows after signing in again unless the server adds a route.
- [ ] **Access across companies** in the members screen: `POST /access/users/{id}/assign-role`
      (one role in several companies) and `copy-access` (API_GUIDE 12, "Across companies").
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
- [ ] **Scan quantity**: a scan into a line's product fills its empty quantity with the
      scan's units (`scanQuantity`), and the code lookup comes from `/meta`
      (`codeLookup`) instead of `overrides/codeLookup.ts`.

## To check by hand

- [ ] The approval dialog beyond `e2e/approval.spec.ts` (an invoice discount on a stored
      draft): a line discounted in the grid, a new invoice above the limit created once
      approved. "My PIN" in the user menu sets and removes a PIN.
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
| Scan quantity | A scan into a product picker gives a `quantity` (`GET /masterdata/products/lookup`: units per scan, 12 for a case barcode, 1 for a product number), but nothing says where it goes, so the client drops it and the line is refused with `quantity: REQUIRED` until one is typed. The client must not guess a column name. Two things in `/meta`, both ignored by older clients. **1. On the target resource**, how to look a code up, so `codeLookup.ts` (the client's hard-coded route) can go: on `product`, `"codeLookup": { "path": "/masterdata/products/lookup", "param": "code", "idField": "productId", "quantityField": "quantity" }` (what to call and which keys of the answer are the record's id and the units per scan); only for callers who can read the resource, absent on resources without one. **2. On each reference field or collection column whose picker takes a scan with a quantity**, the field of the same row that receives it: `"scanQuantity": "quantity"` on `salesInvoiceLine.productId`, and on every other line that has a product and a quantity (inventory journal lines, credit notes; not price change lines, which have none). Absent: the scan's quantity is not used. **Rule to state in the docs, which the client applies as written:** the client puts the scan's quantity in that field only when the field is empty; a quantity already there (typed, or from an earlier scan) is left as is. The value is the decimal string from the answer, sent as it is; the server checks it on save as any typed quantity. Note it in `CLIENT_UPDATES.md` with the field list. |
| Tax rate scale | `/meta` gives `taxRate.rate` `scale: 2`, but the `ca-tax` profile's `QST_9_975` is 9.975 %: the field declares no scale, so `MetaRoutes` sends `DEFAULT_SCALE` (2). The client shows it as 9.975 % anyway (a value's significant decimals are never cut, `platform/format.ts`), but a scale of 2 says that two decimals is what the field holds, and an input or a column sized by it is wrong for Quebec. **Ask:** declare `.scale(3)` on `TaxRate.RATE` (`modules/tax/TaxRate.java`), so `/meta` gives `scale: 3` and a rate shows as `9.975 %`, `5.000 %`. The rule narrows with it (ARCHITECTURE 35.6): 4 or more decimals become `422 TOO_MANY_DECIMALS`; no shipped rate has more than 3 (check `company-setup/ca-tax/tax-rates.json`). `recoverablePercent` stays at 2. Note it in `CLIENT_UPDATES.md`; the client needs no change. Worth a look at the same time: any other `percent` field holding rates with more than 2 decimals and no declared scale. |
| Workstations | Decided 2026-12-11: a computer's settings live on the server, the computer holds only an id and a key (ROADMAP item 3). **Resource** `workstation`, company-scoped (`403 SYSTEM_COMPANY` in the SYSTEM company), e.g. `/devices/workstations`, in `/meta` like any resource (list, card, history, permissions `devices.workstation.*`), `enabledField: isEnabled`. **Fields:** `code` (string 20, unique in the company), `description`, `isEnabled`; peripherals, each optional: `receiptPrinterAddress` (host or host:port, ESC/POS over TCP, port 9100 by default), `receiptPrinterWidth` (enum: 58 / 80 mm), `cashDrawer` (enum: none, through the receipt printer), `customerDisplay` (boolean: a second window on a second screen), `paymentTerminalAddress` and `paymentTerminalId` (strings until a processor is picked; its credentials never here, see below), `labelPrinterAddress`. A store reference joins when stores exist (POS ask). **This replaces ARCHITECTURE 33.2's register pairing** (`POST /pos/registers/{id}/pair`) and its "hardware is the client's": a register gets a `workstationId` (unique: one register per workstation) and the POS checks that workstation's key instead of a register secret; the hardware's settings live on the workstation, the client still drives it. Pairing covers back-office computers too (no register). **Read only, filled by the server:** `paired` (boolean), `pairedAt`, `pairedHost` (the computer's name), `pairedPlatform` (`mac` / `win`), `clientVersion`, `lastSeenAt` (updated at most every few minutes). **Pairing**, run on the computer being paired: `POST {path}/{id}/pair { installId, host, platform, clientVersion }`, permission `devices.workstation.pair`, with the row's `version`. Answers `{ deviceKey, workstation }`: `deviceKey` 256-bit random, shown this once, stored as SHA-256 (as session tokens). Pairing a paired row replaces its key (the old computer is unpaired); pairing another row from the same `installId` unpairs the first (one row per install and company). In `_meta.actions` as `pair` (label, `confirm` text naming the row, and when paired "this replaces the pairing with {pairedHost}"), no `params`: the client fills the body itself, an override. `POST {path}/{id}/unpair` (an ordinary action, from any computer): drops the key. Both audited. **Identifying:** the client sends `X-Device-Key` on that company's requests once paired. `GET {path}/current`: the row this key is paired to (with `_meta`), or `404 DEVICE_NOT_PAIRED` for no key, an unknown or a revoked one (the client then drops its key). Elsewhere a missing or wrong key is ignored; routes that will need a device (POS sale, PIN sign-in, register sessions) answer `403 DEVICE_NOT_PAIRED`. The key is a device credential, not a user's: it never signs anyone in by itself. Later (item 4, POS): PIN sign-in requires a paired, enabled workstation; posted sales, register sessions and approvals record the `workstationId`. **Payment credentials** (merchant id, API keys) stay on the server, in a company setup or a secret store, and ideally the server talks to the processor; nothing secret in a workstation's fields or `/meta`. Note it in `CLIENT_UPDATES.md` with the header, the error codes and the `pair` body. |
| Attachments / notes | The planned `ATTACHMENTS` / `NOTES` tabs, with upload through `files/`. |
| Session restore | "Stay signed in" (ROADMAP item 4) keeps the token across restarts, but the user and the companies come only in the login answer. **Ask:** `GET /auth/session`, signed in is enough (no company): the login answer without `token`: `{ expiresAt, idleTimeoutSeconds, user, companies, defaultCompanyId, language }`, in the same shapes. A `401` for an ended session as everywhere. It also lets the client show a company added since the sign-in (12b) without signing in again. Note it in `CLIENT_UPDATES.md`. |
| PIN sign-in | Decided 2026-12-11 (ROADMAP item 4): a cashier signs in by user number and PIN on a register, to a **full session** (the user's roles, as a password gives), and only there. **Ask:** `POST /auth/pin-login { userNo, pin }` with `X-Device-Key` (Workstations ask): answers as `POST /auth/login`. Refused unless the key is a paired, enabled workstation that has an enabled register (`403 DEVICE_NOT_PAIRED`, `403 NOT_A_REGISTER`), and unless the user may sell in that workstation's company (`pos.sale`, ARCHITECTURE 33.3), else `401 INVALID_CREDENTIALS` as for a wrong PIN (no hint which). Throttled per user number (as approvals: 5 in 15 minutes, `429 LOGIN_RATE_LIMITED`) and per workstation, so one till can't be used to try many users' PINs. The session records it was opened by PIN and on which workstation (audit, the sessions list), and starts in the workstation's company. A user without a PIN can't use it. Note it in `CLIENT_UPDATES.md`. |
| POS | Stores, and registers (a role or a reference on a `workstation`, see Workstations); register sessions (open, drop, count, close, X / Z); tenders; a POS sale endpoint taking an `Idempotency-Key`; PIN sign-in per register (its own ask above); manager override (a one-action elevation by a supervisor's PIN, audited). Needs inventory and payments first. |
