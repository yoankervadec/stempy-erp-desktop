import type { Command } from '../platform/commands'

export interface Section {
  id: 'recent' | 'thisPage' | 'goTo' | 'app'
  title: string
  commands: Command[]
}

/**
 * Nothing typed: the recent pages and records first, the way back to what one was
 * doing. Something typed: the pages it names come before them (one looks for a page
 * by name; a recent record only matches by chance).
 */
export function orderSections<S extends Pick<Section, 'id'>>(
  sections: S[],
  searching: boolean
): S[] {
  if (!searching) return sections
  const recent = sections.filter((s) => s.id === 'recent')
  const rest = sections.filter((s) => s.id !== 'recent')
  const after = rest.findIndex((s) => s.id === 'goTo') + 1
  return after > 0
    ? [...rest.slice(0, after), ...recent, ...rest.slice(after)]
    : [...rest, ...recent]
}
