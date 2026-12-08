/**
 * The file name a Content-Disposition gives: filename* (RFC 5987, UTF-8, accents)
 * first, then filename. Made safe to write: no folders, no characters a file
 * system refuses. undefined when the header names none.
 */
export function fileNameFrom(header: string | null): string | undefined {
  if (!header) return undefined
  let name: string | undefined
  const extended = /filename\*\s*=\s*([^']*)'[^']*'([^;]+)/i.exec(header)
  if (extended) {
    try {
      name = decodeURIComponent(extended[2].trim().replace(/^"|"$/g, ''))
    } catch {
      name = undefined
    }
  }
  if (!name) {
    const plain = /filename\s*=\s*("((?:[^"\\]|\\.)*)"|[^;]+)/i.exec(header)
    if (plain) name = plain[2] !== undefined ? plain[2].replace(/\\(.)/g, '$1') : plain[1].trim()
  }
  if (!name) return undefined
  const safe = name
    .split(/[/\\]/)
    .pop()!
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f<>:"|?*]/g, '_')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 200)
  return safe || undefined
}

/**
 * The files the app hands to another app (Excel, a PDF viewer), by type: what
 * the server exports. Anything else could be a program (.command, .exe, .bat)
 * that the system would run.
 */
const OPENABLE: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'text/csv': 'csv'
}

/**
 * The name to write a file under before the system opens it: its extension
 * comes from its type, never from the name alone ("a.command" as a PDF is
 * "a.command.pdf"). null when the type is not one the app opens.
 */
export function openableName(name: string, contentType: string): string | null {
  const extension = OPENABLE[contentType.trim().toLowerCase()]
  if (!extension) return null
  return name.toLowerCase().endsWith(`.${extension}`) ? name : `${name}.${extension}`
}
