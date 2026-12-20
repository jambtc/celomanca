// Copies browser libraries from node_modules to public/vendor (served locally: CSP allows only 'self').
// Run after upgrading @tabler/icons-webfont or the Tesseract packages: npm run vendor:sync
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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

// Reading title and price on the cover photo (Tesseract, on the phone): the library, its worker, the
// SIMD build of the engine and the Italian model. Loaded only by the photo page; their worker gets its
// own CSP in public/_headers, and the service worker leaves them to the browser cache (public/sw.js).
const ocr = `${out}/tesseract`
mkdirSync(ocr, { recursive: true })
// Without the source map comment: the maps are not shipped.
const withoutMap = (from, to) => writeFileSync(to, readFileSync(from, 'utf8').replace(/\n?\/\/# sourceMappingURL=\S+\s*$/, '\n'))
withoutMap('node_modules/tesseract.js/dist/tesseract.esm.min.js', `${ocr}/tesseract.esm.min.js`)
withoutMap('node_modules/tesseract.js/dist/worker.min.js', `${ocr}/worker.min.js`)
cpSync('node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', `${ocr}/tesseract-core-simd-lstm.wasm.js`)
cpSync('node_modules/@tesseract.js-data/ita/4.0.0_best_int/ita.traineddata.gz', `${ocr}/ita.traineddata.gz`)
cpSync('node_modules/tesseract.js/LICENSE.md', `${ocr}/LICENSE.md`)
cpSync('node_modules/tesseract.js/dist/worker.min.js.LICENSE.txt', `${ocr}/worker.min.js.LICENSE.txt`)
cpSync('node_modules/tesseract.js/dist/tesseract.min.js.LICENSE.txt', `${ocr}/tesseract.min.js.LICENSE.txt`)
const version = (name) => JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8')).version
writeFileSync(
  `${ocr}/NOTICE.txt`,
  [
    `tesseract.js ${version('tesseract.js')} and tesseract.js-core ${version('tesseract.js-core')}: Apache License 2.0 (LICENSE.md),`,
    'https://github.com/naptha/tesseract.js. Bundled third-party notices: *.LICENSE.txt.',
    `ita.traineddata (tessdata_best, integer): Apache License 2.0, https://github.com/tesseract-ocr/tessdata_best,`,
    `packaged as @tesseract.js-data/ita ${version('@tesseract.js-data/ita')}.`,
    '',
  ].join('\n'),
)

console.log(`vendor: tabler icons + ${fonts.size} font files, tesseract`)
