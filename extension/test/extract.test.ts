import { describe, expect, it } from 'vitest'
import { JSDOM } from 'jsdom'
import { extractProduct } from '../src/extract'
import { parsePrice } from '../src/extract/parse'
import { amazonExtractor } from '../src/extract/stores/amazon'
import { etsyExtractor } from '../src/extract/stores/etsy'
import type { Extractor } from '../src/extract/types'

function page(html: string, url: string) {
  return { doc: new JSDOM(html, { url }).window.document, url: new URL(url) }
}

describe('parsePrice', () => {
  it.each([
    ['$129.99', 129.99],
    ['$1,299.99', 1299.99],
    ['129', 129],
    ['USD 45.00', 45],
    ['1.299,99 €', 1299.99],
    ['12,99', 12.99],
    ['1,299', 1299],
    ['$24.00+', 24],
    ['Price: $24.00', 24],
    ['Sale Price $18.00 Original Price $24.00', 18],
    ['$45.', 45],
  ])('%s -> %s', (text, expected) => expect(parsePrice(text)).toBe(expected))

  it.each([[''], ['Currently unavailable'], [null], [undefined]])('%s -> undefined', (text) =>
    expect(parsePrice(text)).toBeUndefined()
  )
})

describe('Amazon', () => {
  const AMAZON_PAGE = `
    <html><head><title>Amazon.com: Noise Cancelling Headphones : Electronics</title></head><body>
      <span id="productTitle" class="a-size-large">
          Sony WH-1000XM5 Wireless   Noise Canceling Headphones
      </span>
      <div id="corePrice_feature_div">
        <span class="a-price"><span class="a-offscreen">$329.99</span><span aria-hidden="true">$329<sup>99</sup></span></span>
      </div>
      <img id="landingImage" src="https://m.media-amazon.com/images/I/small.jpg"
           data-old-hires="https://m.media-amazon.com/images/I/large.jpg" />
    </body></html>`

  it('reads title, price, image and a clean /dp/ link', () => {
    const { doc, url } = page(
      AMAZON_PAGE,
      'https://www.amazon.com/Sony-WH-1000XM5-Canceling-Headphones/dp/B09XS7JWHH/ref=sr_1_3?keywords=headphones&qid=1'
    )
    expect(extractProduct(doc, url)).toEqual({
      name: 'Sony WH-1000XM5 Wireless Noise Canceling Headphones',
      price: 329.99,
      imageUrl: 'https://m.media-amazon.com/images/I/large.jpg',
      url: 'https://www.amazon.com/dp/B09XS7JWHH',
      source: 'amazon',
    })
  })

  it('falls back through price locations', () => {
    const { doc, url } = page(
      `<span id="productTitle">Thing</span><span id="price_inside_buybox"> $24.50 </span>`,
      'https://www.amazon.com/gp/product/B000000001'
    )
    const product = extractProduct(doc, url)
    expect(product.price).toBe(24.5)
    expect(product.url).toBe('https://www.amazon.com/dp/B000000001')
  })

  it('leaves price empty when the page shows none (e.g. out of stock)', () => {
    const { doc, url } = page(`<span id="productTitle">Thing</span>`, 'https://www.amazon.com/dp/B000000001')
    expect(extractProduct(doc, url).price).toBeUndefined()
  })

  it('matches Amazon sites only', () => {
    for (const host of ['www.amazon.com', 'amazon.com', 'smile.amazon.com', 'www.amazon.co.uk'])
      expect(amazonExtractor.matches(new URL(`https://${host}/dp/B000000001`))).toBe(true)
    for (const host of ['notamazon.com', 'amazon.com.evil.example', 'www.rei.com'])
      expect(amazonExtractor.matches(new URL(`https://${host}/x`))).toBe(false)
  })
})

describe('Etsy', () => {
  const LISTING_URL = 'https://www.etsy.com/listing/1234567890/hand-thrown-ceramic-mug-speckled?ga_order=most_relevant&ref=search_grid-1&frs=1'

  it('uses Etsy\'s product data and cleans up the link', () => {
    const { doc, url } = page(
      `<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product",
        "name":"Hand Thrown Ceramic Mug, Speckled","image":"https://i.etsystatic.com/123/il_794xN.jpg",
        "offers":{"@type":"AggregateOffer","lowPrice":"24.00","highPrice":"32.00","priceCurrency":"USD"}}</script>
       <h1 data-buy-box-listing-title="true">Hand Thrown Ceramic Mug, Speckled</h1>`,
      LISTING_URL
    )
    expect(extractProduct(doc, url)).toEqual({
      name: 'Hand Thrown Ceramic Mug, Speckled',
      price: 24,
      imageUrl: 'https://i.etsystatic.com/123/il_794xN.jpg',
      url: 'https://www.etsy.com/listing/1234567890',
      source: 'etsy',
    })
  })

  it('falls back to the page when there is no product data', () => {
    const { doc, url } = page(
      `<div data-buy-box-region="title"><h1 data-buy-box-listing-title="true">
          Personalized Leather Keychain
       </h1></div>
       <div data-buy-box-region="price"><p class="wt-text-title-larger"><span class="wt-screen-reader-only">Price:</span> $24.00+</p></div>`,
      LISTING_URL
    )
    expect(extractProduct(doc, url)).toMatchObject({ name: 'Personalized Leather Keychain', price: 24, url: 'https://www.etsy.com/listing/1234567890', source: 'etsy' })
  })

  it('reads the sale price, not the original, when an item is on sale', () => {
    const { doc, url } = page(
      `<h1 data-buy-box-listing-title="true">Wool Throw</h1>
       <div data-buy-box-region="price"><p class="wt-text-title-larger">Sale Price $18.00</p><p>Original Price $24.00</p></div>`,
      LISTING_URL
    )
    expect(extractProduct(doc, url).price).toBe(18)
  })

  it('matches Etsy sites only', () => {
    for (const host of ['www.etsy.com', 'etsy.com', 'www.etsy.co.uk', 'www.etsy.de'])
      expect(etsyExtractor.matches(new URL(`https://${host}/listing/1`))).toBe(true)
    for (const host of ['notetsy.com', 'etsy.com.evil.example', 'www.amazon.com'])
      expect(etsyExtractor.matches(new URL(`https://${host}/listing/1`))).toBe(false)
  })
})

describe('generic (stores without their own extractor)', () => {
  it('reads schema.org Product JSON-LD (Shopify-style)', () => {
    const { doc, url } = page(
      `<html><head>
        <script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Store"}</script>
        <script type="application/ld+json">
          {"@context":"https://schema.org","@type":"Product","name":"Ponto Performance Jogger",
           "image":["/cdn/shop/files/jogger.jpg"],
           "offers":[{"@type":"Offer","price":"104.00","priceCurrency":"USD"}]}
        </script></head><body></body></html>`,
      'https://vuori.com/products/ponto-performance-jogger'
    )
    expect(extractProduct(doc, url)).toEqual({
      name: 'Ponto Performance Jogger',
      price: 104,
      imageUrl: 'https://vuori.com/cdn/shop/files/jogger.jpg',
      url: undefined,
      source: 'generic',
    })
  })

  it('finds a Product inside @graph with an AggregateOffer', () => {
    const { doc, url } = page(
      `<script type="application/ld+json">{"@graph":[{"@type":"WebPage"},
        {"@type":["Product"],"name":"Trail Pack 30","offers":{"@type":"AggregateOffer","lowPrice":89.95,"highPrice":99.95}}]}</script>`,
      'https://www.rei.com/product/123'
    )
    const product = extractProduct(doc, url)
    expect(product.name).toBe('Trail Pack 30')
    expect(product.price).toBe(89.95)
  })

  it('uses Open Graph and product meta tags when there is no JSON-LD', () => {
    const { doc, url } = page(
      `<head><meta property="og:title" content="Cast Iron Skillet, 12&quot;" />
        <meta property="product:price:amount" content="45.00" />
        <meta property="og:image" content="https://example.com/skillet.jpg" /></head>`,
      'https://www.example-store.com/skillet'
    )
    expect(extractProduct(doc, url)).toMatchObject({ name: 'Cast Iron Skillet, 12"', price: 45, imageUrl: 'https://example.com/skillet.jpg' })
  })

  it('ignores malformed JSON-LD instead of failing', () => {
    const { doc, url } = page(
      `<script type="application/ld+json">{ not json </script><meta property="og:title" content="Still Works" />`,
      'https://www.example-store.com/x'
    )
    expect(extractProduct(doc, url).name).toBe('Still Works')
  })

  it('returns nothing (not an error) for a page with no product data', () => {
    const { doc, url } = page(`<p>Hello</p>`, 'https://www.example.com/')
    expect(extractProduct(doc, url)).toEqual({ name: undefined, price: undefined, imageUrl: undefined, url: undefined, source: 'generic' })
  })
})

describe('robustness: a broken store extractor never blocks adding an item', () => {
  const broken: Extractor = {
    id: 'broken-store',
    matches: (url) => url.hostname === 'shop.example.com',
    extract: () => {
      throw new Error('page redesigned')
    },
  }

  it('falls back to the generic extractor', () => {
    const { doc, url } = page(`<meta property="og:title" content="Fallback Name" /><meta property="product:price:amount" content="10" />`, 'https://shop.example.com/p')
    expect(extractProduct(doc, url, [broken])).toMatchObject({ name: 'Fallback Name', price: 10, source: 'generic' })
  })

  it('fills each missing field from the generic extractor', () => {
    const partial: Extractor = { id: 'partial', matches: () => true, extract: () => ({ name: 'From Store' }) }
    const { doc, url } = page(`<meta property="product:price:amount" content="19.99" />`, 'https://shop.example.com/p')
    expect(extractProduct(doc, url, [partial])).toMatchObject({ name: 'From Store', price: 19.99, source: 'partial' })
  })

  it('discards bad values from an extractor', () => {
    const sloppy: Extractor = {
      id: 'sloppy',
      matches: () => true,
      extract: () => ({ name: '   ', price: -5, imageUrl: 'javascript:alert(1)', url: 'not a url' }),
    }
    const { doc, url } = page(``, 'https://shop.example.com/p')
    expect(extractProduct(doc, url, [sloppy])).toEqual({ name: undefined, price: undefined, imageUrl: undefined, url: undefined, source: 'generic' })
  })

  it('caps very long names at 255 characters (the API limit)', () => {
    const { doc, url } = page(`<span id="productTitle">${'A'.repeat(400)}</span>`, 'https://www.amazon.com/dp/B000000001')
    expect(extractProduct(doc, url).name).toHaveLength(255)
  })
})
