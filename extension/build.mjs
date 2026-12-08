// Builds the extension into dist/, ready for "Load unpacked" in chrome://extensions.
//
//   npm run build                         uses config.json (production)
//   node build.mjs --config other.json    uses another config file
import fs from 'node:fs'
import path from 'node:path'
import * as esbuild from 'esbuild'

const args = process.argv.slice(2)
const configPath = args.includes('--config') ? args[args.indexOf('--config') + 1] : 'config.json'

if (!fs.existsSync(configPath)) {
  console.error(`Missing ${configPath}. Copy config.example.json to ${configPath} and fill it in.`)
  process.exit(1)
}

const config = JSON.parse(fs.readFileSync(configPath, 'utf8'))
const required = config.localDevAuth ? ['appUrl', 'apiUrl'] : ['appUrl', 'apiUrl', 'cognitoUserPoolId', 'cognitoClientId']
const missing = required.filter((key) => !config[key])
if (missing.length) {
  console.error(`${configPath} is missing: ${missing.join(', ')}`)
  process.exit(1)
}

fs.rmSync('dist', { recursive: true, force: true })
fs.mkdirSync('dist')

await esbuild.build({
  entryPoints: {
    popup: 'src/popup.ts', // the popup's UI
    extract: 'src/extract/page-entry.ts', // injected into the product page to read its details
  },
  outdir: 'dist',
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'chrome120',
  define: {
    __PRESENTLY_CONFIG__: JSON.stringify(config),
    global: 'globalThis', // amazon-cognito-identity-js expects a Node-style global
  },
  logLevel: 'warning',
})

fs.cpSync('public', 'dist', { recursive: true })
console.log(`Built dist/ with ${path.basename(configPath)} (API: ${config.apiUrl}${config.localDevAuth ? ', local dev sign-in' : ''})`)
