import { MantineProvider } from '@mantine/core'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { FrameContext, type FrameValue } from './frameContext'
import { NumberPad, type NumberAsk } from './NumberPad'

afterEach(cleanup)

function pad(ask: Partial<NumberAsk> = {}): {
  onDone: ReturnType<typeof vi.fn>
  input: HTMLInputElement
} {
  const onDone = vi.fn()
  const frame = { t: (key: string) => key, focusBar: () => undefined } as unknown as FrameValue
  render(
    <MantineProvider>
      <FrameContext.Provider value={frame}>
        <NumberPad
          title="Quantity"
          kind="quantity"
          value="2"
          positive
          onDone={onDone}
          onClose={() => undefined}
          {...ask}
        />
      </FrameContext.Provider>
    </MantineProvider>
  )
  return { onDone, input: screen.getByRole('textbox') as HTMLInputElement }
}
const tap = (name: string): boolean => fireEvent.click(screen.getByRole('button', { name }))
const enter = (input: HTMLInputElement): boolean => fireEvent.keyDown(input, { key: 'Enter' })
/** As a scanner after the first key: each character at the end of what is there. */
function scan(input: HTMLInputElement, code: string): void {
  let first = true
  for (const c of code) {
    fireEvent.change(input, { target: { value: (first ? '' : input.value) + c } })
    first = false
  }
  enter(input)
}

it('the first key replaces the value, the next ones follow; a comma is a decimal point', () => {
  const { onDone, input } = pad()
  tap('1')
  tap('5')
  expect(input.value).toBe('15')
  fireEvent.change(input, { target: { value: '1,5' } })
  enter(input)
  expect(onDone).toHaveBeenCalledWith('1.5')
})

it('zero and nothing are no quantity; nothing may be an answer when counting', () => {
  const { onDone, input } = pad()
  for (const value of ['0', '']) {
    fireEvent.change(input, { target: { value } })
    enter(input)
  }
  expect(onDone).not.toHaveBeenCalled()
  cleanup()
  const count = pad({ kind: 'pieces', value: '', positive: false, blank: true })
  enter(count.input)
  expect(count.onDone).toHaveBeenCalledWith('')
})

it.each(['620004123456', 'PR0001'])('a code scanned by mistake (%s) changes nothing', (code) => {
  const { onDone, input } = pad()
  scan(input, code)
  expect(onDone).not.toHaveBeenCalled()
  expect(input.value).toBe('2')
  expect(screen.getByRole('alert')).toBeTruthy()
  tap('3')
  enter(input)
  expect(onDone).toHaveBeenCalledWith('3')
})
