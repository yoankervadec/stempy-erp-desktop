# User preferences

The client keeps each user's layout choices (list columns, sort, saved views, the
menu, display settings and so on) as preferences on the server, so they follow the
user from one computer to another. The server stores each one as an opaque JSON value
under a key the client chooses; a new preference needs no server change.

The routes, limits and errors are the server's: `GET /auth/me/preferences`,
`PUT` / `DELETE /auth/me/preferences/{key}` in its `docs/API_GUIDE.md` (section 4) and
`docs/ARCHITECTURE.md` section 27. In short: per user, not per company
(`X-Company-Id` is ignored), last write wins (no `version`), keys match
`^[A-Za-z0-9._:@-]{1,100}$`, a value is at most 64 KB, at most 500 keys per user.

## How the client uses them

- `client/src/platform/preferences.ts` reads them all once and writes one key about
  a second after its last change (dragging a column sends one request).
- Each value's shape is checked when read; a value that does not fit is ignored and
  the default is used.
- A failed write is logged, never shown; the next change tries again.
- A server that answers `404` on `GET /auth/me/preferences` does not store them yet:
  the main process keeps them in a file per server and user
  (`src/main/preferences.ts`). The first time the server answers `200`, the client
  sends up the keys the server lacks and deletes the local file.
- The window's size, position and full-screen state are not preferences: they
  describe this computer's screens and stay in `window-state.json`.

## Keys

The client owns the names. They are listed so a stored row can be read; the code next
to each one holds its exact shape.

| Key | Value | Where |
|---|---|---|
| `shell.menuPinned` | `boolean`, the menu bar always visible | `shell/AppLayout.tsx` |
| `shell.recent.<companyId>` | `[{ path, label }]`, recent pages (at most 20) | `platform/recent.ts` |
| `menu` | `{ hidden?, order?, favourites? }`: page ids (`r:<resourceKey>`, `report:<reportKey>`) and module ids (`m:<module>`) hidden from the menu bar, modules in the user's order, favourite page ids in order | `platform/menu.ts` |
| `commandBar.picks` | `[{ q, id }]`, the command run for a typed text (latest 50) | `shell/CommandBar.tsx` |
| `home.cues` | `{ hidden, order }`, the Role Center's cues and KPIs by the server's keys | `screens/homeLayout.ts` |
| `list.<resourceKey>` | `{ order?, visible?, widths?, sort? }`, a list's columns and sort | `list/ListScreen.tsx` |
| `list.filterPaneOpen` | `boolean`, the filter pane open on every list | `list/ListScreen.tsx` |
| `list.filterMode` | `'simple'` or `'advanced'`, how filters are entered | `list/FilterPane.tsx` |
| `views.<resourceKey>@<companyId>` | `{ views: [{ id, name, filters, search?, sort? }], last? }`, a list's saved views in one company; `last` is the one it opens on | `list/views.ts` |
| `record.sections.<resourceKey>` | `{ collapsed, more }`, section names collapsed and showing more | `record/sections.ts` |
| `record.factBoxesCollapsed` | `boolean`, the FactBox pane folded | `record/FactBoxPane.tsx` |
| `reportPresets.<reportKey>@<companyId>` | `{ presets: [{ id, name, params }] }`, a report's saved parameters (at most 30) | `report/presets.ts` |
| `display.zoom` | `number`, the zoom level | `platform/display.ts` |
| `display.density` | `'compact'` or `'comfortable'` | `platform/display.ts` |
| `display.dateFormat` | `'language'`, `'ymd'`, `'dmy'` or `'mdy'` | `platform/display.ts` |
| `window.tableOnTop` | `boolean`, table windows kept on top | `platform/windowKind.ts` |
| `notices.hidden` | `string[]`, warnings not to show again, as `<resource>:<code>` | `platform/notices.ts` |

Paths are under `client/src/`.
