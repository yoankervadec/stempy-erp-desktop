/** Without its accents and capitals, so "erable" finds "Érable". */
export const plainText = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** Every word of `text` somewhere in the fields. */
export function matches(text: string, ...fields: (string | null | undefined)[]): boolean {
  const all = plainText(fields.filter(Boolean).join(' '))
  return plainText(text)
    .split(/\s+/)
    .every((word) => all.includes(word))
}
