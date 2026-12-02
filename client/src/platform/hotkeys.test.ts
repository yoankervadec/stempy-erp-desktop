import { describe, expect, it } from 'vitest'
import { historyStep, isMac } from './hotkeys'

const key = (init: KeyboardEventInit): KeyboardEvent => new KeyboardEvent('keydown', init)

describe('historyStep', () => {
  it('reads the back and forward keys of this system, and nothing else', () => {
    if (isMac) {
      expect(historyStep(key({ metaKey: true, code: 'BracketLeft', key: '[' }))).toBe(-1)
      expect(historyStep(key({ metaKey: true, code: 'BracketRight', key: ']' }))).toBe(1)
      // Option+Left moves by word in a text field: not a page step on a Mac.
      expect(historyStep(key({ altKey: true, key: 'ArrowLeft' }))).toBe(0)
    } else {
      expect(historyStep(key({ altKey: true, key: 'ArrowLeft' }))).toBe(-1)
      expect(historyStep(key({ altKey: true, key: 'ArrowRight' }))).toBe(1)
    }
    expect(historyStep(key({ key: 'ArrowLeft' }))).toBe(0)
    expect(historyStep(key({ metaKey: true, shiftKey: true, code: 'BracketLeft' }))).toBe(0)
  })
})
