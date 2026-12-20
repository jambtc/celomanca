import { describe, expect, it } from 'vitest'
import { compareKeys, formatKey, MAX_KEYS_PER_REQUEST, parseIssueList, parseUrlKey, urlKey } from '../src/lib/numbers'

describe('parseIssueList', () => {
  it('reads single numbers, ranges and suffixes', () => {
    const result = parseIssueList('1-3, 7; 418 bis\n420bis')
    expect(result).toEqual({
      ok: true,
      keys: [
        { number: 1, suffix: '' },
        { number: 2, suffix: '' },
        { number: 3, suffix: '' },
        { number: 7, suffix: '' },
        { number: 418, suffix: 'bis' },
        { number: 420, suffix: 'bis' },
      ],
    })
  })

  it('ignores case, extra spaces and duplicates', () => {
    expect(parseIssueList(' 5 ,5,  418   BIS , 1 - 2 ,2')).toEqual({
      ok: true,
      keys: [
        { number: 5, suffix: '' },
        { number: 418, suffix: 'bis' },
        { number: 1, suffix: '' },
        { number: 2, suffix: '' },
      ],
    })
  })

  it.each(['', ' , ', 'abc', '10-5', '1.5', '-3', '123456', '12 b1s', '5 bis ter', '1-2-3', '<script>'])('refuses %j', (input) => {
    expect(parseIssueList(input)).toEqual({ ok: false, reason: 'invalid' })
  })

  it('refuses too many numbers, also across several ranges', () => {
    expect(parseIssueList(`1-${MAX_KEYS_PER_REQUEST + 1}`)).toEqual({ ok: false, reason: 'too_many' })
    expect(parseIssueList(`1-${MAX_KEYS_PER_REQUEST}`).ok).toBe(true)
    expect(parseIssueList(`1-4000, 10000-12000`)).toEqual({ ok: false, reason: 'too_many' })
  })
})

describe('keys', () => {
  it('formats for display and URL, and parses the URL back', () => {
    const bis = { number: 418, suffix: 'bis' }
    expect(formatKey(bis)).toBe('418 bis')
    expect(urlKey(bis)).toBe('418-bis')
    expect(parseUrlKey('418-bis')).toEqual(bis)
    expect(parseUrlKey('418')).toEqual({ number: 418, suffix: '' })
  })

  it.each(['', 'x', '418-', '418-BIS', '418-b1s', '../1', '1-2-3', '123456'])('refuses URL key %j', (value) => {
    expect(parseUrlKey(value)).toBeNull()
  })

  it('sorts the bis right after its regular number', () => {
    const keys = [
      { number: 419, suffix: '' },
      { number: 418, suffix: 'bis' },
      { number: 418, suffix: '' },
    ]
    expect(keys.sort(compareKeys).map(formatKey)).toEqual(['418', '418 bis', '419'])
  })
})
