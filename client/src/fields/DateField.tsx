import { ActionIcon, Popover, TextInput, type TextInputProps } from '@mantine/core'
import { DatePicker } from '@mantine/dates'
import 'dayjs/locale/fr'
import { useContext, useState } from 'react'
import {
  addDays,
  addMonths,
  firstDayOfWeek,
  isIsoDate,
  numericDate,
  numericDateTime,
  parseDate,
  parseDateTime,
  useDateFormat
} from '../platform/dateFormat'
import { MeContext } from '../platform/me'
import { useLanguage } from '../platform/meta'
import { todayInZone } from '../platform/timeZone'
import { useText } from '../platform/useText'

type Props = Omit<TextInputProps, 'value' | 'onChange' | 'type'> & {
  /**
   * A date (YYYY-MM-DD) or, withTime, wall time (YYYY-MM-DDTHH:mm, timeZone.ts);
   * else the text as typed, which the server refuses with a field error.
   */
  value: string
  /** As it is typed (what it reads so far), or a day picked. */
  onChange: (value: string) => void
  withTime?: boolean
  /** What `t` means; by default the session's work date (NAV's), else today. */
  today?: string
}

const WALL = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/

/**
 * A date typed in the user's date format, as NAV reads a date field: `t`, `t+3d`,
 * `15`, `24/12`, `13/12/2026`; read as it is typed, and shown in the format once
 * the field is left; `t` is the work date. Alt+Down (or the button) opens a calendar,
 * walked from the field: arrows a day or a week, Page Up / Down a month, Enter picks,
 * Escape closes. With a time: the date then `HH:mm`.
 */
export function DateField({
  value,
  onChange,
  withTime,
  today: todayProp,
  onBlur,
  onKeyDown,
  disabled,
  readOnly,
  ...rest
}: Props): React.JSX.Element {
  const t = useText()
  const language = useLanguage()
  // A change of format shows the value in the new one.
  useDateFormat()
  const shown = (v: string): string => (withTime ? numericDateTime(v) : numericDate(v))
  /** What is typed, while it is being typed; null: the value as stored. */
  const [typing, setTyping] = useState<string | null>(null)
  /** The calendar's highlighted day while it is open; null: closed. */
  const [cursor, setCursor] = useState<string | null>(null)
  const calendar = cursor !== null
  const me = useContext(MeContext)
  const today = (): string => todayProp ?? me?.workDate ?? todayInZone()

  /** What the text reads: the date, '' for none, else the text as typed. */
  const read = (typed: string): string => {
    const text = typed.trim()
    if (text === '') return ''
    return (withTime ? parseDateTime(text, today()) : parseDate(text, today())) ?? text
  }

  const day = withTime ? (WALL.exec(value)?.[1] ?? null) : isIsoDate(value) ? value : null
  const setCalendar = (open: boolean): void => setCursor(open ? (day ?? today()) : null)
  const pick = (picked: string | null): void => {
    setCalendar(false)
    setTyping(null)
    if (!picked) return
    const date = picked.slice(0, 10)
    onChange(withTime ? `${date}T${WALL.exec(value)?.[2] ?? '00:00'}` : date)
  }

  return (
    <Popover
      opened={calendar}
      onChange={(open) => !open && setCalendar(false)}
      position="bottom-start"
      trapFocus={false}
      returnFocus={false}
      disabled={disabled || readOnly}
    >
      <Popover.Target>
        <TextInput
          {...rest}
          disabled={disabled}
          readOnly={readOnly}
          // What is typed while it still reads as the value; set from outside (Escape
          // put back the value at entry), the value.
          value={typing !== null && read(typing) === value ? typing : shown(value)}
          // Escape closes the calendar only, not the modal under it.
          data-mantine-stop-propagation={calendar ? 'true' : undefined}
          onChange={(e) => {
            setTyping(e.currentTarget.value)
            onChange(read(e.currentTarget.value))
          }}
          onBlur={(e) => {
            setTyping(null)
            setCalendar(false)
            onBlur?.(e)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' && e.altKey) {
              e.preventDefault()
              setCalendar(!calendar)
              return
            }
            if (cursor !== null) {
              const step = CALENDAR_KEYS[e.key]
              if (e.key === 'Escape') setCalendar(false)
              else if (e.key === 'Enter') pick(cursor)
              else if (step) setCursor(step(cursor))
              else return onKeyDown?.(e)
              // The calendar's key: not the field's, the form's or the grid's.
              e.preventDefault()
              return
            }
            onKeyDown?.(e)
          }}
          rightSection={
            disabled || readOnly ? undefined : (
              <ActionIcon
                variant="subtle"
                color="gray"
                size="sm"
                tabIndex={-1}
                aria-label={t('calendar')}
                // The focus stays in the field.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setCalendar(!calendar)}
              >
                <CalendarIcon />
              </ActionIcon>
            )
          }
        />
      </Popover.Target>
      <Popover.Dropdown p="xs" onMouseDown={(e) => e.preventDefault()}>
        <DatePicker
          size="xs"
          locale={language}
          firstDayOfWeek={firstDayOfWeek(language)}
          // The highlighted day shows as chosen; Enter or a click takes it.
          value={cursor}
          date={cursor ?? undefined}
          onDateChange={(month) => setCursor(String(month).slice(0, 10))}
          onChange={pick}
        />
      </Popover.Dropdown>
    </Popover>
  )
}

/** The calendar's keys, from the highlighted day. */
const CALENDAR_KEYS: Record<string, (day: string) => string> = {
  ArrowLeft: (d) => addDays(d, -1),
  ArrowRight: (d) => addDays(d, 1),
  ArrowUp: (d) => addDays(d, -7),
  ArrowDown: (d) => addDays(d, 7),
  PageUp: (d) => addMonths(d, -1),
  PageDown: (d) => addMonths(d, 1)
}

function CalendarIcon(): React.JSX.Element {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="3" width="12" height="11" stroke="currentColor" strokeWidth="1.2" />
      <path d="M2 6.5h12M5 1.5v3M11 1.5v3" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  )
}
