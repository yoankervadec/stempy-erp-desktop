import { Kbd, Text, UnstyledButton } from '@mantine/core'
import { useClickOutside, useHotkeys } from '@mantine/hooks'
import { Fragment, useContext, useEffect, useRef, useState } from 'react'
import {
  CommandContext,
  useCommandHotkeys,
  useCommandLayer,
  type Command,
  type CommandLevel
} from '../platform/commands'
import { describeLink, parseLink, useOpenLink } from '../platform/links'
import { usePersonalMenu } from '../platform/menu'
import { useRecentPages } from '../platform/recent'
import { useLocation, useRouter } from '@tanstack/react-router'
import { useMeta } from '../platform/meta'
import { isFocusLost } from '../platform/focus'
import { openModalCount } from '../platform/modalStack'
import { reportCommandBar } from '../platform/closeFront'
import { commandBarShard } from '../platform/scrollShards'
import { formatHotkey } from '../platform/hotkeys'
import { useText } from '../platform/useText'
import classes from './CommandBar.module.css'
import type { ActionGroups } from './Page'
import { orderSections, type Section } from './commandBarOrder'
import { isPicks, pickFor, rank, remember, termsOf, type Picked } from './commandBarMatch'
import { usePreference } from '../platform/preferences'

/** Offers a page's (or a modal's) action bar in the command bar. Renders nothing. */
export function CommandLayer({
  actions,
  extra = [],
  level = 'page'
}: {
  actions: ActionGroups
  extra?: Command[]
  level?: CommandLevel
}): null {
  const commands: Command[] = [
    ...actions.flat().flatMap((a) =>
      (a.items
        ? a.items.map((item) => ({
            ...item,
            key: `${a.key}:${item.key}`,
            label: `${a.label}: ${item.label}`,
            disabled: a.disabled || a.loading || item.disabled
          }))
        : [a]
      ).map((c) => ({
        id: c.key,
        label: c.label,
        hotkey: c.hotkey,
        disabled: c.disabled || c.loading,
        run: c.onClick
      }))
    ),
    ...extra
  ]
  useCommandLayer(commands, level)
  return null
}

const NO_PICKS: Picked[] = []

/**
 * Every page /meta.menu offers, the module as its hint; favourites first.
 * Pages hidden from the menu bar stay here: hiding tidies the menu only.
 */
function usePageCommands(): Command[] {
  const t = useText()
  const menu = usePersonalMenu()
  const favourites = new Set(menu.favourites.map((p) => p.id))
  return [
    ...menu.favourites.map((p) => ({
      id: `page:${p.id}`,
      label: p.label,
      hint: `${t('favourite')} - ${p.module}`,
      run: p.go
    })),
    ...menu.all
      .flatMap((m) => m.pages)
      .filter((p) => !favourites.has(p.id))
      .map((p) => ({ id: `page:${p.id}`, label: p.label, hint: p.module, run: p.go }))
  ]
}

function Palette({
  sections,
  linkCommand,
  picks,
  onPick,
  onClose
}: {
  sections: Section[]
  /** What was typed or pasted, when it is a deep link: the command that opens it. */
  linkCommand: (query: string) => Command | null
  /** What was run before for what was typed: it comes first. */
  picks: Picked[]
  onPick: (query: string, id: string) => void
  onClose: () => void
}): React.JSX.Element {
  const t = useText()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)

  // A menu that just closed hands the focus back to its button a moment later,
  // after this opened: keys landing outside the input still belong to the bar. The
  // input takes the focus back; the bar's own keys act at once.
  const keys = useRef<(e: KeyboardEvent) => boolean>(() => false)
  // Just opened, the focus is the bar's: a menu closing as it opens hands it back to its
  // button a moment later, which takes it back here.
  useEffect(() => {
    const until = Date.now() + 500
    const onFocus = (e: FocusEvent): void => {
      const bar = input.current?.parentElement
      if (Date.now() > until || !bar || bar.contains(e.target as Node)) return
      input.current?.focus()
    }
    document.addEventListener('focusin', onFocus, true)
    return () => document.removeEventListener('focusin', onFocus, true)
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.target === input.current) return
      // Focused before the key's default action: a typed letter lands in the input.
      input.current?.focus()
      if (keys.current(e)) e.stopPropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const terms = termsOf(query)
  const link = linkCommand(query)
  const picked = pickFor(picks, query)
  const ranked = orderSections(sections, terms.length > 0)
    .map((s) => ({ ...s, commands: rank(s.commands, terms, picked) }))
    .filter((s) => s.commands.length > 0)
  // The command picked before for this text: its section first, it at the top.
  const pickedAt = ranked.findIndex((s) => s.commands[0]?.id === picked)
  // A pasted link is the only result: nothing else would match its text anyway.
  const shown = link
    ? [{ id: 'link', title: t('commandsLink'), commands: [link] }]
    : pickedAt > 0
      ? [ranked[pickedAt], ...ranked.filter((_, i) => i !== pickedAt)]
      : ranked
  const flat = shown.flatMap((s) => s.commands)
  const current = Math.min(active, Math.max(0, flat.length - 1))

  useEffect(() => {
    list.current?.querySelector(`[data-index="${current}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [current])

  const run = (c: Command | undefined): void => {
    if (!c || c.disabled) return
    if (c !== link) onPick(query, c.id)
    onClose()
    c.run()
  }

  /** The bar's own keys: moving, running, closing. Whether the key was one of them. */
  const onKeyDown = (e: Pick<KeyboardEvent, 'key' | 'preventDefault'>): boolean => {
    if (e.key === 'ArrowDown') setActive((current + 1) % Math.max(1, flat.length))
    else if (e.key === 'ArrowUp') setActive((current - 1 + flat.length) % Math.max(1, flat.length))
    else if (e.key === 'Enter') run(flat[current])
    else if (e.key === 'Escape') onClose()
    else return false
    e.preventDefault()
    return true
  }
  useEffect(() => {
    keys.current = onKeyDown
  })

  let index = 0
  return (
    <>
      <input
        ref={input}
        className={classes.input}
        autoFocus
        // Escape here closes the bar only: Mantine's modals ignore keys from this input,
        // so a record modal open under the bar stays open.
        data-mantine-stop-propagation="true"
        placeholder={t('commandBarPlaceholder')}
        aria-label={t('commandBarPlaceholder')}
        value={query}
        onChange={(e) => {
          setQuery(e.currentTarget.value)
          setActive(0)
        }}
        onKeyDown={onKeyDown}
      />
      <div className={classes.list} ref={list} role="listbox">
        {flat.length === 0 && (
          <Text size="sm" c="dimmed" p="sm">
            {t('nothingMatches')}
          </Text>
        )}
        {shown.map((s) => (
          <Fragment key={s.id}>
            <div className={classes.section}>{s.title}</div>
            {s.commands.map((c) => {
              const i = index++
              return (
                <div
                  key={c.id}
                  role="option"
                  aria-selected={i === current}
                  aria-disabled={c.disabled || undefined}
                  data-index={i}
                  data-command={c.id}
                  className={classes.item}
                  onMouseMove={() => i !== current && setActive(i)}
                  onClick={() => run(c)}
                >
                  <span className={classes.label}>
                    {c.label}
                    {c.hint && <span className={classes.hint}>{c.hint}</span>}
                  </span>
                  {c.hotkey && <Kbd size="xs">{formatHotkey(c.hotkey)}</Kbd>}
                </div>
              )
            })}
          </Fragment>
        ))}
      </div>
    </>
  )
}

/**
 * The command bar, as in VS Code or Business Central's "Tell me": Alt+Q or
 * Ctrl+K, then type. It lists the front-most page's commands, every page, and
 * the application's own commands.
 */
export function CommandBar({
  appCommands,
  onOpenChange
}: {
  appCommands: Command[]
  /** Told as the bar opens and closes. */
  onOpenChange?: (open: boolean) => void
}): React.JSX.Element {
  const t = useText()
  const store = useContext(CommandContext)
  const pages = usePageCommands()
  const { recent } = useRecentPages()
  const router = useRouter()
  const { pathname, searchStr } = useLocation()
  const meta = useMeta()
  const openLink = useOpenLink()
  const linkCommand = (query: string): Command | null => {
    const link = parseLink(query)
    return link
      ? {
          id: 'openLink',
          label: t('openLink'),
          hint: describeLink(link, meta),
          run: () => void openLink(link)
        }
      : null
  }
  const [sections, setSections] = useState<Section[] | null>(null)
  // What was run for what was typed (the latest 50), kept with the user's preferences.
  const [picks, setPicks] = usePreference<Picked[]>('commandBar.picks', NO_PICKS, isPicks)

  /** What had the focus when the bar opened: it gets it back after a command. */
  const opener = useRef<HTMLElement | null>(null)
  /** The modals open then: a command that opened a dialog leaves the focus to it. */
  const modalsAtOpen = useRef(0)
  const open = (): void => {
    if (sections) return
    opener.current = document.activeElement as HTMLElement | null
    modalsAtOpen.current = openModalCount()
    // The pages opened last come first: the way back to what one was doing.
    const here = `${pathname}${searchStr}`
    const recentCommands: Command[] = recent
      .filter((r) => r.path !== here)
      .slice(0, 8)
      .map((r) => ({
        id: `recent:${r.path}`,
        label: r.label,
        run: () => router.history.push(r.path)
      }))
    setSections([
      { id: 'recent', title: t('recent'), commands: recentCommands },
      { id: 'thisPage', title: t('commandsThisPage'), commands: store?.current() ?? [] },
      { id: 'goTo', title: t('commandsGoTo'), commands: pages },
      { id: 'app', title: t('commandsApp'), commands: appCommands }
    ])
  }

  const isOpen = sections !== null
  useEffect(() => {
    onOpenChange?.(isOpen)
    reportCommandBar(isOpen ? () => setSections(null) : null)
    return () => reportCommandBar(null)
  }, [isOpen, onOpenChange])

  // The page's shortcuts; not while the bar itself is open.
  useCommandHotkeys(sections === null)

  // Closed: the focus goes back where it was, unless the command took it somewhere
  // (a dialog it opened, a page it went to, which focuses itself).
  const wasOpen = useRef(false)
  useEffect(() => {
    if (sections) {
      wasOpen.current = true
      return
    }
    if (!wasOpen.current) return
    wasOpen.current = false
    const timer = setTimeout(() => {
      const el = opener.current
      if (el?.isConnected && isFocusLost() && openModalCount() <= modalsAtOpen.current)
        el.focus({ preventScroll: true })
    }, 0)
    return () => clearTimeout(timer)
  }, [sections])

  // View > Search Pages and Commands, in the application menu.
  const openRef = useRef(open)
  useEffect(() => {
    openRef.current = open
  })
  useEffect(
    () =>
      window.stempy.menu.onCommand((command) => {
        if (command === 'commandBar') openRef.current()
      }),
    []
  )

  const close = (): void => setSections(null)
  // A click anywhere else (the page, a record, the rest of the header) closes it.
  const anchor = useClickOutside(() => sections && close())

  // Inside inputs too: the bar is reachable from anywhere.
  useHotkeys(
    [
      ['alt+q', open, { usePhysicalKeys: true }],
      ['mod+k', open]
    ],
    []
  )

  return (
    <div className={classes.anchor} ref={anchor}>
      <UnstyledButton
        className={classes.trigger}
        onClick={open}
        // Covered by the palette while it is open.
        tabIndex={sections ? -1 : undefined}
      >
        <span>{t('commandBarPlaceholder')}</span>
        <Kbd size="xs" className={classes.triggerKey}>
          {formatHotkey('alt+q')}
        </Kbd>
      </UnstyledButton>
      {/* Opens in place, as VS Code's: over the trigger, hanging from the header (above
          any record or dialog open under it), no grey layer. */}
      {sections && (
        <div
          className={classes.palette}
          role="dialog"
          aria-label={t('commandBarPlaceholder')}
          ref={(el) => {
            commandBarShard.current = el
          }}
        >
          <Palette
            sections={sections}
            linkCommand={linkCommand}
            picks={picks}
            onPick={(query, id) => setPicks((p) => remember(p, query, id))}
            onClose={close}
          />
        </div>
      )}
    </div>
  )
}
