// Photo of a cover, all on the phone: open the photo (turned the right way up), find the four corners
// (draggable onto the edges), stand the cover upright, read its title and price, straighten, reduce to
// cover and thumbnail, hand only those two to the page with the title and price as written in the
// fields. Re-encoding drops the EXIF data (position included); the original never leaves the phone.
// The page decides where they go (photo-page.js sends them, offline.js queues them): startPhoto().

import { el } from './core.js'
import { coverSize, fitLongSide, startCorners, straighten } from './photo-core.js'
import { detectCorners, orderCorners } from './photo-detect.js'
import { readCover } from './photo-read.js'

let data = null
let text = null
let send = null
const $ = (id) => document.getElementById(id)
const pick = $('photo-pick')
const edit = $('photo-edit')
const stage = $('photo-stage')
const status = $('photo-status')
const current = $('photo-current')
const saveButton = $('photo-save')
const readStatus = $('photo-read-status')
const titleField = $('read-title')
const priceField = $('read-price')

// The photo is kept at most this large while editing: enough detail, bounded memory.
const WORK_SIDE = 2400
// The corners are looked for on a copy this small: quick on any phone, precise enough to start from.
const DETECT_SIDE = 480
const SVG = 'http://www.w3.org/2000/svg'
// The price as the app takes it ("5,80", "€ 4.90"); the server checks it again.
const PRICE = /^\s*(€\s*)?\d{1,5}([.,]\d{1,2})?\s*$/

let work = null
let corners = []
let handles = []
let shapes = []
let busy = false
// Moved a corner or turned the photo since opening it: then a late reading never turns it again.
let touched = false
// The reading under way; a newer photo makes an older reading stale.
let reading = 0

function say(message, error = false) {
  status.textContent = message
  status.classList.toggle('photo-status-error', error)
}

function canvasOf(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function draw(target, source) {
  const context = target.getContext('2d')
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, target.width, target.height)
  return target
}

/** The picked file as a bitmap turned the right way up (EXIF orientation applied). */
async function bitmapOf(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    return createImageBitmap(file)
  }
}

async function open(file) {
  if (!file || busy) return
  say(text.reading)
  let bitmap
  try {
    bitmap = await bitmapOf(file)
  } catch {
    say(text.unreadable, true)
    return
  }
  const size = fitLongSide(bitmap.width, bitmap.height, WORK_SIDE)
  work = draw(canvasOf(size.width, size.height), bitmap)
  bitmap.close?.()
  corners = findCorners(work) ?? startCorners(work.width, work.height)
  touched = false
  // A cover lying across the photo is stood upright: in a photo taken sideways its top is on the right.
  const lying = coverSize(corners)
  if (lying.width > lying.height * 1.05) turn(false)
  say('')
  showEditor(true)
  read()
}

/** The corners of the cover found on a small copy of the photo, in the photo's pixels; null if unsure. */
function findCorners(photo) {
  try {
    const size = fitLongSide(photo.width, photo.height, DETECT_SIDE)
    const small = draw(canvasOf(size.width, size.height), photo)
    const found = detectCorners(small.getContext('2d').getImageData(0, 0, size.width, size.height))
    if (!found) return null
    const scale = photo.width / size.width
    return found.map((point) => ({ x: point.x * scale, y: point.y * scale }))
  } catch {
    return null
  }
}

/** Title and price read on the cover fill the fields still empty; nothing is lost if reading fails. */
async function read() {
  const id = ++reading
  if (titleField.value.trim() && priceField.value.trim()) {
    readStatus.textContent = ''
    return
  }
  readStatus.textContent = text.readingCover
  try {
    const found = await readCover(work, corners)
    if (id !== reading || !work) return
    // Read only upside down: the photo was turned the wrong way, so it gets a half turn.
    if (found.upsideDown && !touched) {
      turn(true)
      turn(true)
      showEditor()
    }
    if (found.title && !titleField.value.trim()) titleField.value = found.title
    if (found.price && !priceField.value.trim()) priceField.value = found.price
    readStatus.textContent = found.title || found.price ? text.readDone : text.readNothing
  } catch {
    // Without network the reader may not be on the phone yet.
    if (id === reading) readStatus.textContent = navigator.onLine ? text.readNothing : text.readOffline
  }
}

/** Draws the photo with its corners; `scroll` brings the editor into view (only when a photo opens). */
function showEditor(scroll = false) {
  work.className = 'photo-canvas'
  work.setAttribute('aria-hidden', 'true')
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('class', 'photo-frame')
  svg.setAttribute('viewBox', `0 0 ${work.width} ${work.height}`)
  svg.setAttribute('preserveAspectRatio', 'none')
  svg.setAttribute('aria-hidden', 'true')
  shapes = ['photo-frame-under', 'photo-frame-line'].map((name) => {
    const shape = document.createElementNS(SVG, 'polygon')
    shape.setAttribute('class', name)
    shape.setAttribute('vector-effect', 'non-scaling-stroke')
    svg.append(shape)
    return shape
  })
  handles = corners.map((_, index) => {
    const handle = el('button', 'corner')
    handle.type = 'button'
    handle.setAttribute('aria-label', text.corners[index])
    bindHandle(handle, index)
    return handle
  })
  stage.replaceChildren(work, svg, ...handles)
  layout()
  pick.hidden = true
  if (current) current.hidden = true
  edit.hidden = false
  if (scroll) edit.scrollIntoView({ block: 'start' })
}

function layout() {
  const points = corners.map((point) => `${point.x},${point.y}`).join(' ')
  for (const shape of shapes) shape.setAttribute('points', points)
  corners.forEach((point, index) => {
    handles[index].style.left = `${(point.x / work.width) * 100}%`
    handles[index].style.top = `${(point.y / work.height) * 100}%`
  })
}

const clamp = (value, max) => Math.min(Math.max(value, 0), max)

function bindHandle(handle, index) {
  handle.addEventListener('pointerdown', (event) => {
    handle.setPointerCapture(event.pointerId)
    event.preventDefault()
  })
  handle.addEventListener('pointermove', (event) => {
    if (!handle.hasPointerCapture(event.pointerId)) return
    touched = true
    const box = stage.getBoundingClientRect()
    corners[index] = {
      x: clamp(((event.clientX - box.left) / box.width) * work.width, work.width),
      y: clamp(((event.clientY - box.top) / box.height) * work.height, work.height),
    }
    layout()
  })
  // Keyboard: arrows move the corner a little, with Shift a lot.
  handle.addEventListener('keydown', (event) => {
    const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    const move = moves[event.key]
    if (!move) return
    event.preventDefault()
    touched = true
    const step = (event.shiftKey ? 0.05 : 0.01) * Math.max(work.width, work.height)
    const point = corners[index]
    corners[index] = { x: clamp(point.x + move[0] * step, work.width), y: clamp(point.y + move[1] * step, work.height) }
    layout()
  })
}

/** A quarter turn of the photo, clockwise or not; the corners follow it. */
function turn(clockwise) {
  const turned = canvasOf(work.height, work.width)
  const context = turned.getContext('2d')
  if (clockwise) {
    context.translate(turned.width, 0)
    context.rotate(Math.PI / 2)
  } else {
    context.translate(0, turned.height)
    context.rotate(-Math.PI / 2)
  }
  context.drawImage(work, 0, 0)
  const { width, height } = work
  const move = clockwise ? (point) => ({ x: height - point.y, y: point.x }) : (point) => ({ x: point.y, y: width - point.x })
  corners = orderCorners(corners.map(move))
  work = turned
}

/** The Rotate button: a quarter turn clockwise, shown at once. */
function rotate() {
  if (!work || busy) return
  touched = true
  turn(true)
  showEditor()
}

/** Halving steps, then the last step: a sharp thumbnail even from a large cover. */
function reduce(source, side) {
  const target = fitLongSide(source.width, source.height, side)
  let step = source
  while (step.width / 2 >= target.width && step.height / 2 >= target.height) {
    step = draw(canvasOf(Math.round(step.width / 2), Math.round(step.height / 2)), step)
  }
  return draw(canvasOf(target.width, target.height), step)
}

const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality))

/** WebP where the browser can write it, otherwise JPEG (some Safari versions). */
async function pickType() {
  const probe = await toBlob(canvasOf(2, 2), 'image/webp', 0.8)
  return probe?.type === 'image/webp' ? 'image/webp' : 'image/jpeg'
}

/** The best quality that stays within the limit. */
async function encode(canvas, type, maxBytes) {
  for (const quality of [0.86, 0.78, 0.7, 0.6]) {
    const blob = await toBlob(canvas, type, quality)
    if (blob && blob.type === type && blob.size <= maxBytes) return blob
  }
  return null
}

function setBusy(value) {
  busy = value
  for (const button of edit.querySelectorAll('button')) button.disabled = value
}

async function save() {
  if (!work || busy) return
  const title = titleField.value.trim()
  const price = priceField.value.trim()
  if (price && !PRICE.test(price)) {
    say(text.badPrice, true)
    priceField.focus()
    return
  }
  setBusy(true)
  say(text.preparing)
  // Let the message appear before the heavy work starts.
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)))
  try {
    const size = coverSize(corners)
    const out = fitLongSide(size.width, size.height, data.sizes.cover)
    const source = work.getContext('2d').getImageData(0, 0, work.width, work.height)
    const pixels = straighten(source, corners, out.width, out.height)
    if (!pixels) {
      say(text.unreadable, true)
      return
    }
    const cover = canvasOf(out.width, out.height)
    cover.getContext('2d').putImageData(new ImageData(pixels, out.width, out.height), 0, 0)
    const type = await pickType()
    const [coverBlob, thumbBlob] = [await encode(cover, type, data.maxBytes.cover), await encode(reduce(cover, data.sizes.thumb), type, data.maxBytes.thumb)]
    if (!coverBlob || !thumbBlob) {
      say(text.tooBig, true)
      return
    }
    const extension = type === 'image/webp' ? 'webp' : 'jpg'
    // Empty fields stay empty: what is already saved stays as it is.
    await send({ cover: coverBlob, thumb: thumbBlob, extension, title, price }, say)
  } catch {
    say(text.failed, true)
  } finally {
    setBusy(false)
  }
}

function again() {
  if (busy) return
  reading++
  work = null
  stage.replaceChildren()
  edit.hidden = true
  pick.hidden = false
  if (current) current.hidden = false
  say('')
}

/**
 * Binds the editor on this page. `options.data`: sizes, limits and texts (#photo-data);
 * `options.send(photo, say)`: what to do with { cover, thumb, extension, title, price }.
 * Answers `reset(fields)`: back to the photo choice, the fields set when given.
 */
export function startPhoto(options) {
  data = options.data
  text = data.text
  send = options.send
  for (const id of ['photo-camera', 'photo-gallery']) {
    const input = $(id)
    input.addEventListener('change', () => {
      const file = input.files?.[0]
      input.value = ''
      open(file)
    })
  }
  $('photo-rotate').addEventListener('click', rotate)
  $('photo-again').addEventListener('click', again)
  saveButton.addEventListener('click', save)
  return {
    reset(fields) {
      busy = false
      again()
      if (fields) {
        titleField.value = fields.title ?? ''
        priceField.value = fields.price ?? ''
      }
    },
  }
}
