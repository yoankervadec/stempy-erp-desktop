# Plan: the server's 2026-12-12 client updates

The server's 2026-12-12 client updates, split into sessions to run one after the other. Start each session
with: "Do the next session of docs/plans/2026-12-12-server-updates.md". This file is committed with session 1.

---

## How to use this file (for each session)

1. Read **Context** and **Decisions** below. Then read only your session's section and the files it names.
2. Pick the first session in **Progress** that is not done. Check that the sessions it depends on are done.
3. Work on a branch named in the session, then merge it into `main` locally (no PR, no push).
4. Before ending: tick the session in **Progress** with the date and merge commit. Write anything the next session
   must know under **Notes for later sessions**. Commit this file with the merge.

## Progress

| # | Session | Branch | Depends on | Done |
|---|---|---|---|---|
| 1 | Breaking cleanup: no PIN approvals, no "My PIN"; docs | `fix/no-pin-approvals` | - | [x] 2026-12-12, see git log |
| 2 | New screens and the POS role permissions tab | `feature/staff-and-devices` | 1 | [x] 2026-12-13, see git log |
| 3 | Workstation pairing and `X-Device-Key` (ROADMAP item 3) | `feature/workstation-pairing` | 1 | [x] 2026-12-13, see git log |
| 4 | Stay signed in, `GET /auth/session` (ROADMAP item 4a) | `feature/stay-signed-in` | 1 | [x] 2026-12-13, see git log |
| 5 | POS sign-in plumbing and bare POS shell (ROADMAP item 4b) | `feature/pos-sign-in` | 3, 4 | [x] 2026-12-13, see git log |

## Notes for later sessions

(Each session adds what the next ones must know: decisions made on the way, server gaps found, things left out.)

Session 1 (2026-12-12):
- `.claude/CLAUDE.md` is gitignored: its edits (Global behaviour: the POS 401 exception, `X-Device-Key`) are local
  only, never in a commit. Edit it all the same.
- A new document is no longer sent while `/calculate` reports any error (`OVER_LIMIT` included); before, approval
  asks alone let it through to open the PIN dialog.
- `scripts/seed-dev-data.py` makes a store site (`MTL`, or the first `STORE`) and employee `S01` in place of the
  removed sales staff. After a dev DB rebuild: rerun it, and the e2e suite needs the company's language `en`.
- `pos.sale.make` is already declared by the server (`PosModule`), so session 5's prerequisite holds in code; check
  the dev server still lists it in `GET /staff/pos-permissions`.
- `e2e/autosave.spec.ts` and the scheduler "Run now" test timed out once in the full run (an `afterAll` close, a
  click) and passed alone: flaky, not caused by this change.

Session 2 (2026-12-13):
- `ResourceOverride.actions` exists, typed `Record<string, null>`: `null` hides an action (RecordView filters it).
  Session 3 widens the type to a handler and sets `workstation.actions.pair` to it. `e2e/staff.spec.ts`'s last
  test asserts `pair` is hidden: replace it with the pairing spec.
- `RolePermissions` has `roleId?` and `posRoleId?` (the POS answer names its id `posRoleId`).
- The server already declares `pos.sale.make`; the POS catalogue is not empty.
- Dev data made for the hand check and kept (allowed): POS role `CASHIER` (`pos.sale.make`), workstation `POS-01`
  at store `MTL`, commission plan `STD`, user `STORE_MTL` (a member of LCS with no roles, random password: reset
  it with `POST /access/users/{id}/password` when session 5 signs in as it) and its store account at `MTL`.
  Employee `S01` has no POS role or PIN; e2e uses its own `E2E_POS` / `E2E01` / `E2E-WS`.
- `FieldInput`: a `secret` param's `PasswordInput` now sets `aria-invalid` (Mantine set only `data-invalid`).
- Server ask written: "Store account title" (`/meta` titles it by `id`).
- `e2e/focus.spec.ts` (two tests) failed once in the full run and passed alone: another intermittent one.

Session 3 (2026-12-13):
- Main process: `src/main/deviceKeys.ts` keeps the keys (`canKeepDeviceKeys`, `deviceKeyFor`, `keepDeviceKey`,
  `dropDeviceKey`; the plain key is cached in memory per server and company). Session 4's `session.json` can follow
  the same pattern: `safeStorage.encryptString`, base64, nothing written without `isEncryptionAvailable()`.
- `session.ts`: every signed-in call takes its headers from `headersOf(session)` (token, company, device key); add
  the POS token there in session 5. `currentWorkstation()` gives the cached row (`id`, `code`, `siteId`,
  `isEnabled`) for the session's company, or null. It is read by `refreshWorkstation()` at sign-in and on a company
  switch, without waiting (no key: no call); any GET of `/devices/workstations/current`, the renderer's included,
  updates it and drops the key on `404 DEVICE_NOT_PAIRED`.
- The pair IPC is `workstation.pair(path, version)`: the action's path with its id filled in (it must end in
  `/pair`), not `(path, id, version)`. It answers `PairResult`: `{ response }` (body: the row alone) or
  `{ failure: 'noSecureStorage' }`.
- `ResourceOverride.actions` is `Record<string, ActionHandler | null>` (`ActionHandler` in
  `actions/ActionDialog.tsx`, which gets a `t` for chrome texts). The dialog shows the confirm text and runs it.
- Renderer: the record stack now wraps the whole main window (`MainLayout` -> `RecordStackProvider` ->
  `MainShell`), so shell menus can open records; `shell/showError.ts` holds the menus' error notification.
  "This computer" is shown only when `/meta` has `workstation` (a user without `devices.workstation.read` does not
  see it).
- e2e pairs the computer running the tests in the dev app's own `machine.json` and leaves it unpaired. The
  workstation `E2E-WS` (session 2's spec) is no longer used.

Session 4 (2026-12-13):
- `session.json` (`src/main/sessionFile.ts`, pure; `keptSession.ts`, safeStorage and the file): `{ version: 1,
  servers: { [url]: { account: "<ciphertext>" } } }`. Unknown keys in an entry are kept, so session 5 adds its POS
  token beside `account` (e.g. `pos`) with a `withPosToken` like `withAccountToken`; dropping the account token
  leaves the rest of the entry. Decide in session 5 whether a POS token outlives a dropped account token (it
  should not: drop both on sign-out and on an account 401).
- `restoreSession()` runs once at startup (`index.ts`); `session.get` awaits it, so the first window sees the
  restored session. It uses `send(..., timeoutMs)` (new optional parameter) with 10 s. Offline: the token stays
  kept. A restored session opens in `initialCompany`, as a sign-in.
- `session.login(userNo, password, staySignedIn)`; unticked, a token kept from before is dropped.
  `session.canStaySignedIn()` hides the box without safeStorage. `session.refreshCompanies()` (GET
  /auth/session) runs when the company menu opens; the menu now shows for a single company too.
- `serverConnect` drops the token kept for the server left behind.
- Formatting only: `client/src/test/fixtures.ts` was reformatted, which ends the long-standing lint warning.
- Full e2e: `autosave` and `focus` failed once and passed alone (the known intermittent ones).

Session 5 (2026-12-13):
- The dev server lists `pos.sale.make`; no server gap found.
- Main process: the POS token is held in `session.ts` (`pos`), its rules pure in `posSession.ts`
  (`credentialsFor`, `endedBy`, `signInEndsAccount`, `keptPosIsGone`). `api.request({ pos: true })` uses it,
  with its company and that company's device key; without a POS session it is answered 401 locally. A 401
  on it calls `endPos()` (IPC `posEnded`), never `endSession`. `POST /pos/sign-in` goes with the account
  token: its 401 `INVALID_CREDENTIALS` is a refusal, any other 401 ends the account.
- `session.json` entry: `pos: { token, companyId }`, written only beside `account` and dropped with it
  (`withAccountToken` drops it whether it sets or drops the account token). At launch `restorePos` runs after
  the account restore, and the session then acts in the POS session's company.
- The POS session also ends on a company switch to another company (sign-out sent) and when this computer is
  paired again in its company.
- Renderer: `workstation.current()` (waits for the read at sign-in) drives the "Point of sale" entry, and
  `pairWorkstation` invalidates its query. The bare shell checks `GET /pos/session` (`pos: true`) when it
  opens signed in; there is no polling, so the 30 min idle timeout still applies.
- Full e2e: 77 passed. This plan is complete; it is removed from `docs/` after this commit, and its outcome
  is in ROADMAP items 3 and 4.

---

## Context

The server shipped seven CLIENT_UPDATES entries on 2026-12-12 (`../stempy-erp-server/docs/CLIENT_UPDATES.md`,
every "2026-12-12" heading). Three of them deliver roadmap asks: Workstations, Session restore, and PIN sign-in
(redesigned).
- **Breaking:** PIN approvals are gone (`APPROVAL_REQUIRED` became `422 OVER_LIMIT`, and the `approval` body is
  refused with `UNKNOWN_FIELD`), and `PUT /auth/me/pin` was removed. `/sales/sales-staff` became
  `/staff/employees`, and commission plans moved to `/staff/commission-plans`.
- **New resources**: employees, POS roles, workstations, store accounts (menu groups `staff`, `devices`).
- **Workstation pairing**: `POST .../{id}/pair` answers a `deviceKey`. It is sent as `X-Device-Key`, and
  `GET /devices/workstations/current` returns this computer's row.
- **Session restore**: `GET /auth/session`, the login answer without the token.
- **POS sign-in**: under the store account's session, an employee's staff ID + PIN opens a POS session
  (`POST /pos/sign-in`, `GET /pos/session`, `POST /pos/sign-out`). It ends with `401 SESSION_INVALID`: after 30 min
  idle, when the employee or workstation changes, or on re-pair.

Server contract: `../stempy-erp-server/docs/API_GUIDE.md` §4 (auth), §13e and §13f (employees, POS roles, PINs),
§13h (workstations, store accounts), §13i (POS sign-in); design in ARCHITECTURE §36 and §37. `apiVersion` is still
1, so today the client is broken only where it uses the removed approval and PIN routes.

## Decisions (2026-12-12)

- "Stay signed in" is allowed on store computers too. On a paired store workstation, both the account token and the
  POS token are kept (safeStorage), so a till restart keeps its cashier. This reverses "never on a register".
- POS sign-in is built now as main-process plumbing plus a bare POS shell: PIN prompt, cashier band, Switch
  cashier. Sale screens come later.
- A POS-token `401` ends only the POS session (back to the PIN prompt), never the account session. This is the
  one exception to "401 anywhere: go to login".
- Device keys and tokens live only in the main process, encrypted with `safeStorage`. They are never in the
  renderer, the log or diagnostics. Without `safeStorage`, nothing is stored (no plaintext fallback).

---

## Session 1: breaking cleanup and docs (`fix/no-pin-approvals`)

**Goal:** the client stops using the removed routes. An over-limit save shows as an ordinary field error.

Read first: CLIENT_UPDATES "2026-12-12: employees, and no more PIN approvals (breaking)".

Tasks:
- Delete `client/src/record/ApprovalDialog.tsx`, `client/src/record/approval.ts`,
  `client/src/record/approval.test.ts`, `client/src/shell/MyPinDialog.tsx`, `e2e/approval.spec.ts`.
- `client/src/record/RecordView.tsx`: remove the approval state, the "approval asks only" retry (around line 306),
  and the `approval` argument of `saveOnce` (around line 349).
- `client/src/shell/AppLayout.tsx`: remove the "My PIN" menu item and `onMyPin`.
- `client/src/api/access.ts`: remove `setOwnPin`. `client/src/api/types.ts`: remove the approval types and any
  `discountApprovedByUserId` / `approvedByUserId`.
- `client/src/platform/i18n.ts`: remove `approvalTitle`, `approvalLimit`, `myPin`, and the other approval and PIN
  strings that are now unused.
- `grep -rn "approval\|Approval\|APPROVAL\|sales-staff\|salesStaff" client/src e2e src` should return nothing
  about approvals. `salesStaffId` still exists on the server and comes from `/meta`.
- e2e: a short spec where a discount over the user's limit is refused with `OVER_LIMIT` on the field (reuse the
  setup of the old `approval.spec.ts`).

Docs:
- Save this plan in `docs/plans/`.
- `docs/ROADMAP.md`:
  - Server asks: remove the delivered "Workstations", "Session restore" and "PIN sign-in" rows. In "POS", stores
    and workstations exist now.
  - Item 3: point to this plan.
  - Item 4: "Cashiers switch by PIN" becomes "employees sign in to the POS with their staff ID and PIN, under the
    store account". "Never on a register" goes (Decisions above).
  - "Later: POS": the PIN switch wording, as above.
  - "To check by hand": remove the approval / My PIN entry.
- `.claude/CLAUDE.md`, Global behaviour: note the POS 401 exception and `X-Device-Key` (marked "from session 3 / 5").
- Memory `roadmap-decisions.md`: replace "PIN gives a full session" and "never on a register" with the Decisions
  above.

Done when: lint, typecheck, unit tests and the e2e suite pass against the dev server. No "My PIN" in the user menu.

## Session 2: new screens and the POS role editor (`feature/staff-and-devices`)

**Goal:** every new resource works through the generic screens; POS roles get their permissions tab.

Read first: API_GUIDE §13f, §13h; `client/src/overrides/registry.ts`, `client/src/overrides/RolePermissionsPanel.tsx`.

Tasks:
- **POS role permissions tab.** `RolePermissionsPanel` reads the role through `resource.path`
  (`{path}/{id}/permissions`) and writes `PATCH { version, permissions }`, so it already fits `posRole`. Only its
  catalogue differs: it calls `listPermissions()` (`GET /access/permissions`), and POS roles need
  `GET /staff/pos-permissions`.
  - Add `listPosPermissions()` to `client/src/api/access.ts`.
  - The panel picks the catalogue by `resource.key` (or a prop), with a query key per catalogue.
  - Register `posRole: { tabs: { permissions: ... } }` with a reason comment. Add it to CLAUDE.md "Known overrides".
  - The catalogue is empty until the server declares `pos.*` permissions: show the empty state.
- **Employee PIN actions** (`setPin`, `clearPin`): generic action dialog. `MetaParam.secret` is already masked
  (`client/src/fields/FieldInput.tsx:178`). Check that the PIN is not kept in form state after the dialog closes,
  and that `clearPin`'s `confirm` shows.
- Check by hand and fix what doesn't render:
  - employees, with the `stores` collection and the `pos` section ("has a PIN" = `pinSetAt` not null);
  - commission plans at their new path;
  - workstations (`siteId`, read-only pairing fields; `pair` does nothing useful until session 3, so hide it);
  - store accounts;
  - the `staff` and `devices` menu groups.
- e2e: open the POS role card and its permissions tab, and set and clear an employee's PIN.

Done when: the checks pass, and ROADMAP "To check by hand" lists what e2e doesn't cover.

## Session 3: workstation pairing (`feature/workstation-pairing`)

**Goal:** "Pair this computer" on a workstation. The main process keeps the key and sends `X-Device-Key`.
"This computer" in the user menu.

Read first: API_GUIDE §13h; ROADMAP item 3; `src/main/machineFile.ts`, `src/main/machine.ts`, `src/main/http.ts`,
`src/main/session.ts`, `src/main/diagnostics.ts`, `src/shared/bridge.ts`.

Tasks:
- **Storage.** `machine.json` version 2 (`machineFile.ts`): `deviceKeys: { [serverUrl]: { [companyId]:
  "<safeStorage ciphertext, base64>" } }`. A version 1 file is read without loss; unknown keys are kept as today.
  Without `safeStorage`, pairing fails with a clear chrome message.
- **Header.** `ServerHeaders` (`http.ts`) gains `deviceKey?`. The main process adds `X-Device-Key` on requests for
  the company it holds a key for. The renderer can't set it.
- **Pair IPC** `pairWorkstation(path, id, version)` (bridge + main): the main process POSTs `{ version, installId,
  host: os.hostname(), platform: "mac" | "win", clientVersion: app.getVersion() }`, stores `deviceKey`, and returns
  only `workstation`. The answer's `requestId` and errors pass through as usual (`409 VERSION_CONFLICT` with
  `current`).
- **Action override slot.** `ResourceOverride.actions?: Record<string, handler>` in `overrides/registry.ts`. Record
  actions (`RecordView`) check it first. The server's `confirm` text is still shown before the handler runs.
  `workstation.actions.pair` calls the IPC and then reloads the record. `unpair` stays generic. Document the slot
  and the entry in CLAUDE.md "Known overrides".
- **Key lifecycle.** Drop the key when `GET .../current` answers `404 DEVICE_NOT_PAIRED`. Keep it on `403
  DEVICE_NOT_PAIRED` (the POS's "wrong key" leaves the session as it is). Call `current` at sign-in and at company
  switch; the main process caches its row (`id`, `code`, `siteId`, `isEnabled`) for session 5.
- **"This computer"** in the user menu: opens the `current` row in the record modal, or says "not paired".
- **Diagnostics:** "paired: yes/no, workstation code", never the key. Check that `log.ts` never logs request
  headers.

Tests:
- Unit: machineFile v1 -> v2 -> v1-reader round trip; header added only for the matching server and company.
- e2e (`e2e/pairing.spec.ts`): create a workstation, pair it, see it in "This computer", unpair it from the list,
  then `current` finds nothing and the key is gone.

Done when: tests pass, and `machine.json` shows only ciphertext. Update ROADMAP item 3.

## Session 4: stay signed in (`feature/stay-signed-in`)

**Goal:** a "Stay signed in" checkbox. A relaunch restores the session with `GET /auth/session`.

Read first: API_GUIDE §4 (`/auth/session`); ROADMAP item 4; `src/main/session.ts`, `client/src/shell/LoginPage.tsx`.

Tasks:
- Checkbox on the sign-in form, off by default (chrome text, fr/en).
- Ticked: `session.json` beside `machine.json`, one entry per server, holding the account token encrypted with
  `safeStorage`; never written without it. Leave room for a POS token entry (session 5).
- At launch, with a stored token: `GET /auth/session` builds the `SessionInfo`. Reuse `isLoginBody` and
  `initialCompany` (the same shape without `token`). A `401` deletes it and shows the form.
- Delete it on sign-out, on any account `401` (`endSession`), and when the server address changes.
- Refresh the company list from `/auth/session` when the company picker opens, so a company created since sign-in
  shows (ROADMAP "Administration: create a company").

Tests: unit for the `session.json` read/write and drop rules; e2e (relaunch the app with the box ticked, then
unticked).

Done when: tests pass. Update ROADMAP item 4 (stay signed in part).

## Session 5: POS sign-in and the bare POS shell (`feature/pos-sign-in`)

**Goal:** on a paired store workstation, signed in as the store account: open the POS, enter staff ID + PIN, see
the cashier, switch cashier. A POS `401` returns to the prompt and keeps the account signed in.

Read first: API_GUIDE §13i; CLIENT_UPDATES "POS sign-in" and "restoring a POS session"; `docs/STYLE.md`;
`src/main/session.ts`; sessions 3 and 4 notes.

Server prerequisite: sign-in needs a POS role giving `pos.sale.make`. Check `GET /staff/pos-permissions` on the
dev server. If it is empty, write it under "Notes for later sessions" and in ROADMAP Server asks, and build
against unit tests with the e2e marked `fixme`.

Main process (`src/main/session.ts`, bridge):
- An optional in-memory `posSession { token, info }` under the account session.
- `posSignIn({ employeeNo, pin })`: `POST /pos/sign-in` with the account token, `X-Device-Key` and the company.
  The PIN is never logged or kept.
- `posSession()` and `posSignOut()` (`POST /pos/sign-out`). `/auth/logout` ends both.
- A per-request flag (`pos: true`) uses the POS token, with `X-Device-Key` and the session's `companyId` as
  `X-Company-Id`.
- A `401` on a POS-token request drops the POS session and sends `posSessionEnded` to the windows. It does not
  call `endSession`. An ended account session shows up at the next account call, as today.
- With stay signed in: also keep the POS token in `session.json`. At launch, `GET /pos/session` restores the
  cashier; `401` or `404 NO_POS_SESSION` drops it.

Renderer (new `client/src/pos/`, a route in the main window for now; kiosk window and touch theme later):
- Prompt: staff ID and PIN (masked, cleared after submit). Show the server's message for each refusal; test on
  `code` (`INVALID_CREDENTIALS`, `LOGIN_RATE_LIMITED`, `NOT_A_STORE_ACCOUNT`, `STORE_MISMATCH`,
  `DEVICE_NOT_PAIRED`).
- Signed in: a band with the employee, POS role, store and workstation, "Switch cashier" (sign out, back to the
  prompt), and an empty body for the coming sale screens.
- Menu entry only when the cached `current` workstation has a `siteId`. The server checks the rest.
- Chrome texts in `platform/i18n.ts` (fr/en), the STYLE.md look, an `ErrorBoundary` with a `scope`.

Tests: unit for token selection and the POS-401 path; e2e `e2e/pos-signin.spec.ts`. Seed a store, an employee with
PIN and POS role, a store account and a paired workstation through `e2e/api.ts`. Cover sign in, switch cashier,
wrong PIN, and disabling the employee (the next POS call returns to the prompt while the account stays signed in).

Done when: tests pass. Update ROADMAP items 4 and "Later: POS" and CLAUDE.md "Known overrides" / Global behaviour.
This plan is complete: move it to the ROADMAP's done notes, or delete it.

---

## Verification (every session)

- `npm run lint`, `npm run typecheck`, `npm test`, then the e2e suite against the LAN dev server
  (`10.0.0.244:8080`), after `git pull` and a build in `../stempy-erp-server`.
- Merge into `main` locally, tick **Progress**, and commit this file.
