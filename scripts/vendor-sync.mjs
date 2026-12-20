// Copies browser libraries from node_modules to public/vendor (served locally: CSP allows only 'self').
// Run after upgrading @tabler/icons-webfont: npm run vendor:sync
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'

const out = 'public/vendor'
rmSync(out, { recursive: true, force: true })

// Icons webfont: only the files referenced by the CSS.
const iconsDir = 'node_modules/@tabler/icons-webfont/dist'
const css = readFileSync(join(iconsDir, 'tabler-icons.min.css'), 'utf8')
mkdirSync(`${out}/tabler-icons`, { recursive: true })
cpSync(join(iconsDir, 'tabler-icons.min.css'), `${out}/tabler-icons/tabler-icons.min.css`)
cpSync('node_modules/@tabler/icons-webfont/LICENSE', `${out}/tabler-icons/LICENSE`)
const fonts = new Set([...css.matchAll(/url\("?\.\/(fonts\/[^"?)]+)/g)].map((m) => m[1]))
for (const font of fonts) {
  const dest = `${out}/tabler-icons/${font}`
  mkdirSync(dirname(dest), { recursive: true })
  cpSync(join(iconsDir, font), dest)
}

console.log(`vendor: tabler icons + ${fonts.size} font files`)
