# Look and interaction

The model is Microsoft Dynamics 365 Business Central / NAV: a dense, keyboard-first
business application. The look is plain and a little retro. It is purely functional,
with no decoration and very little motion.

The theme lives in `client/src/theme.ts` (Mantine `createTheme`) and
`client/src/theme.css` (the rules the theme object cannot express). Change the look
there, not with inline styles on a screen.

## Visual rules

- **Accent:** forest green (`forest` in the theme; shade 7 in light mode, 6 in dark).
  It is used for the primary action, the active menu entry, focus and selection only.
  Everything else is gray.
- **No rounding:** the radius is 0 everywhere, including badges.
- **Borders, not shadows:** surfaces are separated by 1px gray borders. Things that float
  (menus, popovers, modals) get one flat hard edge (`2px 2px 0`), never a soft blur.
- **Dense:**
  - The base text is 13px and grids are 12px.
  - Controls are size `xs`, lowered to 26px high in `theme.css`.
  - Grid rows use 3px vertical padding.
  - Spacing runs from 6px to 24px.
- **Type:** the system font, with headings at weight 600 (h2 is 17px). There are no
  display sizes.
- **Little motion:**
  - CSS transitions are off globally. The few motions below are CSS keyframe
    animations, and none of them runs with the OS's "reduce motion" setting.
  - A record modal slides up as it opens (180ms, `record/RecordModal.module.css`).
    Closing is instant.
  - The filter pane slides in from the left edge and out again, and the FactBox
    panels narrow shut and open, both in 150ms (`platform/usePresence.ts`). They move
    only when the user shows or hides them, never as a page or a record opens.
  - A record's section folds up and down with a fade (150ms,
    `record/RecordSection.module.css`) when the user toggles its heading.
  - The command bar drops in as it opens (100ms, a few pixels and a fade;
    `shell/CommandBar.module.css`). Closing is instant.
  - Other overlays (dialogs, menus, popovers, comboboxes, tooltips) open and close at
    once (`duration: 0`). Other collapses ("Show more") snap. Loaders animate.
- **Reference pickers** (`fields/ReferencePicker.tsx`): the dropdown has a fixed width
  (360px, from the field's left edge), whatever the field's or cell's. Each option shows
  the row's title and its subtitle, dimmed ("CA000002 Blanche Kervadec"). Once picked,
  the input shows the title only ("CA000002"), as a read-only reference does.
  The current choice is tinted in the list as a selected grid row is (`forest-2`).
  The list opens on a click, on typing or deleting, or on Alt+Down, never when the field
  only gets the focus (a record opening on it, Tab, a grid's arrows). This holds for
  every searchable select (`theme.ts`).
- **Loading:** a record or a page shows only once its data is in. Until then the page
  before stays on screen, with the OS busy cursor (`platform/busy.ts`) and no progress
  bar. Pages use their route's loader (`router.tsx`); a record modal waits in the
  record stack.
- **Grids:** these are on by default for every `Table`:
  - outer and column borders
  - striped rows
  - a gray header band
  - a hover row tinted with `forest-0`
- **Buttons:**
  - Page and modal commands go in the action bar (`shell/Page.tsx`, `PageAction` data,
    not buttons), drawn flat.
  - There is no Save button: records save by themselves (autosave). A record modal
    shows how its changes stand with one dot in its title bar (saved, saving, not
    saved). A `PageAction` marked `primary` is drawn filled; none is today.
  - Tools beside the bar and buttons inside forms are `variant="default"` bordered
    push buttons.
- **Color scheme:** light and dark both follow the OS. Light is the reference: check it
  first.

## Layout

- **App header:** a solid `forest-8` band, 36px high. It holds:
  - the menu button (only while the menu bar is unpinned)
  - the app name
  - the command bar trigger in the center
  - the company and user menus
  - It and the menu bar stay above every modal and dialog: their grey layer starts
    under them (`theme.css`, `--app-header-height`), and they stay usable. A page
    chosen there closes the records open over the page; company, language and
    sign-out settle unsaved changes first, as always.
- **Window title** (the Window menu, the app switcher, a table window's frame): what is
  in front, then the app's name: the front record ("Product PR0002 - Stempy ERP"), else
  the page (`platform/windowTitle.ts`).
- **Menu bar:** a 30px bar under the app header, built from `/meta.menu`.
  - Each module is a dropdown listing its resources, then a rule, then its reports. It
    opens on hover (or a click, or the keyboard).
  - The module holding the open page is underlined in the accent color.
  - **Pinned** (the default): the bar always shows and the page sits below it.
  - **Unpinned:** the bar is hidden. The menu button shows it over the page, and it
    hides again on navigation, `Esc` or a click outside.
  - Favourites come first, as their own dropdown, ruled off from the modules.
  - **Customize menu** (the sliders button beside the pin, the command bar, or the Home
    page) shows every module and page: a checkbox to show or hide each, up / down for
    modules and favourites, a star per page, and "Reset menu" (order and hidden entries;
    favourites stay). It is the user preference `menu`; `/meta.menu` still decides what
    exists. Hidden pages stay in the command bar's Go to.
  - A star beside a list's or report's title (and an Add to / Remove from favourites
    command) makes the page a favourite. The Home page shows favourites as bordered
    tiles; the command bar lists them first.
  - The pin button sits at the right end of the bar. The choice is a user preference
    (`shell.menuPinned`, see `docs/PREFERENCES.md`).
  - There is no side navigation.
- **Page:** every signed-in screen renders `<Page>` (`client/src/shell/Page.tsx`), a
  sticky gray header band. In order, it holds:
  - an optional parent link (the breadcrumb)
  - the title and an optional badge
  - the action bar
  - tools at the right end (search box, column chooser)
- **Action bar:** groups of `PageAction`, separated by a vertical rule. The groups are,
  in order:
  - lists: New, then the resource's actions, then Refresh
  - records: Discard changes (only after a refused save), then Delete, then the
    record's actions, then Print, then Navigate, then Refresh. A record's Refresh (F5) reads it again with what is drawn from it: its lists of another
    resource, its FactBoxes, its history. It waits for changes not saved yet.

  Domain actions always come from `/meta`; the client never invents one. A modal record
  shows the same bar at the top of the modal.

- **Home (Role Center):** under the page header (Refresh, Customize home...), one block
  per module from `GET /home`: its KPIs (a report's figure, an accent bar on the left),
  then its cues (a count over its label), as square bordered tiles. A tile opens what
  it counts (Cmd+click, Ctrl+click off a Mac: a window of its own). "Customize home" ticks cues and KPIs
  on or off and moves cues within their module: the user preference `home.cues`, by
  the server's keys. Favourites and recent pages follow.
- **FactBoxes** (`record/FactBoxPane.tsx`): a 300px column of bordered panels, an
  accent rule on top, to the right of a saved record's tabs (under them when narrow),
  ruled off by a thin line the record's full height. The pane never moves with the
  record: it scrolls in its own box when its panels run taller than the modal. A button
  at its top folds it to a thin
  strip and back, remembered for every record (`record.factBoxesCollapsed`).
  A report's figures as label / value lines; a list's first rows, its first column a
  link, then "See all". Filled from the record as saved, asked again on each save. A
  card with FactBoxes opens in a large modal.
- **Record modal sizes** (`record/modalSize.ts`), read from the layout, no server hint:
  - small (640px, as tall as its content): a lookup table, one section and nothing but
    the History tab beside it (currency, unit of measure);
  - large (24px from the sides, under the title bar with 12px to spare, 12px from the
    bottom, a fixed height so it does not grow as sections open): everything else,
    several sections, collections, a summary, FactBoxes or a custom tab (product,
    customer, documents).
  - A record modal never scrolls as a whole (`record/RecordModal.tsx`, `RecordView`): its
    title, action bar and tabs stay put, and what is under the tabs scrolls in its own
    box, its scrollbar left of the FactBox pane. Narrower than 900px, the record and the
    pane under it scroll as one.
  - A modal never scrolls sideways: a grid wider than the modal scrolls in its own box,
    its scrollbar always shown while columns are cut.
  - **Stacked** large records (a customer opened from an invoice) look like a stack of
    cards: each starts 8px lower than the large one under it and is 12px wider on each
    side, all ending at the same bottom. Of the ones under it, only a thin tinted strip
    along the top shows, one per record (at most 3), never their title or content; they
    are not dimmed again.
  - A small record (a currency) opens over the others as it is, leaving them in view
    and dimmed.
  - A click outside the front record closes it (saving first, as closing does).
- **Record sections** (NAV's FastTabs, `record/RecordSection.tsx`): with more than one
  section, each has a heading ruled under it that collapses and opens it (a triangle,
  no motion).
  - The heading stays at the top of the record's scroll box while its section's fields
    pass under it, until the next section's heading takes its place.
  - Collapsed, the heading shows the section's `promoted` fields' values on its right,
    dimmed.
  - `additional` fields wait behind a "Show more" link under the section.
  - A field with an error is never hidden: its section opens, and "Show more" with it.
  - Both choices are a user preference per resource (`record.sections.<resource>`).

- **Lists:** a filter pane, 260px wide, on the left of the grid (`list/FilterPane.tsx`).
  - It shows the applied conditions one per row (field, then operator and value), each
    with a remove button.
  - An "Add filter" form opens inline in the pane.
  - "Clear all" appears from two conditions up.
  - The "Filters (n)" tool in the page header toggles the pane. Its state is shared by
    all lists and kept as a user preference (`list.filterPaneOpen`).
  - Filters stay applied while the pane is closed.
- **A list never scrolls the window.** The page takes the window's height. The grid's
  rows scroll in its own box, with the column headers always in view. The filter pane
  stays put beside it and scrolls on its own when its conditions run long.
- **Infinite scroll:** a list asks for 100 rows at a time and asks for the next 100
  as its box is scrolled near its end (`list/listQuery.ts`, `DataGrid`'s `onNearEnd`). A small loader shows under the
  rows meanwhile. A selection holds as rows are added.
- **Back to a list** (Back, Forward) opens it as it was left: its filters, search and
  view, the cursor's row, the scroll (`list/listPositions.ts`, per history entry, in the
  window's memory). Opened anew (the menu, the command bar, a link) it starts at the top.
- **Stepping through a list's records:** in a record opened over its list, Cmd+Up /
  Cmd+Down (Ctrl elsewhere) show the previous or next row's record in the same modal,
  in the list's order, filters and search, loading the next rows past the last. The
  change left in the record is saved first; a refused save stays on it. The list's
  cursor follows, so closing the modal leaves it on the last record shown. A record
  opened from another record does not step. In a text area the keys keep moving to
  its first or last line. Also in the command bar ("Previous record", "Next record").
- **List footer**, at the window's bottom under the grid's box: "Rows 1 to 300 of 1 214", the
  rows loaded, then the total from `QUERY {path}/count` with the list's filters and
  search ("10 000+" past what the server counts), then the selection. Without the
  total (still counting, or it failed): "Rows 1 to 300".
- **Saved views** (Business Central) sit at the top of the filter pane: "All", then the
  list's views. A view holds filters (with their display text), search and sort.
  - The active view is marked, and named in a badge beside the page title.
  - "(modified)" and a `*` in the badge when the list no longer matches it; "All" is
    modified once a filter or a search narrows it.
  - Save (the active view), Save as..., Rename, Delete (asks first). Each view is also a
    "View: name" command in the command bar.
  - The list opens on the last view chosen. Views are a user preference per list and
    company (`views.<resourceKey>@<companyId>`); filters on fields no longer filterable
    are dropped when read.
- **List columns** have fixed widths (NAV), from the field's type until the user changes
  them; the grid is as wide as its columns, not stretched.
  - Drag a header's right edge to resize; double-click the edge for the default width.
  - Drag a header to move the column; a bar marks where it lands.
  - The Columns tool lists every column in order: show or hide, move left or right
    (the keyboard's way), and "Reset columns" (also in the command bar).
  - Order, shown columns, widths and sort are kept per list as the user
    preference `list.<resourceKey>`, read against `/meta`: a field the server drops is
    ignored, a new one shows in its default place.
  - Record child lists keep automatic widths.

## Command bar

- It opens with `Alt+Q` (the physical Q key, so it works on a Mac too), `Ctrl+K` or
  `Cmd+K`, or a click on the trigger.
- It opens in place, as VS Code's: a 600px panel over the trigger, centred on it, its
  input where the trigger was and the results hanging below, over the page and any
  record or dialog. No grey layer; a click elsewhere closes it.
- It lists three sections:
  - **This page:** the front-most action bar, plus a page's extra commands (such as
    show or hide filters)
  - **Go to:** every page from `/meta.menu`, with its module as a hint; recent pages
    first while nothing is typed
  - **Application:** the app's own commands (home, back / forward, new window, the
    menu, display, work date, time zone, this computer, point of sale, shortcuts,
    Copy Diagnostics, sign out; `shell/AppLayout.tsx`)
- Matching ignores case and accents and needs every typed word, as typed or loosely (3
  letters or more, in order, in one word starting with the same letter: "custmr" finds
  Customers, "sls inv" Sales invoices). Matches as typed come before loose ones, then
  labels that start with what was typed (`shell/commandBarMatch.ts`).
- What was run for a text comes first the next time it, or its start, is typed (the
  latest 50, kept with the user's preferences).
- While it is open, the menu bar's menus open on a click only (a menu opening on hover
  would take the bar's keys).
- Arrow keys move, `Enter` runs and `Esc` closes. A disabled action is listed but does
  not run.
- How a screen offers commands:
  - `Page` registers its `actions` automatically, plus its `commands` prop.
  - A record modal registers its bar at the `modal` level, which covers the page's.
  - The store (`platform/commands.ts`) lives outside React state: the bar reads it when
    it opens.
- `PageAction.shortcut` is shown beside a command.

## Keyboard

Shortcuts are part of the commands: give a `PageAction` (or a `Command`) a `hotkey` in
Mantine's notation, and it is shown in the command bar and on hover.

- One window listener runs the front-most layer's hotkeys, even from inside a field
  (every page hotkey has a modifier or is a function key). A record modal covers its
  page.
- A confirmation or action dialog registers an empty layer, so no page shortcut acts
  under it.
- Keys are matched on physical keys. `mod` is Cmd on a Mac and Ctrl elsewhere, and Alt is
  shown as Option on a Mac.

| Key (Windows / Mac)                            | Command                                                       | Where                |
| ---------------------------------------------- | ------------------------------------------------------------- | -------------------- |
| `Alt+Q`, `Ctrl+K` / `Cmd+K`                    | command bar                                                   | everywhere           |
| `Ctrl+/` / `Cmd+/`                             | keyboard shortcuts                                            | everywhere           |
| `Alt+Left`, `Alt+Right` / `Cmd+[`, `Cmd+]`     | back, forward                                                 | everywhere           |
| `Ctrl+N` / `Cmd+N`                             | new                                                           | list                 |
| `F5`                                           | refresh                                                       | everywhere           |
| `Shift+F3`                                     | show or hide the filter pane                                  | list                 |
| `Alt+F3`                                       | filter on the value of the cell the cursor is on              | list                 |
| `Ctrl+E` / `Cmd+E`                             | edit list, view list                                          | list                 |
| `Ctrl+P` / `Cmd+P`                             | print (a preview window)                                      | list, record, report |
| `Ctrl+Delete` / `Cmd+Backspace`                | delete (asks first)                                           | record               |
| `Ctrl+Up` / `Cmd+Up`, `Ctrl+Down` / `Cmd+Down` | previous / next record of the list                            | record               |
| `Ctrl+Insert` / `Cmd+Shift+Enter`              | insert a line below the current one                           | lines                |
| `Ctrl+Delete` / `Cmd+Shift+Backspace`          | remove the current line                                       | lines                |
| `Ctrl+Enter` / `Cmd+Enter`                     | run the report                                                | report               |
| `Esc`                                          | close the command bar, a dialog or a modal                    | everywhere           |
| `Esc` in a changed field                       | put back the value it had on entry (then `Esc` closes)        | fields               |
| `Ctrl+W` / `Cmd+W`                             | close the command bar, else the front record, else the window | everywhere           |

On a Mac, `Cmd+Backspace` is ignored while you type in a field, where it deletes text.

The grid (`grid/DataGrid.tsx`) is one focusable element with a cell cursor:

- Arrow keys move the cursor. `PgUp` / `PgDn` move 10 rows.
- `Home` / `End` go to the row's first or last cell; with `Ctrl`, to the first or last
  row.
- `Enter` opens the row.
- A click moves the cursor. A click on the first column's text (drawn as a link) opens
  the row, Cmd+click (Ctrl+click) in a window of its own; a double click selects the
  cell's text.
- Shift with the arrows, `PgUp` / `PgDn`, `Ctrl+Home` / `End` or a click selects a
  range of rows.
- A row whose first column is empty (a draft invoice has no number until it is posted)
  shows its id there instead, dimmed ("#42"), so it still opens.
- `Ctrl+C` / `Cmd+C` copies the selected rows, else the cursor's row, with a header
  row (an HTML table and tab-separated text). Text highlighted in the grid is copied
  as text instead. "Copy cell" is in the command bar.
- In a record (lines, child lists) a grid shows at most 8 rows, then scrolls in its own
  box under its header.
- A document's lines (`record/CollectionGrid.tsx`) are inputs, but select and copy as
  rows do: Shift+click or Shift+Up / Down selects a range, Ctrl / Cmd+click adds or drops a
  line, Ctrl / Cmd+A on the table selects them all, Esc drops the selection (the record
  stays open). Ctrl / Cmd+C copies the selected lines, else the current one; text
  highlighted in a cell is copied as text. A double click selects the cell's text. No
  totals row: the document's totals are its own fields.

## Edit list

As in NAV, the list's cells become inputs (`list/useListEditor.ts`, `list/ListCell.tsx`).

- **Offered** only with `can.update`, and not on documents (they are written whole,
  header and lines in one request).
- **Editable cells:** fields with `writable.update`, minus the server-managed ones. A
  list row has no `_meta`, so locks are not known here: the server refuses a locked
  field, and its error lands on the cell.
- **Saving:** each changed row is one `PATCH` with the version it was read at and only
  its changed fields. A row is saved when the cursor leaves it and before going back
  to view mode (View list, `Ctrl+E`). Leaving the page with unsaved rows asks first.
- **Marks:** a bar at the start of a row marks it as changed (yellow), saving (gray) or
  refused (red).
- **Errors:** field errors put a red edge on the cell (the message is on hover). Every
  refused row is listed above the grid with its messages. On `VERSION_CONFLICT`, that
  row offers Reload or Keep my changes.
- **Keys:**
  - `Up` / `Down` and `Enter` move between rows; `Tab` moves between cells.
  - Inside an open dropdown or a text area, the keys belong to the field.
  - Rows don't open in edit mode.
