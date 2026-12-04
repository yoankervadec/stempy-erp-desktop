import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  hasUnsaved,
  setUnsavedAsker,
  settleUnsaved,
  useUnsavedGuard,
  type UnsavedGuard
} from './unsaved'

/** A guard whose changes save (or are refused) as told. */
function guard(saves: boolean): UnsavedGuard & { state: { dirty: boolean } } {
  const state = { dirty: true }
  return {
    state,
    dirty: () => state.dirty,
    save: vi.fn(async () => {
      if (saves) state.dirty = false
      return saves
    }),
    discard: vi.fn(() => {
      state.dirty = false
    })
  }
}

const mounted: { unmount: () => void }[] = []
function mount(g: UnsavedGuard): void {
  mounted.push(renderHook(() => useUnsavedGuard(g)))
}

afterEach(() => {
  for (const m of mounted.splice(0)) m.unmount()
  setUnsavedAsker(null)
})

describe('settleUnsaved', () => {
  it('goes on at once when nothing is unsaved', async () => {
    const ask = vi.fn(async () => true)
    setUnsavedAsker(ask)
    expect(await settleUnsaved()).toBe(true)
    expect(ask).not.toHaveBeenCalled()
  })

  it('saves what is pending, and asks nothing when it all saved', async () => {
    const a = guard(true)
    mount(a)
    const ask = vi.fn(async () => true)
    setUnsavedAsker(ask)
    expect(hasUnsaved()).toBe(true)
    expect(await settleUnsaved()).toBe(true)
    expect(a.save).toHaveBeenCalledOnce()
    expect(ask).not.toHaveBeenCalled()
  })

  it('asks about a refused change: staying keeps it', async () => {
    const a = guard(false)
    mount(a)
    setUnsavedAsker(async () => false)
    expect(await settleUnsaved()).toBe(false)
    expect(a.discard).not.toHaveBeenCalled()
    expect(hasUnsaved()).toBe(true)
  })

  it('asks about a refused change: giving up discards it, and is not asked again', async () => {
    const a = guard(false)
    const b = guard(true)
    mount(a)
    mount(b)
    const ask = vi.fn(async () => true)
    setUnsavedAsker(ask)
    expect(await settleUnsaved()).toBe(true)
    expect(a.discard).toHaveBeenCalledOnce()
    expect(b.discard).not.toHaveBeenCalled()
    expect(await settleUnsaved()).toBe(true)
    expect(ask).toHaveBeenCalledOnce()
  })

  it('a failed save counts as refused; without anyone to ask, nothing goes', async () => {
    const a = guard(true)
    a.save = vi.fn(async () => {
      throw new Error('offline')
    })
    mount(a)
    expect(await settleUnsaved()).toBe(false)
  })

  it('shares one answer between calls made at the same time', async () => {
    mount(guard(false))
    const ask = vi.fn(async () => true)
    setUnsavedAsker(ask)
    const [x, y] = await Promise.all([settleUnsaved(), settleUnsaved()])
    expect([x, y]).toEqual([true, true])
    expect(ask).toHaveBeenCalledOnce()
  })

  it('forgets a guard once its component is gone', async () => {
    mount(guard(false))
    mounted.pop()!.unmount()
    expect(hasUnsaved()).toBe(false)
  })
})
