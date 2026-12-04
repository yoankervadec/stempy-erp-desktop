import { describe, expect, it } from 'vitest'
import type { MetaReport } from '../api/types'
import { presetsKey, readPresets, samePreset } from './presets'

const report = {
  key: 'glTrialBalance',
  params: [
    { name: 'from', label: 'From', type: 'date', required: true },
    { name: 'to', label: 'To', type: 'date', required: true },
    { name: 'dimension', label: 'Dimension', type: 'string', required: false }
  ]
} as unknown as MetaReport

describe('report presets', () => {
  it('are kept per report and company', () => {
    expect(presetsKey('glTrialBalance', 1)).toBe('reportPresets.glTrialBalance@1')
  })

  it("keep only the report's parameters, as text, and drop what cannot be read", () => {
    const read = readPresets(report, {
      presets: [
        { id: 'a', name: 'Q1', params: { from: '2026-01-01', to: '2026-03-31', gone: 'x' } },
        { id: 'b', name: 'Odd', params: { from: 20260101, dimension: 'STORE' } },
        { name: 'no id', params: {} },
        'junk'
      ] as never
    })
    expect(read).toEqual([
      { id: 'a', name: 'Q1', params: { from: '2026-01-01', to: '2026-03-31' } },
      { id: 'b', name: 'Odd', params: { dimension: 'STORE' } }
    ])
  })

  it('compare with the form exactly, an empty value being left out', () => {
    const q1 = { id: 'a', name: 'Q1', params: { from: '2026-01-01', to: '2026-03-31' } }
    expect(samePreset(q1, { from: '2026-01-01', to: '2026-03-31' })).toBe(true)
    expect(samePreset(q1, { from: '2026-01-01', to: '2026-04-30' })).toBe(false)
    expect(samePreset(q1, { from: '2026-01-01', to: '2026-03-31', dimension: 'STORE' })).toBe(false)
  })
})
