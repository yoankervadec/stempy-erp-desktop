/** A pin, filled when pinned: the menu bar's, a table window's "keep on top". */
export function PinIcon({ pinned }: { pinned: boolean }): React.JSX.Element {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
      <path
        d="M4 1h4M5 1v4L3 7h6L7 5V1M6 7v4"
        stroke="currentColor"
        strokeWidth="1.2"
        fill={pinned ? 'currentColor' : 'none'}
      />
    </svg>
  )
}
