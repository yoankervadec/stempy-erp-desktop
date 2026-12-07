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
| `record/values.test.ts` | what a save sends: changed fields only, lines by id, trailing empty lines left out |
| `platform/links.test.ts` | deep links: what is a link, round trips |
| `platform/format.test.ts` | formatting: counts ("10 000+"), exact decimals, money (a row's currency or a report's code), dates never shifted by the time zone |
| `api/bulk.test.ts` | actions on selected rows: batches of at most `max`, the ids a bulk print left out (`X-Skipped-Ids`) |
| `platform/drillDown.test.ts` | links: values from the row, the run or constants, `unless`, a record by its type, a report run only once its required parameters are set, a list's filter in its route |
| `record/sections.test.ts` | field importance: additional fields behind "Show more" in the section's order, the remembered collapsed sections |
| `overrides/screenForm.test.ts` | forms on a screen's `fields` (scheduler and numbering): `visibleWhen` (a hidden field never sent, the server clears it), only changed fields writable for this user and not locked, json as JSON, a new row's box sent as shown; the scheduler's timing, preview body and a job's default timing |
| `overrides/numbering/seriesForm.test.ts` | a new series filled from its document type's default (pattern, numbering, never the code), a counter's values as text |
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

Shared fixtures (fields, a document resource, rows, the OS locale) are in
`client/src/test/fixtures.ts`.

## End-to-end tests (Playwright, Electron)

```bash
export STEMPY_E2E_USER=U1
export STEMPY_E2E_PASSWORD=...        # never in a file of the repository
npm run test:e2e                      # builds, then runs e2e/

STEMPY_E2E_WRITE=1 npm run test:e2e   # also the tests that write (and undo)
```

- They launch the built app and sign in against the server the build points at
  (`MAIN_VITE_SERVER_URL` in `.env`). Without credentials, or with the server
  unreachable, every test is skipped, never failed.
- `e2e/smoke.spec.ts` is read-only: sign-in and menu, a list with selection and
  copy, a record and a stacked reference, a report with totals in its currency, a
  report param's picker, back / forward, a pasted deep link. It needs the dev data (customers, invoices, GL postings).
- `e2e/bulk.spec.ts` is read-only: bulk actions disabled without a selection, posting
  two invoices already posted (both refused, each named), two invoices printed as one
  PDF in the preview window. Needs two posted invoices and the PDF service.
- `e2e/drilldown.spec.ts` is read-only: trial balance row to account ledger, ledger
  line to journal entry and to its source invoice, an invoice's Navigate (counted) to
  its journal entries, a journal entry's source no. to its document, a figure to the
  list it counts. Needs posted invoices on account 1100 in 2026.
- `e2e/rolecenter.spec.ts` is read-only: a cue's count and the filtered list it
  opens (its footer counting the same total), a KPI in its currency, a cue unticked in Customize home and ticked again, a
  customer's FactBoxes (sales figures, latest invoices, "See all"). Needs open GL
  periods and a customer with posted invoices.
- `e2e/sections.spec.ts` is read-only: on a posted invoice, "Show more" and "Show less"
  in Bill to, the Posting section collapsed (its status in the heading, remembered on
  the next invoice) and opened again. It leaves the user's preference as it found it.
- `e2e/scheduler.spec.ts` reads the schedules (jobs named in the user's language)
  and the available jobs, and previews a cron expression (a wrong one said under
  the field, nothing saved). With `STEMPY_E2E_WRITE=1` it also writes: a
  description set and cleared (two history entries more), "Run now" on "Purge
  dead sessions" followed to its end, a schedule created (a taken name refused
  first) and deleted. Needs the server's install-wide schedules and
  `scheduler.system.manage`.
- `e2e/numbering.spec.ts` reads the series and document types, shows a used
  series frozen (pattern and numbering read-only, the reason said) with its
  counter, and has a lower next number and a taken code refused (nothing made or
  moved: series are never deleted, counters never go down). With
  `STEMPY_E2E_WRITE=1` it also sets CA's description and puts it back, and sets
  its counter to the number it already has (history entries only). Needs the
  customers' series CA, used.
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
  the app on the build's server (`server.json` in the app's data folder).
- The build's server (`.env`) is used only until one is chosen in the app, and
  only unpackaged: a packaged app starts on the server choice.
- `e2e/diagnostics.spec.ts` is read-only (one GET on a path the server lacks):
  "Copy Diagnostics" from the command bar and the Help menu, and the log file
  (sign-in and requests in it, never the password).
- `e2e/logo.spec.ts` writes: it gives the first company a logo, checks a refused
  file, and removes it (two history entries more). Only with `STEMPY_E2E_WRITE=1`,
  on a company without a logo.
- `e2e/autosave.spec.ts` writes: it changes the first customer's Contact and
  puts it back (two history entries more). Only with `STEMPY_E2E_WRITE=1`.
- On a failure, `test-results/` holds what the page showed (git-ignored).
- What they cannot see: native window chrome (traffic lights, the Windows
  buttons) and the macOS menu bar. Check those by hand.
