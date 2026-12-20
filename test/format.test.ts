import { describe, expect, it } from 'vitest'
import { formatDate, formatPrice, isIsoDate, parsePriceCents, priceInput } from '../src/lib/format'

describe('prices', () => {
  it.each([
    ['4,90', 490],
    ['4.9', 490],
    ['€ 3,50', 350],
    ['12', 1200],
    ['0,05', 5],
  ])('parses %j', (input, cents) => {
    expect(parsePriceCents(input)).toBe(cents)
  })

  it.each(['', 'abc', '4,999', '-1', '1,2,3', '123456'])('refuses %j', (input) => {
    expect(parsePriceCents(input)).toBeNull()
  })

  it('writes a price back as it is typed', () => {
    expect(priceInput(580)).toBe('5,80')
    expect(priceInput(5)).toBe('0,05')
    expect(parsePriceCents(priceInput(1290))).toBe(1290)
  })

  it('formats in euro', () => {
    expect(formatPrice(490)).toBe('€ 4,90')
    expect(formatPrice(5)).toBe('€ 0,05')
  })
})

describe('dates', () => {
  it('accepts real days only', () => {
    expect(isIsoDate('2026-12-19')).toBe(true)
    expect(isIsoDate('2026-02-30')).toBe(false)
    expect(isIsoDate('19/12/2026')).toBe(false)
  })

  it('formats as dd/mm/yyyy', () => {
    expect(formatDate('2026-09-26')).toBe('26/09/2026')
  })
})
