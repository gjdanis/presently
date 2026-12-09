import type { Extractor, ProductDetails } from '../types'
import { absoluteHttpUrl, cleanText, metaContent, parsePrice } from '../parse'

/**
 * Works on most stores without store-specific code, using the product data many
 * sites publish for search engines and link previews:
 *   1. schema.org Product in <script type="application/ld+json">
 *   2. Open Graph / product meta tags (og:title, product:price:amount, og:image)
 *   3. microdata (itemprop="price")
 */
export const genericExtractor: Extractor = {
  id: 'generic',
  matches: () => true,
  extract(doc, url) {
    const product = findJsonLdProduct(doc)
    const offer = firstOffer(product?.offers)

    const details: ProductDetails = {
      name: cleanText(asString(product?.name)) ?? metaContent(doc, 'og:title'),
      price:
        parsePrice(asString(offer?.price ?? offer?.lowPrice ?? offer?.priceSpecification?.price)) ??
        parsePrice(metaContent(doc, 'product:price:amount')) ??
        parsePrice(metaContent(doc, 'og:price:amount')) ??
        parsePrice(doc.querySelector('[itemprop="price"]')?.getAttribute('content')),
      imageUrl: absoluteHttpUrl(firstImage(product?.image) ?? metaContent(doc, 'og:image'), url),
    }
    return details
  },
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any

/** The first schema.org Product in the page's JSON-LD, looking inside arrays and @graph. */
function findJsonLdProduct(doc: Document): Json | undefined {
  for (const script of Array.from(doc.querySelectorAll('script[type="application/ld+json"]'))) {
    let data: Json
    try {
      data = JSON.parse(script.textContent ?? '')
    } catch {
      continue // malformed JSON-LD is common; skip it
    }
    const found = walk(data)
    if (found) return found
  }
  return undefined

  function walk(node: Json): Json | undefined {
    if (!node || typeof node !== 'object') return undefined
    if (Array.isArray(node)) {
      for (const child of node) {
        const found = walk(child)
        if (found) return found
      }
      return undefined
    }
    const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']]
    if (types.includes('Product') || types.includes('ProductGroup')) return node
    return walk(node['@graph'])
  }
}

function firstOffer(offers: Json): Json | undefined {
  if (!offers) return undefined
  if (Array.isArray(offers)) return offers[0]
  // AggregateOffer may list individual offers
  if (offers.offers) return firstOffer(offers.offers) ?? offers
  return offers
}

function firstImage(image: Json): string | undefined {
  if (!image) return undefined
  if (typeof image === 'string') return image
  if (Array.isArray(image)) return firstImage(image[0])
  return asString(image.url)
}

function asString(value: Json): string | undefined {
  return value === undefined || value === null ? undefined : String(value)
}
