import { describe, expect, it } from 'vitest'
import type { Cue, HomeGroup } from '../api/types'
import {
  cueCount,
  isHomeChoices,
  moveCue,
  NO_HOME_CHOICES,
  shownGroups,
  toggleHidden
} from './homeLayout'

const cue = (key: string, count: number | null = 1, more = false): Cue => ({
  key,
  label: key,
  count,
  more,
  link: { list: 'x', where: { and: [] } }
})

const groups: HomeGroup[] = [
  { module: 'gl', label: 'GL', cues: [cue('periods'), cue('entries')], kpis: [] },
  {
    module: 'sales',
    label: 'Sales',
    cues: [cue('drafts'), cue('credits'), cue('month')],
    kpis: [
      {
        key: 'salesMonth',
        label: 'Sales this month',
        value: '1.00',
        type: 'decimal',
        format: 'money',
        currency: 'CAD',
        link: { report: 'r', params: {} }
      }
    ]
  }
]

const keysOf = (choices = NO_HOME_CHOICES): string[][] =>
  shownGroups(groups, choices).map((g) => g.cues.map((c) => c.key))

describe('the Role Center as the user arranged it', () => {
  it('shows what the server sends, in its order, with nothing chosen', () => {
    expect(keysOf()).toEqual([
      ['periods', 'entries'],
      ['drafts', 'credits', 'month']
    ])
  })

  it('moves a cue within its module, and keeps the move when a cue is added', () => {
    const sales = groups[1].cues
    const moved = moveCue(NO_HOME_CHOICES, sales, 'month', -1)
    expect(keysOf(moved)[1]).toEqual(['drafts', 'month', 'credits'])
    const added: HomeGroup[] = [groups[0], { ...groups[1], cues: [cue('new'), ...sales] }]
    expect(shownGroups(added, moved)[1].cues.map((c) => c.key)).toEqual([
      'drafts',
      'month',
      'credits',
      'new'
    ])
    // At an end: nothing moves.
    expect(moveCue(moved, sales, 'drafts', -1)).toBe(moved)
  })

  it('hides cues and KPIs, and a module left empty', () => {
    let choices = toggleHidden(NO_HOME_CHOICES, 'periods')
    choices = toggleHidden(choices, 'entries')
    choices = toggleHidden(choices, 'salesMonth')
    const shown = shownGroups(groups, choices)
    expect(shown.map((g) => g.module)).toEqual(['sales'])
    expect(shown[0].kpis).toEqual([])
    expect(toggleHidden(choices, 'periods').hidden).not.toContain('periods')
  })

  it('counts "10 000+" when there are more, nothing when it could not be counted', () => {
    const fmt = (n: number): string => String(n)
    expect(cueCount(cue('a', 10000, true), fmt)).toBe('10000+')
    expect(cueCount(cue('a', null), fmt)).toBe('')
    expect(cueCount(cue('a', 0), fmt)).toBe('0')
  })

  it('refuses stored choices of another shape', () => {
    expect(isHomeChoices({ hidden: [], order: ['a'] })).toBe(true)
    expect(isHomeChoices({ hidden: 'a', order: [] })).toBe(false)
  })
})
