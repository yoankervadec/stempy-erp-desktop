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
import { commandBarShard } from '../platform/scrollShards'
import { formatHotkey } from '../platform/hotkeys'
import { useText } from '../platform/useText'
import classes from './CommandBar.module.css'
import type { ActionGroups } from './Page'
import { orderSections, type Section } from './commandBarOrder'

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

/** Lower case, accents dropped: "Écriture" matches "ecri". */
function fold(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

function matches(c: Command, terms: string[]): boolean {
  const text = fold(`${c.label} ${c.hint ?? ''}`)
  return terms.every((t) => text.includes(t))
}

/**
 * Pages whose label starts with all that was typed come first ("account ledger"
 * before "Accounts", whose module hint holds "ledger"), then those whose label
 * starts with its first word.
 */
function rank(commands: Command[], terms: string[]): Command[] {
  if (terms.length === 0) return commands
  const whole = terms.join(' ')
  const score = (c: Command): number => {
    const label = fold(c.label)
    return label.startsWith(whole) ? 0 : label.startsWith(terms[0]) ? 1 : 2
  }
  return [...commands].sort((a, b) => score(a) - score(b))
}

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
  onClose
}: {
  sections: Section[]
  /** What was typed or pasted, when it is a deep link: the command that opens it. */
  linkCommand: (query: string) => Command | null
  onClose: () => void
}): React.JSX.Element {
  const t = useText()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)

  // A menu that just closed hands the focus back to its button a moment later,
  // after this opened: keys landing outside the input still belong to the bar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.target === input.current) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
        return
      }
      // Focused before the key's default action: a typed letter lands in the input.
      input.current?.focus()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const terms = fold(query).split(/\s+/).filter(Boolean)
  const link = linkCommand(query)
  // A pasted link is the only result: nothing else would match its text anyway.
  const shown = link
    ? [{ title: t('commandsLink'), commands: [link] }]
    : orderSections(sections, terms.length > 0)
        .map((s) => ({
          ...s,
          commands: rank(
            s.commands.filter((c) => matches(c, terms)),
            terms
          )
        }))
        .filter((s) => s.commands.length > 0)
  const flat = shown.flatMap((s) => s.commands)
  const current = Math.min(active, Math.max(0, flat.length - 1))

  useEffect(() => {
    list.current?.querySelector(`[data-index="${current}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [current])

  const run = (c: Command | undefined): void => {
    if (!c || c.disabled) return
    onClose()
    c.run()
  }

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((current + 1) % Math.max(1, flat.length))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((current - 1 + flat.length) % Math.max(1, flat.length))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      run(flat[current])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }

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
export function CommandBar({ appCommands }: { appCommands: Command[] }): React.JSX.Element {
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
          <Palette sections={sections} linkCommand={linkCommand} onClose={close} />
        </div>
      )}
    </div>
  )
}
