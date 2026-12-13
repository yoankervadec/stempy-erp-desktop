import { useLayoutEffect, useState, type RefObject } from 'react'

/**
 * The height that shows a table's header, its footer and `maxRows` body rows: the
 * `maxHeight` of its scroll container, so a long grid in a modal scrolls in its own
 * box. Measured from the rows themselves (density, inputs in the cells), again when
 * the table changes size. Undefined without `maxRows` or before the first row.
 */
export function useRowsMaxHeight(
  ref: RefObject<HTMLTableElement | null>,
  maxRows: number | undefined
): number | undefined {
  const [height, setHeight] = useState<number | undefined>(undefined)
  useLayoutEffect(() => {
    const table = ref.current
    if (!maxRows || !table) return
    const measure = (): void => {
      const row = table.tBodies[0]?.rows[0]?.getBoundingClientRect().height
      if (!row) return setHeight(undefined)
      const head = table.tHead?.getBoundingClientRect().height ?? 0
      const foot = table.tFoot?.getBoundingClientRect().height ?? 0
      // +2: the table's own top and bottom borders.
      setHeight(Math.ceil(head + foot + row * maxRows) + 2)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(table)
    return () => observer.disconnect()
  }, [ref, maxRows])
  return maxRows ? height : undefined
}
