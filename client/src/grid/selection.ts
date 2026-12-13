/**
 * Whether a row selection made on the rows `madeOn` (their ids, in order) still holds
 * on the rows shown `now`: the same rows, or more rows appended after them (a list
 * scrolled further). Another filter, sort or search starts afresh.
 */
export function selectionHolds(madeOn: readonly string[], now: readonly string[]): boolean {
  if (now.length < madeOn.length) return false
  for (let i = 0; i < madeOn.length; i++) if (madeOn[i] !== now[i]) return false
  return true
}
