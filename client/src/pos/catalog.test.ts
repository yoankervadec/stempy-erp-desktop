import { expect, it } from 'vitest'
import { Catalog, type CatalogPage, type CatalogProduct } from './catalog'

const product = (id: number, productNo: string, name: string, more = {}): CatalogProduct => ({
  id,
  productNo,
  name,
  unitCode: 'UN',
  salesUnitId: 1,
  unitPrice: '5.00',
  productCategoryId: null,
  units: [],
  isEnabled: true,
  isDeleted: false,
  ...more
})
const barcode = (id: number, productId: number, code: string): CatalogPage['barcodes'][number] => ({
  id,
  productId,
  barcode: code,
  isEnabled: true,
  isDeleted: false
})

it('reads every page, then what changed, and finds by words or code', async () => {
  const pages: Record<string, CatalogPage> = {
    start: {
      products: [product(1, 'PR1', 'Table en érable', { productCategoryId: 5 })],
      barcodes: [barcode(1, 1, '620001')],
      categories: [
        { id: 5, name: 'Tables', isEnabled: true, isDeleted: false },
        { id: 6, name: 'Rien', isEnabled: true, isDeleted: false }
      ],
      cursor: 'a',
      complete: false
    },
    a: {
      products: [product(2, 'PR2', 'Chaise')],
      barcodes: [barcode(2, 2, '620002')],
      categories: [],
      cursor: 'b',
      complete: true
    },
    b: {
      products: [product(2, 'PR2', 'Chaise', { isEnabled: false })],
      barcodes: [],
      categories: [],
      cursor: 'c',
      complete: true
    }
  }
  const asked: (string | undefined)[] = []
  const catalog = new Catalog(async (cursor) => {
    asked.push(cursor)
    return pages[cursor ?? 'start']
  })
  // Asked twice at once: read once.
  await Promise.all([catalog.sync(), catalog.sync()])
  expect(asked).toEqual([undefined, 'a'])
  expect(catalog.search('erable table', 10).rows.map((p) => p.id)).toEqual([1])
  expect(catalog.search('', 1)).toMatchObject({ rows: [{ id: 2 }], total: 2 })
  expect(catalog.search('', 10, 5).rows.map((p) => p.id)).toEqual([1])
  // A category with nothing sold in it is not offered.
  expect(catalog.browse().map((c) => c.name)).toEqual(['Tables'])
  expect(catalog.find('620002')?.id).toBe(2)
  expect(catalog.find('pr1')?.id).toBe(1)
  await catalog.sync()
  // Disabled since: no longer sold, still known for a line that has it.
  expect(catalog.find('620002')).toBeUndefined()
  expect(catalog.search('chaise', 10).total).toBe(0)
  expect(catalog.get(2)?.name).toBe('Chaise')
})
