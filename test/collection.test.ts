import { describe, expect, it } from 'vitest'
import { formatKey } from '../src/lib/numbers'
import { computeEntries, nextToBuy, summarize, type IssueRow } from '../src/services/collection'

function issue(number: number, suffix: string, fields: Partial<IssueRow> = {}): IssueRow {
  return { id: number * 10 + suffix.length, series_id: 1, number, suffix, title: null, skipped: 0, versions: 0, ...fields }
}

const view = (entries: ReturnType<typeof computeEntries>) => entries.map((entry) => `${formatKey(entry)}:${entry.state}`)

describe('nextToBuy', () => {
  const series = { start_number: 470, last_released_number: 484 }
  it('suggests the number after the highest regular one I own, gaps aside', () => {
    const entries = computeEntries(series, [issue(470, '', { versions: 1 }), issue(481, '', { versions: 1 }), issue(483, '', { versions: 1 })])
    expect(nextToBuy(series, entries)).toBe(484)
  })
  it('passes the numbers marked not interested and ignores the bis', () => {
    const entries = computeEntries(series, [issue(480, '', { versions: 1 }), issue(481, '', { skipped: 1 }), issue(482, '', { skipped: 1 }), issue(490, 'bis', { versions: 1 })])
    expect(nextToBuy(series, entries)).toBe(483)
  })
  it('starts from the first number of the collection when nothing is owned, also past the last released', () => {
    expect(nextToBuy(series, computeEntries(series, []))).toBe(470)
    expect(nextToBuy(series, computeEntries(series, [issue(484, '', { versions: 1 })]))).toBe(485)
    expect(nextToBuy(series, computeEntries(series, [issue(100, '', { versions: 1 })]))).toBe(470)
  })
})

describe('computeEntries', () => {
  it('lists the regular numbers from the start to the last released one', () => {
    const entries = computeEntries({ start_number: 3, last_released_number: 6 }, [issue(4, '', { versions: 1 }), issue(5, '', { skipped: 1 })])
    expect(view(entries)).toEqual(['3:missing', '4:owned', '5:skipped', '6:missing'])
  })

  it('adds the bis and the issues outside the range, in order', () => {
    const entries = computeEntries({ start_number: 418, last_released_number: 419 }, [
      issue(418, 'bis'),
      issue(100, '', { versions: 2 }),
      issue(419, '', { versions: 1 }),
    ])
    expect(view(entries)).toEqual(['100:owned', '418:missing', '418 bis:missing', '419:owned'])
  })

  it('counts an owned issue as owned even if it was marked not interested before', () => {
    expect(view(computeEntries({ start_number: 1, last_released_number: 1 }, [issue(1, '', { versions: 1, skipped: 1 })]))).toEqual(['1:owned'])
  })

  it('without a last released number shows only the stored issues', () => {
    expect(view(computeEntries({ start_number: 1, last_released_number: null }, [issue(481, '', { versions: 2 })]))).toEqual(['481:owned'])
  })

  it('summarizes the states', () => {
    const entries = computeEntries({ start_number: 1, last_released_number: 4 }, [issue(1, '', { versions: 2 }), issue(2, '', { skipped: 1 })])
    expect(summarize(entries)).toEqual({ owned: 1, missing: 2, skipped: 1 })
  })
})
