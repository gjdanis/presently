import type { Extractor, ProductDetails } from './types'
import { absoluteHttpUrl, cleanText } from './parse'
import { genericExtractor } from './stores/generic'
import { amazonExtractor } from './stores/amazon'
import { etsyExtractor } from './stores/etsy'

/**
 * Store-specific extractors, checked in order. To support a new store, add a file in
 * ./stores that exports an Extractor, list it here, and add a fixture test.
 * Stores not listed still get the generic extractor.
 */
export const STORE_EXTRACTORS: Extractor[] = [amazonExtractor, etsyExtractor]

export type ExtractedProduct = ProductDetails & {
  /** Which extractor supplied the details ("amazon", "generic", ...) */
  source: string
}

/**
 * Reads product details from a page. Never throws: a store extractor that fails
 * (e.g. after a redesign) falls back to the generic extractor, field by field.
 */
export function extractProduct(doc: Document, url: URL, storeExtractors: Extractor[] = STORE_EXTRACTORS): ExtractedProduct {
  const store = storeExtractors.find((extractor) => safely(() => extractor.matches(url), false))
  const fromStore = store ? run(store, doc, url) : {}
  const fromGeneric = run(genericExtractor, doc, url)

  return {
    name: fromStore.name ?? fromGeneric.name,
    price: fromStore.price ?? fromGeneric.price,
    imageUrl: fromStore.imageUrl ?? fromGeneric.imageUrl,
    url: fromStore.url ?? fromGeneric.url,
    source: store && Object.values(fromStore).some((v) => v !== undefined) ? store.id : 'generic',
  }
}

/** Runs one extractor and tidies its output; a failure just means "nothing found". */
function run(extractor: Extractor, doc: Document, url: URL): ProductDetails {
  return safely<ProductDetails>(() => {
    const raw = extractor.extract(doc, url) ?? {}
    return {
      name: cleanText(raw.name)?.slice(0, 255),
      price: typeof raw.price === 'number' && Number.isFinite(raw.price) && raw.price >= 0 ? raw.price : undefined,
      imageUrl: absoluteHttpUrl(raw.imageUrl, url),
      // A "clean link" must be a complete URL, never a path relative to the page
      url: absoluteHttpUrl(raw.url),
    }
  }, {})
}

function safely<T>(fn: () => T, fallback: T): T {
  try {
    return fn()
  } catch (error) {
    console.warn('[Presently] extractor failed', error)
    return fallback
  }
}
