import type { LayoutCollection, MetaField, MetaResource, Row } from '../api/types'

/** A field as /meta describes one, with what a test does not care about filled in. */
export function field(
  name: string,
  type: MetaField['type'],
  extra: Partial<MetaField> = {}
): MetaField {
  return {
    name,
    label: name,
    type,
    required: false,
    unique: false,
    filterable: true,
    sortable: true,
    writable: { create: true, update: true },
    ...extra
  }
}

/** A document resource: a header with `fields` and one inline collection "lines". */
export function documentResource(fields: MetaField[], lineColumns: MetaField[]): MetaResource {
  const lines: LayoutCollection = {
    name: 'lines',
    label: 'Lines',
    entity: 'line',
    source: null,
    editable: true,
    fixedRows: false,
    columns: lineColumns,
    footerSums: []
  } as LayoutCollection
  return {
    key: 'doc',
    label: 'Docs',
    labelOne: 'Doc',
    path: '/docs',
    idField: 'id',
    versionField: 'version',
    fields,
    layout: {
      sections: [{ name: 'main', label: 'Main', columns: 2, fields: fields.map((f) => f.name) }],
      collections: [lines],
      summary: [],
      tabs: []
    }
  } as unknown as MetaResource
}

/** A stored record the user may update. */
export function storedRow(values: Row): Row {
  return {
    ...values,
    _meta: { can: { update: true, delete: true, print: false }, locked: [], actions: [] }
  }
}

/** A record from GET /new. */
export function newRow(values: Row = {}): Row {
  return { ...values, _meta: { new: true } }
}

/** navigator.language for a test (the OS locale, which spreadsheets follow). */
export function osLanguage(language: string): void {
  Object.defineProperty(window.navigator, 'language', { value: language, configurable: true })
}
