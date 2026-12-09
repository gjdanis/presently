/**
 * What an extractor can read from a product page. Every field is optional: the popup
 * pre-fills whatever it gets and the person checks it before saving.
 */
export type ProductDetails = {
  name?: string
  /** In the page's currency, as a plain number (e.g. 129.99) */
  price?: number
  imageUrl?: string
  /** A cleaner link to the product than the tab's URL (e.g. without tracking parameters) */
  url?: string
}

/**
 * Reads product details from one store's pages.
 *
 * Each store lives in its own file (see ./stores) so a store redesign means
 * fixing one small file. Extractors may throw or return nothing; the caller
 * falls back to the generic extractor and then to the tab's title.
 */
export type Extractor = {
  /** Short name, used in logs and tests */
  id: string
  /** Whether this extractor handles pages at this URL */
  matches: (url: URL) => boolean
  extract: (doc: Document, url: URL) => ProductDetails
}
