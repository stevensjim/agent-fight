import { readdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
// Embed a content-derived version so an incomplete install leaves the previous client intact.
const assets = [
  '/',
  '/icon.svg',
  '/af-192.png',
  '/af-512.png',
  '/app.webmanifest',
  ...(await readdir('dist/assets')).sort().map((file) => '/assets/' + file),
]
const hash = createHash('sha256')
for (const file of assets) hash.update(await readFile('dist' + (file === '/' ? '/index.html' : file)))
const source = await readFile('scripts/worker.js', 'utf8')
const key = 'agent-fight-' + hash.update(source).digest('hex').slice(0, 16)
await writeFile(
  'dist/sw.js',
  'const key=' + JSON.stringify(key) + ', assets=' + JSON.stringify(assets) + ';\n' + source,
)
