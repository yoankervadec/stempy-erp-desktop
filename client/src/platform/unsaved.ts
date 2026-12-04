import { useEffect, useRef } from 'react'

/**
 * Something on screen that saves by itself and may hold changes not saved yet:
 * a record's form, a list in edit mode, a panel's autosave.
 */
export interface UnsavedGuard {
  /** Holds changes not saved yet (waiting for the autosave, or refused). */
  dirty(): boolean
  /** Saves them now. Answers whether nothing is left unsaved. */
  save(): Promise<boolean>
  /** Drops them, when the user chose to (a list's edited rows). */
  discard?(): void
}

interface Entry {
  guard: { current: UnsavedGuard }
  /** The user gave its changes up: it no longer holds anything back (it is about to go). */
  released: boolean
}

const entries = new Set<Entry>()

/** Asks the user whether to give up what could not be saved; set by the app's layout. */
let ask: (() => Promise<boolean>) | null = null

export function setUnsavedAsker(asker: (() => Promise<boolean>) | null): void {
  ask = asker
}

/**
 * Registers a guard while the component is mounted. It may change on every
 * render: the latest one is used.
 */
export function useUnsavedGuard(guard: UnsavedGuard): void {
  const ref = useRef(guard)
  useEffect(() => {
    ref.current = guard
  })
  useEffect(() => {
    const entry: Entry = { guard: ref, released: false }
    entries.add(entry)
    return () => {
      entries.delete(entry)
    }
  }, [])
}

function dirtyEntries(): Entry[] {
  return [...entries].filter((e) => !e.released && e.guard.current.dirty())
}

/** Whether anything on screen holds changes not saved yet. */
export function hasUnsaved(): boolean {
  return dirtyEntries().length > 0
}

/** Saves what can be saved, without asking. Answers the guards still unsaved. */
async function saveDirty(): Promise<Entry[]> {
  const dirty = dirtyEntries()
  const saved = await Promise.all(
    dirty.map((e) =>
      e.guard.current.save().then(
        (ok) => ok,
        () => false
      )
    )
  )
  return dirty.filter((_, i) => !saved[i])
}

/** Saves what can be saved now (a window closing), without asking. */
export function saveUnsaved(): void {
  void saveDirty()
}

let settling: Promise<boolean> | null = null

/**
 * Before leaving what is on screen (another page, company or language, signing
 * out): saves every pending change, and asks once whether to give up those that
 * cannot be saved (refused, or a record not complete enough to create). Answers
 * whether the caller may go on. Calls made while one runs share its answer.
 */
export function settleUnsaved(): Promise<boolean> {
  if (settling) return settling
  settling = (async () => {
    const left = await saveDirty()
    if (left.length === 0) return true
    const giveUp = ask ? await ask() : false
    if (!giveUp) return false
    for (const e of left) {
      e.released = true
      e.guard.current.discard?.()
    }
    return true
  })().finally(() => {
    settling = null
  })
  return settling
}
