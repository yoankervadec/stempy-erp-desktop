/** The scheduler's cached answers, under the screen's path. */

export function schedulesQueryKey(path: string): unknown[] {
  return ['scheduler', path, 'schedules']
}

export function scheduleQueryKey(path: string, id: number): unknown[] {
  return ['scheduler', path, 'schedule', id]
}

export function runsQueryKey(path: string): unknown[] {
  return ['scheduler', path, 'runs']
}
