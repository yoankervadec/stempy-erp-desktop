/**
 * A record's link text when its first column is empty (a draft invoice has no number
 * until it is posted): its id, as "#42". None without an id.
 */
export function openFallbackOf(id: unknown): string | undefined {
  return id == null || id === '' ? undefined : `#${String(id)}`
}
