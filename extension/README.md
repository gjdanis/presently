# Add to Presently (Chrome extension)

Click the toolbar button on a product page to add it to your Presently wishlist. The popup
fills in the name, link and (when it can) the price from the page, and lets you pick which
groups to share it with. Everything is editable before you save.

## Install for yourself (unpacked)

1. `cd extension && npm install`
2. Create `config.json` from `config.example.json` (production values: the API URL and
   Cognito IDs from the `presently-prod` stack; they're the same public values the website uses)
3. `npm run build` → creates `dist/`
4. In Chrome, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**
   and choose `extension/dist`
5. Pin it from the puzzle-piece menu, open a product page, click the gift icon

After changing code, run `npm run build` again and click the reload icon on the extension's
card in `chrome://extensions`.

## Signing in

The extension has its own sign-in (it can't see the website's), using the same Cognito
account. The password goes only to Cognito and is never stored; Cognito's tokens are kept in
the extension's own storage. You stay signed in as long as the user pool's refresh token
allows (180 days from sign-in today); the 1-hour API token renews automatically. When the
session ends, the popup asks you to sign in again.

## Permissions

- `activeTab` + `scripting`: when you click the button, read the current page (product name,
  price) and nothing else. No access to pages you don't click on, and no browsing history.
- `storage`: remember which groups you shared with last time.

API and Cognito calls go over CORS; no host permissions are needed.

## How page reading works

`src/extract/` reads product details from the page:

- `stores/<store>.ts`: one file per store that needs special handling (today: Amazon and Etsy). Each
  exports an `Extractor` with `matches(url)` and `extract(document, url)`.
- `stores/generic.ts`: works on most other stores using the product data sites publish for
  search engines (schema.org JSON-LD, Open Graph and product meta tags).
- `index.ts`: picks the store extractor, fills any gaps from the generic one, and never
  throws: if a store's page changes and its extractor breaks, the popup falls back to the
  generic details or the tab title, so adding an item always works.

### When a store changes its page

Fix that store's file (e.g. Amazon's price selectors in `stores/amazon.ts`), update its sample
page in `test/extract.test.ts`, and run `npm test`.

### Adding a store

1. Add `src/extract/stores/<store>.ts` exporting an `Extractor`
2. List it in `STORE_EXTRACTORS` in `src/extract/index.ts`
3. Add tests with a sample of the store's page in `test/extract.test.ts`

Only add a store file when the generic extractor gets it wrong; most stores don't need one.

## Development

- `npm test`: extractor tests (sample pages; no network)
- `npm run type-check`
- `npm run build:local`: build against a local backend (`config.local.json` with
  `"apiUrl": "http://localhost:8000"` and `"localDevAuth": true`, which signs in like the
  website's local mode: any password, token `local-<name>`). Never use `localDevAuth` for a
  real build.

## Publishing

`npm run package` builds with `config.json` (production) and creates
`presently-extension-<version>.zip` from `dist/`.

**Chrome Web Store (recommended for sharing):** upload the zip in the
[Developer Dashboard](https://chrome.google.com/webstore/devconsole), set visibility to
**Unlisted** (only people with the link can find it), and share the store link. People install
with one click and get updates automatically.

**For each update:** bump `version` in `public/manifest.json` (the store rejects a version it has
seen), run `npm run package`, upload the new zip. Installed copies update on their own.

**Without the store:** share the zip; recipients unzip it, turn on Developer mode in
`chrome://extensions`, click **Load unpacked** and pick the unzipped folder. No automatic
updates, and Chrome may nag about developer-mode extensions.
