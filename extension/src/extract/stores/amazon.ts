import type { Extractor } from '../types'
import { absoluteHttpUrl, cleanText, parsePrice } from '../parse'

/**
 * Amazon product pages (amazon.com and other Amazon country sites).
 *
 * Amazon doesn't publish JSON-LD product data, so this reads the page directly.
 * It's the store most likely to change its markup: if prices stop filling in,
 * update PRICE_SELECTORS below (and the sample page in test/extract.test.ts).
 */
export const amazonExtractor: Extractor = {
  id: 'amazon',
  // amazon.com, amazon.ca, amazon.co.uk, amazon.com.au, ... (but not look-alikes such as amazon.com.example)
  matches: (url) => /(^|\.)amazon\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(url.hostname),
  extract(doc, url) {
    return {
      name: cleanText(doc.querySelector('#productTitle')?.textContent),
      price: firstPrice(doc),
      imageUrl: absoluteHttpUrl(
        doc.querySelector('#landingImage')?.getAttribute('data-old-hires') ||
          doc.querySelector('#landingImage')?.getAttribute('src'),
        url
      ),
      url: canonicalUrl(url),
    }
  },
}

// Where Amazon shows the current price, most reliable first
const PRICE_SELECTORS = [
  '#corePrice_feature_div .a-price .a-offscreen',
  '#corePriceDisplay_desktop_feature_div .a-price .a-offscreen',
  '#apex_desktop .a-price .a-offscreen',
  '#price_inside_buybox',
  '#priceblock_ourprice',
  '#priceblock_dealprice',
]

function firstPrice(doc: Document): number | undefined {
  for (const selector of PRICE_SELECTORS) {
    const price = parsePrice(doc.querySelector(selector)?.textContent)
    if (price !== undefined) return price
  }
  return undefined
}

/** "https://www.amazon.com/Some-Name/dp/B0ABC12345/ref=sr_1_3?keywords=..." -> "https://www.amazon.com/dp/B0ABC12345" */
function canonicalUrl(url: URL): string | undefined {
  const asin = url.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[/?]|$)/i)?.[1]
  return asin ? `${url.origin}/dp/${asin.toUpperCase()}` : undefined
}
