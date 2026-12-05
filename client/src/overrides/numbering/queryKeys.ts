/** The numbering screen's cached answers, under the screen's path. */

export function seriesListKey(path: string): unknown[] {
  return ['numbering', path, 'series']
}

export function seriesKey(path: string, id: number): unknown[] {
  return ['numbering', path, 'one', id]
}

export function countersKey(path: string, id: number): unknown[] {
  return ['numbering', path, 'counters', id]
}
