import { describe, expect, it } from 'vitest'
import { fill, keyFromUrlKey, latestMissing, nextToBuy, parseKey, resolve, urlKey, withQueued } from '../public/js/core.js'

const series = {
  id: 7,
  name: 'Dylan Dog',
  start: 480,
  last: 484 as number | null,
  entries: {
    '480': { s: 'o', v: [] },
    '481': { s: 'o', v: ['Copertina A'], p: ['/foto/3/thumb?v=1'] },
    '482': { s: 'm', v: [] },
    '483': { s: 'k', v: [] },
    '484': { s: 'm', v: [] },
    '418-bis': { s: 'm', v: [] },
  } as Record<string, { s: string; v: string[]; p?: string[]; q?: number }>,
}
const queued = (key: string, seriesId = 7) => ({ ref: 'r', user: 1, series: seriesId, key, on: '2026-12-20' })

describe('offline keys', () => {
  it('reads typed numbers and URL keys', () => {
    expect(parseKey(' 418 BIS ')).toEqual({ number: 418, suffix: 'bis' })
    expect(parseKey('abc')).toBeNull()
    expect(parseKey('123456')).toBeNull()
    expect(urlKey({ number: 418, suffix: 'bis' })).toBe('418-bis')
    expect(keyFromUrlKey('418-bis')).toEqual({ number: 418, suffix: 'bis' })
    expect(keyFromUrlKey('../x')).toBeNull()
    expect(fill('N. {number} di {n}', { number: '481' })).toBe('N. 481 di {n}')
  })
})

describe('offline suggestion', () => {
  it('suggests the same number as the server, after the purchases waiting to be sent', () => {
    // Highest owned 481; 482 missing.
    expect(nextToBuy(series)).toBe(482)
    // 482 bought offline: 483 is not interested, so 484.
    expect(nextToBuy(withQueued(series, [queued('482')]))).toBe(484)
    expect(nextToBuy({ ...series, entries: {} })).toBe(480)
  })
})

describe('offline answer', () => {
  it('answers from the stored copy, with the same notes as the server', () => {
    expect(resolve(series, { number: 481, suffix: '' })).toMatchObject({ state: 'owned', versions: ['Copertina A'], note: null })
    expect(resolve(series, { number: 483, suffix: '' }).state).toBe('skipped')
    expect(resolve(series, { number: 490, suffix: '' })).toMatchObject({ state: 'missing', note: 'beyond_last' })
    expect(resolve(series, { number: 12, suffix: '' })).toMatchObject({ state: 'missing', note: 'before_start' })
    expect(resolve(series, { number: 12, suffix: 'bis' })).toMatchObject({ state: 'missing', note: null })
  })

  it('lists the latest missing numbers, oldest first', () => {
    expect(latestMissing(series, 2)).toEqual({ shown: [{ number: 482, suffix: '' }, { number: 484, suffix: '' }], earlier: 1 })
    expect(latestMissing(series, 6).shown[0]).toEqual({ number: 418, suffix: 'bis' })
  })
})

describe('cover thumbnails offline', () => {
  it('answers with the thumbnails of my covers, and keeps them for a second copy bought offline', () => {
    expect(resolve(series, { number: 481, suffix: '' }).photos).toEqual(['/foto/3/thumb?v=1'])
    expect(resolve(series, { number: 482, suffix: '' }).photos).toEqual([])
    expect(resolve(series, { number: 999, suffix: '' }).photos).toEqual([])
    expect(withQueued(series, [queued('481')]).entries['481']).toEqual({ s: 'o', v: ['Copertina A'], p: ['/foto/3/thumb?v=1'], q: 1 })
  })
})

describe('purchases waiting to be sent', () => {
  it('shows queued numbers as owned without touching the stored copy', () => {
    const view = withQueued(series, [queued('482'), queued('481'), queued('418-bis'), queued('999', 8)])
    expect(view.entries['482']).toEqual({ s: 'o', v: [], q: 1 })
    expect(view.entries['481']).toEqual({ s: 'o', v: ['Copertina A'], p: ['/foto/3/thumb?v=1'], q: 1 })
    expect(view.entries['418-bis']).toEqual({ s: 'o', v: [], q: 1 })
    expect(series.entries['482']).toEqual({ s: 'm', v: [] })
    expect(latestMissing(view, 6).shown).toEqual([{ number: 484, suffix: '' }])
  })

  it('moves the last released number on, as the server does, but not for a bis', () => {
    expect(withQueued(series, [queued('486'), queued('485')]).last).toBe(486)
    expect(withQueued(series, [queued('490-bis')]).last).toBe(484)
    expect(withQueued({ ...series, last: null }, [queued('12')]).last).toBeNull()
    expect(withQueued(series, []).last).toBe(484)
  })
})
