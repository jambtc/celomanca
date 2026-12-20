import { beforeEach, describe, expect, it } from 'vitest'
import { computeEntries, summarize } from '../src/services/collection'
import { addVersion, applyBulk, deleteIssue, deleteVersion, getIssue, MAX_VERSIONS_PER_ISSUE, suggestedPrice, updateIssue } from '../src/services/issues'
import { getSeries, listIssues } from '../src/services/series'
import { createTestD1 } from './helpers/d1'
import { addSeries, ME } from './helpers/fixtures'

let db: D1Database
let dd: number
const key = (number: number, suffix = '') => ({ number, suffix })
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => key(from + i))

async function summary(seriesId: number) {
  const series = await getSeries(db, ME, seriesId)
  return summarize(computeEntries(series!, await listIssues(db, seriesId)))
}

beforeEach(async () => {
  db = createTestD1()
  dd = await addSeries(db, { name: 'Dylan Dog', lastReleasedNumber: 10 })
})

describe('applyBulk', () => {
  it('marks hundreds of numbers as owned in one batch and skips those already owned', async () => {
    expect(await applyBulk(db, dd, range(1, 480), 'owned')).toEqual({ changed: 480, unchanged: 0 })
    expect(await applyBulk(db, dd, range(470, 484), 'owned')).toEqual({ changed: 4, unchanged: 11 })
    expect((await getSeries(db, ME, dd))?.last_released_number).toBe(484)
    expect(await summary(dd)).toEqual({ owned: 484, missing: 0, skipped: 0 })
    expect(await db.prepare('SELECT COUNT(*) AS n FROM issue_version').first<{ n: number }>()).toEqual({ n: 484 })
  })

  it('stores purchase date and price on the new versions', async () => {
    await applyBulk(db, dd, [key(5)], 'owned', { purchasedOn: '2026-12-19', price: 490 })
    const { versions } = await getIssue(db, dd, key(5))
    expect(versions).toMatchObject([{ purchased_on: '2026-12-19', price_cents: 490, label: null }])
  })

  it('tracks a bis as missing without moving the last released number', async () => {
    await applyBulk(db, dd, [key(8, 'bis')], 'missing')
    expect((await getSeries(db, ME, dd))?.last_released_number).toBe(10)
    expect(await summary(dd)).toEqual({ owned: 0, missing: 11, skipped: 0 })
  })

  it('marks not interested only what I do not own', async () => {
    await applyBulk(db, dd, [key(1)], 'owned')
    await applyBulk(db, dd, [key(1), key(2), key(3, 'bis')], 'skipped')
    expect(await summary(dd)).toEqual({ owned: 1, missing: 8, skipped: 2 })
    expect((await getIssue(db, dd, key(1))).issue?.skipped).toBe(0)
  })

  it('"missing" puts back a skipped issue and never deletes versions', async () => {
    await applyBulk(db, dd, [key(2)], 'skipped')
    await applyBulk(db, dd, [key(1)], 'owned')
    await applyBulk(db, dd, [key(1), key(2)], 'missing')
    expect(await summary(dd)).toEqual({ owned: 1, missing: 9, skipped: 0 })
  })

  it('does not move the last released number below the start of the collection', async () => {
    const oldBoy = await addSeries(db, { name: 'Old Boy', startNumber: 20 })
    await applyBulk(db, oldBoy, [key(5)], 'owned')
    expect((await getSeries(db, ME, oldBoy))?.last_released_number).toBeNull()
  })

  it('touches only its own series', async () => {
    const other = await addSeries(db, { name: 'Other', lastReleasedNumber: 3 })
    await applyBulk(db, dd, range(1, 3), 'owned')
    expect(await summary(other)).toEqual({ owned: 0, missing: 3, skipped: 0 })
  })
})

describe('versions', () => {
  it('keeps several covers of the same issue as one owned issue', async () => {
    await addVersion(db, dd, key(481), { label: 'Copertina A', purchasedOn: '2026-09-26', price: 490 })
    await addVersion(db, dd, key(481), { label: 'Copertina C' })
    const { issue, versions } = await getIssue(db, dd, key(481))
    expect(issue?.versions).toBe(2)
    expect(versions.map((version) => version.label)).toEqual(['Copertina A', 'Copertina C'])
    expect((await getSeries(db, ME, dd))?.last_released_number).toBe(481)
  })

  it('records a purchase with a client reference once, however often it is sent', async () => {
    const ref = '0f8fad5b-d9cb-469f-a165-70867728950e'
    expect((await addVersion(db, dd, key(5), { purchasedOn: '2026-12-20' }, ref)).ok).toBe(true)
    expect((await addVersion(db, dd, key(5), { purchasedOn: '2026-12-20' }, ref)).ok).toBe(true)
    expect((await getIssue(db, dd, key(5))).versions).toHaveLength(1)
    // The same reference on another issue is another purchase.
    expect((await addVersion(db, dd, key(6), {}, ref)).ok).toBe(true)
    expect((await getIssue(db, dd, key(6))).versions).toHaveLength(1)
  })

  it('suggests the price of this issue first, then the latest price in the series', async () => {
    expect(await suggestedPrice(db, dd, key(482))).toBeNull()
    await addVersion(db, dd, key(480), { purchasedOn: '2026-10-25', price: 490 })
    await addVersion(db, dd, key(481), { purchasedOn: '2026-11-25', price: 580 })
    await addVersion(db, dd, key(479), {})
    expect(await suggestedPrice(db, dd, key(482))).toBe(580)
    expect(await suggestedPrice(db, dd, key(480))).toBe(490)
    // Another series never lends its prices.
    const other = await addSeries(db, { name: 'Other' })
    expect(await suggestedPrice(db, other, key(481))).toBeNull()
  })

  it(`stops at ${MAX_VERSIONS_PER_ISSUE} versions`, async () => {
    for (let i = 0; i < MAX_VERSIONS_PER_ISSUE; i++) expect((await addVersion(db, dd, key(1), {})).ok).toBe(true)
    expect((await addVersion(db, dd, key(1), {})).ok).toBe(false)
  })

  it('deletes a version only through its own series and issue', async () => {
    const other = await addSeries(db, { name: 'Other' })
    await addVersion(db, dd, key(1), {})
    const { versions } = await getIssue(db, dd, key(1))
    const id = versions[0]!.id
    expect(await deleteVersion(db, other, key(1), id)).toBe(false)
    expect(await deleteVersion(db, dd, key(2), id)).toBe(false)
    expect(await deleteVersion(db, dd, key(1), id)).toBe(true)
    expect((await getIssue(db, dd, key(1))).issue?.versions).toBe(0)
  })
})

describe('issue details', () => {
  it('saves the title, and ignores "not interested" on an owned issue', async () => {
    await addVersion(db, dd, key(3), {})
    await updateIssue(db, dd, key(3), { title: 'Il ritorno', skipped: true })
    const { issue } = await getIssue(db, dd, key(3))
    expect(issue).toMatchObject({ title: 'Il ritorno', skipped: 0 })
  })

  it('removes an issue added by mistake, never one with versions', async () => {
    await applyBulk(db, dd, [key(9, 'bis')], 'missing')
    expect(await deleteIssue(db, dd, key(9, 'bis'))).toBe(true)
    await addVersion(db, dd, key(4), {})
    expect(await deleteIssue(db, dd, key(4))).toBe(false)
  })
})
