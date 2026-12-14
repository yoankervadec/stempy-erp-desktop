import { Group, Modal, Text } from '@mantine/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Id, MetaResource } from '../api/types'
import { useCopyLink } from '../platform/links'
import { useRecentPages } from '../platform/recent'
import { beginBusy, useBusy } from '../platform/busy'
import { returnFocusTo } from '../platform/focus'
import { useIsTopModal } from '../platform/modalStack'
import { combineSaveStates, SaveStatusContext, type SaveState } from '../platform/saveStatus'
import { useUnsavedGuard } from '../platform/unsaved'
import { SaveDot } from '../shell/SaveDot'
import { useText } from '../platform/useText'
import { ConfirmDialog } from '../shell/ConfirmDialog'
import { ErrorBoundary } from '../shell/ErrorBoundary'
import { CommandLayer } from '../shell/CommandBar'
import { useWindowTitle } from '../platform/windowTitle'
import { ActionBar } from '../shell/Page'
import { recordModalSize } from './modalSize'
import classes from './RecordModal.module.css'
import { RecordView } from './RecordView'

/**
 * The modal's frame, in place of its scroll area: nothing in it scrolls as a whole.
 * The title, the action bar and the tabs stay put; the record's content and its
 * FactBox pane scroll each in their own box (RecordView). Mantine gives it the
 * content's largest height, which a small record (as tall as its content) needs.
 */
function RecordFrame({
  style,
  children
}: {
  style?: React.CSSProperties
  children?: React.ReactNode
}): React.JSX.Element {
  return (
    <div className={classes.frame} style={style}>
      {children}
    </div>
  )
}

/**
 * Stacked large records, as a stack of cards: each one starts STEP lower than the one
 * under it and is SIDE wider on each side, so of the ones under it only a strip along
 * the top shows (the stack's depth, not their content). At most MAX_DEPTH steps: the
 * deeper ones sit with the last.
 */
const STEP = 8
const SIDE = 12
const MAX_DEPTH = 3

/** Names the window after the record while it shows (platform/windowTitle.ts). */
function WindowTitle({ title }: { title: string }): null {
  useWindowTitle(title, 'modal')
  return null
}

/** Tells once the record is in (the modal shows from then on). */
function ReportShown({ shown, onShown }: { shown: boolean; onShown: () => void }): null {
  useEffect(() => {
    if (shown) onShown()
  }, [shown, onShown])
  return null
}

/** Adds a record to the recent pages while its modal is open. */
function RememberRecent({ path, label }: { path: string; label: string }): null {
  const { remember } = useRecentPages()
  useEffect(() => {
    remember(path, label)
  }, [remember, path, label])
  return null
}

/**
 * A record in a modal: every record opens this way (record/RecordStack.tsx), over
 * a list or over another record. Documents get a large one, for their lines.
 */
/** Steps to the previous or next record waiting their turn, at most. */
const MAX_QUEUED = 3

export function RecordModal({
  resource,
  id,
  onOpen,
  onClose,
  opener = null,
  inset = 0,
  over = 0,
  covered = false,
  dimmed = true,
  onShown,
  nav
}: {
  resource: MetaResource
  id: Id | null
  onOpen: (id: Id) => void
  onClose: () => void
  /** What had the focus when the record was opened. */
  opener?: Element | null
  /** How many large records are open under this large one: it sits as many steps lower. */
  inset?: number
  /** How many large records are shown over this large one: it is as many steps narrower. */
  over?: number
  /** A large record is open over this one: only its frame shows, around that one. */
  covered?: boolean
  /**
   * Whether its backdrop dims what is under it. A large record over another stands on
   * its frame: a clear backdrop, which still closes it on a click outside.
   */
  dimmed?: boolean
  /** Told once the record is read and the modal shows. */
  onShown?: () => void
  /** Opened from a list: the previous (-1) or next (1) row's record, in this modal. */
  nav?: { has: (dir: -1 | 1) => boolean; go: (dir: -1 | 1) => Promise<void> }
}): React.JSX.Element {
  const t = useText()
  // The modal shows once the record is in (never a modal with a spinner); from then on
  // it stays, even while another record of it loads (after a create, a reversal).
  const [shown, setShown] = useState(false)
  const markShown = useCallback(() => {
    setShown(true)
    onShown?.()
  }, [onShown])
  useBusy(!shown)
  // The slide-up plays once, as the record first opens. A step (Cmd+Up / Cmd+Down) or a
  // create remounts the modal (RecordView is keyed by id): it shows at once.
  const [entered, setEntered] = useState(false)
  // Closed (unmounted): the focus goes back to what opened it (the grid, a field below).
  useEffect(() => () => returnFocusTo(opener), [opener])
  const copyLink = useCopyLink()
  const top = useIsTopModal(shown)
  // The record and its tabs each report how their changes stand: one dot for all.
  const [states, setStates] = useState<Record<string, SaveState>>({})
  const reportSaveState = useCallback((key: string, state: SaveState | null) => {
    setStates((s) => {
      if (state === null) {
        if (!(key in s)) return s
        const next = { ...s }
        delete next[key]
        return next
      }
      return s[key] === state ? s : { ...s, [key]: state }
    })
  }, [])
  const saveState = combineSaveStates(Object.values(states))
  const large = recordModalSize(resource) === 'large'
  const dirty = useRef(false)
  const [asking, setAsking] = useState(false)
  const onDirtyChange = useCallback((d: boolean) => {
    dirty.current = d
  }, [])
  const saveRef = useRef<(() => Promise<boolean>) | null>(null)
  // Leaving the page, the company or the language takes this modal away: save first.
  useUnsavedGuard({
    dirty: () => dirty.current,
    save: async () => (saveRef.current ? saveRef.current() : true)
  })
  // Closing saves what is left (autosave); only a refused save asks before discarding.
  const requestClose = async (): Promise<void> => {
    if (!dirty.current) return onClose()
    const saved = (await saveRef.current?.()) ?? false
    if (saved && !dirty.current) onClose()
    else setAsking(true)
  }
  // Cmd+Up / Cmd+Down: what is left is saved first, as on closing; a refused save
  // stays on this record, its errors shown. Steps run one after the other, each from
  // where the last one landed: a key held down or pressed quickly counts each press
  // (up to MAX_QUEUED waiting).
  const navRef = useRef(nav)
  useEffect(() => {
    navRef.current = nav
  })
  const queue = useRef<Promise<void>>(Promise.resolve())
  const queued = useRef(0)
  const stepNow = async (dir: -1 | 1): Promise<void> => {
    const done = beginBusy()
    try {
      // The save answers whether anything is left unsaved (the dirty flag follows a
      // render later).
      if (dirty.current && !((await saveRef.current?.()) ?? false)) return
      // Stepped before the slide-up ended: the next record does not slide either.
      setEntered(true)
      await navRef.current?.go(dir)
    } finally {
      done()
    }
  }
  const step = (dir: -1 | 1): void => {
    if (!navRef.current || queued.current >= MAX_QUEUED) return
    queued.current++
    queue.current = queue.current
      .then(() => stepNow(dir))
      .catch(() => undefined)
      .finally(() => queued.current--)
  }
  const stepCommands = nav
    ? [
        {
          id: 'previousRecord',
          label: t('previousRecord'),
          hotkey: 'mod+arrowup',
          disabled: !nav.has(-1),
          run: () => step(-1)
        },
        {
          id: 'nextRecord',
          label: t('nextRecord'),
          hotkey: 'mod+arrowdown',
          disabled: !nav.has(1),
          run: () => step(1)
        }
      ]
    : []

  const enter = entered ? '' : classes.enter

  return (
    <SaveStatusContext.Provider value={reportSaveState}>
      <RecordView
        resource={resource}
        id={id}
        onOpen={onOpen}
        onClose={onClose}
        onDirtyChange={onDirtyChange}
        saveRef={saveRef}
        renderFrame={({ title, badge, actions, body, notices, loading }) => (
          <>
            {!shown && <ReportShown shown={!loading} onShown={markShown} />}
            {(shown || !loading) && <WindowTitle title={title} />}
            <Modal
              opened={shown || !loading}
              overlayProps={{ backgroundOpacity: dimmed ? 0.3 : 0 }}
              style={
                {
                  '--record-down': `${Math.min(inset, MAX_DEPTH) * STEP}px`
                } as React.CSSProperties
              }
              className={covered ? classes.covered : undefined}
              onClose={() => void requestClose()}
              title={
                <div>
                  <Group gap="xs" wrap="nowrap">
                    <Text fw={600} size="lg">
                      {title}
                    </Text>
                    <SaveDot state={saveState} />
                    {badge}
                  </Group>
                  {notices}
                </div>
              }
              // Small: a lookup table. Large: the window less a margin (docs/STYLE.md).
              // Stacked large records: lower and wider than the ones under it (STEP, SIDE).
              // A small one opens over the others as it is, leaving them in view.
              size={large ? '100%' : 640}
              xOffset={large ? 24 + Math.min(over, MAX_DEPTH) * SIDE : undefined}
              // Large: its margins are set out in RecordModal.module.css.
              yOffset={large ? 30 : undefined}
              classNames={
                large
                  ? {
                      inner: classes.largeInner,
                      content: `${classes.large} ${enter}`,
                      header: classes.header,
                      body: classes.body
                    }
                  : { content: enter, header: classes.header, body: classes.body }
              }
              // The content's animation, bubbled up through the portal.
              onAnimationEnd={(e) => {
                if ((e.target as Element).classList.contains(classes.enter)) setEntered(true)
              }}
              scrollAreaComponent={RecordFrame}
              // Only the front modal: one Escape closes one modal.
              closeOnEscape={top && !asking}
            >
              {/* Recent pages: a stored record, once its title is in (not while it loads). */}
              {id != null && title !== resource.labelOne && (
                <RememberRecent path={`/r/${resource.key}/${id}`} label={title} />
              )}
              <CommandLayer
                actions={actions}
                level="modal"
                // The record on its own page: a modal has no route of its own.
                extra={
                  id == null
                    ? stepCommands
                    : [
                        ...stepCommands,
                        {
                          id: 'copyLink',
                          label: t('copyLink'),
                          run: () => copyLink(`/r/${resource.key}/${id}`, title)
                        }
                      ]
                }
              />
              {/* The same action bar as a record page, at the top. */}
              {actions.some((g) => g.length > 0) && (
                <Group mb="xs" pb={6} className={classes.bar}>
                  <ActionBar groups={actions} />
                </Group>
              )}
              {/* A failing form leaves the modal's frame: its title, Escape, the close button. */}
              <div className={classes.record}>
                <ErrorBoundary scope={`record:${resource.key}`} kind="record" resetKey={id}>
                  {body}
                </ErrorBoundary>
              </div>
            </Modal>
          </>
        )}
      />
      <ConfirmDialog
        opened={asking}
        title={t('discardTitle')}
        confirmLabel={t('discard')}
        danger
        onConfirm={() => {
          setAsking(false)
          onClose()
        }}
        onCancel={() => setAsking(false)}
      >
        {t('discardBody')}
      </ConfirmDialog>
    </SaveStatusContext.Provider>
  )
}
