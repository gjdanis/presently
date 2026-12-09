import type { Extractor } from '../types'
import { cleanText, parsePrice } from '../parse'
import { genericExtractor } from './generic'

/**
 * Etsy listing pages.
 *
 * Etsy publishes schema.org product data, so this starts from the generic extractor and only
 * fills gaps from the page itself (listing title, price) if that data is missing. It also turns
 * long listing links into a clean one. If titles or prices stop filling in after an Etsy
 * redesign, update TITLE_SELECTORS / PRICE_SELECTORS (and the sample page in test/extract.test.ts).
 */
export const etsyExtractor: Extractor = {
  id: 'etsy',
  // etsy.com and its country sites (etsy.co.uk, ...), not look-alikes
  matches: (url) => /(^|\.)etsy\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(url.hostname),
  extract(doc, url) {
    const fromProductData = genericExtractor.extract(doc, url)
    return {
      ...fromProductData,
      name: fromProductData.name ?? firstText(doc, TITLE_SELECTORS),
      // "$24.00+" (variations) reads as the starting price
      price: fromProductData.price ?? parsePrice(firstText(doc, PRICE_SELECTORS)),
      url: canonicalUrl(url),
    }
  },
}

const TITLE_SELECTORS = ['h1[data-buy-box-listing-title]', '[data-buy-box-region="title"] h1', 'h1']

// Where Etsy shows the listing price, most specific first
const PRICE_SELECTORS = [
  '[data-buy-box-region="price"] [data-selector="price-only"]',
  '[data-buy-box-region="price"] p.wt-text-title-larger',
  '[data-buy-box-region="price"] p',
]

function firstText(doc: Document, selectors: string[]): string | undefined {
  for (const selector of selectors) {
    const text = cleanText(doc.querySelector(selector)?.textContent)
    if (text) return text
  }
  return undefined
}

/** "https://www.etsy.com/listing/123456789/hand-thrown-mug?ref=..." -> "https://www.etsy.com/listing/123456789" */
function canonicalUrl(url: URL): string | undefined {
  const id = url.pathname.match(/\/listing\/(\d+)(?:[/?]|$)/)?.[1]
  return id ? `${url.origin}/listing/${id}` : undefined
}
