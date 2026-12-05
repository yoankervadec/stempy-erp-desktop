import type { Cue, HomeGroup, Kpi } from '../api/types'

/**
 * What the user changed on their Role Center, by the server's stable keys:
 * the cues and KPIs hidden, and the cues' order within each module. Keys the
 * server no longer sends are ignored; new ones show, after the ordered ones.
 */
export interface HomeChoices {
  hidden: string[]
  order: string[]
}

export const NO_HOME_CHOICES: HomeChoices = { hidden: [], order: [] }

export const HOME_CHOICES_KEY = 'home.cues'

function keys(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 500 && value.every((k) => typeof k === 'string')
}

export function isHomeChoices(value: unknown): value is HomeChoices {
  const v = value as Partial<HomeChoices> | null
  return !!v && typeof v === 'object' && keys(v.hidden) && keys(v.order)
}

/** The cues in the user's order: ordered ones first, the others as the server sends them. */
export function orderedCues(cues: Cue[], choices: HomeChoices): Cue[] {
  const rank = (c: Cue): number => {
    const i = choices.order.indexOf(c.key)
    return i === -1 ? choices.order.length : i
  }
  // A stable sort: the server's order among the cues the user has not placed.
  return cues
    .map((c, i) => ({ c, i }))
    .sort((a, b) => rank(a.c) - rank(b.c) || a.i - b.i)
    .map((x) => x.c)
}

/** A module's group as the home page shows it: hidden ones out, cues in order. */
export interface ShownGroup {
  module: string
  label: string
  cues: Cue[]
  kpis: Kpi[]
}

export function shownGroups(groups: HomeGroup[], choices: HomeChoices): ShownGroup[] {
  const hidden = new Set(choices.hidden)
  return groups
    .map((g) => ({
      module: g.module,
      label: g.label,
      cues: orderedCues(g.cues, choices).filter((c) => !hidden.has(c.key)),
      kpis: (g.kpis ?? []).filter((k) => !hidden.has(k.key))
    }))
    .filter((g) => g.cues.length > 0 || g.kpis.length > 0)
}

/** The choices with one key shown or hidden. */
export function toggleHidden(choices: HomeChoices, key: string): HomeChoices {
  const hidden = choices.hidden.includes(key)
    ? choices.hidden.filter((k) => k !== key)
    : [...choices.hidden, key]
  return { ...choices, hidden }
}

/**
 * The choices with a cue moved one place within its module. The module's whole
 * order is written, so the move holds whatever the server adds later.
 */
export function moveCue(choices: HomeChoices, cues: Cue[], key: string, step: -1 | 1): HomeChoices {
  const order = orderedCues(cues, choices).map((c) => c.key)
  const i = order.indexOf(key)
  const j = i + step
  if (i === -1 || j < 0 || j >= order.length) return choices
  ;[order[i], order[j]] = [order[j], order[i]]
  // The other modules' keys keep their places; this module's come in its new order.
  const mine = new Set(order)
  return { ...choices, order: [...choices.order.filter((k) => !mine.has(k)), ...order] }
}

/** A cue's count as shown: "10 000+" when there are more, nothing when it couldn't be counted. */
export function cueCount(cue: Cue, format: (n: number) => string): string {
  if (cue.count === null) return ''
  return cue.more ? `${format(cue.count)}+` : format(cue.count)
}
