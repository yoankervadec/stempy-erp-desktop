import {
  Alert,
  Button,
  Center,
  Checkbox,
  Group,
  Loader,
  Stack,
  Table,
  Text,
  TextInput
} from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { getRolePermissions, listPermissions, listPosPermissions } from '../api/access'
import { ApiError } from '../api/client'
import { updateRecord } from '../api/records'
import type { Id, PermissionView } from '../api/types'
import { isNewRecordMeta } from '../api/types'
import { useReportSaveState } from '../platform/saveStatus'
import { useAutosave } from '../platform/useAutosave'
import { useText } from '../platform/useText'
import { ErrorAlert } from '../shell/ErrorAlert'
import type { RecordPanelProps } from './registry'

/** Where a role's tickable permissions come from: its own catalogue, cached apart. */
interface PermissionCatalogue {
  queryKey: string
  load: () => Promise<PermissionView[]>
}

/** A user role's: every back-office permission (GET /access/permissions). */
const accessCatalogue: PermissionCatalogue = {
  queryKey: 'access-permissions',
  load: listPermissions
}

/** A POS role's: the pos.* permissions only (GET /staff/pos-permissions). */
const posCatalogue: PermissionCatalogue = {
  queryKey: 'pos-permissions',
  load: listPosPermissions
}

/**
 * The permissions a role gives: every declared permission, ticked when the
 * role has it, listed under its resource (the catalogue's `group`), a
 * resource's field permissions (which hide fields, named in `fields`) last. Saved by itself shortly after each tick (the whole set, with the
 * version its read gave), so it never mixes with the role's form. Whether the
 * user may give a permission is the server's call (403 CANNOT_GRANT names the
 * missing ones): a refused set stays ticked, with the error, until changed or
 * discarded. A user role and a POS role work alike; only their catalogue differs.
 */
export function RolePermissionsPanel({
  resource,
  tab,
  record,
  dirty,
  onChanged,
  catalogue = accessCatalogue
}: RecordPanelProps & { catalogue?: PermissionCatalogue }): React.JSX.Element {
  const t = useText()
  const id = record[resource.idField] as Id
  const role = useQuery({
    queryKey: ['role-permissions', resource.key, id],
    queryFn: () => getRolePermissions(resource.path, id),
    staleTime: 0
  })
  const declared = useQuery({
    queryKey: [catalogue.queryKey],
    queryFn: catalogue.load,
    staleTime: 5 * 60_000
  })

  /** What the user ticked; null: nothing changed, show the role's. */
  const [picked, setPicked] = useState<Set<string> | null>(null)
  const [search, setSearch] = useState('')
  const [conflict, setConflict] = useState(false)

  const stored = useMemo(
    () => new Set((role.data?.permissions ?? []).map((p) => p.name)),
    [role.data]
  )
  const selected = picked ?? stored
  const changed =
    picked != null && (picked.size !== stored.size || [...picked].some((n) => !stored.has(n)))

  // What a save would send: the whole set, sorted for a stable body (the server keeps a set).
  const autosave = useAutosave<string[]>(
    changed && !conflict ? [...selected].sort() : null,
    async (permissions) => {
      try {
        await updateRecord(resource, id, { version: role.data!.version, permissions })
      } catch (e) {
        if (e instanceof ApiError && e.code === 'VERSION_CONFLICT') {
          setConflict(true)
          void role.refetch()
        }
        throw e
      }
      const fresh = await role.refetch()
      onChanged()
      // Ticked again while it was saving: those stay, for the next save.
      const now = new Set((fresh.data?.permissions ?? []).map((p) => p.name))
      setPicked((p) => (p && (p.size !== now.size || [...p].some((n) => !now.has(n))) ? p : null))
    }
  )
  useReportSaveState(autosave.saving ? 'saving' : changed ? 'unsaved' : 'saved')

  /** Every declared permission, then the role's stored ones the code no longer declares. */
  const rows = useMemo((): PermissionView[] => {
    const all = declared.data ?? []
    const names = new Set(all.map((p) => p.name))
    const stale = (role.data?.permissions ?? []).filter((p) => !names.has(p.name))
    return [...all, ...stale]
  }, [declared.data, role.data])

  const needle = search.trim().toLowerCase()
  const shown = needle
    ? rows.filter(
        (p) =>
          p.name.toLowerCase().includes(needle) ||
          (p.group ?? '').toLowerCase().includes(needle) ||
          (p.description ?? '').toLowerCase().includes(needle)
      )
    : rows
  const groups = byGroup(shown)

  if (role.isError || declared.isError) {
    return (
      <ErrorAlert
        error={role.error ?? declared.error}
        onRetry={() => {
          void role.refetch()
          void declared.refetch()
        }}
      />
    )
  }
  if (!role.data || !declared.data) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    )
  }

  const meta = record._meta && !isNewRecordMeta(record._meta) ? record._meta : null
  const allPermissions = role.data.allPermissions
  const canEdit = !!meta?.can.update && !allPermissions && !dirty

  function toggle(name: string, on: boolean): void {
    const next = new Set(selected)
    if (on) next.add(name)
    else next.delete(name)
    setPicked(next)
  }

  const allLabel = resource.fields.find((f) => f.name === 'allPermissions')?.label

  return (
    <Stack gap="sm">
      {allPermissions && allLabel && <Alert color="blue">{allLabel}</Alert>}
      {dirty && !allPermissions && meta?.can.update && (
        <Alert color="yellow">{t('saveFirst')}</Alert>
      )}
      {conflict && (
        <Alert color="yellow" title={t('conflictTitle')}>
          <Text size="sm">{t('conflictBody')}</Text>
          <Group mt="sm" gap="xs">
            <Button
              size="xs"
              variant="default"
              onClick={() => {
                setPicked(null)
                setConflict(false)
                autosave.clearError()
              }}
            >
              {t('reload')}
            </Button>
            <Button
              size="xs"
              onClick={() => {
                // Mine again, over the version read since: the next save sends it.
                setConflict(false)
                autosave.clearError()
              }}
            >
              {t('keepMine')}
            </Button>
          </Group>
        </Alert>
      )}
      {autosave.error != null && !conflict && <ErrorAlert error={autosave.error} />}

      <Group justify="space-between" wrap="nowrap">
        <TextInput
          size="xs"
          placeholder={t('search')}
          aria-label={t('search')}
          value={search}
          onChange={(e) => setSearch(e.currentTarget.value)}
          w={280}
        />
        <Group gap="xs" wrap="nowrap">
          <Text size="xs" c="dimmed">
            {t('permissionsCount', {
              // An all-permissions role gives every one, whatever its stored list.
              n: allPermissions ? declared.data.length : selected.size,
              total: declared.data.length
            })}
          </Text>
          {/* No Save button: the state goes to the modal's dot; a refusal can be given up. */}
          {autosave.error != null && !autosave.saving && (
            <Button
              size="xs"
              variant="default"
              onClick={() => {
                setPicked(null)
                autosave.clearError()
              }}
            >
              {t('discardChanges')}
            </Button>
          )}
        </Group>
      </Group>

      <Table withTableBorder withColumnBorders striped highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th w={32} />
            <Table.Th>{tab.texts.permission}</Table.Th>
            <Table.Th>{tab.texts.description}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {groups.map(([group, permissions]) => [
            group !== '' && (
              <Table.Tr key={`group:${group}`}>
                <Table.Td colSpan={3} bg="var(--mantine-color-gray-1)">
                  <Text size="xs" fw={700} ff="monospace">
                    {group}
                  </Text>
                </Table.Td>
              </Table.Tr>
            ),
            ...permissions.map((p) => (
              <Table.Tr key={p.name}>
                <Table.Td>
                  <Checkbox
                    size="xs"
                    aria-label={p.name}
                    checked={allPermissions || selected.has(p.name)}
                    disabled={!canEdit}
                    onChange={(e) => toggle(p.name, e.currentTarget.checked)}
                  />
                </Table.Td>
                <Table.Td>
                  <Text size="xs" ff="monospace">
                    {p.name}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Text size="xs" c={p.declared ? undefined : 'red'}>
                    {p.declared ? p.description : t('permissionNotDeclared')}
                  </Text>
                  {p.field && p.fields && p.fields.length > 0 && (
                    <Text size="xs" c="dimmed" ff="monospace">
                      {p.fields.join(', ')}
                    </Text>
                  )}
                </Table.Td>
              </Table.Tr>
            ))
          ])}
          {shown.length === 0 && (
            <Table.Tr>
              <Table.Td colSpan={3}>
                <Text size="xs" c="dimmed">
                  {t('nothingMatches')}
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
        </Table.Tbody>
      </Table>
    </Stack>
  )
}

/** A POS role's permissions tab: the same panel over the POS catalogue. */
export function PosRolePermissionsPanel(props: RecordPanelProps): React.JSX.Element {
  return <RolePermissionsPanel {...props} catalogue={posCatalogue} />
}

/**
 * The permissions by resource, in the catalogue's order of first appearance;
 * within one, the action permissions first, then the field ones. Without a
 * group (an older server, or a stored permission no longer declared): one
 * unnamed group, last.
 */
function byGroup(rows: PermissionView[]): [string, PermissionView[]][] {
  const out = new Map<string, PermissionView[]>()
  for (const p of rows) {
    const key = p.group ?? ''
    const list = out.get(key)
    if (list) list.push(p)
    else out.set(key, [p])
  }
  const named = [...out].filter(([g]) => g !== '')
  const rest = out.get('')
  const sorted = (list: PermissionView[]): PermissionView[] =>
    [...list].sort((a, b) => Number(!!a.field) - Number(!!b.field))
  return [
    ...named.map(([g, list]): [string, PermissionView[]] => [g, sorted(list)]),
    ...(rest ? [['', rest] as [string, PermissionView[]]] : [])
  ]
}
