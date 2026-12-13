import type { Command } from '../platform/commands'

/** Lower case, accents dropped: "Écriture" matches "ecri". */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/** The words typed, folded. */
export function termsOf(query: string): string[] {
  return fold(query).split(/\s+/).filter(Boolean)
}

/** Whether every letter of `term` comes in `word`, in order ("custmr" in "customers"). */
function inOrder(term: string, word: string): boolean {
  let i = 0
  for (const ch of word) if (ch === term[i]) i++
  return i === term.length
}

/**
 * How a typed word matches a text: 0 as typed (anywhere in it), 1 loosely (three
 * letters or more, all of them in order in one word that starts with the same
 * letter: "sls" in "sales"), null not at all.
 */
function termMatch(term: string, text: string, words: string[]): 0 | 1 | null {
  if (text.includes(term)) return 0
  if (term.length < 3) return null
  return words.some((w) => w[0] === term[0] && inOrder(term, w)) ? 1 : null
}

/** How many typed words matched only loosely; null when one does not match at all. */
export function looseness(c: Command, terms: string[]): number | null {
  const text = fold(`${c.label} ${c.hint ?? ''}`)
  const words = text.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  let loose = 0
  for (const term of terms) {
    const m = termMatch(term, text, words)
    if (m === null) return null
    loose += m
  }
  return loose
}

/**
 * The commands that match, best first: the one picked last for what was typed, then
 * those matched as typed before loose ones; among equals, labels that start with all
 * that was typed ("account ledger" before "Accounts", whose hint holds "ledger"), then
 * with its first word. Otherwise in their order.
 */
export function rank(
  commands: Command[],
  terms: string[],
  picked: string | null = null
): Command[] {
  if (terms.length === 0) return commands
  const whole = terms.join(' ')
  const scored = commands
    .map((c, i) => ({ c, i, loose: looseness(c, terms) }))
    .filter((x): x is { c: Command; i: number; loose: number } => x.loose !== null)
  const label = (c: Command): number => {
    const l = fold(c.label)
    return l.startsWith(whole) ? 0 : l.startsWith(terms[0]) ? 1 : 2
  }
  const score = (x: { c: Command; loose: number }): number =>
    x.c.id === picked ? -1 : x.loose * 3 + label(x.c)
  return scored.sort((a, b) => score(a) - score(b) || a.i - b.i).map((x) => x.c)
}

/** What was run for what was typed, the latest first. */
export interface Picked {
  q: string
  id: string
}

const MAX_PICKS = 50

export function isPicks(value: unknown): value is Picked[] {
  return (
    Array.isArray(value) &&
    value.every(
      (p) =>
        typeof p === 'object' &&
        p !== null &&
        typeof (p as Picked).q === 'string' &&
        typeof (p as Picked).id === 'string'
    )
  )
}

/** The typed text as a pick is kept under: folded, single spaces. */
function key(query: string): string {
  return termsOf(query).join(' ')
}

/**
 * The command picked last for what is typed: for exactly that, else for the latest
 * longer text it starts ("inv" finds what was picked for "invoice"), two letters on.
 */
export function pickFor(picks: Picked[], query: string): string | null {
  const q = key(query)
  if (q === '') return null
  const exact = picks.find((p) => p.q === q)
  if (exact) return exact.id
  if (q.length < 2) return null
  return picks.find((p) => p.q.startsWith(q))?.id ?? null
}

/** Remembers a command run for what was typed, the latest first, MAX_PICKS at most. */
export function remember(picks: Picked[], query: string, id: string): Picked[] {
  const q = key(query)
  if (q === '') return picks
  return [{ q, id }, ...picks.filter((p) => p.q !== q)].slice(0, MAX_PICKS)
}
