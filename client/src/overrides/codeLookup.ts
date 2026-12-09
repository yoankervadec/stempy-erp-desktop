import { callJson } from '../api/client'
import type { ProductCodeMatch, RefTitle, ResourceKey } from '../api/types'

/**
 * Pickers that take a code: Enter on typed text (or a scanner, which types the
 * code and Enter) asks the server what the code names, instead of picking from
 * the search's options. By the picker's target resource. Kept apart from the
 * registry, which imports screens that use the pickers.
 *
 * Resolves to the record, or rejects with the server's ApiError (404 NOT_FOUND
 * names the code in the user's language).
 */
export const codeLookups: Partial<Record<ResourceKey, (code: string) => Promise<RefTitle>>> = {
  // A product's barcodes are rows of another resource, so the picker's search
  // (product number, name) can't find them; the server's lookup reads a barcode
  // (either form of a GTIN) then a product number. CLIENT_UPDATES 2026-12-06.
  product: async (code) => {
    const match = await callJson<ProductCodeMatch>({
      method: 'GET',
      path: '/masterdata/products/lookup',
      query: { code }
    })
    return { id: match.productId, title: match.productNo, subtitle: match.name }
  }
}
