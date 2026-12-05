import type { Language, ReportColumn, ReportFigure } from '../api/types'
import { valueAt } from '../platform/drillDown'
import { formatValue, type Formattable } from '../platform/format'

/**
 * A report's money is in the currency code its answer names at `currencyField`
 * (from the answer's root, the same for every row). Without one: plain numbers.
 */
export function currencyIn(
  answer: unknown,
  c: ReportColumn | ReportFigure
): Pick<Formattable, 'currency'> {
  if (c.format !== 'money' || !c.currencyField) return {}
  const code = valueAt(answer, c.currencyField)
  return typeof code === 'string' ? { currency: code } : {}
}

/** A figure of a report's answer, formatted: in the report and in a FactBox. */
export function figureText(f: ReportFigure, answer: unknown, language: Language): string {
  return formatValue(
    { name: f.path, type: f.type, format: f.format, ...currencyIn(answer, f) },
    valueAt(answer, f.path),
    undefined,
    language
  )
}
