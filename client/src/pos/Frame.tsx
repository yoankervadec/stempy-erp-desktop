import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject
} from 'react'
import { formatDate, formatInstant } from '../platform/format'
import { locale } from '../platform/i18n'
import { useLanguage } from '../platform/meta'
import shell from '../shell/AppLayout.module.css'
import { ErrorBoundary } from '../shell/ErrorBoundary'
import { FrameContext, type FrameValue } from './frameContext'
import { Big } from './parts'
import { useCurrency } from './setup'
import { usePosText } from './texts'
import classes from './Till.module.css'
import { connection } from './wire'

/** The lost connection is tried again by itself this often. */
const RETRY_MS = 5000
/** How long a message stays under the table. */
const NOTICE_MS = 7000

/**
 * The POS screen, over the whole window, whatever is on it: the title bar, the input
 * bar always at the top and always focused, a table on the left, actions on the
 * right. This layout never changes (decided with the draft); only what fills it does.
 */
export function Frame({
  bar,
  top,
  scan,
  scanRef,
  right,
  over,
  totals,
  shown,
  notice,
  onNoticeEnd,
  onBack,
  onKey,
  children
}: {
  /** In the title bar: who, where, and its buttons. */
  bar: ReactNode
  /** Above the input bar. */
  top?: ReactNode
  /** The input bar when nothing else asks for one. */
  scan?: ReactNode
  scanRef?: RefObject<HTMLInputElement | null>
  /** The right side, unless a table on the left draws its own actions there. */
  right?: ReactNode
  /** Over the right side: what is under it stays as it was, and comes back. */
  over?: ReactNode
  totals?: ReactNode
  /** Names what is shown: a change gives the focus back to the bar and clears a crash. */
  shown: string
  notice: string | null
  onNoticeEnd: () => void
  onBack: () => void
  /** True when the key was taken. */
  onKey?: (key: string) => boolean
  /** The table on the left. */
  children: ReactNode
}): React.JSX.Element {
  const t = usePosText()
  const language = useLanguage()
  const currency = useCurrency()
  const [barSlot, setBarSlot] = useState<HTMLElement | null>(null)
  const [rightSlot, setRightSlot] = useState<HTMLElement | null>(null)
  const [footSlot, setFootSlot] = useState<HTMLElement | null>(null)
  const aside = useRef<HTMLElement>(null)

  /** One place to type: the bar takes the focus back whenever nothing else has it. */
  const focusBar = useCallback((): void => {
    if (document.activeElement instanceof HTMLInputElement) return
    const pad = document.querySelector<HTMLInputElement>('[data-pos-pad] input')
    ;(pad ?? barSlot?.querySelector('input') ?? scanRef?.current)?.focus()
  }, [barSlot, scanRef])

  const frame = useMemo<FrameValue>(() => {
    const tag = locale(language)
    const amount = new Intl.NumberFormat(tag, {
      style: 'currency',
      currency,
      // Nothing paid out is not "-0".
      signDisplay: 'negative'
    })
    const quantity = new Intl.NumberFormat(tag, { maximumFractionDigits: 4 })
    return {
      barSlot,
      rightSlot,
      footSlot,
      back: onBack,
      focusBar,
      t,
      money: (d) => amount.format(d as Intl.StringNumericLiteral),
      count: (d) => quantity.format(d as Intl.StringNumericLiteral),
      date: (iso) => formatDate(iso, language),
      time: (iso) => formatInstant(iso, language)
    }
  }, [barSlot, rightSlot, footSlot, onBack, focusBar, t, language, currency])
  // Under what is over it, a pane keeps what was typed but asks for nothing.
  const under = useMemo(() => ({ ...frame, barSlot: null }), [frame])

  useEffect(() => {
    if (notice === null) return
    const timer = setTimeout(onNoticeEnd, NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice, onNoticeEnd])

  useEffect(focusBar, [focusBar, shown])
  useEffect(() => {
    // After a tap; a button reached and pressed with the keyboard keeps the focus.
    const refocus = (e: MouseEvent): void => {
      if (e.detail > 0) focusBar()
    }
    window.addEventListener('click', refocus)
    return () => window.removeEventListener('click', refocus)
  }, [focusBar])

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey || connection.isLost()) return
    // A dialog over the till (a number pad, the printer's test page) has its own keys.
    if (document.querySelector('[role="dialog"]')) return
    if (e.key === 'F9') {
      // The green button, whatever it says now.
      e.preventDefault()
      const buttons = aside.current?.querySelectorAll<HTMLButtonElement>(
        'footer [data-primary]:not(:disabled)'
      )
      if (!e.repeat) [...(buttons ?? [])].find((b) => b.offsetParent !== null)?.click()
    } else if (onKey?.(e.key)) e.preventDefault()
    else if (e.key === 'Escape' && !e.defaultPrevented) onBack()
    else if (e.key.length === 1 && e.key !== ' ') focusBar()
  }
  const handler = useRef(onKeyDown)
  useEffect(() => {
    handler.current = onKeyDown
  })
  useEffect(() => {
    const listen = (e: KeyboardEvent): void => handler.current(e)
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [])

  return (
    <FrameContext.Provider value={over ? under : frame}>
      <div className={classes.till} data-pos-till>
        <header className={`${shell.titleBar} ${classes.top}`} data-pos-band>
          <h1 className={classes.title}>{t('pos')}</h1>
          {bar}
        </header>
        <main className={classes.left} data-approving={over ? true : undefined}>
          {top && <div className={classes.strip}>{top}</div>}
          <div className={classes.scan}>
            <div ref={setBarSlot} className={classes.barSlot} />
            {scan}
          </div>
          <ErrorBoundary scope="posTable" resetKey={shown}>
            {children}
          </ErrorBoundary>
          {notice !== null && (
            <div className={classes.toast} role="status">
              <span>{notice}</span>
            </div>
          )}
          <div ref={setFootSlot} className={classes.footSlot} />
          {totals}
        </main>
        <aside className={classes.right} ref={aside}>
          <div ref={setRightSlot} className={over ? classes.hiddenPane : classes.rightSlot} />
          <ErrorBoundary scope="posPane" resetKey={shown}>
            <div className={over ? classes.hiddenPane : classes.underPane}>{right}</div>
            {over && <FrameContext.Provider value={frame}>{over}</FrameContext.Provider>}
          </ErrorBoundary>
        </aside>
        <ConnectionLost />
      </div>
    </FrameContext.Provider>
  )
}

/** The server cannot be reached: nothing works until it is back, nothing is queued. */
function ConnectionLost(): React.JSX.Element | null {
  const t = usePosText()
  const lost = useSyncExternalStore(connection.subscribe, connection.isLost)
  useEffect(() => {
    if (!lost) return
    const timer = setInterval(connection.retry, RETRY_MS)
    return () => clearInterval(timer)
  }, [lost])
  // Tried again and lost again: the screen does not blink in between.
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setShown(lost), lost ? 0 : 400)
    return () => clearTimeout(timer)
  }, [lost])
  if (!lost && !shown) return null
  return (
    <div className={classes.lost} role="alertdialog" aria-label={t('lost')} data-pos-lost>
      <h2>{t('lost')}</h2>
      <p>{t('lostHint')}</p>
      <Big primary onClick={connection.retry}>
        {t('tryAgain')}
      </Big>
    </div>
  )
}
