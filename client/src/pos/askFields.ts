import { useState } from 'react'
import { ApiError } from '../api/client'
import type { FieldError } from '../api/types'
import type { PosText } from './texts'

/** Texts asked one after the other in the input bar; the server checks them. */
export interface AskedField {
  /** The server's name for it, in the request and in its refusals. */
  key: string
  label: PosText
}

export interface Asked {
  fields: AskedField[]
  typed: Record<string, string>
  errors: FieldError[]
  /** The one the bar asks for. */
  at: number
  ask: (at: number) => void
  type: (value: string) => void
  /** Says a refusal beside its field and asks it again; false: it is about none of them. */
  refuse: (error: unknown) => boolean
}

export function useAsked(
  fields: AskedField[],
  start: Record<string, string> = {},
  first = 0
): Asked {
  const [typed, setTyped] = useState(start)
  const [at, ask] = useState(first)
  const [errors, setErrors] = useState<FieldError[]>([])
  const { key } = fields[at]
  return {
    fields,
    typed,
    errors,
    at,
    ask,
    type: (value) => {
      setTyped({ ...typed, [key]: value })
      setErrors(errors.filter((e) => e.field !== key))
    },
    refuse: (error) => {
      const said = error instanceof ApiError ? (error.problem.errors ?? []) : []
      const wrong = fields.findIndex((f) => said.some((e) => e.field === f.key))
      if (wrong < 0) return false
      setErrors(said)
      ask(wrong)
      return true
    }
  }
}
