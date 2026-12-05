/**
 * Wire types for the Stempy ERP server, API version 1.
 *
 * Source of truth, in ../stempy-erp-server:
 *   docs/API_GUIDE.md sections 2, 4, 5, 6, 11, 11b, 13
 *   docs/ARCHITECTURE.md section 23
 *   platform/.../platform/web/MetaRoutes.java   (GET /meta)
 *   platform/.../platform/web/RecordMeta.java   (_meta)
 *   platform/.../platform/web/ApiError.java     (error body)
 *
 * Rules these types encode:
 * - Decimals are strings on the wire (Decimal). Never store them as numbers.
 * - Optional keys (`?`) are left out by the server when unset; keys typed
 *   `| null` are always present.
 * - The server adds keys without bumping apiVersion: never fail on unknown keys.
 */

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

/** The API version this client was written against (GET /meta apiVersion). */
export const SUPPORTED_API_VERSION = 1

/** A decimal as the server sends it: "0.2500". Plain notation, never exponent. */
export type Decimal = string
/** An ISO-8601 UTC instant, whole seconds: "2026-11-22T15:04:05Z". */
export type Instant = string
/** A calendar date: "2027-04-01". */
export type LocalDate = string
/** A server-assigned id. */
export type Id = number

export type Language = 'fr' | 'en'

/** A resource's stable name: "product", "glAccount". Never translated. */
export type ResourceKey = string
/** A module's name: "masterdata.items". */
export type ModuleName = string

// ---------------------------------------------------------------------------
// Errors (RFC 7807, Content-Type: application/problem+json)
// ---------------------------------------------------------------------------

export interface FieldError {
  /** Path of the problem: "name", "lines[2].quantity", "lines[0].id". */
  field: string
  /** Stable code: REQUIRED, TOO_LONG, LOCKED, READ_ONLY, UNKNOWN_LINE... */
  code: string
  /** Translated, for display only. */
  message: string
  /** Values the message names, as data ({ max: 50 }). Left out when empty. */
  params?: Record<string, unknown>
}

export interface Problem {
  /** "urn:stempy:problem:<code in lower case>" */
  type: string
  title: string
  status: number
  detail?: string
  instance?: string
  /** The stable thing to test against. */
  code: ErrorCode | (string & {})
  /** Show it in error dialogs: it finds the request in the server log. */
  requestId?: string
  /** Only on validation failures: every field problem, at most one per field. */
  errors?: FieldError[]
  /** On 409 VERSION_CONFLICT: the record (or whole document) as it is now. */
  current?: Row
}

/** The codes the generic screens react to. Modules add their own. */
export type ErrorCode =
  | 'BAD_REQUEST'
  | 'COMPANY_REQUIRED'
  | 'INVALID_COMPANY_ID'
  | 'INVALID_PARAMETER'
  | 'UNAUTHENTICATED'
  | 'SESSION_INVALID'
  | 'AUTH_HEADER_INVALID'
  | 'INVALID_CREDENTIALS'
  | 'PERMISSION_DENIED'
  | 'COMPANY_ACCESS_DENIED'
  | 'NOT_FOUND'
  | 'VERSION_CONFLICT'
  | 'RECORD_LOCKED'
  | 'DUPLICATE_VALUE'
  | 'VALIDATION_FAILED'
  | 'INVALID_REFERENCE'
  | 'NOT_SEARCHABLE'
  | 'LOGIN_RATE_LIMITED'
  | 'DATABASE_BUSY'

// ---------------------------------------------------------------------------
// Auth (API_GUIDE section 4)
// ---------------------------------------------------------------------------

export interface LoginRequest {
  userNo: string
  password: string
}

export interface CompanySummary {
  id: Id
  code: string
  description: string | null
}

export interface LoginResponse {
  /** Shown only here. Send as "Authorization: Bearer <token>". */
  token: string
  expiresAt: Instant
  idleTimeoutSeconds: number
  user: {
    id: Id
    userNo: string
    name: string
    /** The user's own choice; null means "each company's default". */
    language: Language | null
    /** The user's own IANA zone; null means "each company's" (absent on an older server). */
    timeZone?: string | null
  }
  companies: CompanySummary[]
  /** Null when the user has several companies and no default: send X-Company-Id. */
  defaultCompanyId: Id | null
  /** The effective language for the default company. */
  language: Language
}

export interface MeResponse {
  user: { id: Id; userNo: string; name: string; timeZone?: string | null }
  company: CompanySummary
  permissions: string[]
  language: Language
  /** IANA zone to show every instant in: the user's own, else the company's. */
  timeZone: string
  /** The company's day, in the company's zone. */
  today: LocalDate
  /** This session's work date; null: it follows `today`. */
  workDate: LocalDate | null
}

/**
 * PATCH /auth/me: any of these, at least one. null goes back to the company's
 * language / zone, or (workDate) to today. Answers a MeResponse.
 */
export interface MePatch {
  language?: Language | null
  /** An IANA region ("America/Vancouver"); anything else is 422 UNKNOWN_TIME_ZONE. */
  timeZone?: string | null
  workDate?: LocalDate | null
}

/** POST /auth/me/password: 204. This session stays open, the user's others end. */
export interface ChangePasswordRequest {
  currentPassword: string
  /** 8 to 256 characters. */
  newPassword: string
}

// ---------------------------------------------------------------------------
// Access administration (API_GUIDE section 12)
// ---------------------------------------------------------------------------

/** GET /access/permissions: { data: PermissionView[] }. */
export interface PermissionView {
  name: string
  /** As the code declares it (not translated). Null when not declared. */
  description: string | null
  /** False: still stored on a role, but the code no longer declares it (sending it back is UNKNOWN_PERMISSION). */
  declared: boolean
}

/** A role as a member lists it. */
export interface MemberRole {
  id: Id
  code: string
  name: string
  isEnabled: boolean
}

export type OverrideEffect = 'GRANT' | 'DENY'

/** GET /access/members ({ data: Member[] }) and /access/members/{userId}: access to the request's company. */
export interface Member {
  userId: Id
  userNo: string
  name: string
  /** The account's own flag: a disabled user can't log in anywhere. */
  userEnabled: boolean
  /** The membership's: whether they may work in this company. */
  isEnabled: boolean
  /** Disabled roles included. */
  roles: MemberRole[]
  /** Permission name -> effect. */
  overrides: Record<string, OverrideEffect>
  /** What that gives them here now, sorted; empty while either flag is off. */
  permissions: string[]
}

/** PUT /access/members/{userId}: each part sent replaces what is stored, parts left out stay. */
export interface MemberPut {
  isEnabled?: boolean
  /** Role codes. */
  roles?: string[]
  overrides?: Record<string, OverrideEffect>
}

/** GET /access/roles/{id}/permissions. */
export interface RolePermissions {
  roleId: Id
  code: string
  /** The role's version: send it with PATCH /access/roles/{id}. */
  version: number
  allPermissions: boolean
  permissions: PermissionView[]
}

// ---------------------------------------------------------------------------
// GET /meta (API_GUIDE section 10, ARCHITECTURE 23.6)
// ---------------------------------------------------------------------------

export interface Meta {
  apiVersion: number
  language: Language
  menu: MenuGroup[]
  resources: MetaResource[]
  reports: MetaReport[]
  /** Screens the client builds itself (neither a resource nor a report), among those the user may see. */
  screens: MetaScreen[]
}

export interface MenuGroup {
  module: ModuleName
  label: string
  /** Resource keys, in registration order. */
  resources: ResourceKey[]
  /** Report keys. */
  reports: string[]
  /** Screen keys. */
  screens: string[]
}

/**
 * A screen the client builds itself (ARCHITECTURE 23.12), such as "member"
 * (the company's members). Every word it shows comes in `texts`.
 */
export interface MetaScreen {
  key: string
  label: string
  module: ModuleName
  /** Where its routes start: "/access/members". */
  path: string
  /** What the user may do there, by capability name ({ manage: true }). */
  can: Record<string, boolean>
  /** Its words, by name, in the user's language. */
  texts: Record<string, string>
  /** Labelled value lists, by name ("effect": GRANT, DENY). */
  values: Record<string, EnumValue[]>
  /**
   * The records it shows and edits, by group ("schedule", "run"), described
   * like a resource's fields; `writable` is for this user. Absent on an older
   * server.
   */
  fields?: Record<string, ScreenField[]>
}

/**
 * A screen's field: typed like a resource field (no list keys: unique,
 * filterable, sortable), with a picker like a report parameter's (`lookup`).
 */
export interface ScreenField extends MetaParam {
  /** Whether a form may send it, for this user. */
  writable: { create: boolean; update: boolean }
  format?: FieldFormat
  /** A list of such values (a member's roles). */
  multiple?: boolean
  /** Shown, and sent, only while that field of the group has one of these values. */
  visibleWhen?: { field: string; values: unknown[] }
}

/** _meta of a row a screen's routes answer: what this user may do with it, fields its state freezes. */
export interface RowMeta {
  can: Record<string, boolean>
  locked: string[]
}

export type FieldTypeName =
  | 'string'
  | 'integer'
  | 'decimal'
  | 'boolean'
  | 'date'
  | 'timestamp'
  | 'enum'
  /** A foreign key whose target the caller can read; see `ref`. */
  | 'reference'
  /** Screens only: an object, edited as JSON text. */
  | 'json'
  /** Screens only: an object whose values are among `values`. */
  | 'map'

export type FieldFormat = 'money' | 'percent' | 'multiline'

export type OperatorName =
  | 'equals'
  | 'notEquals'
  | 'greaterThan'
  | 'greaterThanOrEquals'
  | 'lessThan'
  | 'lessThanOrEquals'
  | 'in'
  | 'contains'
  | 'startsWith'
  /** Not sent by the server yet (asked for in docs/ROADMAP.md): `*` any run, `?` one character, `\` escapes. */
  | 'like'
  | 'isNull'

export interface EnumValue {
  value: string
  label: string
}

/** What fields, action params and report params share. */
interface TypedInput {
  name: string
  label: string
  type: FieldTypeName
  /** With type "reference": the target resource's key. */
  ref?: ResourceKey
  /** With type "enum". */
  values?: EnumValue[]
  required: boolean
  maxLength?: number
  /** Decimal as a string, also for integer fields. */
  min?: Decimal
  max?: Decimal
  /** Decimals only: digits to show and accept (2 when undeclared). */
  scale?: number
}

export interface MetaField extends TypedInput {
  unique: boolean
  format?: FieldFormat
  /**
   * With format "money": a path to the currency id. "currencyId" is on the row itself;
   * "invoice.currencyId" is on the parent (a document's lines in their header's currency).
   * Absent: the company's currency.
   */
  currencyField?: string
  /** Money that is a real amount (a total): at most its currency's decimals (TOO_MANY_DECIMALS). */
  rounded?: boolean
  filterable: boolean
  sortable: boolean
  /** Only on filterable fields. */
  operators?: OperatorName[]
  /** Whether a form may send the field. The server checks again on every write. */
  writable: { create: boolean; update: boolean }
  /** Where the value leads (a journal entry's sourceNo: its document). Absent: nowhere. */
  drillDown?: Link
  /**
   * false: Enter skips the field (NAV's QuickEntry); Tab still reaches it. Absent:
   * a quick-entry field, except a multi-line text (true makes it one).
   */
  quickEntry?: boolean
}

/** An action's or a report's parameter: the dialog's or the report form's input. */
export interface MetaParam extends TypedInput {
  /** Action params: a value to mask and never keep (a password). */
  secret?: boolean
  /** "workDate": the input starts at GET /auth/me's `workDate ?? today`. */
  default?: 'workDate'
  /**
   * A string param naming a record by one of its fields: offer a picker over
   * that resource. Absent when the caller cannot read it (keep the text box).
   */
  lookup?: ParamLookup
}

/** What a param's picker lists, and the field of the chosen row it puts in the param. */
export interface ParamLookup {
  resource: ResourceKey
  /** Path of the field to put in the param; may go through a relation. */
  field: string
  /** Equals conditions narrowing the picker. */
  where: ParamLookupCondition[]
}

/**
 * { field, value }: a fixed value. { field, param }: the current value of another
 * param of the same form, left out while that param is empty.
 */
export type ParamLookupCondition =
  { field: string; value: string | number | boolean } | { field: string; param: string }

export interface SortKey {
  field: string
  dir: 'asc' | 'desc'
}

export interface MetaResource {
  key: ResourceKey
  /** Plural. */
  label: string
  /** Singular. */
  labelOne: string
  module: ModuleName
  /** Base path of the routes: "/masterdata/products". */
  path: string
  /** Permissions only; a record's state is in its _meta. */
  can: {
    read: true
    create: boolean
    update: boolean
    delete: boolean
    history: boolean
    /** GET {path}/{id}/pdf prints a record (absent on an older server: false). */
    print?: boolean
  }
  /** POST {path} { ids, language? } prints selected records as one PDF; null: it can't. */
  printBulk?: { path: string; max: number } | null
  idField: string
  versionField: string | null
  /** Field naming a row (pickers, modal titles). Falls back to the id field. */
  title: string
  subtitle: string | null
  listColumns: string[]
  /** Send it as the QUERY sort on first load. */
  defaultSort: SortKey[]
  /** QUERY "search" works. */
  searchable: boolean
  fields: MetaField[]
  layout: RecordLayout
  /** Only those the caller holds the permission for. */
  actions: MetaAction[]
  /** A document's Navigate: one line per kind of entry it may have posted, run with the record as the row. */
  navigate?: NavigateEntry[]
}

export interface NavigateEntry {
  label: string
  link: Link
}

export interface RecordLayout {
  /** True when the resource declares no layout and the server derived one. */
  derived: boolean
  sections: LayoutSection[]
  collections: LayoutCollection[]
  /** Read-only, server-computed header fields (totals). */
  summary: string[]
  tabs: LayoutTab[]
  /** Panels beside the record, those the caller may open (absent on an older server). */
  factboxes?: FactBox[]
}

export interface LayoutSection {
  name: string
  label: string
  /** Grid columns. */
  columns: number
  /** Header field names, looked up in MetaResource.fields. */
  fields: string[]
  /** Subset of `fields` shown in the header while the section is collapsed. */
  promoted?: string[]
  /** Subset of `fields` behind "Show more". The rest are standard. */
  additional?: string[]
}

/**
 * A panel beside a record. A report link: fill it from the record, GET the
 * report, show its figures. A list link: QUERY with its where, page.limit =
 * `limit`, show `columns`; "See all" opens the list with the same filter.
 */
export interface FactBox {
  name: string
  label: string
  link: Link
  /** List links only: the field names to show. */
  columns?: string[]
  /** List links only: rows to show. */
  limit?: number
}

export interface LayoutCollection {
  /** Key of the rows in the document body ("lines"). */
  name: string
  label: string
  /** The child entity's name. */
  entity: string
  /**
   * The child is a resource: QUERY {that resource's path} where `field`
   * equals the record's id. null: the rows come inside the record (documents).
   */
  source: { resource: ResourceKey; field: string } | null
  editable: boolean
  /** Rows can't be added or removed, only edited. */
  fixedRows: boolean
  columns: MetaField[]
  /** Column names whose sum goes in the footer. */
  footerSums: string[]
}

export interface LayoutTab {
  /** "history" (built in), or a custom tab's name ("permissions" on roles). */
  name: 'history' | (string & {})
  label: string
  /** A tab the client builds itself (see the override registry); history is built in. */
  custom: boolean
  /** A custom tab's words, by name; empty for built-in tabs. */
  texts: Record<string, string>
}

export interface MetaAction {
  name: string
  label: string
  /** record: on one record (check its _meta.actions); resource: on the list. */
  scope: 'record' | 'resource'
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** Full path; "{id}" to fill in for record actions. */
  path: string
  /** Ask first. The worded question is in the record's _meta.actions[].confirm. */
  confirm: boolean
  /** The dialog's inputs, sent as a JSON body keyed by name. */
  params: MetaParam[]
  /** The action on selected rows; null: one at a time only. */
  bulk?: BulkAction | null
}

/**
 * POST {path} { ids, params? }. Ask `confirm` first, "{count}" filled in. More
 * than `max` ids is 422 TOO_MANY_IDS. Answers a BulkResult.
 */
export interface BulkAction {
  path: string
  max: number
  confirm: string
}

export interface BulkResult {
  /** One per id, in the order sent (repeats dropped). */
  results: { id: Id; ok: boolean; error?: Problem }[]
  summary: { ok: number; failed: number }
}

export interface MetaReport {
  key: string
  label: string
  module: ModuleName
  method: 'GET'
  /** Run with GET {path}?param=value... */
  path: string
  params: MetaParam[]
  /** Values of the whole answer shown above the rows (opening, closing). */
  figures: ReportFigure[]
  /** Dotted path of the row array in the answer; null: a figures-only report (no columns). */
  rows: string | null
  /** Row field giving its indentation (chart depth). */
  level: string | null
  /** Row field marking rows to show in bold (headings). */
  emphasis: string | null
  /** Absent on a figures-only report. */
  columns?: ReportColumn[]
  /** Dotted path of the totals object in the answer. */
  totals: string | null
  /** Where a row leads (double-click, Enter); null: nowhere. */
  drillDown?: Link | null
  /** Not in the menu: opened from a record (a FactBox). */
  hidden?: boolean
  /**
   * The files GET {path}/export?format=...&<params> makes of it. Absent on an
   * older server: no export.
   */
  export?: Array<'csv' | 'xlsx' | 'pdf'>
}

export interface ReportFigure {
  /** Dotted path into the answer. */
  path: string
  label: string
  type: Exclude<FieldTypeName, 'reference'>
  format?: FieldFormat
  /** With format "money": see ReportColumn.currencyField. */
  currencyField?: string
  drillDown?: Link | null
}

export interface ReportColumn {
  /** Dotted path into a row: "amounts.closing". */
  path: string
  label: string
  type: Exclude<FieldTypeName, 'reference'>
  scale?: number
  format?: FieldFormat
  values?: EnumValue[]
  /**
   * With format "money": dotted path, from the root of the report's answer, of a
   * currency CODE ("currency" -> "CAD"), the same for every row. Not the
   * MetaField meaning (a currency id on the row). Absent: the company's currency.
   */
  currencyField?: string
  /** Dotted path of this column's total inside `totals`, or null. */
  total: string | null
  /** Where a click on this cell leads; null: nowhere. */
  drillDown?: Link | null
}

// ---------------------------------------------------------------------------
// Links: drill-downs, Navigate, FactBoxes, cues (API_GUIDE section 11, "Links")
// ---------------------------------------------------------------------------

/**
 * A value to fill in: a field of the clicked row, record or report row
 * ("amounts.closing" paths); the report's current parameter; a constant (a
 * list for "in").
 */
export type LinkValue = { row: string } | { param: string } | { value: unknown }

export interface LinkCondition {
  field: string
  op: OperatorName
  value: LinkValue
}

interface LinkBase {
  /** A boolean row path: true turns the link off on that row (headings). */
  unless?: string
}

/** Open that report with those parameters (the others empty); run it once its required ones are set. */
export interface ReportLink extends LinkBase {
  report: string
  params: Record<string, LinkValue>
}

/**
 * Open that record. With { by, resources }: the resource named for the row's
 * type; a type not in `resources` leads nowhere.
 */
export interface RecordLink extends LinkBase {
  record: ResourceKey | { by: LinkValue; resources: Record<string, ResourceKey> }
  id: LinkValue
}

/** Open that list, QUERYed with this where. */
export interface ListLink extends LinkBase {
  list: ResourceKey
  where: { and: LinkCondition[] }
}

export type Link = ReportLink | RecordLink | ListLink

// ---------------------------------------------------------------------------
// GET /home: the Role Center (API_GUIDE section 11b). Not cached: fetch on open.
// ---------------------------------------------------------------------------

export interface HomeResponse {
  today: LocalDate
  /** By module, in the menu's order; only cues whose list the caller can read. */
  groups: HomeGroup[]
}

export interface HomeGroup {
  module: ModuleName
  label: string
  cues: Cue[]
  kpis?: Kpi[]
}

export interface Cue {
  /** Stable: key a user's hidden or reordered cues by it. */
  key: string
  label: string
  /** null: it couldn't be counted (show it without a number). */
  count: number | null
  /** At least `count` (10,000) rows. */
  more: boolean
  /** A list link, every value already filled in. */
  link: ListLink
}

export interface Kpi {
  key: string
  label: string
  /** null: it couldn't be computed. A decimal as a string for decimals. */
  value: unknown
  type: Exclude<FieldTypeName, 'reference'>
  format?: FieldFormat | null
  /** A money figure's currency code; else null. */
  currency: string | null
  /** Opens the report with the same parameters, filled in. */
  link: ReportLink
}

// ---------------------------------------------------------------------------
// Rows and records (API_GUIDE section 5, ARCHITECTURE 23.9, 23.10)
// ---------------------------------------------------------------------------

/** The name of a referenced record, so lists show names instead of ids. */
export interface RefTitle {
  id: Id
  title: string
  subtitle?: string | null
  /** The target was soft-deleted; it keeps its name. */
  deleted?: boolean
}

/** What one record allows now: permissions and its state combined. */
export interface RecordMeta {
  can: { update: boolean; delete: boolean }
  /** Fields its state freezes; "*" means all. */
  locked: string[]
  /** Record actions that apply now, with the confirmation already worded (null: none). */
  actions: { name: string; confirm: string | null }[]
}

/** _meta of GET {path}/new. */
export interface NewRecordMeta {
  new: true
}

/**
 * A row as the server sends it. Field values are typed by /meta at runtime,
 * so they are `unknown` here; narrow with the MetaField's type.
 * - `_refs`: only when the row has a nameable reference, keyed by field name.
 * - `_meta`: on single-record answers (GET, POST, PATCH, /new), not on lists.
 * - Documents carry each collection's lines under its name (`lines: Row[]`).
 */
export interface Row {
  [field: string]: unknown
  _refs?: Record<string, RefTitle>
  _meta?: RecordMeta | NewRecordMeta
}

/** Server-managed on every row: never send them (READ_ONLY), except `version` on update. */
export const SERVER_MANAGED_FIELDS = [
  'id',
  'version',
  'createdAt',
  'createdBy',
  'updatedAt',
  'updatedBy',
  'deletedAt'
] as const

export function isNewRecordMeta(m: Row['_meta']): m is NewRecordMeta {
  return !!m && (m as NewRecordMeta).new === true
}

/** Is this field frozen by the record's state? */
export function isLocked(meta: RecordMeta | undefined, field: string): boolean {
  return !!meta && (meta.locked.includes('*') || meta.locked.includes(field))
}

// ---------------------------------------------------------------------------
// QUERY (API_GUIDE section 6)
// ---------------------------------------------------------------------------

export interface Condition {
  /** A field, or a relation path: "category.code", "createdByUser.userNo". */
  field: string
  op: OperatorName
  /**
   * Scalar for most operators; array (1 to 100) for "in"; boolean for
   * "isNull". Decimals as strings.
   */
  value: unknown
}

/** Nest up to 4 levels, at most 20 conditions. */
export type FilterNode =
  Condition | { and: FilterNode[] } | { or: FilterNode[] } | { not: FilterNode }

/** Every part optional; {} means "first 50 rows, the resource's own order". */
export interface QuerySpec {
  where?: FilterNode
  /** At most 3 keys; ties broken by id. */
  sort?: SortKey[]
  /** limit 1 to 200 (default 50), offset >= 0. */
  page?: { limit?: number; offset?: number }
  /** At most 100 characters: title starts with, or subtitle contains. */
  search?: string
}

export interface PageInfo {
  limit: number
  offset: number
  /** Another page follows. There is no total count. */
  hasMore: boolean
}

/** QUERY {path}/count: at most 10,000, then more (show "10 000+"). */
export interface CountResponse {
  count: number
  more: boolean
}

export interface ListResponse<T = Row> {
  data: T[]
  page: PageInfo
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

/** POST {path}: the new row's writable fields (and, for documents, each collection's lines). */
export type CreateBody = Record<string, unknown>

/** PATCH {path}/{id}: the version last read and only the changed fields. */
export interface UpdateBody {
  version: number
  [field: string]: unknown
}

/**
 * A document line in a write: with `id` it is updated (only the fields sent),
 * without it is added. A stored line left out of a sent collection is removed;
 * a collection left out of a PATCH keeps its lines.
 */
export interface DocumentLineBody {
  id?: Id
  [field: string]: unknown
}

/** POST {path}/calculate and POST {path}/{id}/calculate: nothing is saved. */
export interface CalculateResponse {
  document: Row
  /** Non-blocking, translated. */
  warnings: FieldError[]
  /** What a save would report now. */
  errors: FieldError[]
}

// ---------------------------------------------------------------------------
// History (API_GUIDE section 5, "History")
// ---------------------------------------------------------------------------

export interface FieldChange {
  old: unknown
  new: unknown
}

/** A field the caller may not read: it changed, to what is hidden. */
export interface MaskedChange {
  masked: true
}

/** A document collection's changes in one save. */
export interface CollectionChange {
  added?: Row[]
  /** By line id: field -> change. */
  changed?: Record<string, Record<string, FieldChange | MaskedChange>>
  removed?: Id[]
}

export interface HistoryEntry {
  id: Id
  /** CREATED, UPDATED, DELETED, POSTED... */
  action: string
  occurredAt: Instant
  user: { id: Id; userNo: string; name: string }
  requestId?: string
  /** Only fields whose value really changed. DELETED carries none. */
  changes?: Record<string, FieldChange | MaskedChange | CollectionChange>
  /** Translated; generic histories only (not the hand-written GL / scheduler ones yet). */
  actionLabel?: string
  /** Field name -> translated label, for the changed fields. */
  labels?: Record<string, string>
}

export function isMaskedChange(c: unknown): c is MaskedChange {
  return typeof c === 'object' && c !== null && (c as MaskedChange).masked === true
}

// ---------------------------------------------------------------------------
// Scheduler (API_GUIDE section 7; the screen "schedule" of /meta.screens)
// ---------------------------------------------------------------------------

export type ScheduleScope = 'COMPANY' | 'SYSTEM'
export type ScheduleType = 'CRON' | 'INTERVAL'
export type RunStatus =
  'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'TIMED_OUT' | 'ABANDONED' | 'SKIPPED'

/** GET /scheduler/job-types. `description` is English only: show `values.job`'s name. */
export interface JobType {
  key: string
  description: string
  /** Which schedules may run it: SYSTEM, COMPANY or ANY. */
  scope: string
  /** A permission of its own, needed to schedule or run it too. */
  permission: string | null
  timeoutSeconds: number | null
  defaultSchedule: { name: string; type: ScheduleType; expression: string; timeZone: string } | null
}

/** A schedule as the server answers it. Codes are labelled by the screen's `values`. */
export interface Schedule {
  id: Id
  version: number
  scope: ScheduleScope
  jobKey: string
  /** false: no such job type on this server (texts.jobNotRegistered). */
  jobRegistered: boolean
  name: string
  description: string | null
  scheduleType: ScheduleType
  cronExpression: string | null
  /** ISO-8601 duration: PT15M. */
  interval: string | null
  timeZone: string
  parameters: Record<string, unknown> | null
  isEnabled: boolean
  startAt: Instant | null
  endAt: Instant | null
  misfirePolicy: string
  misfireThresholdSeconds: number
  timeoutSeconds: number | null
  maxRetries: number
  retryBackoffSeconds: number
  nextRunAt: Instant | null
  lastRunAt: Instant | null
  lastStatus: RunStatus | null
  /** The last run ended badly (FAILED, TIMED_OUT, ABANDONED). */
  lastFailed: boolean
  retryAttempt: number
  runningOn: string | null
  createdAt: Instant
  /** User ids. */
  createdBy: Id | null
  updatedAt: Instant
  updatedBy: Id | null
  /** can: update, delete, run, history. */
  _meta: RowMeta
}

/** One execution of a schedule. */
export interface ScheduleRun {
  id: Id
  scheduleId: Id
  scope: ScheduleScope
  jobKey: string
  /** SCHEDULE, RETRY or MANUAL. */
  trigger: string
  /** A user id, for a run by hand. */
  requestedBy: Id | null
  parametersOverride: Record<string, unknown> | null
  status: RunStatus
  /** false while QUEUED or RUNNING: its outcome is still to follow. */
  isFinished: boolean
  /** Ended badly: FAILED, TIMED_OUT, ABANDONED. */
  isFailure: boolean
  attempt: number
  scheduledFor: Instant | null
  createdAt: Instant
  startedAt: Instant | null
  finishedAt: Instant | null
  durationMs: number | null
  instanceId: string | null
  resultSummary: string | null
  errorMessage: string | null
  /** The stack trace: only for holders of scheduler.system.manage. */
  errorDetail: string | null
}

/** GET .../preview, POST /scheduler/preview: the next fire times. */
export interface SchedulePreview {
  timeZone: string
  times: { at: Instant; local: string }[]
}

/** The screens' lists (scheduler, numbering): `{limit, offset}` only, no hasMore (a full page may have more). */
export interface OffsetPage<T> {
  data: T[]
  page: { limit: number; offset: number }
}

// ---------------------------------------------------------------------------
// Document numbering (API_GUIDE section 8; the screen "numberSeries")
// ---------------------------------------------------------------------------

/** GET /numbering/document-types. `description` is English only: show `values.documentType`'s name. */
export interface DocumentType {
  key: string
  description: string
  /** The values a caller passes in (STORE_NO), named by `values.parameter`. */
  parameters: string[]
  /** Its series must be GAPLESS. */
  gaplessRequired: boolean
  /** What a company gets on its first number without a series of its own. */
  defaultSeries: { code: string; pattern: string; mode: string } | null
}

/** A number series as the server answers it. */
export interface NumberSeries {
  id: Id
  version: number
  documentType: string
  /** false: no module on this server declares the type (texts.typeNotRegistered). */
  typeRegistered: boolean
  code: string
  description: string | null
  /** "INV-{SEQ:6}". */
  pattern: string
  mode: string
  startValue: number
  isDefault: boolean
  isEnabled: boolean
  /** It has a counter: pattern, mode and start value are frozen (`_meta.locked`). */
  used: boolean
  createdAt: Instant
  /** null: created by the server (a type's default series). */
  createdBy: Id | null
  updatedAt: Instant
  updatedBy: Id | null
  /** can: update, setNext, history. */
  _meta: RowMeta
}

/** One counter of a series: one per combination of parameter values. */
export interface NumberCounter {
  /** "STORE_NO=012;TERMINAL_NO=03", or "" without parameters. */
  scope: string
  params: Record<string, string>
  lastNumber: number | null
  nextNumber: number
  /** The next number as it will print: "CA000004". */
  next: string
  updatedAt: Instant
}

// ---------------------------------------------------------------------------
// Request headers the client sends
// ---------------------------------------------------------------------------

export interface ApiHeaders {
  /** Never on POST /auth/login. */
  Authorization?: `Bearer ${string}`
  /** Required when the user has several companies and no default. */
  'X-Company-Id'?: string
  /** Echoed back; printed on every server log line. */
  'X-Request-Id'?: string
  /** For documents posted as they are created. */
  'Idempotency-Key'?: string
  /** GET /meta: a 304 until the answer changes. */
  'If-None-Match'?: string
}
