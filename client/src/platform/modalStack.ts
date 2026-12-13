import { useEffect, useState, useSyncExternalStore } from 'react'

/**
 * Which open modal is in front. Mantine's modals each close on Escape from the
 * window, so with modals stacked (a customer opened from an invoice, a dialog over
 * a record) one Escape would close them all: only the front one should.
 */
let stack: number[] = []
let nextId = 0
const listeners = new Set<() => void>()

function emit(): void {
  for (const l of listeners) l()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Told when a modal opens or closes (the page takes the focus back once none is left). */
export function onModalStackChange(listener: () => void): () => void {
  return subscribe(listener)
}

/** Whether a modal (a record, a dialog) is open now. */
export function isAnyModalOpen(): boolean {
  return stack.length > 0
}

/** How many modals are open now: one more after a command opened a dialog. */
export function openModalCount(): number {
  return stack.length
}

/** Registers a modal while `open`; answers whether it is the front one. */
export function useIsTopModal(open = true): boolean {
  const [id] = useState(() => ++nextId)
  useEffect(() => {
    if (!open) return
    stack = [...stack, id]
    emit()
    return () => {
      stack = stack.filter((x) => x !== id)
      emit()
    }
  }, [open, id])
  return useSyncExternalStore(subscribe, () => stack[stack.length - 1] === id)
}
