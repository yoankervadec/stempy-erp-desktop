import type { ComponentType } from 'react'
import type { ActionHandler } from '../actions/ActionDialog'
import type { Condition, LayoutTab, MetaResource, MetaScreen, ResourceKey, Row } from '../api/types'
import type { FieldInputProps } from '../fields/FieldInput'
import { TimeZoneInput } from '../fields/TimeZoneInput'
import { JobKeyInput } from './JobKeyInput'
import { LogoPanel } from './LogoPanel'
import { MembersScreen } from './MembersScreen'
import { pairWorkstation } from './pairWorkstation'
import { PosRolePermissionsPanel, RolePermissionsPanel } from './RolePermissionsPanel'
import { SchedulePreviewPanel } from './SchedulePreviewPanel'

/**
 * What the client builds itself, keyed by the server's names. Keep this
 * nearly empty: every entry needs a comment saying why the generic screen
 * does not do.
 *
 * Pickers that take a code (a product's barcode) are in codeLookup.ts, apart:
 * ReferencePicker reads them, and this file imports screens that use it.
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
  /**
   * Record actions of _meta.actions the client runs itself, by action name: the
   * action dialog shows the server's confirm text and runs the handler in place
   * of the generic call. null: not offered by this client (yet), when the generic
   * dialog would send a body the action can't take.
   */
  actions?: Record<string, ActionHandler | null>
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
  posRole: {
    // As a user role's (above), at {path}/{id}/permissions, but it names POS
    // permissions only: its catalogue is GET /staff/pos-permissions. API_GUIDE 13f.
    tabs: { permissions: PosRolePermissionsPanel }
  },
  workstation: {
    // pair takes a body only the main process can fill (installId, host,
    // platform, clientVersion) and answers a device key it alone must keep, so
    // the generic call can't run it. unpair stays generic. API_GUIDE 13h.
    actions: { pair: pairWorkstation }
  },
  company: {
    // The logo is an image, not a field: GET / PUT (the file as the body, its
    // type in Content-Type) / DELETE {path}/{id}/logo. CLIENT_UPDATES 2026-12-04.
    tabs: { logo: LogoPanel },
    // A plain string on the wire, but only an IANA region is valid: a picker over
    // the regions beats a text box (UNKNOWN_TIME_ZONE). CLIENT_UPDATES 2026-12-05.
    fields: { timeZone: TimeZoneInput }
  },
  schedule: {
    // A schedule's next fire times are computed, not stored: no field can show
    // them. GET {path}/{id}/preview. CLIENT_UPDATES 2026-12-08. The install-wide
    // schedules are this resource in the SYSTEM company (2026-12-10).
    tabs: { preview: SchedulePreviewPanel },
    // jobKey's values in /meta are every job type; only those GET
    // /scheduler/job-types returns may be scheduled in this company, and no
    // field metadata says which. CLIENT_UPDATES 2026-12-10.
    fields: { jobKey: JobKeyInput }
  }
}

/**
 * The screens of /meta.screens, by key (ARCHITECTURE 23.12). The server names
 * them, gives their words and what the user may do; their routes are their own.
 */
export const screens: Record<string, ComponentType<{ screen: MetaScreen }>> = {
  // The company's members: GET /access/members, PUT /access/members/{userId}.
  member: MembersScreen
}
