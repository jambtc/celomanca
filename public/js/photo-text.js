// What the printed words of a straightened cover say, without the DOM (unit tested). Italian newsstand
// comics print the title in a white box near the bottom and the price in a white disc in the bottom
// left corner. The title band is cleaned before reading: only the white paper and the print on it are
// kept, so the strokes of the drawing are not taken for letters.

/** Bottom share of the cover read for the title. */
export const TITLE_BAND = 0.18
/** Bottom left box read for the price, as shares of the cover. */
export const PRICE_BOX = { width: 0.3, height: 0.26 }

/** 1 where the pixel is paper white (light, little colour), 0 elsewhere. */
export function whiteMask(image) {
  const { data, width, height } = image
  const mask = new Uint8Array(width * height)
  for (let i = 0, p = 0; i < mask.length; i++, p += 4) {
    const r = data[p]
    const g = data[p + 1]
    const b = data[p + 2]
    const colour = Math.max(r, g, b) - Math.min(r, g, b)
    mask[i] = (r + g + b) / 3 > 165 && colour < 60 ? 1 : 0
  }
  return mask
}

/** Dilation, or erosion when `all`, with a square of side 2r+1, done row then column. */
function morph(mask, width, height, r, all) {
  const pass = (source, horizontal) => {
    const out = new Uint8Array(source.length)
    const outer = horizontal ? height : width
    const inner = horizontal ? width : height
    const at = horizontal ? (o, i) => o * width + i : (o, i) => i * width + o
    for (let o = 0; o < outer; o++) {
      let ones = 0
      for (let i = 0; i < Math.min(r, inner); i++) ones += source[at(o, i)]
      for (let i = 0; i < inner; i++) {
        if (i + r < inner) ones += source[at(o, i + r)]
        if (i - r - 1 >= 0) ones -= source[at(o, i - r - 1)]
        const size = Math.min(i + r, inner - 1) - Math.max(i - r, 0) + 1
        out[at(o, i)] = all ? (ones === size ? 1 : 0) : ones > 0 ? 1 : 0
      }
    }
    return out
  }
  return pass(pass(mask, true), false)
}

/**
 * The same picture with only its paper-white areas and the print on them (the title box, the price
 * disc); the drawing around is painted white. Closing fills the letters inside a white box, opening then
 * drops the thin white lines of the drawing. `r` is about the thickness of a letter stroke, in pixels.
 */
export function paperOnly(image, r) {
  const { data, width, height } = image
  let mask = whiteMask(image)
  mask = morph(morph(mask, width, height, r, false), width, height, r, true)
  mask = morph(morph(mask, width, height, r + 1, true), width, height, r + 1, false)
  const out = new Uint8ClampedArray(data.length)
  for (let i = 0, p = 0; i < mask.length; i++, p += 4) {
    const keep = mask[i] === 1
    out[p] = keep ? data[p] : 255
    out[p + 1] = keep ? data[p + 1] : 255
    out[p + 2] = keep ? data[p + 2] : 255
    out[p + 3] = 255
  }
  return { data: out, width, height }
}

// Words printed near the title that are not part of it: the price disc and the issue date.
const NOT_TITLE =
  /^(EURO|MENSILE|BIMESTRALE|TRIMESTRALE|SEMESTRALE|ANNUALE|ITALY|ONLY|GENNAIO|FEBBRAIO|MARZO|APRILE|MAGGIO|GIUGNO|LUGLIO|AGOSTO|SETTEMBRE|OTTOBRE|NOVEMBRE|DICEMBRE)$/
// How sure the reader must be of a word for it to count (0-100). A longer capital word can be less sure.
const SURE = 40
const LONG_WORD = 4

/** The word without stray marks around it; inside punctuation and a final ? or ! are kept. */
const trimWord = (text) => text.replace(/^[^\p{L}]+/u, '').replace(/[^\p{L}?!,.'’]+$/u, '')
const letterCount = (text) => text.replace(/[^\p{L}]/gu, '').length
const capitals = (text) => /\p{L}/u.test(text) && text === text.toUpperCase() && !NOT_TITLE.test(text)

/**
 * The title among the lines read in the title band ([{ words: [{ text, confidence }] }]): the line
 * with the most letters read with confidence, in capitals as titles are printed. Null if none.
 */
export function pickTitle(lines) {
  let best = null
  let bestLetters = 0
  for (const line of lines) {
    const words = line.words.map((word) => ({ text: trimWord(word.text), confidence: word.confidence })).filter((word) => capitals(word.text))
    const sure = words.filter((word) => word.confidence >= SURE)
    const letters = letterCount(sure.map((word) => word.text).join(''))
    if (letters < 3 || letters <= bestLetters) continue
    bestLetters = letters
    best = words.filter((word) => word.confidence >= SURE || (/^\p{L}+$/u.test(word.text) && word.text.length >= LONG_WORD))
  }
  if (!best) return null
  return best.map((word) => word.text).join(' ').replace(/[,.]+$/, '')
}

/** The cover price read in the price disc, as typed in the app ("5,80"). Null if none is plausible. */
export function parsePrice(text) {
  const flat = text.replace(/\s+/g, ' ')
  const match = /EURO\s*(\d{1,2})\s*[,.]\s*(\d{2})(?!\d)/i.exec(flat) ?? /(?<![\d,.])(\d{1,2})\s*[,.]\s*(\d{2})(?![\d,.])/.exec(flat)
  if (!match) return null
  const euros = Number(match[1])
  if (euros < 1 || euros > 50) return null
  return `${euros},${match[2]}`
}
