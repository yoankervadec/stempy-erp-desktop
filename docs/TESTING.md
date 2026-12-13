# Testing

Two kinds of tests. Run the unit tests before every merge; run the end-to-end
tests when a change touches screens, keyboard paths or saving.

## Unit tests (Vitest)

```bash
npm test            # once
npm run test:watch  # while working
```

Next to the code as `*.test.ts` (config: `vitest.config.mts`, jsdom). They cover
the client's own logic, where a mistake would be silent:

| File | What it guards |
|---|---|
| `grid/clipboard.test.ts` | copy formats: HTML table, tab-separated text, numbers for spreadsheets |
| `record/linePaste.test.ts` | spreadsheet paste: TSV parsing, numbers in English and French formats |
| `record/values.test.ts` | what a save sends: changed fields only, lines by id, trailing empty lines left out, json as JSON, a field hidden by `visibleWhen` never sent (the server clears it) |
| `platform/links.test.ts` | deep links: what is a link, round trips |
| `platform/format.test.ts` | formatting: counts ("10 000+"), exact decimals, money (a row's currency or a report's code), dates never shifted by the time zone |
| `api/bulk.test.ts` | actions on selected rows: batches of at most `max`, the ids a bulk print left out (`X-Skipped-Ids`) |
| `platform/drillDown.test.ts` | links: values from the row, the run or constants, `unless`, a record by its type, a report run only once its required parameters are set, a list's filter in its route |
| `record/sections.test.ts` | field importance: additional fields behind "Show more" in the section's order, the remembered collapsed sections |
| `screens/homeLayout.test.ts` | the Role Center as arranged: cues and KPIs hidden, cues moved within their module (kept when the server adds one), "10 000+" and uncounted cues |
| `platform/timeZone.test.ts` | moments in the user's zone (`/auth/me`), not the machine's: wall time both ways, clock changes, a day's start, today |
| `platform/unsaved.test.ts` | the unsaved-changes guard: saved first, asked once, given up only on yes |
| `report/presets.test.ts` | report presets: per company, unreadable or stale values dropped, compared exactly |
| `fields/paramLookup.test.ts` | param pickers: the conditions narrowing them, dependent params emptied |
| `platform/useAutosave.test.ts` | autosave timing: debounce, one write at a time, refused changes not resent |
| `platform/hotkeys.test.ts` | back / forward keys per system |
| `list/filterExpression.test.ts` | typed filters: reading, dates, the conditions sent, lookups, guided filters written back as text |
| `platform/diagnostics.test.ts` | which errors offer "Copy details", the note an error gives |
| `src/main/fileName.test.ts` | an export's file name from Content-Disposition: UTF-8 first, never a folder |
| `src/main/log.test.ts` | the log file: line format, rotation to two files, failed requests kept |
| `src/main/machineFile.test.ts` | `machine.json`: a version 1 file read as version 2 without loss, a newer version's keys kept, device keys found only for their server and company, unreadable ones dropped |
| `src/main/sessionFile.test.ts` | `session.json`: a token kept per server, the POS token only beside the account's and dropped with it, a later version's keys kept, unreadable ones left out |
| `src/main/posSession.test.ts` | the token a request goes with (`pos: true`: the POS session's, with its company and `X-Device-Key`, never the account's), what a 401 ends (a POS request: the POS session only), the sign-in's `INVALID_CREDENTIALS`, the POS session the renderer sees (no token), when the idle check runs, which writes read this computer's workstation again |
| `src/main/http.test.ts` | `X-Device-Key`: sent only with its company, never set by the renderer |

Shared fixtures (fields, a document resource, rows, the OS locale) are in
`client/src/test/fixtures.ts`.

## End-to-end tests (Playwright, Electron)

```bash
export STEMPY_E2E_USER=ADMIN
export STEMPY_E2E_PASSWORD=...        # never in a file of the repository
npm run test:e2e                      # builds, then runs e2e/

STEMPY_E2E_WRITE=1 npm run test:e2e   # also the tests that write (and undo)
```

- **Sample data**: a dev database made from the setup profiles holds none. Fill the
  working company with `python3 scripts/seed-dev-data.py [company id]` (the same
  `STEMPY_E2E_USER` / `STEMPY_E2E_PASSWORD`, the server from `.env`): the customers,
  products, fiscal year and invoices the tests below read. Run again, it adds nothing.
- They launch the built app and sign in against the server the build points at
  (`MAIN_VITE_SERVER_URL` in `.env`). Without credentials, or with the server
  unreachable, every test is skipped, never failed.
- Half a setup fails the whole run before any test (`e2e/globalSetup.ts`): a user
  without a password or the other way round, `STEMPY_E2E_WRITE` other than `1` or
  without credentials, and any `STEMPY_` variable the tests do not read (a typo
  such as `STEMPY_2E2_PASSWORD` would otherwise skip nearly everything and pass).
- `e2e/smoke.spec.ts` is read-only: sign-in and menu, a list with selection and
  copy, a record and a stacked reference, a report with totals in its currency, a
  report param's picker, back / forward, a pasted deep link. It needs the dev data (customers, invoices, GL postings).
- `e2e/bulk.spec.ts` is read-only: bulk actions disabled without a selection, posting
  two invoices already posted (both refused, each named), two invoices printed as one
  PDF in the preview window. Needs two posted invoices and the PDF service.
- `e2e/drilldown.spec.ts` is read-only: trial balance row to account ledger, ledger
  line to journal entry and to its source invoice, an invoice's Navigate (counted) to
  its journal entries, a journal entry's source no. to its document, a figure to the
  list it counts. Needs posted invoices on the receivables account 1200 in 2026.
- `e2e/rolecenter.spec.ts` is read-only: a cue's count and the filtered list it
  opens (its footer counting the same total), a KPI in its currency, a cue unticked in Customize home and ticked again, a
  customer's FactBoxes (sales figures, latest invoices, "See all"). Needs open GL
  periods and a customer with posted invoices.
- `e2e/sections.spec.ts` is read-only: on a posted invoice, "Show more" and "Show less"
  in Bill to, the Posting section collapsed (its status in the heading, remembered on
  the next invoice) and opened again. It leaves the user's preference as it found it.
- `e2e/scheduler.spec.ts` reads the install-wide schedules (the `schedule` resource in
  the SYSTEM company) on the generic list, shows a
  cron schedule without its interval field (`visibleWhen`), its next runs on the
  `preview` tab, and a new schedule switched to an interval (nothing created,
  discarded). With `STEMPY_E2E_WRITE=1` it also runs "Purge dead sessions" with
  Run now (its confirmation first) and finds the run by hand in the run history.
  Needs the user to be a member of the SYSTEM company with `scheduler.schedule.manage`,
  and of a working company.
- `e2e/numbering.spec.ts` is read-only: the series on the generic list (document
  types named), a used series' pattern locked, its counters and the "Set the next
  number" action. Needs the customers' series CA, used.
- `e2e/workdate.spec.ts` changes only its own session: a work date set (the header
  shows it, a report's `"default": "workDate"` parameter starts at it) and ended, and
  the time zone dialog opened and cancelled.
- `e2e/focus.spec.ts` is read-only: where the focus goes when a list, a record,
  a stacked record, the command bar and a report open and close.
- `e2e/filters.spec.ts` is read-only: a guided filter opened again and changed,
  typed filters (or, wildcards, empty, a refused one), a reference typed by its
  number, a pattern sent as `like`, both cheatsheets. It puts the
  pane back in Simple mode. Needs customers CA000001 and
  CA000002.
- `e2e/export.spec.ts` is read-only: a list saved as xlsx and a report as csv, the
  Save dialog answered by the test (stubbed in the main process). "Open in Excel"
  is not run (it would open Excel).
- `e2e/print.spec.ts` is read-only: a report's PDF and an invoice's (in French) in
  the preview window, a list saved as a PDF. Needs the server's PDF service.
- `e2e/unsaved.spec.ts` is read-only (its change is one the server refuses): leaving
  a page with it asks; Cancel stays, Discard leaves; nothing unsaved, no question.
- `e2e/presets.spec.ts` writes the user's preferences only (on the server): a
  report's parameters saved, picked back, run, deleted; it removes its own
  presets afterwards, even on failure.
- `e2e/connect.spec.ts` signs in to nothing and needs only the server to answer:
  the sign-in form's server and "Change server", each reason a server is refused
  (http:// on the internet, not an address, an unknown company code, no answer,
  not a Stempy server), Back, and a server that answers being kept. It leaves
  the app on the build's server (`machine.json` in the app's data folder).
- The build's server (`.env`) is used only until one is chosen in the app, and
  only unpackaged: a packaged app starts on the server choice.
- `e2e/overlimit.spec.ts` writes (`STEMPY_E2E_WRITE=1`) and needs a user holding every
  permission: it sets up the role and user `E2E_CASHIER` (discount limit 5 %) and the
  reason code `E2E_DISC`, reused on later runs. As the cashier, on a draft of its own:
  a reason picked from the field's lookup, a 15 % invoice discount refused on its field
  (`422 OVER_LIMIT`), no dialog, nothing saved. It deletes the draft and disables the
  user.
- `e2e/staff.spec.ts` writes (`STEMPY_E2E_WRITE=1`) and needs a user holding every
  permission, a store in the company (the dev seed makes one) and at least one POS
  permission declared by the server. It sets up, and reuses on later runs, the POS role
  `E2E_POS` and the employee `E2E01`. A POS role's permissions tab lists the POS
  catalogue only; an employee's PIN set through the generic action dialog (masked, a
  refusal on the input, empty when opened again) and cleared after the server's
  question. It clears the PIN at the end.
- `e2e/staysignedin.spec.ts` writes nothing on the server and relaunches the app:
  "Stay signed in" ticked keeps only ciphertext in `session.json` and a relaunch is
  signed in; signing out forgets it; unticked nothing is kept; a kept token the server
  never issued is dropped (401) and the form shows. It leaves no session kept.
- `e2e/pairing.spec.ts` writes (`STEMPY_E2E_WRITE=1`) and needs a user holding
  `devices.workstation.*`. It pairs the computer running the tests to the workstation
  `E2E-PAIR` (set up and reused): the row shows this host, `machine.json` holds only
  ciphertext for the company, "This computer" opens the row (so `X-Device-Key` was
  sent), and Copy Diagnostics names it without the key. Unpaired from its card, the key
  is dropped at once (the unpair reads this computer's workstation again) and "This
  computer" says it is not paired. It leaves the row unpaired; the workstation `E2E-WS` of
  earlier runs is no longer used and may be deleted.
- `e2e/pos-signin.spec.ts` writes (`STEMPY_E2E_WRITE=1`) and needs a user holding every
  permission, a store in the company and `pos.sale.make` declared by the server. It
  sets up, and reuses on later runs, at the first store: the POS role `E2E_CASHIER`,
  the employee `E2E-C1` with a PIN, the user `E2E_STORE` (a new random password each
  run) and its store account, and the workstation `E2E-POS`, which it pairs this
  computer to as the test user. Then, signed in as `E2E_STORE` with "Stay signed in":
  a wrong PIN (the server's message, the PIN cleared), the band after a sign-in, the
  POS token kept as ciphertext, diagnostics naming the cashier, a relaunch keeping the
  cashier and opening on the POS, "Switch cashier", and the employee disabled (the next POS call brings the
  prompt back, the account stays signed in). It leaves the row unpaired, the PIN
  cleared and no session kept. One wrong PIN per run: five in 15 minutes lock the
  staff ID (`429 LOGIN_RATE_LIMITED`).
- `e2e/scanning.spec.ts` writes (`STEMPY_E2E_WRITE=1`): a throwaway barcode on the
  first enabled product and a draft invoice, both deleted afterwards. Typed as a
  scanner does (the code and Enter at once) into new lines: a barcode and a product
  number in lower case pick the product and Enter goes on; an unknown code shows the
  server's message and stays, selected.
- `e2e/diagnostics.spec.ts` is read-only (one GET on a path the server lacks):
  "Copy Diagnostics" from the command bar and the Help menu, and the log file
  (sign-in and requests in it, never the password).
- `e2e/logo.spec.ts` writes: it gives the first company a logo, checks a refused
  file, and removes it (two history entries more). Only with `STEMPY_E2E_WRITE=1`,
  on a company without a logo.
- `e2e/autosave.spec.ts` writes: it changes the first customer's Contact and
  puts it back (two history entries more). Only with `STEMPY_E2E_WRITE=1`.
- `e2e/crash.spec.ts` is read-only: the error boundaries (`shell/ErrorBoundary.tsx`).
  It forces a failure with `window.stempyFaults = ['<scope>']` (`platform/faults.ts`):
  the boundary with that scope throws when it next draws. Scopes: `tab:<resource>.<tab>`
  (a record's tab), `record:<resource>` (a record's form), `recordModal:<resource>`
  (the modal itself), `window` (everything). Pages use the router's error component.
- On a failure, `test-results/` holds what the page showed (git-ignored).
- What they cannot see: native window chrome (traffic lights, the Windows
  buttons) and the macOS menu bar. Check those by hand.
