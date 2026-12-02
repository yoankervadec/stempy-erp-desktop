import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAutosave } from './useAutosave'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

/** A write the test resolves or refuses by hand. */
function controlledWrite(): {
  write: (v: string) => Promise<void>
  calls: string[]
  settle: (ok?: boolean) => Promise<void>
} {
  const calls: string[] = []
  let pending: { resolve: () => void; reject: (e: unknown) => void } | null = null
  return {
    calls,
    write: (v) =>
      new Promise<void>((resolve, reject) => {
        calls.push(v)
        pending = { resolve, reject }
      }),
    settle: async (ok = true) => {
      await act(async () => {
        if (ok) pending?.resolve()
        else pending?.reject(new Error('refused'))
        await Promise.resolve()
      })
    }
  }
}

describe('useAutosave', () => {
  it('waits for the delay, then saves once', async () => {
    const w = controlledWrite()
    renderHook(({ v }) => useAutosave(v, w.write, 500), {
      initialProps: { v: 'a' as string | null }
    })
    await act(async () => vi.advanceTimersByTime(499))
    expect(w.calls).toEqual([])
    await act(async () => vi.advanceTimersByTime(1))
    expect(w.calls).toEqual(['a'])
  })

  it('folds quick changes into one save of the last', async () => {
    const w = controlledWrite()
    const { rerender } = renderHook(({ v }) => useAutosave(v, w.write, 500), {
      initialProps: { v: 'a' as string | null }
    })
    await act(async () => vi.advanceTimersByTime(200))
    rerender({ v: 'ab' })
    await act(async () => vi.advanceTimersByTime(200))
    rerender({ v: 'abc' })
    await act(async () => vi.advanceTimersByTime(500))
    expect(w.calls).toEqual(['abc'])
  })

  it('never runs two writes at once: a change made meanwhile is saved after', async () => {
    const w = controlledWrite()
    const { rerender } = renderHook(({ v }) => useAutosave(v, w.write, 100), {
      initialProps: { v: 'a' as string | null }
    })
    await act(async () => vi.advanceTimersByTime(100))
    expect(w.calls).toEqual(['a'])
    rerender({ v: 'b' })
    await act(async () => vi.advanceTimersByTime(100))
    expect(w.calls).toEqual(['a'])
    await w.settle()
    await act(async () => vi.advanceTimersByTime(0))
    expect(w.calls).toEqual(['a', 'b'])
  })

  it('does not send a refused change again until it changes', async () => {
    const w = controlledWrite()
    const { result, rerender } = renderHook(({ v }) => useAutosave(v, w.write, 100), {
      initialProps: { v: 'bad' as string | null }
    })
    await act(async () => vi.advanceTimersByTime(100))
    await w.settle(false)
    expect(result.current.error).toBeInstanceOf(Error)
    rerender({ v: 'bad' })
    await act(async () => vi.advanceTimersByTime(1000))
    expect(w.calls).toEqual(['bad'])
    let flushed: boolean | undefined
    await act(async () => {
      flushed = await result.current.flush()
    })
    expect(flushed).toBe(false)
    rerender({ v: 'good' })
    await act(async () => vi.advanceTimersByTime(100))
    expect(w.calls).toEqual(['bad', 'good'])
  })

  it('has nothing to flush when nothing is pending', async () => {
    const w = controlledWrite()
    const { result } = renderHook(() => useAutosave<string>(null, w.write))
    let flushed: boolean | undefined
    await act(async () => {
      flushed = await result.current.flush()
    })
    expect(flushed).toBe(true)
    expect(w.calls).toEqual([])
  })
})
