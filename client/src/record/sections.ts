import type { LayoutSection } from '../api/types'

/**
 * Field importance (NAV's): a section's `promoted` fields show in its header
 * while it is collapsed, its `additional` ones only after "Show more"; the
 * others are standard. The server marks them; this only sorts a section's
 * fields by what to draw.
 */
export interface SectionParts {
  /** Shown while the section is open, "Show more" or not. */
  standard: string[]
  /** Behind "Show more". */
  additional: string[]
  /** In the header while collapsed. */
  promoted: string[]
}

export function sectionParts(section: LayoutSection): SectionParts {
  const fields = new Set(section.fields)
  // Subsets of `fields`: a name the section does not hold is ignored.
  const additional = (section.additional ?? []).filter((n) => fields.has(n))
  const promoted = (section.promoted ?? []).filter((n) => fields.has(n))
  const hidden = new Set(additional)
  return {
    standard: section.fields.filter((n) => !hidden.has(n)),
    additional,
    promoted
  }
}

/** What the user chose on a resource's record: sections collapsed, sections showing more. */
export interface SectionState {
  collapsed: string[]
  more: string[]
}

export const NO_SECTION_STATE: SectionState = { collapsed: [], more: [] }

export function sectionStateKey(resourceKey: string): string {
  return `record.sections.${resourceKey}`
}

function names(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 100 && value.every((n) => typeof n === 'string')
}

export function isSectionState(value: unknown): value is SectionState {
  const v = value as Partial<SectionState> | null
  return !!v && typeof v === 'object' && names(v.collapsed) && names(v.more)
}

/** The state with one section's flag turned over (`collapsed` or `more`). */
export function toggled(
  state: SectionState,
  which: keyof SectionState,
  section: string
): SectionState {
  const list = state[which]
  return {
    ...state,
    [which]: list.includes(section) ? list.filter((n) => n !== section) : [...list, section]
  }
}
