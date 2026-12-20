import { describe, expect, it } from 'vitest'
import { csvCell } from '../src/services/export'

describe('csvCell', () => {
  it.each([
    ['Dylan Dog', '"Dylan Dog"'],
    ['say "hi"', '"say ""hi"""'],
    ['=1+1', `"'=1+1"`],
    ['+39', `"'+39"`],
    ['-5', `"'-5"`],
    ['@SUM(A1)', `"'@SUM(A1)"`],
    [418, '"418"'],
    [null, '""'],
  ])('%j -> %s', (value, expected) => {
    expect(csvCell(value)).toBe(expected)
  })
})
