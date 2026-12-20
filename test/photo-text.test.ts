import { describe, expect, it } from 'vitest'
import { paperOnly, parsePrice, pickTitle } from '../public/js/photo-text.js'

const word = (text: string, confidence = 90) => ({ text, confidence })
const line = (...words: { text: string; confidence: number }[]) => ({ words })

describe('price on the cover', () => {
  it('reads the price in the disc, however the reader spaced it', () => {
    expect(parsePrice('EURO 5,80 AGOSTO 2025 MENSILE')).toBe('5,80')
    expect(parsePrice('di EURO\n4,90)\nAPRILE 2025 ITALY ONLY')).toBe('4,90')
    expect(parsePrice('] n Y 5 ,80’ GIUGNO 2025 BIMESTRALE')).toBe('5,80')
    expect(parsePrice('EURO 6.50')).toBe('6,50')
  })

  it('finds nothing in dates, years and implausible amounts', () => {
    expect(parsePrice('GIUGNO 2025 MENSILE')).toBeNull()
    expect(parsePrice('EURO 0,50')).toBeNull()
    expect(parsePrice('120,00')).toBeNull()
    expect(parsePrice('1,2025')).toBeNull()
    expect(parsePrice('')).toBeNull()
  })
})

describe('title on the cover', () => {
  it('takes the line with most letters read with confidence, without the marks around', () => {
    const lines = [
      line(word('580', 91), word('ese', 31)),
      line(word('#4', 43), word('CHI', 85), word('È', 96), word('SEPOLTO', 96), word('IN', 96), word('QUESTA', 96), word('CASA?', 96), word('|', 30)),
      line(word('EURO', 95), word('MAGGIO', 95), word('2025', 96), word('MENSILE', 95)),
    ]
    expect(pickTitle(lines)).toBe('CHI È SEPOLTO IN QUESTA CASA?')
  })

  it('keeps a long capital word read with little confidence, and the commas inside', () => {
    expect(pickTitle([line(word('GLI', 96), word('ILLUMINATI', 15))])).toBe('GLI ILLUMINATI')
    expect(pickTitle([line(word('PRODUCI,', 91), word('DIVORA,', 91), word('MUORI,', 91))])).toBe('PRODUCI, DIVORA, MUORI')
    expect(pickTitle([line(word('QUEL', 88), word('CHE', 96), word('RESTA', 96), word('TEM“', 0))])).toBe('QUEL CHE RESTA')
  })

  it('finds no title in scraps of the drawing, small letters or price words', () => {
    expect(pickTitle([line(word('i', 35), word('Pas;', 34), word('A', 39))])).toBeNull()
    expect(pickTitle([line(word('dii', 63), word('uro', 85))])).toBeNull()
    expect(pickTitle([line(word('EURO', 96), word('GIUGNO', 95), word('ITALY', 96))])).toBeNull()
    expect(pickTitle([])).toBeNull()
  })
})

describe('title band cleaning', () => {
  it('keeps the white box and its letters, paints the drawing white', () => {
    const width = 120
    const height = 40
    const data = new Uint8ClampedArray(width * height * 4)
    const set = (x: number, y: number, rgb: number[]) => data.set([...rgb, 255], (y * width + x) * 4)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (x >= 60 && x < 110 && y >= 10 && y < 30) set(x, y, [245, 245, 240]) // title box
        else if (x === 20) set(x, y, [250, 250, 250]) // a thin white line of the drawing
        else set(x, y, [180, 40, 50]) // the drawing
      }
    }
    for (let y = 14; y < 26; y++) for (let x = 80; x < 83; x++) set(x, y, [10, 10, 10]) // a letter stroke
    const clean = paperOnly({ data, width, height }, 3)
    const at = (x: number, y: number) => Array.from(clean.data.slice((y * width + x) * 4, (y * width + x) * 4 + 3))
    expect(at(81, 20)).toEqual([10, 10, 10])
    expect(at(70, 20)).toEqual([245, 245, 240])
    expect(at(5, 5)).toEqual([255, 255, 255])
    expect(at(20, 20)).toEqual([255, 255, 255])
  })
})
