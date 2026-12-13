# Open bug: the window freezes after typing in a record opened from a list

Found 2026-12-13 while checking the Cmd+Up / Cmd+Down record stepping (main at 9a72ce4).
Seen in e2e only so far; not yet seen by hand.

## What happens
Now and then the renderer runs a JavaScript loop at 100% CPU and never comes back:

- Playwright's actions time out (first `locator.fill`, then even a plain `page.evaluate`).
- The test hits its 60 s timeout, and `app.close()` in `afterAll` hangs too.
- The main log (`~/Library/Logs/Stempy ERP/main.log`) records `WARN [window] not responding` about 70 s after the last request.

The CPU was read with `ps`: the `Electron Helper (Renderer)` process sat at 109%. That rules out a
deadlock: the page is busy, not waiting.

## Where
It is always the test `a step saves the change left in the record first` (`e2e/step.spec.ts`).

The steps of that test:
- it opens Product categories filtered on `code startsWith ZZ2`
- it clicks ZZ205 (id 206)
- it fills the description
- it presses Cmd+Down

The main log has the same requests every time, then nothing until the freeze:

```
QUERY /masterdata/product-categories/count
GET   /masterdata/product-categories/206        (ZZ205)
QUERY /masterdata/products                      (the record's products child list, empty)
... silence ...
WARN  [window] not responding
```

There is no PATCH before the freeze, so the save never started.

Two failed runs got further and show the timing:
- In one, the record had rendered and `fill` waited for the description input to be "visible, enabled and editable". So the page was still answering then and stalled soon after.
- In another, the title stayed "ZZ205" for 8 s after the key press, then the window froze.

The other step tests also open records over the same list, but they don't type, and they have never frozen. The common
factor so far is typing into a field of a record with an empty child list. That is still a guess.

## How often
- In the full suite (85 tests): 1 run in 3.
- In `--repeat-each` runs of `e2e/step.spec.ts`: about 1 in 30 to 1 in 150 runs of that test. Several batches of 160 ran clean.
- It shows up after the invoice test (`a record opened from another one does not step`) and also when the write test repeats alone.

## Ruled out (read, no loop found)
- `grid/useRowsMaxHeight.ts`: its ResizeObserver can only run once per frame, so it cannot freeze the page.
- `platform/commands.ts`: the CommandStore and `useCommandLayer` call no setState.
- `DataGrid` `showRow` / `pendingRow`: a setState during render, which converges once the row is there.
- `ListScreen` nav registration: its effect deps are stable, and `RecordStack`'s api is memoized.
- `RecordView` `save()`'s `do ... while (again.current)`: only a new `save()` call sets `again`, and those come from events and timeouts, not from a microtask. Still worth a second look.
- The stale-version double save (409) found the same day was fixed in cba9c78. It is a separate bug, and the freeze still happened after that fix.

## Not tried yet
- Whether the freeze happens before today's work: check out `edaaa6f` (before the list own-scroll, stepping and save changes). Then, in a test that opens ZZ205 and fills its description, repeat with `--repeat-each`.
- Typing by hand in a record with an empty child list, repeatedly.
- Getting the JS stack of the frozen page. This is the most direct route; see below.

## How to catch it
1. Build first (`npm run build`); e2e runs the built app.
2. Start the repeats in the background:

   ```bash
   STEMPY_E2E_WRITE=1 STEMPY_E2E_USER=ADMIN STEMPY_E2E_PASSWORD=stempy123 \
     npx playwright test e2e/step.spec.ts -c e2e/playwright.config.ts --repeat-each 60 -x > rep.log 2>&1
   ```

3. Count the `not responding` lines in main.log first, and wait for a new one.
4. When one appears, the app is still frozen for about a minute (until the test timeout):
   - Find the Electron main process (`ps -Ao pid,command | grep "node_modules/electron/dist/Electron.app/Contents/MacOS/Electron"`).
   - List its listening ports (`lsof -nP -a -p <pid> -iTCP -sTCP:LISTEN`); Playwright starts it with a random DevTools port.
   - Run the script below on the port that answers `/json`.

   A fixed `--remote-debugging-port` in `e2e/app.ts` did not work: Playwright's own port wins.
5. Watch the log with `main.log`, not a count over all files: the log rotates to `main.old.log`.

`pause.mjs` (run with `node pause.mjs <port>`). It pauses the page three times and prints the JS stack each time. The
renderer bundle is not minified, so the file:line positions point into readable code:

```js
const port = process.argv[2]
const list = await (await fetch('http://127.0.0.1:' + port + '/json')).json()
const target = list.find((t) => t.type === 'page')
const ws = new WebSocket(target.webSocketDebuggerUrl)
let n = 0
const send = (method, params = {}) => ws.send(JSON.stringify({ id: ++n, method, params }))
ws.onopen = () => { send('Debugger.enable'); send('Debugger.pause') }
let count = 0
ws.onmessage = (m) => {
  const d = JSON.parse(m.data)
  if (d.method !== 'Debugger.paused') return
  count++
  console.log(`--- pause ${count}`)
  for (const f of d.params.callFrames.slice(0, 30))
    console.log(`  ${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.location.lineNumber + 1}:${f.location.columnNumber + 1}`)
  send('Debugger.resume')
  if (count < 3) setTimeout(() => send('Debugger.pause'), 300)
  else { ws.close(); process.exit(0) }
}
setTimeout(() => { console.log('no pause'); process.exit(1) }, 15000)
```

Sending `Debugger.pause` from inside the test (a CDP session from Playwright) did not work: the session itself hung.
Connect from outside, as above.

## Housekeeping
- A failed run used to leave ZZ205's description edited. The test now resets it before it starts and restores it in a `finally`.
- After a freeze, the Electron app can be left behind. Stop it by the PID found above.
- Delete this file once the bug is fixed.
