import { describe, expect, it } from 'vitest'
import type { MetaResource } from '../api/types'
import { documentResource, field } from '../test/fixtures'
import { listOpening, listQueryOptions, listSpec } from './listQuery'

const base = documentResource([field('no', 'string'), field('name', 'string')], [])
const resource = {
  ...base,
  searchable: true,
  defaultSort: [{ field: 'no', dir: 'asc' }]
} as MetaResource

describe('listSpec', () => {
  it("falls back to the resource's default sort and drops an empty search", () => {
    expect(listSpec(resource, [], '')).toEqual({ sort: [{ field: 'no', dir: 'asc' }] })
  })

  it("keeps the user's sort and the search", () => {
    expect(listSpec(resource, [{ id: 'name', desc: true }], 'abc')).toEqual({
      sort: [{ field: 'name', dir: 'desc' }],
      search: 'abc'
    })
  })
})

describe('listOpening', () => {
  const views = {
    views: [
      {
        id: 'v1',
        name: 'Mine',
        filters: [{ field: 'name', choice: 'equals' as const, value: 'A', display: 'A' }],
        search: 'x'
      }
    ],
    last: 'v1'
  }

  it('opens on the last view used', () => {
    const opening = listOpening(resource, views, undefined, 'en')
    expect(opening.activeViewId).toBe('v1')
    expect(opening.search).toBe('x')
    expect(opening.filters.map((f) => f.value)).toEqual(['A'])
  })

  it("opens on a link's conditions, without a view", () => {
    const opening = listOpening(resource, views, [{ field: 'no', op: 'equals', value: '7' }], 'en')
    expect(opening.activeViewId).toBeNull()
    expect(opening.search).toBe('')
    expect(opening.filters.map((f) => [f.field, f.value])).toEqual([['no', '7']])
  })
})

describe('listQueryOptions', () => {
  it("is keyed under the list's key, whatever the chunk", () => {
    const spec = listSpec(resource, [], '')
    const options = listQueryOptions(resource, [resource], spec, undefined, () => '')
    expect(options.queryKey).toEqual(['list', 'doc', spec, null])
    expect(
      options.getNextPageParam(
        { data: [], page: { limit: 100, offset: 0, hasMore: true } },
        [],
        0,
        []
      )
    ).toBe(100)
    expect(
      options.getNextPageParam(
        { data: [], page: { limit: 100, offset: 100, hasMore: false } },
        [],
        100,
        []
      )
    ).toBeUndefined()
  })
})
