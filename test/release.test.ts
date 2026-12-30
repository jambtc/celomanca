import { describe, expect, it } from 'vitest'
import { calendarIcs, foldLine, icsText } from '../src/lib/ics'
import { catchUp, expectedOn, firstExpected, longDate, nextRelease, shiftMonths, type ReleaseFields } from '../src/lib/release'

const dylan: ReleaseFields = { frequency: 'monthly', release_day: 26, start_number: 440, last_released_number: 482, anchor_number: null, anchor_on: null }

describe('release dates', () => {
  it('moves by months on the release day, held to the end of the month', () => {
    expect(shiftMonths('2026-12-26', 1, 26)).toBe('2027-01-26')
    expect(shiftMonths('2027-01-31', 1, 31)).toBe('2027-02-28')
    expect(shiftMonths('2028-01-31', 1, 31)).toBe('2028-02-29')
    expect(shiftMonths('2026-11-26', 2, 26)).toBe('2027-01-26')
    expect(shiftMonths('2026-12-23', 1, null)).toBe('2027-01-23')
  })

  it('takes the first release day from today on', () => {
    expect(firstExpected(26, '2026-12-20')).toBe('2026-12-26')
    expect(firstExpected(26, '2026-12-26')).toBe('2026-12-26')
    expect(firstExpected(26, '2026-12-27')).toBe('2027-01-26')
    expect(firstExpected(31, '2027-02-10')).toBe('2027-02-28')
  })

  it('works out the following numbers from the anchor, never the earlier ones', () => {
    const anchored = { ...dylan, anchor_number: 483, anchor_on: '2026-12-23' }
    expect(expectedOn(anchored, 483)).toBe('2026-12-23')
    expect(expectedOn(anchored, 484)).toBe('2027-01-26')
    expect(expectedOn(anchored, 482)).toBeNull()
    expect(expectedOn({ ...anchored, frequency: 'bimonthly' }, 484)).toBe('2027-02-26')
    // Yearly (specials): the same month a year later, on the release day.
    expect(expectedOn({ ...anchored, frequency: 'annual' }, 484)).toBe('2027-12-26')
    expect(expectedOn({ ...anchored, frequency: 'annual' }, 485)).toBe('2028-12-26')
    // Irregular: only the date given by hand.
    expect(expectedOn({ ...anchored, frequency: 'irregular' }, 484)).toBeNull()
    expect(nextRelease(anchored)).toEqual({ number: 483, on: '2026-12-23' })
  })

  it('sets the anchor from the release day, then counts a number as out on its day', () => {
    const first = catchUp(dylan, '2026-12-20')
    expect(first).toEqual({ last_released_number: 482, anchor_number: 483, anchor_on: '2026-12-26' })
    const anchored = { ...dylan, ...first! }
    expect(catchUp(anchored, '2026-12-25')).toBeNull()
    expect(catchUp(anchored, '2026-12-26')).toEqual({ last_released_number: 483, anchor_number: 483, anchor_on: '2026-12-26' })
    expect(catchUp(anchored, '2027-02-27')?.last_released_number).toBe(485)
  })

  it('leaves alone a series without a rhythm or a release day', () => {
    expect(catchUp({ ...dylan, frequency: 'irregular', release_day: 26 }, '2026-12-20')).toBeNull()
    expect(catchUp({ ...dylan, release_day: null }, '2026-12-20')).toBeNull()
    // A date given by hand still counts for an irregular series.
    const bis = { ...dylan, frequency: 'irregular' as const, anchor_number: 483, anchor_on: '2026-12-10' }
    expect(catchUp(bis, '2026-12-20')?.last_released_number).toBe(483)
  })

  it('writes the day in Italian, with the year only when it is another one', () => {
    expect(longDate('2026-12-26', '2026-12-20')).toBe('26 dicembre')
    expect(longDate('2027-01-26', '2026-12-20')).toBe('26 gennaio 2027')
  })
})

describe('calendar file', () => {
  it('escapes text and folds long lines', () => {
    expect(icsText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne')
    const folded = foldLine(`SUMMARY:${'è'.repeat(60)}`)
    for (const line of folded.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    expect(folded.split('\r\n ').join('')).toBe(`SUMMARY:${'è'.repeat(60)}`)
  })

  it('writes whole-day events', () => {
    const ics = calendarIcs('Celomanca', [{ uid: 's1-483@celomanca', on: '2026-12-31', summary: 'Passa in edicola: Dylan Dog n. 483', description: 'Apri: https://x', url: 'https://x/edicola/1' }], new Date('2026-12-20T10:00:00Z'))
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101')
    expect(ics).toContain('DTSTAMP:20261220T100000Z')
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
  })
})
