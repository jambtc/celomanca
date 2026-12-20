import { beforeEach, describe, expect, it } from 'vitest'
import { addVersion } from '../src/services/issues'
import { createSeries, deleteSeries, getSeries, listSeriesWithSummary, updateSeries } from '../src/services/series'
import { seriesSchema } from '../src/validation'
import { createTestD1 } from './helpers/d1'
import { addSeries, addUser, ME } from './helpers/fixtures'

let db: D1Database
beforeEach(() => {
  db = createTestD1()
})

describe('series', () => {
  it('refuses a duplicate name ignoring case', async () => {
    await addSeries(db, { name: 'Dylan Dog' })
    expect(await createSeries(db, ME, { name: 'DYLAN DOG', frequency: 'monthly', startNumber: 1 })).toEqual({ ok: false, reason: 'duplicate' })
  })

  it('links a second series to the previous one, never to itself or to an unknown one', async () => {
    const first = await addSeries(db, { name: 'Dylan Dog Old Boy' })
    const second = await addSeries(db, { name: 'Dylan Dog Old Boy seconda serie', previousSeriesId: first })
    expect((await getSeries(db, ME, second))?.previous_series_id).toBe(first)
    const input = { name: 'Dylan Dog Old Boy seconda serie', frequency: 'bimonthly' as const, startNumber: 1 }
    expect(await updateSeries(db, ME, second, { ...input, previousSeriesId: second })).toEqual({ ok: false, reason: 'invalid_previous' })
    expect(await updateSeries(db, ME, second, { ...input, previousSeriesId: 9999 })).toEqual({ ok: false, reason: 'invalid_previous' })
  })

  it('deletes the series with its issues and versions, and unlinks the next series', async () => {
    const first = await addSeries(db, { name: 'Old Boy' })
    const second = await addSeries(db, { name: 'Old Boy 2', previousSeriesId: first })
    await addVersion(db, first, { number: 1, suffix: '' }, {})
    await deleteSeries(db, ME, first)
    expect(await db.prepare('SELECT COUNT(*) AS n FROM issue').first<{ n: number }>()).toEqual({ n: 0 })
    expect(await db.prepare('SELECT COUNT(*) AS n FROM issue_version').first<{ n: number }>()).toEqual({ n: 0 })
    expect((await getSeries(db, ME, second))?.previous_series_id).toBeNull()
  })

  it('lists followed series first, with their summary', async () => {
    const archived = await addSeries(db, { name: 'Archiviata' })
    await db.prepare('UPDATE series SET followed = 0 WHERE id = ?').bind(archived).run()
    const dd = await addSeries(db, { name: 'Dylan Dog', lastReleasedNumber: 3 })
    await addVersion(db, dd, { number: 2, suffix: '' }, {})
    const items = await listSeriesWithSummary(db, ME)
    expect(items.map((item) => [item.series.name, item.summary])).toEqual([
      ['Dylan Dog', { owned: 1, missing: 2, skipped: 0 }],
      ['Archiviata', { owned: 0, missing: 0, skipped: 0 }],
    ])
  })
})

describe('series of different users', () => {
  it('keeps each collection separate', async () => {
    const mine = await addSeries(db, { name: 'Dylan Dog' })
    const other = await addUser(db, 'other@example.com')
    // The same name is fine for another user.
    const theirs = await addSeries(db, { name: 'Dylan Dog' }, other)
    expect(await getSeries(db, other, mine)).toBeNull()
    expect(await getSeries(db, ME, theirs)).toBeNull()
    expect((await listSeriesWithSummary(db, other)).map((item) => item.series.id)).toEqual([theirs])
  })

  it('never changes or deletes the series of another user', async () => {
    const mine = await addSeries(db, { name: 'Dylan Dog' })
    const other = await addUser(db, 'other@example.com')
    const input = { name: 'Preso', frequency: 'monthly' as const, startNumber: 1 }
    expect(await updateSeries(db, other, mine, input)).toEqual({ ok: false, reason: 'not_found' })
    await deleteSeries(db, other, mine)
    expect((await getSeries(db, ME, mine))?.name).toBe('Dylan Dog')
  })

  it('refuses to link a series of another user as the previous one', async () => {
    const other = await addUser(db, 'other@example.com')
    const theirs = await addSeries(db, { name: 'Old Boy' }, other)
    await addSeries(db, { name: 'Dylan Dog' })
    expect(await createSeries(db, ME, { name: 'Old Boy 2', frequency: 'bimonthly', startNumber: 1, previousSeriesId: theirs })).toEqual({
      ok: false,
      reason: 'invalid_previous',
    })
  })
})

describe('seriesSchema', () => {
  it('reads the form fields', () => {
    expect(seriesSchema.parse({ name: ' Dylan Dog ', publisher: '', frequency: 'monthly', releaseDay: '31', startNumber: '', lastReleasedNumber: '484' })).toEqual({
      name: 'Dylan Dog',
      frequency: 'monthly',
      releaseDay: 31,
      startNumber: 1,
      lastReleasedNumber: 484,
    })
  })

  it.each([
    { name: '', frequency: 'monthly' },
    { name: 'X', frequency: 'weekly' },
    { name: 'X', frequency: 'monthly', releaseDay: '32' },
    { name: 'X', frequency: 'monthly', startNumber: '-1' },
    { name: 'X', frequency: 'monthly', startNumber: '10', lastReleasedNumber: '5' },
    { name: 'bad\u0000name', frequency: 'monthly' },
  ])('refuses %j', (input) => {
    expect(seriesSchema.safeParse(input).success).toBe(false)
  })
})
