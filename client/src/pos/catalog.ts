import { useEffect, useSyncExternalStore } from 'react'
import { plainText } from './search'
import { posCall } from './wire'

/** API_GUIDE 13l, "The catalog": what the register sells, kept here to search at once. */
export interface CatalogProduct {
  id: number
  productNo: string
  name: string
  unitCode: string
  salesUnitId: number
  /** Today's price of one sales unit, before taxes, to show: the cart prices itself. */
  unitPrice: string | null
  productCategoryId: number | null
  units: { unitOfMeasureId: number; code: string; isEnabled: boolean }[]
  isEnabled: boolean
  isDeleted: boolean
}

interface CatalogBarcode {
  id: number
  productId: number
  barcode: string
  isEnabled: boolean
  isDeleted: boolean
}

export interface CatalogCategory {
  id: number
  name: string
  isEnabled: boolean
  isDeleted: boolean
}

export interface CatalogPage {
  products: CatalogProduct[]
  barcodes: CatalogBarcode[]
  categories: CatalogCategory[]
  cursor: string
  complete: boolean
}

type Fetch = (cursor: string | undefined) => Promise<CatalogPage>

const fetchPage: Fetch = (cursor) =>
  posCall<CatalogPage>({ method: 'GET', path: '/pos/catalog', query: { cursor } })

/**
 * The company's catalog in memory. It says what a code is and finds products by
 * their words or category; its prices are to show, the cart's are the ones charged. It is brought up
 * to date when the till opens, after a sale and when products are browsed, never
 * on a timer: a call uses the POS session, and an unattended till would never end it.
 */
export class Catalog {
  private products = new Map<number, CatalogProduct>()
  private barcodes = new Map<number, CatalogBarcode>()
  private categories = new Map<number, CatalogCategory>()
  private shown: CatalogCategory[] = []
  private byCode = new Map<string, number>()
  private sorted: { product: CatalogProduct; words: string }[] = []
  private cursor: string | undefined
  private running: Promise<void> | null = null
  private version = 0
  private listeners = new Set<() => void>()

  constructor(private readonly fetch: Fetch = fetchPage) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  readonly getVersion = (): number => this.version

  /** Reads what changed since the last time; calls made meanwhile share it. */
  sync(): Promise<void> {
    this.running ??= this.read().finally(() => {
      this.running = null
    })
    return this.running
  }

  private async read(): Promise<void> {
    let changed = false
    for (;;) {
      const page = await this.fetch(this.cursor)
      // Rows may come twice: the last copy stays. Disabled and deleted ones go.
      for (const p of page.products) this.products.set(p.id, p)
      for (const b of page.barcodes) this.barcodes.set(b.id, b)
      for (const c of page.categories) this.categories.set(c.id, c)
      changed ||= page.products.length + page.barcodes.length + page.categories.length > 0
      this.cursor = page.cursor
      if (page.complete) break
    }
    if (changed) this.index()
  }

  private index(): void {
    const sold = [...this.products.values()].filter((p) => p.isEnabled && !p.isDeleted)
    const codes = new Map<number, string[]>()
    this.byCode = new Map(sold.map((p) => [p.productNo.toUpperCase(), p.id]))
    for (const b of this.barcodes.values()) {
      if (!b.isEnabled || b.isDeleted) continue
      codes.set(b.productId, [...(codes.get(b.productId) ?? []), b.barcode])
      if (this.products.get(b.productId)?.isEnabled) this.byCode.set(b.barcode, b.productId)
    }
    this.sorted = sold
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((product) => ({
        product,
        words: plainText(
          [product.name, product.productNo, ...(codes.get(product.id) ?? [])].join(' ')
        )
      }))
    const used = new Set(sold.map((p) => p.productCategoryId))
    this.shown = [...this.categories.values()]
      .filter((c) => c.isEnabled && !c.isDeleted && used.has(c.id))
      .sort((a, b) => a.name.localeCompare(b.name))
    this.version++
    this.listeners.forEach((l) => l())
  }

  get(id: number): CatalogProduct | undefined {
    return this.products.get(id)
  }

  /** The product a code names exactly, as far as this copy knows. */
  find(code: string): CatalogProduct | undefined {
    const id = this.byCode.get(code) ?? this.byCode.get(code.toUpperCase())
    return id === undefined ? undefined : this.products.get(id)
  }

  /** The enabled categories that hold something sold. */
  browse(): CatalogCategory[] {
    return this.shown
  }

  /** Every word somewhere in its name, number or barcodes. */
  search(
    text: string,
    limit: number,
    categoryId?: number
  ): { rows: CatalogProduct[]; total: number } {
    const words = plainText(text).split(/\s+/)
    const found = this.sorted.filter(
      (x) =>
        (categoryId === undefined || x.product.productCategoryId === categoryId) &&
        words.every((w) => x.words.includes(w))
    )
    return { rows: found.slice(0, limit).map((x) => x.product), total: found.length }
  }
}

const catalogs = new Map<number, Catalog>()

/** The company's catalog, brought up to date when the till opens. */
export function useCatalog(companyId: number, onError: (error: unknown) => void): Catalog {
  let catalog = catalogs.get(companyId)
  if (!catalog) catalogs.set(companyId, (catalog = new Catalog()))
  const shared = catalog
  useSyncExternalStore(shared.subscribe, shared.getVersion)
  useEffect(() => {
    shared.sync().catch(onError)
  }, [shared, onError])
  return shared
}
