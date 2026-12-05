import type { ComponentType } from 'react'
import type { Condition, LayoutTab, MetaResource, MetaScreen, ResourceKey, Row } from '../api/types'
import type { FieldInputProps } from '../fields/FieldInput'
import { TimeZoneInput } from '../fields/TimeZoneInput'
import { LogoPanel } from './LogoPanel'
import { MembersScreen } from './MembersScreen'
import { NumberSeriesScreen } from './numbering/NumberSeriesScreen'
import { RolePermissionsPanel } from './RolePermissionsPanel'
import { SchedulerScreen } from './scheduler/SchedulerScreen'

/**
 * What the client builds itself, keyed by the server's names. Keep this
 * nearly empty: every entry needs a comment saying why the generic screen
 * does not do.
 *
 * Planned: glJournalEntry record (manual entry form; can.create is false and
 * its body names accounts by accountNo, lines by debit / credit, see
 * API_GUIDE section 9).
 */
export interface ResourceOverride {
  list?: ComponentType<{ resource: MetaResource; linkFilter?: Condition[] }>
  /**
   * The panels of the custom tabs the layout names (layout.tabs with custom
   * true), by tab name. A custom tab with no panel here is not shown.
   */
  tabs?: Record<string, ComponentType<RecordPanelProps>>
  /**
   * Editors of header fields, by field name, in place of the generic one (they
   * fall back to it read-only). Same props as FieldInput.
   */
  fields?: Record<string, ComponentType<FieldInputProps>>
}

export interface RecordPanelProps {
  resource: MetaResource
  /** The tab as /meta describes it: its label and its words (texts). */
  tab: LayoutTab
  /** The record as last read or saved. */
  record: Row
  /** The record's form has unsaved changes: a write of the panel's own would clash. */
  dirty: boolean
  /** The panel wrote the record: read it again (its version moved). */
  onChanged: () => void
}

export const overrides: Partial<Record<ResourceKey, ResourceOverride>> = {
  role: {
    // A role's permissions are rows, not a field, so no section can show them.
    // They have their own read (GET /access/roles/{id}/permissions, with the
    // role's version) and are written with PATCH { version, permissions }.
    // API_GUIDE section 12.
    tabs: { permissions: RolePermissionsPanel }
  },
  company: {
    // The logo is an image, not a field: GET / PUT (the file as the body, its
    // type in Content-Type) / DELETE {path}/{id}/logo. CLIENT_UPDATES 2026-12-04.
    tabs: { logo: LogoPanel },
    // A plain string on the wire, but only an IANA region is valid: a picker over
    // the regions beats a text box (UNKNOWN_TIME_ZONE). CLIENT_UPDATES 2026-12-05.
    fields: { timeZone: TimeZoneInput }
  }
}

/**
 * The screens of /meta.screens, by key (ARCHITECTURE 23.12). The server names
 * them, gives their words and what the user may do; their routes are their own.
 */
export const screens: Record<string, ComponentType<{ screen: MetaScreen }>> = {
  // The company's members: GET /access/members, PUT /access/members/{userId}.
  member: MembersScreen,
  // The scheduler: schedules and runs are not resources (GET lists with
  // limit / offset, not QUERY; no layout), so its texts and values come in the
  // screen. API_GUIDE section 7.
  schedule: SchedulerScreen,
  // Document numbering: series and counters are not resources either (GET
  // lists, a set-next call), so their fields come in the screen. API_GUIDE section 8.
  numberSeries: NumberSeriesScreen
}
