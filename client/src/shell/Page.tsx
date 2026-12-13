import { Anchor, Box, Button, Divider, Group, Menu, Text } from '@mantine/core'
import { useLocation } from '@tanstack/react-router'
import { Fragment, useEffect, useRef, type ReactNode } from 'react'
import { focusPageTarget, isFocusLost } from '../platform/focus'
import { isAnyModalOpen, onModalStackChange } from '../platform/modalStack'
import type { Command } from '../platform/commands'
import { formatHotkey } from '../platform/hotkeys'
import { isLinkable, useCopyLink } from '../platform/links'
import { useRecentPages } from '../platform/recent'
import { usePersonalMenu } from '../platform/menu'
import { useText } from '../platform/useText'
import { useWindowTitle } from '../platform/windowTitle'
import { CommandLayer } from './CommandBar'
import { FavouriteStar } from './CustomizeMenu'
import classes from './Page.module.css'

/**
 * One command of a page, drawn in its action bar. Kept as data (not a button) so
 * the command bar and the keyboard shortcuts can reach the same commands.
 */
export interface PageAction {
  key: string
  label: string
  onClick: () => void
  disabled?: boolean
  /** Shown on hover, e.g. why the action is disabled. */
  title?: string
  loading?: boolean
  /** The key that runs it, in Mantine's notation ("mod+n", "f5"); shown on hover. */
  hotkey?: string
  /** The page's main action (Save): drawn filled. Others are flat. */
  primary?: boolean
  danger?: boolean
  /**
   * A menu instead of a command (Export: Excel, CSV): the button opens it, and
   * the command bar offers each item as "<label>: <item>". onClick is not used.
   */
  items?: PageAction[]
}

/** Groups of actions, separated by a rule; empty groups are dropped. */
export type ActionGroups = PageAction[][]

/** "/r/salesInvoice/4", "/r/salesInvoice/new": a record's route, shown as its list and a modal. */
function isRecordRoute(pathname: string): boolean {
  return /^\/r\/[^/]+\/[^/]+$/.test(pathname)
}

export function ActionButton({ action }: { action: PageAction }): React.JSX.Element {
  if (action.items) {
    return (
      <Menu position="bottom-start" disabled={action.disabled}>
        <Menu.Target>
          <Button
            variant="subtle"
            color="dark"
            disabled={action.disabled}
            loading={action.loading}
            title={action.title}
            className={classes.flat}
          >
            {action.label}
          </Button>
        </Menu.Target>
        <Menu.Dropdown>
          {action.items.map((item) => (
            <Menu.Item
              key={item.key}
              disabled={item.disabled}
              title={item.title}
              onClick={item.onClick}
            >
              {item.label}
            </Menu.Item>
          ))}
        </Menu.Dropdown>
      </Menu>
    )
  }
  return (
    <Button
      variant={action.primary ? 'filled' : 'subtle'}
      color={action.danger ? 'red' : action.primary ? undefined : 'dark'}
      disabled={action.disabled}
      loading={action.loading}
      title={
        [action.title, action.hotkey && formatHotkey(action.hotkey)].filter(Boolean).join(' - ') ||
        undefined
      }
      onClick={action.onClick}
      className={action.primary ? undefined : classes.flat}
    >
      {action.label}
    </Button>
  )
}

/** The action groups in a row, a vertical rule between groups. */
export function ActionBar({ groups }: { groups: ActionGroups }): React.JSX.Element | null {
  const shown = groups.filter((g) => g.length > 0)
  if (shown.length === 0) return null
  return (
    <Group gap={2} wrap="wrap">
      {shown.map((group, i) => (
        <Fragment key={group[0].key}>
          {i > 0 && <Divider orientation="vertical" mx={4} />}
          {group.map((a) => (
            <ActionButton key={a.key} action={a} />
          ))}
        </Fragment>
      ))}
    </Group>
  )
}

export interface PageProps {
  title: ReactNode
  /** Beside the title, e.g. a "New" badge. */
  badge?: ReactNode
  /** Above the title: where this page sits, the first part clickable. */
  parent?: { label: string; onClick: () => void }
  actions?: ActionGroups
  /** Right end of the action bar: search box, column chooser. */
  tools?: ReactNode
  /** More commands for the command bar, beyond the action bar's. */
  commands?: Command[]
  /** The menu page this is ("r:<resourceKey>"): a star beside the title makes it a favourite. */
  favourite?: string
  /**
   * The body lays out its own columns (a list's filter pane beside its grid): no
   * padding, a row that fills the window's height.
   */
  flush?: boolean
  /** A table window: the tools only (search, filters, columns), no title or actions. */
  bare?: boolean
  children: ReactNode
}

/**
 * The frame of every signed-in screen: a header band (breadcrumb, title, action
 * bar) that stays at the top while the body scrolls.
 */
export function Page({
  title,
  badge,
  parent,
  actions,
  tools,
  commands,
  favourite,
  flush,
  bare,
  children
}: PageProps): React.JSX.Element {
  const t = useText()
  const menu = usePersonalMenu()
  const { pathname, searchStr } = useLocation()
  const copyLink = useCopyLink()
  const root = useRef<HTMLDivElement>(null)
  // The window is named after the page (records open over it name it in turn).
  useWindowTitle(typeof title === 'string' ? title : null, 'page')

  // The page takes the focus (its grid, a report's first parameter) when it opens,
  // and again when the last modal over it closes and left the focus nowhere. Never
  // from a field the user is in, never under a modal.
  useEffect(() => {
    const take = (): void => {
      if (root.current && isFocusLost() && !isAnyModalOpen()) focusPageTarget(root.current)
    }
    const frame = requestAnimationFrame(take)
    let timer: ReturnType<typeof setTimeout> | undefined
    const unsubscribe = onModalStackChange(() => {
      clearTimeout(timer)
      // After the modal's own focus return, which comes first when its opener is still there.
      timer = setTimeout(take, 50)
    })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      unsubscribe()
    }
  }, [pathname, searchStr])
  // Recent pages: this one, once it has a name (not the home page, not a table window).
  // On a record's route the page is the list under it: the record's modal is what
  // was opened, and it remembers itself under its own title.
  const { remember } = useRecentPages()
  const recentLabel =
    typeof title === 'string' && !bare && pathname !== '/' && !isRecordRoute(pathname)
      ? title
      : null
  // A report keeps its run; a list is remembered plain (a link's filter is a one-off view).
  const recentSearch = pathname.startsWith('/r/') ? '' : searchStr
  useEffect(() => {
    if (recentLabel && isLinkable(pathname)) remember(`${pathname}${recentSearch}`, recentLabel)
  }, [recentLabel, pathname, recentSearch, remember])
  // A link to what is on screen; named after the page when its title is plain text.
  const linkCommand: Command[] = isLinkable(pathname)
    ? [
        {
          id: 'copyLink',
          label: t('copyLink'),
          run: () => copyLink(pathname, typeof title === 'string' ? title : undefined, searchStr)
        }
      ]
    : []
  const bar = actions && <ActionBar groups={actions} />
  const favouriteCommand: Command[] =
    favourite && menu.page(favourite)
      ? [
          {
            id: 'favourite',
            label: menu.isFavourite(favourite) ? t('removeFavourite') : t('addFavourite'),
            run: () => menu.toggleFavourite(favourite)
          }
        ]
      : []
  if (bare) {
    return (
      <div className={classes.page} data-flush={flush || undefined} ref={root}>
        {tools && (
          <Box className={classes.header}>
            <Group justify="flex-end" wrap="nowrap" gap="xs">
              {tools}
            </Group>
          </Box>
        )}
        <Box className={flush ? classes.flushBody : classes.body}>{children}</Box>
        <CommandLayer actions={actions ?? []} extra={commands ?? []} />
      </div>
    )
  }
  return (
    <div className={classes.page} data-flush={flush || undefined} ref={root}>
      <Box className={classes.header}>
        {parent && (
          <Text size="xs" c="dimmed" mb={2}>
            <Anchor size="xs" onClick={parent.onClick}>
              {parent.label}
            </Anchor>
          </Text>
        )}
        <Group gap="xs" wrap="nowrap">
          <Text component="h1" className={classes.title}>
            {title}
          </Text>
          {favourite && <FavouriteStar id={favourite} />}
          {badge}
        </Group>
        {(bar || tools) && (
          <Group justify="space-between" wrap="nowrap" mt={6} gap="md" mih={26}>
            {bar ?? <span />}
            {tools && (
              <Group gap="xs" wrap="nowrap">
                {tools}
              </Group>
            )}
          </Group>
        )}
      </Box>
      <Box className={flush ? classes.flushBody : classes.body}>{children}</Box>
      <CommandLayer
        actions={actions ?? []}
        extra={[...(commands ?? []), ...favouriteCommand, ...linkCommand]}
      />
    </div>
  )
}
