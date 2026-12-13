import { CommandLayer } from '../shell/CommandBar'
import { Alert, Button, Group, Modal, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { ApiError } from '../api/client'
import { runAction } from '../api/records'
import type { Id, MetaAction, Row } from '../api/types'
import { FieldInput } from '../fields/FieldInput'
import { lookupWhere, withParam } from '../fields/paramLookup'
import type { TextKey } from '../platform/i18n'
import { useText } from '../platform/useText'
import { useIsTopModal } from '../platform/modalStack'
import { useWorkDate } from '../platform/me'
import { toInput, toWire } from '../record/values'
import { ErrorAlert } from '../shell/ErrorAlert'

export interface ActionResult {
  status: number
  body: unknown
}

/**
 * An action the client runs itself in place of the generic call (overrides/registry.ts,
 * ResourceOverride.actions): after the server's confirm text, with the same handling of
 * what it throws (an ApiError, a VERSION_CONFLICT; any other Error shows its message).
 */
export type ActionHandler = (args: {
  action: MetaAction
  recordId: Id | null
  version?: number
  t: (key: TextKey, params?: Record<string, string | number>) => string
}) => Promise<ActionResult>

/**
 * Runs one action (reverse, close...): its parameters as a form, its question
 * as the server worded it for this record. Field errors land on the inputs.
 */
export function ActionDialog({
  action,
  recordId,
  version,
  confirmText,
  run,
  onClose,
  onDone,
  onConflict
}: {
  action: MetaAction
  /** The client's own way to run it (an override); else the generic call. */
  run?: ActionHandler
  recordId: Id | null
  /** The record's version as last read (record actions). */
  version?: number
  /**
   * The record changed since it was read: `current` is the row as it is now, when the
   * server sent it (a hand-written action's 409 may not).
   */
  onConflict?: (current: Row | undefined) => void
  /** From the record's _meta.actions: already in the user's language, with its values. */
  confirmText: string | null
  onClose: () => void
  onDone: (result: ActionResult) => void
}): React.JSX.Element {
  const t = useText()
  const top = useIsTopModal()
  const workDate = useWorkDate()
  // A posting date the server marks "default": "workDate" starts at the session's work date.
  const [values, setValues] = useState<Record<string, unknown>>(() =>
    Object.fromEntries(
      action.params.map((p) => [p.name, toInput(p, p.default === 'workDate' ? workDate : null)])
    )
  )
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  async function submit(): Promise<void> {
    setBusy(true)
    setError(null)
    setFieldErrors({})
    const body: Record<string, unknown> = {}
    for (const p of action.params) {
      const w = toWire(p, values[p.name])
      if (w !== null) body[p.name] = w
    }
    try {
      onDone(
        await (run
          ? run({ action, recordId, version, t })
          : runAction(action, recordId, body, version))
      )
    } catch (e) {
      if (e instanceof ApiError && e.code === 'VERSION_CONFLICT' && onConflict) {
        onConflict(e.problem.current)
      } else if (e instanceof ApiError && e.problem.errors?.length) {
        const known = new Set(action.params.map((p) => p.name))
        const mine = e.problem.errors.filter((x) => known.has(x.field))
        setFieldErrors(Object.fromEntries(mine.map((x) => [x.field, x.message])))
        // Problems with no input to show them on stay in the alert.
        if (mine.length < e.problem.errors.length) setError(e)
      } else {
        setError(e)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal opened onClose={onClose} title={action.label} centered size="md" closeOnEscape={top}>
      {/* No page shortcut may act under this dialog. */}
      <CommandLayer actions={[]} level="modal" />
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <Stack>
          {confirmText && <Alert color="yellow">{confirmText}</Alert>}
          {action.params.map((p) => (
            <FieldInput
              key={p.name}
              field={p}
              value={values[p.name]}
              error={fieldErrors[p.name]}
              lookupWhere={p.lookup && lookupWhere(p.lookup, action.params, values)}
              onChange={(v) => setValues((old) => withParam(action.params, old, p.name, v))}
            />
          ))}
          {action.params.length === 0 && !confirmText && <Text size="sm">{action.label}</Text>}
          {error != null && <ErrorAlert error={error} />}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose} disabled={busy}>
              {t('cancel')}
            </Button>
            <Button type="submit" loading={busy} data-autofocus>
              {action.label}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}
