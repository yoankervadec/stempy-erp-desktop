import { createContext, useContext } from 'react'
import type { PosTranslate } from './texts'

/** What the input bar, the tables and the panes need from the screen around them. */
export interface FrameValue {
  /** Where the input bar and the right side are drawn by whoever needs them; null: not now. */
  barSlot: HTMLElement | null
  rightSlot: HTMLElement | null
  /** The totals' place, under the table. */
  footSlot: HTMLElement | null
  back: () => void
  /** Gives the input bar the focus back, unless something typed in has it. */
  focusBar: () => void
  t: PosTranslate
  /** A server decimal as an amount of money. */
  money: (decimal: string) => string
  /** A quantity without its trailing zeros. */
  count: (decimal: string) => string
  /** A calendar date. */
  date: (iso: string) => string
  /** An instant. */
  time: (iso: string) => string
}

export const FrameContext = createContext<FrameValue | null>(null)

export function useFrame(): FrameValue {
  const frame = useContext(FrameContext)
  if (!frame) throw new Error('useFrame outside the till')
  return frame
}
