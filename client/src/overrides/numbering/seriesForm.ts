import type { DocumentType } from '../../api/screenTypes'
import type { FormValues } from '../../record/values'

/**
 * A new series' document type picked: the type's own default series (the
 * server's) fills the pattern and numbering still empty. Not the code: the
 * default one is usually taken (ALREADY_EXISTS).
 */
export function withTypeDefaults(values: FormValues, type: DocumentType | undefined): FormValues {
  const d = type?.defaultSeries
  if (!d) return values
  const next = { ...values }
  const empty = (name: string): boolean => next[name] == null || next[name] === ''
  if (empty('pattern')) next.pattern = d.pattern
  if (empty('mode')) next.mode = d.mode
  return next
}

/** A counter's parameter values as one line: "STORE_NO=012, TERMINAL_NO=03". */
export function paramsText(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([k, v]) => `${k}=${v}`)
    .join(', ')
}
