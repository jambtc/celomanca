// Reads the title and the price on the cover, all on the phone, with Tesseract (public/vendor/tesseract).
// The engine and its Italian model are fetched only when a photo is opened, then kept by the browser.

import { coverSize, straighten } from './photo-core.js'
import { PRICE_BOX, TITLE_BAND, paperOnly, parsePrice, pickTitle } from './photo-text.js'

const VENDOR = '/vendor/tesseract'
// The cover is read at this width: the title letters stand about 25 pixels high, as the reader likes.
const READ_WIDTH = 1200
const PRICE_WIDTH = 800
// Tesseract page layouts: one block of text (the title band), scattered text (the price disc).
const ONE_BLOCK = '6'
const SCATTERED = '11'

let engine = null

/** The engine's own messages (model files, resolution guesses) are not for the user's console. */
const QUIET = { debug_file: '/dev/null' }

function loadEngine() {
  if (!engine) {
    engine = import(`${VENDOR}/tesseract.esm.min.js`).then(({ default: Tesseract }) =>
      // 1: the neural reader only, the one the Italian model is made for.
      Tesseract.createWorker('ita', 1, {
        workerPath: `${VENDOR}/worker.min.js`,
        corePath: `${VENDOR}/tesseract-core-simd-lstm.wasm.js`,
        langPath: VENDOR,
        gzip: true,
        // Started from its own file, so it runs under its own policy (public/_headers).
        workerBlobURL: false,
      }, QUIET),
    )
    // A failed start (offline, an old browser) may be tried again with the next photo.
    engine.catch(() => {
      engine = null
    })
  }
  return engine
}

function canvasOf(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

/** The cover straightened at reading width, from the photo and its four corners. */
function coverAt(work, corners) {
  const size = coverSize(corners)
  const width = READ_WIDTH
  const height = Math.max(1, Math.round((size.height * READ_WIDTH) / size.width))
  const pixels = straighten(work.getContext('2d').getImageData(0, 0, work.width, work.height), corners, width, height)
  if (!pixels) return null
  const cover = canvasOf(width, height)
  cover.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0)
  return cover
}

function halfTurn(source) {
  const turned = canvasOf(source.width, source.height)
  const context = turned.getContext('2d')
  context.translate(turned.width, turned.height)
  context.rotate(Math.PI)
  context.drawImage(source, 0, 0)
  return turned
}

/** A part of the cover, scaled to `width`. */
function part(cover, x, y, w, h, width) {
  const canvas = canvasOf(width, Math.max(1, Math.round((h * width) / w)))
  const context = canvas.getContext('2d')
  context.imageSmoothingQuality = 'high'
  context.drawImage(cover, x, y, w, h, 0, 0, canvas.width, canvas.height)
  return canvas
}

async function readSide(worker, cover) {
  const { width: w, height: h } = cover
  const band = part(cover, 0, h * (1 - TITLE_BAND), w, h * TITLE_BAND, READ_WIDTH)
  const context = band.getContext('2d')
  const clean = paperOnly(context.getImageData(0, 0, band.width, band.height), Math.round(band.width / 85))
  context.putImageData(new ImageData(clean.data, band.width, band.height), 0, 0)
  await worker.setParameters({ ...QUIET, tessedit_pageseg_mode: ONE_BLOCK })
  const titleRead = await worker.recognize(band, {}, { blocks: true })
  const lines = (titleRead.data.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines))
  const corner = part(cover, 0, h * (1 - PRICE_BOX.height), w * PRICE_BOX.width, h * PRICE_BOX.height, PRICE_WIDTH)
  await worker.setParameters({ ...QUIET, tessedit_pageseg_mode: SCATTERED })
  const priceRead = await worker.recognize(corner)
  return { title: pickTitle(lines), price: parsePrice(priceRead.data.text ?? '') }
}

/**
 * Title and price of the cover inside the four corners, each null when not read. When nothing reads
 * the right way up but something does upside down, `upsideDown` is true and the reading is that one.
 * The photo is copied before the first wait: moving the corners meanwhile does not change this reading.
 */
export async function readCover(work, corners) {
  const starting = loadEngine()
  const cover = coverAt(work, corners)
  const worker = await starting
  if (!cover) return { title: null, price: null, upsideDown: false }
  const upright = await readSide(worker, cover)
  if (upright.title || upright.price) return { ...upright, upsideDown: false }
  const turned = await readSide(worker, halfTurn(cover))
  return { ...turned, upsideDown: Boolean(turned.title || turned.price) }
}
