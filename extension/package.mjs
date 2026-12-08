// Zips dist/ for the Chrome Web Store (or for sharing). Run via `npm run package`,
// which builds with config.json (production) first.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'

const { version } = JSON.parse(fs.readFileSync('dist/manifest.json', 'utf8'))
const out = `presently-extension-${version}.zip`
fs.rmSync(out, { force: true })
execFileSync('zip', ['-qr', '-X', `../${out}`, '.'], { cwd: 'dist' })
console.log(`Created ${out} (${(fs.statSync(out).size / 1024).toFixed(0)} KB) from dist/`)
