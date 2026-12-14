# Stempy ERP desktop

The desktop app for [Stempy ERP](https://github.com/yoankervadec/stempy-erp-server).
It connects to a Stempy ERP server and shows its screens: lists, records,
documents and reports. The server decides what each user sees and can do; the app
renders it, in French or English.

> **Testing only.** These releases are for people testing Stempy ERP. They are not
> ready for day-to-day use.

## Install

Download the latest `.dmg` from
[Releases](https://github.com/yoankervadec/stempy-erp-desktop/releases/latest),
open it and drag **Stempy ERP** to Applications. One download runs on Apple silicon
and Intel Macs, macOS 13 or later. The app is signed and notarized, so it opens
without a security warning.

Windows builds are not published yet.

## First launch

The app asks which server to connect to. Enter either:

- your **company code**, for example `company-a`, which connects to
  `https://company-a.lesconstructionssapete.com`;
- or the **full address** of your server.

Addresses use `https://`. Plain `http://` is accepted only for a server on your
local network. To connect elsewhere later, sign out and choose **Change server** on
the sign-in form.

## Updates

The app checks for a new version when it starts and every 4 hours, downloads it in
the background, then shows **Restart to update**. An update you don't install
yourself is installed the next time you quit. **Check for Updates...** in the app
menu checks right away.

## Reporting a problem

Choose **Help > Copy Diagnostics** and paste the result into your report. It holds
the app and system versions, the server's address, the last failed requests and
the last lines of the log. It never holds a password, a session token or the data
of your records. **Help > Show Log File** opens the full log.

## Development

Needs Node.js and a Stempy ERP server to connect to (see the server's README).

```bash
npm install
cp .env.example .env   # point MAIN_VITE_SERVER_URL at your server
npm run dev
```

The address in `.env` is used only when running from source, until another server
is chosen. Installed builds ignore it, and releases leave it out.

| Command               | What it does                                    |
| --------------------- | ----------------------------------------------- |
| `npm run dev`         | Runs the app with hot reload                    |
| `npm test`            | Unit tests (Vitest)                             |
| `npm run test:e2e`    | End-to-end tests (Playwright), against a server |
| `npm run lint`        | ESLint                                          |
| `npm run typecheck`   | TypeScript, main process and renderer           |
| `npm run build:mac`   | A local macOS build in `dist/`, not notarized   |
| `npm run release:mac` | Signed, notarized build uploaded as a draft     |

The code is in three parts: `src/main` is Electron's main process, which makes
every call to the server and keeps the session; `src/preload` is the bridge to the
window; `client/` is the React app the window shows.

More in `docs/`:

- [TESTING.md](docs/TESTING.md): running the tests, and what each one covers
- [RELEASING.md](docs/RELEASING.md): signing, notarizing and publishing a release
- [STYLE.md](docs/STYLE.md): the look and the keyboard
- [ROADMAP.md](docs/ROADMAP.md): what comes next
- [PREFERENCES.md](docs/PREFERENCES.md): the user preferences the app keeps on the server

## License

[MIT](LICENSE)
