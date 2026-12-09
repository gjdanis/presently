/** Small parsing helpers shared by the extractors. */

/**
 * Turns a price as written on a page into a number: "$1,299.99" -> 1299.99,
 * "129" -> 129, "1.299,99 €" -> 1299.99. When the text holds more than one price
 * (e.g. "Sale Price $18.00 Original Price $24.00"), the first one is used.
 * Returns undefined if it can't tell.
 */
export function parsePrice(text: string | null | undefined): number | undefined {
  if (!text) return undefined
  let digits = String(text).match(/\d[\d.,]*/)?.[0]?.replace(/[.,]$/, '')
  if (!digits) return undefined

  const lastComma = digits.lastIndexOf(',')
  const lastDot = digits.lastIndexOf('.')
  if (lastComma > -1 && lastDot > -1) {
    // Both present: whichever comes last is the decimal separator
    digits = lastComma > lastDot ? digits.replace(/\./g, '').replace(',', '.') : digits.replace(/,/g, '')
  } else if (lastComma > -1) {
    // Only commas: "12,99" is a decimal, "1,299" is thousands
    digits = /,\d{2}$/.test(digits) ? digits.replace(',', '.') : digits.replace(/,/g, '')
  }

  const value = Number.parseFloat(digits)
  return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) / 100 : undefined
}

/** Collapses whitespace; returns undefined for empty text. */
export function cleanText(text: string | null | undefined): string | undefined {
  const cleaned = text?.replace(/\s+/g, ' ').trim()
  return cleaned || undefined
}

/** The content of <meta property="..."> or <meta name="...">. */
export function metaContent(doc: Document, key: string): string | undefined {
  const el = doc.querySelector(`meta[property="${key}"], meta[name="${key}"]`)
  return cleanText(el?.getAttribute('content'))
}

/**
 * An absolute http(s) URL, or undefined. With a base, relative paths (e.g. an image's
 * "/cdn/x.jpg") are resolved against it; without one, only complete URLs are accepted.
 */
export function absoluteHttpUrl(value: string | null | undefined, base?: URL): string | undefined {
  if (!value) return undefined
  try {
    const url = new URL(value, base)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : undefined
  } catch {
    return undefined
  }
}
