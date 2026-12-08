/**
 * Bundled as dist/extract.js and injected into the product page (only when the
 * person clicks the extension, via the activeTab permission). It defines a function
 * the popup then calls to read the page; it doesn't read or change anything else.
 */
import { extractProduct } from './index'

declare global {
  // eslint-disable-next-line no-var
  var __presentlyExtract: (() => ReturnType<typeof extractProduct>) | undefined
}

globalThis.__presentlyExtract = () => extractProduct(document, new URL(location.href))
