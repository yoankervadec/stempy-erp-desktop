import { AppShell, Button, Group, Menu, UnstyledButton } from '@mantine/core'
import { useClickOutside, useHotkeys } from '@mantine/hooks'
import { notifications } from '@mantine/notifications'
import { Outlet, useLocation, useNavigate, useRouter, useRouterState } from '@tanstack/react-router'
import { useContext, useEffect, useRef, useState } from 'react'
import {
  CommandContext,
  CommandStore,
  runCommand,
  useCommandHotkeys,
  type Command
} from '../platform/commands'
import type { LanguageChoice, MenuCommand } from '../../../src/shared/bridge'
import {
  BACK_HOTKEY,
  FORWARD_HOTKEY,
  historyStep,
  isEditable,
  isMac,
  isNewWindowClick
} from '../platform/hotkeys'
import { useBusy } from '../platform/busy'
import { isAnyModalOpen } from '../platform/modalStack'
import { useHiddenNotices } from '../platform/notices'
import { useDisplay } from '../platform/display'
import { copyDiagnostics, useDiagnosticsContext } from '../platform/diagnostics'
import { DisplayDialog } from './DisplayDialog'
import { isTableWindow, openWindow, windowKind } from '../platform/windowKind'
import { leaveTo, parseLink, useOpenLink } from '../platform/links'
import { CustomizeMenuContext, usePersonalMenu, type MenuPage } from '../platform/menu'
import { isBoolean, usePreference } from '../platform/preferences'
import { useSession, useSessionInfo } from '../platform/session'
import { useText } from '../platform/useText'
import { UnsavedGuardHost } from './UnsavedGuardHost'
import classes from './AppLayout.module.css'
import { ChangePasswordDialog } from './ChangePasswordDialog'
import { CommandBar } from './CommandBar'
import { CustomizeMenu } from './CustomizeMenu'
import { openHelp } from '../platform/help'
import { HelpSheets } from './HelpSheets'
import { RecordStackProvider } from '../record/RecordStack'
import { formatDate } from '../platform/format'
import { useMe } from '../platform/me'
import { useLanguage } from '../platform/meta'
import { TimeZoneDialog } from './TimeZoneDialog'
import { UpdateButton } from './UpdateButton'
import { WorkDateDialog } from './WorkDateDialog'
import { showError } from './showError'
import { useOpenThisComputer } from './thisComputer'
import { POS_DRAFT_PATH } from '../pos/draft/path'
import { usePosOffered } from '../pos/posWorkstation'
import { PinIcon } from './PinIcon'

function CompanyMenu(): React.JSX.Element | null {
  const t = useText()
  const info = useSessionInfo()
  const { setCompany, refreshCompanies } = useSession()
  const router = useRouter()
  const current = info.companies.find((c) => c.id === info.companyId)
  // The SYSTEM company is administration, not a working company: named so, and listed apart.
  const name = current?.isSystem ? t('administration') : current?.code
  // A store account's session on its till works in that company only.
  const atTill = usePosOffered()
  const offered = atTill ? info.companies.filter((c) => c === current) : info.companies
  const working = offered.filter((c) => !c.isSystem)
  const system = offered.find((c) => c.isSystem)
  const switchTo = async (id: number): Promise<void> => {
    // The open screen showed the other company's records. Kept there (unsaved
    // changes the user chose to keep): no switch.
    if (await leaveTo(router, '/')) await setCompany(id)
  }
  if (!current) return null
  // A menu even for one company: opening it reads the list again, so a company
  // created since the sign-in shows (GET /auth/session).
  return (
    <Menu position="bottom-end" onOpen={() => void refreshCompanies()}>
      <Menu.Target>
        <Button variant="subtle" className={classes.headerButton} title={t('company')}>
          {name}
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{t('company')}</Menu.Label>
        {working.map((c) => (
          <Menu.Item
            key={c.id}
            disabled={c.id === info.companyId}
            onClick={() => void switchTo(c.id)}
          >
            {c.code}
            {c.description ? ` - ${c.description}` : ''}
          </Menu.Item>
        ))}
        {system && (
          <>
            {working.length > 0 && <Menu.Divider />}
            <Menu.Item
              disabled={system.id === info.companyId}
              onClick={() => void switchTo(system.id)}
            >
              {t('administration')}
            </Menu.Item>
          </>
        )}
      </Menu.Dropdown>
    </Menu>
  )
}

/**
 * The session's work date, while one is set (NAV shows it in its status bar):
 * a marked button in the header, opening the dialog that changes it.
 */
function WorkDateIndicator({ onOpen }: { onOpen: () => void }): React.JSX.Element | null {
  const t = useText()
  const language = useLanguage()
  const { workDate } = useMe()
  if (!workDate) return null
  return (
    <UnstyledButton className={classes.workDate} onClick={onOpen} title={t('setWorkDate')}>
      {t('workDateShown', { date: formatDate(workDate, language) })}
    </UnstyledButton>
  )
}

function UserMenu({
  onChangePassword,
  onDisplay,
  onWorkDate,
  onTimeZone,
  onThisComputer,
  onPos
}: {
  onChangePassword: () => void
  onDisplay: () => void
  onWorkDate: () => void
  onTimeZone: () => void
  /** Null: no workstations in /meta. */
  onThisComputer: (() => void) | null
  /** Null: not a store account on a workstation of its store. */
  onPos: (() => void) | null
}): React.JSX.Element {
  const t = useText()
  const info = useSessionInfo()
  const { setLanguage, logout } = useSession()
  const choices: { value: LanguageChoice; label: string }[] = [
    { value: null, label: t('languageCompanyDefault') },
    { value: 'fr', label: t('languageFr') },
    { value: 'en', label: t('languageEn') }
  ]
  return (
    <Menu position="bottom-end">
      <Menu.Target>
        <Button variant="subtle" className={classes.headerButton}>
          {info.user.name}
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{t('language')}</Menu.Label>
        {choices.map((c) => (
          <Menu.Item
            key={String(c.value)}
            disabled={info.user.language === c.value}
            onClick={() => setLanguage(c.value).catch((e) => showError(e, t('requestId')))}
          >
            {c.label}
          </Menu.Item>
        ))}
        <Menu.Divider />
        <Menu.Item onClick={onTimeZone}>{t('timeZoneMenu')}</Menu.Item>
        <Menu.Item onClick={onWorkDate}>{t('setWorkDate')}</Menu.Item>
        <Menu.Item onClick={onDisplay}>{t('display')}</Menu.Item>
        {onThisComputer && <Menu.Item onClick={onThisComputer}>{t('thisComputer')}</Menu.Item>}
        {onPos && <Menu.Item onClick={onPos}>{t('pos')}</Menu.Item>}
        <Menu.Item onClick={onChangePassword}>{t('changePassword')}</Menu.Item>
        <Menu.Item color="red" onClick={() => logout()}>
          {t('signOut')}
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  )
}

const BAR_HEIGHT = 30
const HEADER_HEIGHT = 36

/**
 * The menu bar, from /meta.menu as the user arranged it: favourites first, then
 * one dropdown per module, its resources then its reports. The module holding
 * the open page is marked.
 */
function MenuBar({
  pinned,
  hoverOpens,
  onTogglePin,
  onNavigate,
  onCustomize
}: {
  pinned: boolean
  /**
   * Whether a menu opens on hover. Not while the command bar is open: an opening menu
   * takes the focus, and the keys typed in the bar would go to it.
   */
  hoverOpens: boolean
  onTogglePin: () => void
  onNavigate: () => void
  onCustomize: () => void
}): React.JSX.Element {
  const t = useText()
  // The open menu: they open one at a time, and the command bar closes it as it opens.
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  // The menu opened (or kept open) by a click or the keyboard: it alone takes the focus,
  // and gives it back as it closes. One opened by the pointer passing over leaves the
  // focus where it is, so typing in a field goes on in the field.
  const [clickedMenu, setClickedMenu] = useState<string | null>(null)
  const clicking = useRef<string | null>(null)
  const [hoverWas, setHoverWas] = useState(hoverOpens)
  if (hoverWas !== hoverOpens) {
    setHoverWas(hoverOpens)
    if (!hoverOpens) setOpenMenu(null)
  }
  const menu = usePersonalMenu()
  const { pathname } = useLocation()
  const isOpen = (id: string): boolean => {
    const [kind, key] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)]
    if (kind === 'r') return pathname === `/r/${key}` || pathname.startsWith(`/r/${key}/`)
    if (kind === 'screen') return pathname === `/s/${key}`
    return pathname === `/reports/${key}`
  }
  const item = (p: MenuPage): React.JSX.Element => (
    <Menu.Item
      key={p.id}
      data-active={isOpen(p.id) || undefined}
      title={t('modClickNewWindow', { key: isMac ? 'Cmd' : 'Ctrl' })}
      onClick={(e) => {
        onNavigate()
        // Cmd+click (Ctrl+click): in a window of its own, as a browser does.
        if (isNewWindowClick(e)) openWindow(p.path, 'app')
        else p.go()
      }}
    >
      {p.label}
    </Menu.Item>
  )
  const dropdown = (
    id: string,
    label: string,
    active: boolean,
    body: React.ReactNode
  ): React.JSX.Element => (
    // Not portaled: an unpinned bar closes on a click outside it, and its
    // dropdowns must count as inside. Opens on hover; a click and the keyboard still work.
    <Menu
      key={id}
      position="bottom-start"
      offset={0}
      withinPortal={false}
      trigger={hoverOpens ? 'click-hover' : 'click'}
      opened={openMenu === id}
      onChange={(open) => {
        setOpenMenu((current) => (open ? id : current === id ? null : current))
        // Decided as it opens (a click comes before its delayed opening); left as is
        // when it closes, so the focus goes back.
        if (open) setClickedMenu(clicking.current === id ? id : null)
        clicking.current = null
      }}
      trapFocus={clickedMenu === id}
      returnFocus={clickedMenu === id}
      openDelay={60}
      closeDelay={150}
    >
      <Menu.Target>
        <UnstyledButton
          className={classes.menuButton}
          data-active={active || undefined}
          // Enter and Space click it too.
          onClick={() => {
            clicking.current = id
            setClickedMenu(id)
          }}
        >
          {label}
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown miw={200}>{body}</Menu.Dropdown>
    </Menu>
  )

  return (
    <nav className={classes.menuBar} aria-label={t('menu')}>
      <Group gap={0} wrap="nowrap" className={classes.menuGroups}>
        {menu.favourites.length > 0 &&
          dropdown('favourites', t('favourites'), false, menu.favourites.map(item))}
        {menu.favourites.length > 0 && <span className={classes.menuRule} />}
        {menu.shown.map((m) => {
          // Screens are pages of records too: with the resources, above the reports.
          const isReport = (p: MenuPage): boolean => p.id.startsWith('report:')
          const resources = m.pages.filter((p) => !isReport(p))
          const reports = m.pages.filter(isReport)
          return dropdown(
            m.id,
            m.label,
            m.pages.some((p) => isOpen(p.id)),
            <>
              {resources.map(item)}
              {resources.length > 0 && reports.length > 0 && <Menu.Divider />}
              {reports.map(item)}
            </>
          )
        })}
      </Group>
      <Group gap={0} wrap="nowrap">
        <UnstyledButton
          className={classes.pinButton}
          aria-label={t('customizeMenu')}
          title={t('customizeMenu')}
          onClick={onCustomize}
        >
          <CustomizeIcon />
        </UnstyledButton>
        <UnstyledButton
          className={classes.pinButton}
          aria-pressed={pinned}
          aria-label={pinned ? t('unpinMenu') : t('pinMenu')}
          title={pinned ? t('unpinMenu') : t('pinMenu')}
          onClick={onTogglePin}
        >
          <PinIcon pinned={pinned} />
        </UnstyledButton>
      </Group>
    </nav>
  )
}

/** Three sliders: arrange the menu. */
function CustomizeIcon(): React.JSX.Element {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
      <path d="M1 2.5h10M1 6h10M1 9.5h10" stroke="currentColor" strokeWidth="1.1" />
      <path d="M3 1v3M8 4.5v3M5 8v3" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  )
}

function MenuIcon(): React.JSX.Element {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path d="M1 3h12M1 7h12M1 11h12" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

/**
 * A table window: one list alone (its table, search and filters), no header,
 * menu or command bar. Its rows still open in modals.
 */
function TableWindowLayout(): React.JSX.Element {
  const [commands] = useState(() => new CommandStore())
  return (
    <CommandContext.Provider value={commands}>
      <TableWindowHotkeys />
      <HelpSheets />
      <RecordStackProvider>
        <Outlet />
      </RecordStackProvider>
    </CommandContext.Provider>
  )
}

/** The list's shortcuts (Shift+F3, F5...): there is no command bar to hold them here. */
function TableWindowHotkeys(): null {
  const t = useText()
  useCommandHotkeys()
  const commands = useContext(CommandContext)
  const { logout } = useSession()
  const { stepZoom } = useDisplay()
  // The application menu's items that make sense here: the list's own commands, zoom.
  useEffect(
    () =>
      window.stempy.menu.onCommand((command) => {
        if (command.startsWith('page:')) runCommand(commands, command.slice(5))
        else if (command === 'signOut') void logout()
        else if (command === 'zoomIn') stepZoom(1)
        else if (command === 'zoomOut') stepZoom(-1)
        else if (command === 'zoomReset') stepZoom(0)
        else if (command === 'shortcuts') openHelp('shortcuts')
        else if (command === 'filterSyntax') openHelp('filters')
        else if (command === 'diagnosticsCopied')
          notifications.show({ message: t('diagnosticsCopied') })
      }),
    [commands, logout, stepZoom, t]
  )
  return null
}

export function AppLayout(): React.JSX.Element {
  useDiagnosticsContext()
  // A page's loader is asking for its data: the page before stays, the cursor is busy.
  useBusy(useRouterState({ select: (s) => s.isLoading }))
  // The POS (and its draft) takes the whole window, no application header or menu.
  const isPos = useRouterState({
    select: ({ location: l }) => l.pathname === '/pos' || l.pathname === POS_DRAFT_PATH
  })
  if (isPos) return <Outlet />
  return (
    <>
      {isTableWindow ? <TableWindowLayout /> : <MainLayout />}
      <UnsavedGuardHost />
    </>
  )
}

/**
 * The stack of record modals holds the whole window, not just the page: the
 * user menu opens a record too ("This computer"). Its modals are portaled.
 */
function MainLayout(): React.JSX.Element {
  // Around the record modals too: a record's commands (F5, Cmd+P) cover the page's.
  const [commands] = useState(() => new CommandStore())
  return (
    <CommandContext.Provider value={commands}>
      <RecordStackProvider>
        <MainShell commands={commands} />
      </RecordStackProvider>
    </CommandContext.Provider>
  )
}

function MainShell({ commands }: { commands: CommandStore }): React.JSX.Element {
  const t = useText()
  const navigate = useNavigate()
  const router = useRouter()
  const here = useLocation()
  const [pinned, setPinned] = usePreference('shell.menuPinned', true, isBoolean)
  // Unpinned, the bar shows over the page until a page is chosen or the user looks away.
  const [shown, setShown] = useState(false)
  const header = useClickOutside(() => setShown(false))
  useHotkeys([['Escape', () => setShown(false)]], [], true)
  const barVisible = pinned || shown
  // Modals and dialogs start under the header (theme.css): it stays in view and usable.
  const headerHeight = pinned ? HEADER_HEIGHT + BAR_HEIGHT : HEADER_HEIGHT
  useEffect(() => {
    const root = document.documentElement.style
    root.setProperty('--app-header-height', `${headerHeight}px`)
    return () => void root.removeProperty('--app-header-height')
  }, [headerHeight])
  const [customizing, setCustomizing] = useState(false)
  const [commandBarOpen, setCommandBarOpen] = useState(false)
  const [changingPassword, setChangingPassword] = useState(false)
  const [displaying, setDisplaying] = useState(false)
  const [settingWorkDate, setSettingWorkDate] = useState(false)
  const [settingTimeZone, setSettingTimeZone] = useState(false)
  const { stepZoom } = useDisplay()
  const customize = (): void => {
    setShown(false)
    setCustomizing(true)
  }
  const { logout } = useSession()
  const openLink = useOpenLink()

  // A deep link pasted anywhere but in a field opens it (in a field, it is text).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent): void => {
      if (isEditable(e.target)) return
      const link = parseLink(e.clipboardData?.getData('text/plain') ?? '')
      if (!link) return
      e.preventDefault()
      void openLink(link)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })

  // Back and forward through the pages: the system's keys and the mouse's side buttons.
  // Not over an open record: leaving it would drop a value still being typed.
  useEffect(() => {
    const go = (step: -1 | 1): void => {
      if (isAnyModalOpen()) return
      if (step < 0) router.history.back()
      else router.history.forward()
    }
    const onKey = (e: KeyboardEvent): void => {
      const step = historyStep(e)
      if (step === 0) return
      e.preventDefault()
      go(step)
    }
    const onMouse = (e: MouseEvent): void => {
      if (e.button !== 3 && e.button !== 4) return
      e.preventDefault()
      go(e.button === 3 ? -1 : 1)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mouseup', onMouse)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mouseup', onMouse)
    }
  }, [router])

  // The application menu's items (File, View...), for this window when it is in front.
  const menuActions = useRef<Partial<Record<MenuCommand, () => void>>>({})
  useEffect(() => {
    menuActions.current = {
      home: () => void navigate({ to: '/' }),
      back: () => router.history.back(),
      forward: () => router.history.forward(),
      pinMenu: () => {
        setPinned((p) => !p)
        setShown(false)
      },
      customizeMenu: customize,
      changePassword: () => setChangingPassword(true),
      display: () => setDisplaying(true),
      zoomIn: () => stepZoom(1),
      zoomOut: () => stepZoom(-1),
      zoomReset: () => stepZoom(0),
      diagnosticsCopied: () => notifications.show({ message: t('diagnosticsCopied') }),
      shortcuts: () => openHelp('shortcuts'),
      filterSyntax: () => openHelp('filters'),
      signOut: () => void logout()
    }
  })
  useEffect(
    () =>
      window.stempy.menu.onCommand((command) => {
        if (command.startsWith('page:')) runCommand(commands, command.slice(5))
        else menuActions.current[command]?.()
      }),
    [commands]
  )

  const notices = useHiddenNotices()
  const openThisComputer = useOpenThisComputer()
  const openPos = usePosOffered() ? () => void navigate({ to: '/pos' }) : null
  // A store account on its till opens on the POS, not the home page.
  useEffect(() => {
    if (windowKind !== 'main') return
    void window.stempy.pos
      .openAtLaunch()
      .then((open) => {
        if (open) void navigate({ to: '/pos' })
      })
      .catch(() => undefined)
  }, [navigate])
  const appCommands: Command[] = [
    { id: 'app:home', label: t('home'), run: () => void navigate({ to: '/' }) },
    {
      id: 'app:back',
      label: t('goBack'),
      hotkey: BACK_HOTKEY,
      disabled: !router.history.canGoBack(),
      run: () => router.history.back()
    },
    {
      id: 'app:forward',
      label: t('goForward'),
      hotkey: FORWARD_HOTKEY,
      run: () => router.history.forward()
    },
    {
      id: 'app:newWindow',
      label: t('openInNewWindow'),
      run: () => openWindow(`${here.pathname}${here.searchStr}`, 'app')
    },
    {
      id: 'app:pin',
      label: pinned ? t('unpinMenu') : t('pinMenu'),
      run: () => {
        setPinned((p) => !p)
        setShown(false)
      }
    },
    { id: 'app:customizeMenu', label: t('customizeMenu'), run: customize },
    { id: 'app:changePassword', label: t('changePassword'), run: () => setChangingPassword(true) },
    ...(openThisComputer
      ? [{ id: 'app:thisComputer', label: t('thisComputer'), run: openThisComputer }]
      : []),
    ...(openPos ? [{ id: 'app:pos', label: t('pos'), run: openPos }] : []),
    {
      id: 'app:posDraft',
      label: t('posDraft'),
      run: () => void navigate({ to: POS_DRAFT_PATH })
    },
    { id: 'app:display', label: t('display'), run: () => setDisplaying(true) },
    { id: 'app:workDate', label: t('setWorkDate'), run: () => setSettingWorkDate(true) },
    { id: 'app:timeZone', label: t('timeZoneMenu'), run: () => setSettingTimeZone(true) },
    {
      id: 'app:shortcuts',
      label: t('keyboardShortcuts'),
      hotkey: 'mod+/',
      run: () => openHelp('shortcuts')
    },
    { id: 'app:filterSyntax', label: t('filterHelp'), run: () => openHelp('filters') },
    {
      id: 'app:copyDiagnostics',
      label: t('copyDiagnostics'),
      run: () => void copyDiagnostics(t('diagnosticsCopied'))
    },
    ...(notices.hidden.length > 0
      ? [{ id: 'app:showNotices', label: t('showHiddenNotices'), run: notices.showAll }]
      : []),
    { id: 'app:signOut', label: t('signOut'), run: () => void logout() }
  ]

  return (
    <>
      <CustomizeMenuContext.Provider value={customize}>
        <HelpSheets />
        <AppShell
          header={{ height: headerHeight }}
          padding={0}
          // Above the modals (200, their questions 250) and popovers (300): the command
          // bar hangs from the header over whatever is open.
          zIndex={350}
          transitionDuration={0}
        >
          <AppShell.Header className={classes.header} ref={header}>
            <Group
              h={HEADER_HEIGHT}
              px="xs"
              justify="space-between"
              wrap="nowrap"
              className={classes.titleBar}
            >
              <Group gap={6} wrap="nowrap">
                {!pinned && (
                  <UnstyledButton
                    className={classes.headerIcon}
                    aria-label={t('toggleMenu')}
                    title={t('toggleMenu')}
                    aria-expanded={shown}
                    onClick={() => setShown((o) => !o)}
                  >
                    <MenuIcon />
                  </UnstyledButton>
                )}
                <UnstyledButton
                  className={classes.appName}
                  onClick={() => {
                    setShown(false)
                    void navigate({ to: '/' })
                  }}
                >
                  {t('appName')}
                </UnstyledButton>
              </Group>
              <CommandBar appCommands={appCommands} onOpenChange={setCommandBarOpen} />
              <Group gap={2} wrap="nowrap">
                <UpdateButton />
                <WorkDateIndicator onOpen={() => setSettingWorkDate(true)} />
                <CompanyMenu />
                <UserMenu
                  onChangePassword={() => setChangingPassword(true)}
                  onDisplay={() => setDisplaying(true)}
                  onWorkDate={() => setSettingWorkDate(true)}
                  onTimeZone={() => setSettingTimeZone(true)}
                  onThisComputer={openThisComputer}
                  onPos={openPos}
                />
              </Group>
            </Group>
            {barVisible && (
              <div className={pinned ? undefined : classes.floatingBar}>
                <MenuBar
                  pinned={pinned}
                  hoverOpens={!commandBarOpen}
                  onTogglePin={() => {
                    setPinned((p) => !p)
                    setShown(false)
                  }}
                  onNavigate={() => setShown(false)}
                  onCustomize={customize}
                />
              </div>
            )}
          </AppShell.Header>
          <AppShell.Main>
            <Outlet />
          </AppShell.Main>
        </AppShell>
        <CustomizeMenu opened={customizing} onClose={() => setCustomizing(false)} />
        {changingPassword && <ChangePasswordDialog onClose={() => setChangingPassword(false)} />}
        {displaying && <DisplayDialog onClose={() => setDisplaying(false)} />}
        {settingWorkDate && <WorkDateDialog onClose={() => setSettingWorkDate(false)} />}
        {settingTimeZone && <TimeZoneDialog onClose={() => setSettingTimeZone(false)} />}
      </CustomizeMenuContext.Provider>
    </>
  )
}
