import { Alert, Button, Group, List, Modal, Progress, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { batches, runBulk } from '../api/bulk'
import { ApiError } from '../api/client'
import type { BulkAction, BulkResult, Id, MetaAction } from '../api/types'
import { FieldInput } from '../fields/FieldInput'
import { lookupWhere, withParam } from '../fields/paramLookup'
import { useWorkDate } from '../platform/me'
import { useIsTopModal } from '../platform/modalStack'
import { useText } from '../platform/useText'
import { toInput, toWire } from '../record/values'
import { CommandLayer } from '../shell/CommandBar'
import { ErrorAlert } from '../shell/ErrorAlert'

type Outcome = BulkResult['results'][number]

/** A refusal in words: the server's detail, or its field messages on a 422. */
function refusalText(o: Outcome): string {
  const e = o.error
  if (!e) return ''
  const fields = (e.errors ?? []).map((x) => x.message)
  return [e.detail ?? e.title, ...fields].filter(Boolean).join(' - ')
}

/**
 * An action on the rows selected in a list (posting invoices): its question as
 * the server words it ({count} filled in here), its parameters if it has any,
 * then POST {bulk.path} in batches of at most bulk.max, with the progress. Each
 * id passes or is refused on its own; the summary names every refusal. Nothing
 * that passed is undone.
 */
export function BulkActionDialog({
  action,
  bulk,
  ids,
  titleOf,
  onClose,
  onRan
}: {
  action: MetaAction
  bulk: BulkAction
  ids: Id[]
  /** How a row is named in the refusals (its number). */
  titleOf: (id: Id) => string
  onClose: () => void
  /** Something ran: the list reads its rows again. */
  onRan: () => void
}): React.JSX.Element {
  const t = useText()
  const top = useIsTopModal()
  const workDate = useWorkDate()
  const [values, setValues] = useState<Record<string, unknown>>(() =>
    Object.fromEntries(
      action.params.map((p) => [p.name, toInput(p, p.default === 'workDate' ? workDate : null)])
    )
  )
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState<unknown>(null)
  const [running, setRunning] = useState(false)
  const [done, setDone] = useState(0)
  const [results, setResults] = useState<Outcome[] | null>(null)

  async function run(): Promise<void> {
    setRunning(true)
    setError(null)
    setFieldErrors({})
    setDone(0)
    let params: Record<string, unknown> | undefined
    if (action.params.length > 0) {
      params = {}
      for (const p of action.params) {
        const w = toWire(p, values[p.name])
        if (w !== null) params[p.name] = w
      }
    }
    const all: Outcome[] = []
    try {
      for (const batch of batches(ids, bulk.max)) {
        const answer = await runBulk(bulk, batch, params)
        all.push(...answer.results)
        setDone(all.length)
      }
    } catch (e) {
      // The whole batch was refused (nothing in it ran). A refusal of the parameters
      // goes on their inputs, before anything ran: the user may fix and try again.
      // Their paths may be "postingDate" or "params.postingDate".
      const nameOf = (path: string): string => path.replace(/^params\./, '')
      const names = new Set(action.params.map((p) => p.name))
      const errors = e instanceof ApiError ? (e.problem.errors ?? []) : []
      const mine = errors.filter((x) => names.has(nameOf(x.field)))
      setFieldErrors(Object.fromEntries(mine.map((x) => [nameOf(x.field), x.message])))
      if (mine.length < errors.length || errors.length === 0) setError(e)
      if (all.length === 0) {
        setRunning(false)
        return
      }
    }
    setResults(all)
    setRunning(false)
    onRan()
  }

  const confirm = bulk.confirm.replaceAll('{count}', String(ids.length))
  const refused = results?.filter((r) => !r.ok) ?? []
  const ok = results ? results.length - refused.length : 0

  return (
    <Modal
      opened
      onClose={running ? () => {} : onClose}
      title={action.label}
      centered
      size="md"
      closeOnEscape={top && !running}
      withCloseButton={!running}
    >
      <CommandLayer actions={[]} level="modal" />
      {results ? (
        <Stack>
          <Text fw={600}>{t('bulkSummary', { ok, failed: refused.length })}</Text>
          {results.length < ids.length && (
            <Alert color="yellow">
              {t('bulkStopped', { done: results.length, total: ids.length })}
            </Alert>
          )}
          {error != null && <ErrorAlert error={error} />}
          {refused.length > 0 && (
            <List size="sm" spacing={4} mah={300} style={{ overflowY: 'auto' }}>
              {refused.map((r) => (
                <List.Item key={r.id}>
                  <b>{titleOf(r.id)}</b> - {refusalText(r)}
                </List.Item>
              ))}
            </List>
          )}
          <Group justify="flex-end">
            <Button onClick={onClose} data-autofocus>
              {t('close')}
            </Button>
          </Group>
        </Stack>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void run()
          }}
        >
          <Stack>
            <Alert color="yellow">{confirm}</Alert>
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
            {running && (
              <Stack gap={4}>
                <Progress value={(done / ids.length) * 100} />
                <Text size="xs" c="dimmed">
                  {t('bulkProgress', { done, total: ids.length })}
                </Text>
              </Stack>
            )}
            {error != null && <ErrorAlert error={error} />}
            <Group justify="flex-end">
              <Button variant="default" onClick={onClose} disabled={running}>
                {t('cancel')}
              </Button>
              <Button type="submit" loading={running} data-autofocus>
                {action.label}
              </Button>
            </Group>
          </Stack>
        </form>
      )}
    </Modal>
  )
}
