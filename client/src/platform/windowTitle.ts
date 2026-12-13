import { useEffect, useState } from 'react'

/**
 * The window's title (the macOS Window menu, the app switcher, a table window's frame):
 * what is in front, then the app's name ("Product PR0002 - Stempy ERP"). The page
 * names it, then each record or dialog open over it; the front-most one wins.
 */
const APP_NAME = 'Stempy ERP'

/** A page's name, under any record open over it. */
export type TitleLevel = 'page' | 'modal'

interface Claim {
  id: number
  level: TitleLevel
  title: string | null
}

let claims: Claim[] = []
let nextId = 0

/** The front-most title: a modal's over the page's, the last opened among equals. */
export function frontTitle(list: readonly Claim[]): string | null {
  const order = (c: Claim): number => (c.level === 'modal' ? 1 : 0)
  let front: Claim | null = null
  for (const c of list) {
    if (c.title && (!front || order(c) >= order(front))) front = c
  }
  return front?.title ?? null
}

function apply(): void {
  const title = frontTitle(claims)
  document.title = title ? `${title} - ${APP_NAME}` : APP_NAME
}

/**
 * Names the window while mounted. Its place is kept from the first render: a record
 * under another one, renamed (saved), does not come to the front.
 */
export function useWindowTitle(title: string | null | undefined, level: TitleLevel): void {
  const [id] = useState(() => ++nextId)
  useEffect(() => {
    claims = [...claims, { id, level, title: null }]
    return () => {
      claims = claims.filter((c) => c.id !== id)
      apply()
    }
  }, [id, level])
  useEffect(() => {
    claims = claims.map((c) => (c.id === id ? { ...c, title: title || null } : c))
    apply()
  }, [id, title, level])
}
